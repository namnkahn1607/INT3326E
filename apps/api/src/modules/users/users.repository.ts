import { Inject, Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { logDependencyFailure, type DependencyStage } from '../../common/dependency-diagnostics';
import type { BusinessUser } from './entities/user.entity';
import { USER_DATABASE } from './user-database.provider';
import { driverTrustEnabled } from '../driver-trust/driver-trust.rules';

export interface DriverProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  createdAt: string;
}

@Injectable()
export class UsersRepository implements OnModuleDestroy {
  private readonly logger = new Logger(UsersRepository.name);
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null) {}

  async findByFirebaseUid(uid: string): Promise<BusinessUser[]> {
    return this.query<BusinessUser>('users.lookup',
      'SELECT id, "firebaseUid", role FROM users WHERE "firebaseUid" = $1 LIMIT 2', [uid]);
  }

  async findDriverProfile(driverId: string): Promise<DriverProfile | null> {
    const [row] = await this.query<Omit<DriverProfile, 'createdAt'> & { createdAt: Date | string }>(
      'driver.profile.read',
      `SELECT id, name AS "fullName", email, phone, "createdAt"
       FROM users WHERE id = $1 AND role::text = 'DRIVER'`,
      [driverId],
    );
    if (!row) return null;
    return {
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  }

  async findDriverAvatar(driverId: string): Promise<Buffer | null> {
    const [row] = await this.query<{ avatarData: Buffer }>('driver.avatar.read',
      driverTrustEnabled()
        ? `SELECT a."avatarData" FROM driver_avatars d JOIN driver_avatar_submissions a ON a.id=d."approvedSubmissionId" WHERE d."driverId"=$1 AND a.status='APPROVED'`
        : 'SELECT "avatarData" FROM driver_avatars WHERE "driverId" = $1', [driverId]);
    return row ? Buffer.from(row.avatarData) : null;
  }

  async saveDriverAvatar(driverId: string, data: Buffer): Promise<void> {
    await this.query('driver.avatar.save', `INSERT INTO driver_avatars ("driverId", "avatarData")
      VALUES ($1, $2) ON CONFLICT ("driverId") DO UPDATE SET "avatarData" = EXCLUDED."avatarData"`, [driverId, data]);
  }

  private async query<T extends QueryResultRow>(stage: DependencyStage, sql: string, values: unknown[]): Promise<T[]> {
    if (!this.pool) {
      logDependencyFailure(this.logger, stage, { code: 'DATABASE_URL_MISSING' });
      throw new ServiceUnavailableException('User database is not configured');
    }
    try {
      return (await this.pool.query<T>(sql, values)).rows;
    } catch (error) {
      logDependencyFailure(this.logger, stage, error);
      throw new ServiceUnavailableException('User database temporarily unavailable');
    }
  }

  async onModuleDestroy(): Promise<void> { await this.pool?.end(); }
}
