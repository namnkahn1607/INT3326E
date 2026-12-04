import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';
import type { BusinessUser } from '../users/entities/user.entity';
import { requireDriverTrust, type TrustOrder } from './driver-trust.rules';

export type TrustClient = Pick<PoolClient,'query'>;
export interface ScopedTrustOrder extends TrustOrder { senderId: string; trackingCode: string }
export const uuid = (value: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
export function trustId(value: string, kind: 'uuid' | 'shipment' | 'driver' = 'uuid') {
  if (!(kind==='uuid' ? uuid(value) : new RegExp(`^${kind==='shipment'?'sh':'usr'}_[0-7][0-9A-HJKMNP-TV-Z]{25}$`).test(value))) {
    throw new ApiProblem(400,'VALIDATION_ERROR','Mã tham chiếu không hợp lệ');
  }
  return value;
}
export function trustBody(value: unknown, allowed: string[]) {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).some(key=>!allowed.includes(key)) ||
    Object.values(value).some(field=>typeof field!=='string'&&typeof field!=='boolean')) {
    throw new ApiProblem(400,'VALIDATION_ERROR','Nội dung yêu cầu không hợp lệ');
  }
  return value as Record<string,unknown>;
}
export function trustText(value: unknown, min=5, max=1000) {
  if (typeof value!=='string' || Array.from(value.trim()).length<min || Array.from(value.trim()).length>max ||
    Array.from(value).some(character=>character.charCodeAt(0)<32&&!['\t','\n','\r'].includes(character))) {
    throw new ApiProblem(400,'VALIDATION_ERROR',`Nhập nội dung từ ${min} đến ${max} ký tự`);
  }
  return value.trim();
}
export function trustCursor(raw?: string, driver=false): [string | null,string | null] {
  if (!raw) return [null,null];
  try {
    if (raw.length>256) throw new Error();
    const value=JSON.parse(Buffer.from(raw,'base64url').toString('utf8')) as {at: unknown; id: unknown};
    if (typeof value.at!=='string' || !Number.isFinite(Date.parse(value.at)) || typeof value.id!=='string' || !(driver?/^usr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value.id):uuid(value.id))) throw new Error();
    return [value.at,value.id];
  } catch { throw new ApiProblem(400,'VALIDATION_ERROR','Trang tiếp theo không hợp lệ'); }
}
export function trustPage<T extends {id: string; createdAt: Date | string}>(rows: T[]) {
  const more=rows.length>20, data=rows.slice(0,20), last=data.at(-1);
  return {data,nextCursor:more&&last?Buffer.from(JSON.stringify({at:new Date(last.createdAt).toISOString(),id:last.id})).toString('base64url'):null};
}

@Injectable()
export class DriverTrustStore {
  private readonly logger=new Logger(DriverTrustStore.name);
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null) {}
  private database() { requireDriverTrust(); if (!this.pool) throw new ServiceUnavailableException(); return this.pool; }
  async query<T extends QueryResultRow = QueryResultRow>(sql: string, values: unknown[]=[]) {
    try { return await this.database().query<T>(sql,values); }
    catch (error) { if (error instanceof HttpException) throw error; logDependencyFailure(this.logger,'driver.trust',error); throw new ServiceUnavailableException(); }
  }
  async transaction<T>(action: (client: PoolClient)=>Promise<T>): Promise<T> {
    let client: PoolClient | undefined, releaseError: Error | undefined;
    try {
      client=await this.database().connect(); await client.query('BEGIN');
      const result=await action(client); await client.query('COMMIT'); return result;
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch { releaseError=new Error('Trust transaction rollback failed'); }
      if (error instanceof HttpException) throw error;
      logDependencyFailure(this.logger,'driver.trust',error); throw new ServiceUnavailableException();
    } finally { client?.release(releaseError); }
  }
  async order(client: TrustClient, actor: BusinessUser, id: string, lock=false): Promise<ScopedTrustOrder> {
    trustId(id,'shipment');
    const result=await client.query<ScopedTrustOrder>(`SELECT id,"senderId","driverId",status,"trackingCode" FROM shipments WHERE id=$1${lock?' FOR UPDATE':''}`, [id]);
    const order=result.rows[0];
    if (!order || actor.role==='CUSTOMER'&&order.senderId!==actor.id || actor.role==='DRIVER'&&order.driverId!==actor.id) {
      throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy đơn hàng');
    }
    return order;
  }
}
