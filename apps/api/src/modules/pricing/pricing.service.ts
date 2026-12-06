import { createHash, randomUUID } from 'node:crypto';
import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';
import type { BusinessUser } from '../users/entities/user.entity';
import { invalidField } from '../shipments/dto/create-shipment.dto';
import { calculatePrice, parseQuotedPayload, parseTariff, type PriceSnapshot, type QuotedPayload, type Tariff } from './pricing-calculator';
import { RoadDistanceService, type RoadRoute } from './road-distance.service';

export const PRICING_REQUIRED = Symbol('PRICING_REQUIRED');
export const PRICE_TARIFF = Symbol('PRICE_TARIFF');
export const pricingRequiredProvider = { provide: PRICING_REQUIRED, useFactory: () => {
  const value = process.env.SHIPMENT_PRICING_ENABLED ?? 'true';
  if (!['true', 'false'].includes(value)) throw new Error('SHIPMENT_PRICING_ENABLED must be true or false');
  return value === 'true';
} };
export const priceTariffProvider = { provide: PRICE_TARIFF, useFactory: () => parseTariff(process.env.SHIPMENT_PRICE_TARIFF_JSON) };
interface QuoteRow { id: string; customerId: string; payload: QuotedPayload; price: PriceSnapshot;
  createdAt: Date | string; expiresAt: Date | string; shipmentId: string | null }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function quoteIdentifier(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) invalidField('quoteId', 'Must be a quote UUID');
  return value.toLowerCase();
}
@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);
  private readonly directionsCache = new Map<string, { expires: number; value: Promise<RoadRoute> }>();
  private readonly routeCache = new Map<string, { expires: number; value: Promise<number> }>();
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null,
    @Inject(RoadDistanceService) private readonly roads: RoadDistanceService,
    @Inject(PRICE_TARIFF) private readonly tariff: Tariff,
    @Inject(PRICING_REQUIRED) readonly required: boolean) {}
  private async query<T extends QueryResultRow>(sql: string, params: unknown[]): Promise<T[]> {
    try {
      if (!this.pool) throw new Error();
      return (await this.pool.query<T>(sql, params)).rows;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      logDependencyFailure(this.logger, 'pricing.database', error);
      throw new ServiceUnavailableException('Pricing database temporarily unavailable');
    }
  }
  async quote(actor: BusinessUser, body: unknown) {
    const payload = parseQuotedPayload(body);
    if (payload.expectedDeliveryAt && Date.parse(payload.expectedDeliveryAt) <= Date.now()) invalidField('expectedDeliveryAt', 'Must be in the future');
    const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    const [existing] = await this.query<QuoteRow>(`SELECT * FROM shipment_quotes WHERE "customerId"=$1 AND "requestHash"=$2
      AND "shipmentId" IS NULL AND "expiresAt">clock_timestamp() ORDER BY "createdAt" DESC LIMIT 1`, [actor.id, hash]);
    if (existing) return this.publicQuote(existing);
    const distance = await this.routeDistance(actor.id, payload);
    const price = calculatePrice(payload, distance, this.tariff, this.roads.source);
    const [quote] = await this.query<QuoteRow>(`INSERT INTO shipment_quotes (id,"customerId","requestHash",payload,price)
      VALUES ($1,$2,$3,$4::jsonb,$5::jsonb) RETURNING *`, [randomUUID(), actor.id, hash, JSON.stringify(payload), JSON.stringify(price)]);
    return this.publicQuote(quote);
  }
  private routeDistance(customerId: string, payload: QuotedPayload): Promise<number> {
    const key = JSON.stringify([customerId, this.roads.source, payload.pickupLocation, payload.dropoffLocation]);
    const cached = this.routeCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    const value = this.fetchDistance(payload);
    if (this.routeCache.size >= 200) this.routeCache.delete(this.routeCache.keys().next().value!);
    this.routeCache.set(key, { value, expires: Date.now() + 300000 });
    void value.catch(() => { if (this.routeCache.get(key)?.value === value) this.routeCache.delete(key); });
    return value;
  }
  private async reserveRoutingSlot(): Promise<void> {
    const slots = await this.query(`UPDATE shipment_routing_budget SET "nextAllowedAt"=clock_timestamp()+interval '1 second',
      period=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM'),
      requests=CASE WHEN period=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM') THEN requests+1 ELSE 1 END
      WHERE id=true AND "nextAllowedAt"<=clock_timestamp()
      AND (period<>to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM') OR requests<$1) AND $1>0 RETURNING id`, [this.roads.monthlyLimit ?? 1000]);
    if (!slots.length) throw new ApiProblem(429, 'QUOTE_RATE_LIMITED', 'Please wait before requesting another quote');
  }
  private async fetchDistance(payload: QuotedPayload): Promise<number> {
    await this.reserveRoutingSlot();
    return this.roads.distance(payload.pickupLocation, payload.dropoffLocation);
  }
  async directions(actor: BusinessUser, shipmentId: string, origin: { lat: number; lng: number }): Promise<RoadRoute> {
    const [shipment] = await this.query<{ driverId: string | null; status: string; pickupLat: number; pickupLng: number; deliveryLat: number; deliveryLng: number }>(
      'SELECT "driverId",status,"pickupLat","pickupLng","deliveryLat","deliveryLng" FROM shipments WHERE id=$1', [shipmentId]);
    if (!shipment) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Shipment not found');
    if (actor.role !== 'DRIVER' || shipment.driverId !== actor.id) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Cannot route this shipment');
    if (!['ASSIGNED', 'PICKED_UP'].includes(shipment.status)) throw new ApiProblem(409, 'INVALID_SHIPMENT_STATE', 'Shipment is no longer active');
    // Điểm đến lấy từ đơn trên server, không nhận điểm đến do client tự gửi.
    const destination = shipment.status === 'ASSIGNED' ? { lat: shipment.pickupLat, lng: shipment.pickupLng } : { lat: shipment.deliveryLat, lng: shipment.deliveryLng };
    const key = JSON.stringify([actor.id, shipmentId, shipment.status, origin]);
    const cached = this.directionsCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    const value = (async () => { await this.reserveRoutingSlot(); return this.roads.route(origin, destination); })();
    if (this.directionsCache.size >= 200) this.directionsCache.delete(this.directionsCache.keys().next().value!);
    this.directionsCache.set(key, { value, expires: Date.now() + 300000 });
    void value.catch(() => { if (this.directionsCache.get(key)?.value === value) this.directionsCache.delete(key); });
    return value;
  }
  private publicQuote(quote: QuoteRow) {
    return { id: quote.id, price: quote.price, createdAt: new Date(quote.createdAt).toISOString(), expiresAt: new Date(quote.expiresAt).toISOString() };
  }
  async snapshot(actor: BusinessUser, id: string): Promise<QuoteRow> {
    const [quote] = await this.query<QuoteRow>('SELECT * FROM shipment_quotes WHERE id=$1 AND "customerId"=$2', [id, actor.id]);
    if (!quote) throw new ApiProblem(404, 'QUOTE_NOT_FOUND', 'Quote not found');
    return quote;
  }
  async consume(client: PoolClient, id: string, customerId: string, shipmentId: string, now: Date) {
    const { rows } = await client.query<QuoteRow>('SELECT * FROM shipment_quotes WHERE id=$1 AND "customerId"=$2 FOR UPDATE', [id, customerId]);
    const quote = rows[0];
    if (!quote) throw new ApiProblem(404, 'QUOTE_NOT_FOUND', 'Quote not found');
    if (quote.shipmentId) throw new ApiProblem(409, 'QUOTE_ALREADY_CONFIRMED', 'Quote already created an order');
    const clock = await client.query<{ now: Date | string }>('SELECT clock_timestamp() AS now');
    if (new Date(quote.expiresAt).getTime() <= new Date(clock.rows[0].now).getTime()) throw new ApiProblem(409, 'QUOTE_EXPIRED', 'Quote expired; request a new quote');
    await client.query('INSERT INTO shipment_pricing ("shipmentId","quoteId",price,"confirmedAt") VALUES ($1,$2,$3::jsonb,$4)',
      [shipmentId, id, JSON.stringify(quote.price), now.toISOString()]);
    await client.query('UPDATE shipment_quotes SET "shipmentId"=$2 WHERE id=$1', [id, shipmentId]);
  }
  async shipmentPrice(actor: BusinessUser, shipmentId: string) {
    const [shipment] = await this.query<{ senderId: string; driverId: string | null }>('SELECT "senderId","driverId" FROM shipments WHERE id=$1', [shipmentId]);
    if (!shipment) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Shipment not found');
    let allowed = actor.role === 'ADMIN' || (actor.role === 'CUSTOMER' && shipment.senderId === actor.id) ||
      (actor.role === 'DRIVER' && shipment.driverId === actor.id);
    if (!allowed && actor.role === 'DRIVER') {
      const offers = await this.query(`SELECT id FROM auto_dispatch_offers WHERE "shipmentId"=$1 AND "driverId"=$2
        AND status='PENDING' AND "expiresAt">clock_timestamp()`, [shipmentId, actor.id]);
      allowed = offers.length > 0;
    }
    if (!allowed) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Cannot view this shipment price');
    const [row] = await this.query<{ price: PriceSnapshot; confirmedAt: Date | string }>('SELECT price,"confirmedAt" FROM shipment_pricing WHERE "shipmentId"=$1', [shipmentId]);
    return { price: row?.price ?? null, confirmedAt: row ? new Date(row.confirmedAt).toISOString() : null };
  }
}
