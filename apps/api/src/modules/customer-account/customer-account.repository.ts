import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Pool, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';
import type { CustomerDefaultAddress, CustomerProfile, CustomerProfilePatch, CustomerSettings, CustomerSettingsPatch } from './customer-account.dto';

interface SettingsRow extends Omit<CustomerSettings, 'createdAt'> { createdAt: Date }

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

  async settings(customerId: string): Promise<CustomerSettings> {
    const rows = await this.query<SettingsRow>(`SELECT u.name AS "fullName", u.email, u.phone, u."createdAt",
      p."companyName", p."avatarVersion", (SELECT COUNT(*)::integer FROM shipments s WHERE s."senderId" = u.id) AS "shipmentCount"
      FROM users u LEFT JOIN customer_profile_settings p ON p."customerId" = u.id
      WHERE u.id = $1 AND u.role::text = 'CUSTOMER'`, [customerId]);
    if (!rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy hồ sơ khách hàng');
    return { ...rows[0], createdAt: rows[0].createdAt.toISOString() };
  }

  async updateSettings(customerId: string, patch: CustomerSettingsPatch): Promise<CustomerSettings> {
    const rows = await this.query<SettingsRow>(`WITH updated AS (
        UPDATE users SET name = COALESCE($2::text, name), phone = CASE WHEN $3::boolean THEN $4::text ELSE phone END,
          "updatedAt" = clock_timestamp() WHERE id = $1 AND role::text = 'CUSTOMER' RETURNING id, name, email, phone, "createdAt"
      ), saved AS (
        INSERT INTO customer_profile_settings ("customerId", "companyName") SELECT id, $5::text FROM updated
        ON CONFLICT ("customerId") DO UPDATE SET "companyName" = CASE WHEN $6::boolean THEN EXCLUDED."companyName"
          ELSE customer_profile_settings."companyName" END, "updatedAt" = clock_timestamp()
        RETURNING "companyName", "avatarVersion"
      ) SELECT u.name AS "fullName", u.email, u.phone, u."createdAt", p."companyName", p."avatarVersion",
        (SELECT COUNT(*)::integer FROM shipments s WHERE s."senderId" = u.id) AS "shipmentCount"
      FROM updated u CROSS JOIN saved p`,
    [customerId, patch.fullName ?? null, 'phone' in patch, patch.phone ?? null, patch.companyName ?? null, 'companyName' in patch]);
    if (!rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy hồ sơ khách hàng');
    return { ...rows[0], createdAt: rows[0].createdAt.toISOString() };
  }

  async avatar(customerId: string): Promise<Buffer> {
    const rows = await this.query<{ avatarData: Buffer }>(`SELECT "avatarData" FROM customer_profile_settings
      WHERE "customerId" = $1 AND "avatarData" IS NOT NULL`, [customerId]);
    if (!rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Chưa có ảnh đại diện');
    return Buffer.from(rows[0].avatarData);
  }

  async saveAvatar(customerId: string, data: Buffer): Promise<{ avatarVersion: string }> {
    const rows = await this.query<{ avatarVersion: string }>(`INSERT INTO customer_profile_settings ("customerId", "avatarData", "avatarVersion")
      VALUES ($1, $2, $3) ON CONFLICT ("customerId") DO UPDATE SET "avatarData" = EXCLUDED."avatarData",
        "avatarVersion" = EXCLUDED."avatarVersion", "updatedAt" = clock_timestamp() RETURNING "avatarVersion"`,
    [customerId, data, randomUUID()]);
    return rows[0];
  }

  async deleteAvatar(customerId: string): Promise<void> {
    await this.query(`UPDATE customer_profile_settings SET "avatarData" = NULL, "avatarVersion" = NULL,
      "updatedAt" = clock_timestamp() WHERE "customerId" = $1`, [customerId]);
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
