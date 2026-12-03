import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure, type DependencyStage } from '../../common/dependency-diagnostics';
import { SHIPMENT_PROJECTION, shipmentResponse, type ShipmentRow } from '../shipments/shipment-response.mapper';
import { USER_DATABASE } from '../users/user-database.provider';
import type { CustomerOverview, CustomerProfile } from './customer.dto';

type ProfileRow = Omit<CustomerProfile, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date };
const profileProjection = 'id, name, email, phone, "createdAt", "updatedAt"';
const profileResponse = (row: ProfileRow): CustomerProfile => ({ id: row.id, name: row.name, email: row.email, phone: row.phone,
  createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });

@Injectable()
export class CustomerService {
  private readonly logger = new Logger(CustomerService.name);
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null) {}

  private async query<T extends QueryResultRow>(stage: DependencyStage, sql: string, parameters: unknown[]): Promise<T[]> {
    if (!this.pool) { logDependencyFailure(this.logger, stage, { code: 'DATABASE_URL_MISSING' }); throw new ServiceUnavailableException(); }
    try { return (await this.pool.query<T>(sql, parameters)).rows; }
    catch (error) {
      if (error instanceof HttpException) throw error;
      logDependencyFailure(this.logger, stage, error); throw new ServiceUnavailableException();
    }
  }
  async profile(customerId: string): Promise<CustomerProfile> {
    const [row] = await this.query<ProfileRow>('customer.profile.read', `SELECT ${profileProjection} FROM users WHERE id=$1 AND role='CUSTOMER'`, [customerId]);
    if (!row) throw new ApiProblem(409, 'USER_NOT_PROVISIONED', 'Customer is not provisioned');
    return profileResponse(row);
  }
  async updateProfile(customerId: string, fields: Partial<Pick<CustomerProfile, 'name' | 'phone'>>): Promise<CustomerProfile> {
    const [row] = await this.query<ProfileRow>('customer.profile.update', `UPDATE users
      SET name=CASE WHEN $2::boolean THEN $3::text ELSE name END,
        phone=CASE WHEN $4::boolean THEN $5::text ELSE phone END,
        "updatedAt"=GREATEST(clock_timestamp(), "updatedAt" + interval '1 millisecond')
      WHERE id=$1 AND role='CUSTOMER' RETURNING ${profileProjection}`,
    [customerId, Object.hasOwn(fields, 'name'), fields.name ?? null, Object.hasOwn(fields, 'phone'), fields.phone ?? null]);
    if (!row) throw new ApiProblem(409, 'USER_NOT_PROVISIONED', 'Customer is not provisioned');
    return profileResponse(row);
  }
  async overview(customerId: string, limit: number): Promise<CustomerOverview> {
    // A single statement keeps counters and the active list on the same MVCC snapshot.
    const [row] = await this.query<{ counts: CustomerOverview['counts']; generatedAt: Date; active: ShipmentRow[] }>(
      'customer.overview.read', `WITH totals AS (
        SELECT jsonb_build_object('total', count(*)::integer,
          'CREATED', count(*) FILTER (WHERE status='CREATED')::integer,
          'ASSIGNED', count(*) FILTER (WHERE status='ASSIGNED')::integer,
          'PICKED_UP', count(*) FILTER (WHERE status='PICKED_UP')::integer,
          'DELIVERED', count(*) FILTER (WHERE status='DELIVERED')::integer,
          'DELIVERY_FAILED', count(*) FILTER (WHERE status='DELIVERY_FAILED')::integer,
          'active', count(*) FILTER (WHERE status IN ('CREATED','ASSIGNED','PICKED_UP'))::integer,
          'completed', count(*) FILTER (WHERE status IN ('DELIVERED','DELIVERY_FAILED'))::integer,
          'overdue', count(*) FILTER (WHERE status IN ('CREATED','ASSIGNED','PICKED_UP')
            AND "expectedDeliveryAt" < statement_timestamp())::integer) AS counts
        FROM shipments WHERE "senderId"=$1
      ), active AS (
        SELECT ${SHIPMENT_PROJECTION}, CASE s.status WHEN 'PICKED_UP' THEN 0 WHEN 'ASSIGNED' THEN 1 ELSE 2 END AS priority
        FROM shipments s WHERE s."senderId"=$1 AND s.status IN ('CREATED','ASSIGNED','PICKED_UP')
        ORDER BY priority, s."expectedDeliveryAt" ASC NULLS LAST, s."createdAt" DESC, s.id DESC LIMIT $2
      ) SELECT totals.counts, statement_timestamp() AS "generatedAt",
        COALESCE((SELECT jsonb_agg(to_jsonb(active) ORDER BY priority,
          "expectedDeliveryAt" ASC NULLS LAST, "createdAt" DESC, id DESC) FROM active), '[]'::jsonb) AS active FROM totals`,
    [customerId, limit + 1]);
    return { generatedAt: row.generatedAt.toISOString(), counts: row.counts,
      activeShipments: { data: row.active.slice(0, limit).map(shipmentResponse), hasMore: row.active.length > limit, limit } };
  }
}
