import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';
import type { CustomerDefaultAddress, CustomerProfile, CustomerProfilePatch } from './customer-account.dto';

@Injectable()
export class CustomerAccountRepository {
  private readonly logger = new Logger(CustomerAccountRepository.name);
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null) {}

  private async query<T extends QueryResultRow>(sql: string, values: unknown[]): Promise<T[]> {
    try {
      if (!this.pool) throw Object.assign(new Error(), { code: 'DATABASE_URL_MISSING' });
      return (await this.pool.query<T>(sql, values)).rows;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      logDependencyFailure(this.logger, 'customer.account', error);
      throw new ServiceUnavailableException();
    }
  }

  async profile(customerId: string): Promise<CustomerProfile> {
    const rows = await this.query<CustomerProfile>(`SELECT name AS "fullName", email, phone FROM users
      WHERE id = $1 AND role::text = 'CUSTOMER'`, [customerId]);
    if (!rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy hồ sơ khách hàng');
    return rows[0];
  }

  async updateProfile(customerId: string, patch: CustomerProfilePatch): Promise<CustomerProfile> {
    const rows = await this.query<CustomerProfile>(`UPDATE users SET name = COALESCE($2::text, name),
      phone = CASE WHEN $3::boolean THEN $4::text ELSE phone END, "updatedAt" = clock_timestamp()
      WHERE id = $1 AND role::text = 'CUSTOMER' RETURNING name AS "fullName", email, phone`,
    [customerId, patch.fullName ?? null, 'phone' in patch, patch.phone ?? null]);
    if (!rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy hồ sơ khách hàng');
    return rows[0];
  }

  async defaultAddress(customerId: string): Promise<{ address: CustomerDefaultAddress | null }> {
    const rows = await this.query<CustomerDefaultAddress>(`SELECT street, area, details,
      jsonb_build_object('lat', lat, 'lng', lng) AS point, divisions
      FROM customer_default_addresses WHERE "customerId" = $1`, [customerId]);
    return { address: rows[0] ?? null };
  }

  async saveDefaultAddress(customerId: string, address: CustomerDefaultAddress): Promise<{ address: CustomerDefaultAddress }> {
    const rows = await this.query<CustomerDefaultAddress>(`INSERT INTO customer_default_addresses
      ("customerId", street, area, details, lat, lng, divisions) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
      ON CONFLICT ("customerId") DO UPDATE SET street = EXCLUDED.street, area = EXCLUDED.area,
        details = EXCLUDED.details, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
        divisions = EXCLUDED.divisions, "updatedAt" = clock_timestamp()
      RETURNING street, area, details, jsonb_build_object('lat', lat, 'lng', lng) AS point, divisions`,
    [customerId, address.street, address.area, address.details, address.point.lat, address.point.lng,
      address.divisions === null ? null : JSON.stringify(address.divisions)]);
    return { address: rows[0] };
  }

  async deleteDefaultAddress(customerId: string): Promise<void> {
    await this.query('DELETE FROM customer_default_addresses WHERE "customerId" = $1', [customerId]);
  }

  async unreadCount(customerId: string): Promise<{ unreadCount: number }> {
    const rows = await this.query<{ unreadCount: number }>(`SELECT COUNT(*)::integer AS "unreadCount"
      FROM notifications n LEFT JOIN notification_read_receipts r ON r."notificationId" = n.id
      WHERE n."customerId" = $1 AND r."notificationId" IS NULL`, [customerId]);
    return rows[0];
  }

  async markRead(customerId: string, ids: string[]): Promise<{ markedCount: number }> {
    // Resolve ownership and insert in one statement; mixed foreign/missing IDs must not partially mark a page.
    const rows = await this.query<{ ownedCount: number; markedCount: number }>(`WITH owned AS (
        SELECT id FROM notifications WHERE "customerId" = $1 AND id = ANY($2::uuid[])
      ), inserted AS (
        INSERT INTO notification_read_receipts ("notificationId")
        SELECT id FROM owned WHERE (SELECT COUNT(*) FROM owned) = cardinality($2::uuid[])
        ON CONFLICT ("notificationId") DO NOTHING RETURNING "notificationId"
      ) SELECT (SELECT COUNT(*)::integer FROM owned) AS "ownedCount",
        (SELECT COUNT(*)::integer FROM inserted) AS "markedCount"`, [customerId, ids]);
    if (rows[0].ownedCount !== ids.length) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy thông báo');
    return { markedCount: rows[0].markedCount };
  }
}
