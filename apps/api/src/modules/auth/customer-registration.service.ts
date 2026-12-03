import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Auth } from 'firebase-admin/auth';
import type { Pool } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';
import { UserRole } from './enums/user-role.enum';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { FIREBASE_AUTH } from './providers/firebase-auth.provider';

export function registrationFields(value: unknown): { name: string; phone: string } {
  const invalid = (field: string): never => { throw new ApiProblem(400, 'VALIDATION_ERROR', 'Invalid registration', [{ field, message: 'Invalid value' }]); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('body');
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !['name', 'phone'].includes(key))) invalid('body');
  if (typeof body.name !== 'string' || [...body.name.trim()].length < 2 || [...body.name.trim()].length > 100) invalid('name');
  if (typeof body.phone !== 'string' || !/^\+?[0-9]{9,15}$/.test(body.phone.trim())) invalid('phone');
  return { name: (body.name as string).trim(), phone: (body.phone as string).trim() };
}

function newCustomerId(): string {
  let value = BigInt(Date.now()) << 80n | BigInt('0x' + randomBytes(10).toString('hex'));
  let encoded = '';
  for (let i = 0; i < 26; i++) { encoded = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Number(value & 31n)] + encoded; value >>= 5n; }
  return 'usr_' + encoded;
}

@Injectable()
export class CustomerRegistrationService {
  private readonly logger = new Logger(CustomerRegistrationService.name);
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null,
    @Inject(FIREBASE_AUTH) private readonly auth: Pick<Auth, 'getUser' | 'setCustomUserClaims'>) {}

  async register(identity: AuthenticatedUser, body: unknown, query: Record<string, unknown>) {
    const fields = registrationFields(body);
    if (Object.keys(query).length) throw new ApiProblem(400, 'VALIDATION_ERROR', 'Query fields are not supported');
    const conflict = () => new ApiProblem(409, 'REGISTRATION_CONFLICT', 'Account cannot be registered as a customer');
    if (identity.role !== UserRole.CUSTOMER || !identity.email) throw conflict();
    if (!this.pool) throw new ServiceUnavailableException();
    let account;
    try { account = await this.auth.getUser(identity.uid); }
    catch { throw new ServiceUnavailableException(); }
    if (account.disabled || account.email !== identity.email ||
      (account.customClaims?.role !== undefined && account.customClaims.role !== UserRole.CUSTOMER)) throw conflict();
    const email = identity.email.toLowerCase();
    try {
      // Commit the business identity first. A failed claims update can then be retried without creating another user.
      await this.pool.query(`INSERT INTO users (id, "firebaseUid", email, name, phone, role)
        VALUES ($1, $2, $3, $4, $5, 'CUSTOMER') ON CONFLICT ("firebaseUid") DO NOTHING`,
      [newCustomerId(), identity.uid, email, fields.name, fields.phone]);
      const result = await this.pool.query<{ role: string; email: string }>(
        'SELECT role, email FROM users WHERE "firebaseUid" = $1', [identity.uid]);
      const saved = result.rows[0];
      if (!saved || saved.role !== UserRole.CUSTOMER || saved.email.toLowerCase() !== email) throw conflict();
    } catch (error) {
      if (error instanceof ApiProblem) throw error;
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') throw conflict();
      logDependencyFailure(this.logger, 'users.registration', error);
      throw new ServiceUnavailableException();
    }
    try {
      if (account.customClaims?.role !== UserRole.CUSTOMER) {
        await this.auth.setCustomUserClaims(identity.uid, { ...account.customClaims, role: UserRole.CUSTOMER });
      }
      const saved = await this.auth.getUser(identity.uid);
      if (saved.disabled || saved.email !== identity.email || saved.customClaims?.role !== UserRole.CUSTOMER) throw new Error('Readback mismatch');
    } catch {
      throw new ServiceUnavailableException();
    }
    return { uid: identity.uid, email: identity.email, role: UserRole.CUSTOMER };
  }
}
