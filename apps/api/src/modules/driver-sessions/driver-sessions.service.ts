import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';

export const DRIVER_SINGLE_SESSION_ENABLED = Symbol('DRIVER_SINGLE_SESSION_ENABLED');
export const driverSessionEnabledProvider = {
  provide: DRIVER_SINGLE_SESSION_ENABLED,
  useFactory: () => {
    const value = process.env.DRIVER_SINGLE_SESSION_ENABLED ?? 'true';
    if (value !== 'true' && value !== 'false') throw new Error('DRIVER_SINGLE_SESSION_ENABLED must be true or false');
    return value === 'true';
  },
};
type Lease = { expiresAt: Date | string };

@Injectable()
export class DriverSessionsService {
  private readonly logger = new Logger(DriverSessionsService.name);
  constructor(
    @Inject(USER_DATABASE) private readonly pool: Pool | null,
    @Inject(DRIVER_SINGLE_SESSION_ENABLED) readonly enabled: boolean,
  ) {}

  private hash(secret: unknown): string {
    if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(secret)) {
      throw new ApiProblem(401, 'DRIVER_SESSION_REQUIRED', 'Driver session is required');
    }
    return createHash('sha256').update(secret).digest('hex');
  }
  private async query<T extends QueryResultRow>(sql: string, values: unknown[]): Promise<T[]> {
    if (!this.pool) {
      logDependencyFailure(this.logger, 'driver.session', { code: 'DATABASE_URL_MISSING' });
      throw new ServiceUnavailableException('Driver session service temporarily unavailable');
    }
    try {
      return (await this.pool.query<T>(sql, values)).rows;
    } catch (error) {
      logDependencyFailure(this.logger, 'driver.session', error);
      throw new ServiceUnavailableException('Driver session service temporarily unavailable');
    }
  }
  async claim(driverId: string, secret: unknown) {
    if (!this.enabled) return { enforced: false as const };
    const tokenHash = this.hash(secret);
    // The unique key serializes competing claims; an unexpired owner always wins.
    const rows = await this.query<Lease>(`INSERT INTO driver_auth_sessions ("driverId", "tokenHash", "expiresAt")
      VALUES ($1, $2, clock_timestamp() + interval '120 seconds')
      ON CONFLICT ("driverId") DO UPDATE SET "tokenHash" = EXCLUDED."tokenHash",
        "expiresAt" = clock_timestamp() + interval '120 seconds', "updatedAt" = clock_timestamp()
      WHERE driver_auth_sessions."expiresAt" <= clock_timestamp() OR driver_auth_sessions."tokenHash" = EXCLUDED."tokenHash"
      RETURNING "expiresAt"`, [driverId, tokenHash]);
    if (!rows.length) throw new ApiProblem(409, 'DRIVER_SESSION_ACTIVE', 'Driver already has an active session');
    return { enforced: true as const, expiresAt: new Date(rows[0].expiresAt).toISOString() };
  }
  async renew(driverId: string, secret: unknown) {
    if (!this.enabled) return { enforced: false as const };
    const rows = await this.query<Lease>(`UPDATE driver_auth_sessions
      SET "expiresAt" = clock_timestamp() + interval '120 seconds', "updatedAt" = clock_timestamp()
      WHERE "driverId" = $1 AND "tokenHash" = $2 AND "expiresAt" > clock_timestamp() RETURNING "expiresAt"`, [driverId, this.hash(secret)]);
    if (!rows.length) throw new ApiProblem(401, 'DRIVER_SESSION_EXPIRED', 'Driver session has expired');
    return { enforced: true as const, expiresAt: new Date(rows[0].expiresAt).toISOString() };
  }
  async release(driverId: string, secret: unknown): Promise<void> {
    if (!this.enabled) return;
    await this.query('DELETE FROM driver_auth_sessions WHERE "driverId" = $1 AND "tokenHash" = $2', [driverId, this.hash(secret)]);
  }
}
