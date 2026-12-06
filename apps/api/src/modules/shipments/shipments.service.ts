import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import { AutoDispatchService } from '../auto-dispatch/auto-dispatch.service';
import { UserRole } from '../auth/enums/user-role.enum';
import type { BusinessUser } from '../users/entities/user.entity';
import { invalidField, type CreateShipmentDto } from './dto/create-shipment.dto';
import { parseDeliverShipment, parseFailShipment, parsePickupShipment } from './dto/driver-shipment-actions.dto';
import type { ShipmentResponseDto } from './dto/shipment-response.dto';
import { shipmentIdentifiers } from './shipment-identifiers';
import { ShipmentsRepository } from './shipments.repository';
import { ShipmentsReadRepository } from './shipments-read.repository';
import { parseShipmentId, parseShipmentListQuery, parseShipmentSearch } from './dto/shipment-list-query';
import { PricingService } from '../pricing/pricing.service';

export const SHIPMENT_IDEMPOTENCY_TTL = Symbol('SHIPMENT_IDEMPOTENCY_TTL');
export const shipmentIdempotencyTtlProvider = {
  provide: SHIPMENT_IDEMPOTENCY_TTL,
  useFactory: (): number => {
    const value = process.env.SHIPMENT_IDEMPOTENCY_TTL_SECONDS ?? '86400';
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > 31536000) {
      throw new Error('SHIPMENT_IDEMPOTENCY_TTL_SECONDS must be an integer between 1 and 31536000');
    }
    return Number(value);
  },
};

@Injectable()
export class ShipmentsService {
  constructor(
    @Inject(ShipmentsRepository) private readonly shipments: ShipmentsRepository,
    @Inject(SHIPMENT_IDEMPOTENCY_TTL) private readonly ttl: number,
    @Inject(ShipmentsReadRepository) private readonly reads: ShipmentsReadRepository,
    @Inject(AutoDispatchService) private readonly autoDispatch: AutoDispatchService,
    @Inject(PricingService) private readonly pricing: PricingService,
  ) {}

  list(actor: BusinessUser, query: Record<string, unknown>) {
    return this.reads.list(actor, parseShipmentListQuery(query, actor));
  }

  search(actor: BusinessUser, query: Record<string, unknown>, body: unknown) {
    if (actor.role !== UserRole.DRIVER) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
    return this.reads.list(actor, parseShipmentListQuery(query, actor, parseShipmentSearch(body)));
  }

  historySummary(actor: BusinessUser, query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Yêu cầu này không nhận tham số truy vấn');
    return this.reads.historySummary(actor.id);
  }

  detail(actor: BusinessUser, id: string, query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Yêu cầu này không nhận tham số truy vấn');
    return this.reads.detail(actor, parseShipmentId(id));
  }

  tracking(actor: BusinessUser, id: string, query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Yêu cầu này không nhận tham số truy vấn');
    return this.reads.tracking(actor, parseShipmentId(id));
  }

  pickup(actor: BusinessUser, id: string, body: unknown, query: Record<string, unknown>): Promise<ShipmentResponseDto> {
    if (actor.role !== UserRole.DRIVER) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
    if (Object.keys(query).length) invalidField('query', 'Yêu cầu này không nhận tham số truy vấn');
    const shipmentId = parseShipmentId(id);
    parsePickupShipment(body);
    return this.shipments.pickup(actor.id, shipmentId);
  }

  deliver(actor: BusinessUser, id: string, body: unknown, query: Record<string, unknown>): Promise<ShipmentResponseDto> {
    if (actor.role !== UserRole.DRIVER) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
    if (Object.keys(query).length) invalidField('query', 'Yêu cầu này không nhận tham số truy vấn');
    const shipmentId = parseShipmentId(id);
    const notes = parseDeliverShipment(body);
    return this.shipments.deliver(actor.id, shipmentId, notes);
  }

  fail(actor: BusinessUser, id: string, body: unknown, query: Record<string, unknown>): Promise<ShipmentResponseDto> {
    if (actor.role !== UserRole.DRIVER && actor.role !== UserRole.ADMIN) {
      throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
    }
    if (Object.keys(query).length) invalidField('query', 'Yêu cầu này không nhận tham số truy vấn');
    const shipmentId = parseShipmentId(id);
    const reason = parseFailShipment(body);
    return this.shipments.fail(actor, shipmentId, reason);
  }

  async createQuoted(actor: BusinessUser, quoteId: string, key: string): Promise<ShipmentResponseDto> {
    const quote = await this.pricing.snapshot(actor, quoteId);
    const { packageDimensionsCm: _dimensions, ...payload } = quote.payload;
    return this.create(actor, payload, key, quoteId);
  }

  async create(actor: BusinessUser, payload: CreateShipmentDto, key: string, quoteId?: string): Promise<ShipmentResponseDto> {
    if (actor.role !== UserRole.CUSTOMER) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
    if (!/^usr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(actor.id)) {
      throw new ApiProblem(409, 'USER_NOT_PROVISIONED', 'Business user ID does not match the contract');
    }
    const hash = createHash('sha256').update(JSON.stringify(quoteId ? { quoteId } : payload)).digest('hex');
    const created = await this.shipments.create(actor.id, key, hash, this.ttl, (now) => {
      // Replay is decided under the DB key lock before this dynamic validation runs.
      if (payload.expectedDeliveryAt !== null && Date.parse(payload.expectedDeliveryAt) <= now.getTime()) {
        invalidField('expectedDeliveryAt', 'Must be after the shipment creation time');
      }
      return { ...payload, ...shipmentIdentifiers(now), customerId: actor.id, driverId: null, status: 'CREATED',
        isLate: payload.expectedDeliveryAt === null ? null : false,
        failureReason: null, failedByRole: null, failedByUserId: null, proofOfDeliveryNotes: null,
        createdAt: now.toISOString(), updatedAt: now.toISOString() };
    }, quoteId ? (client, shipment, now) => this.pricing.consume(client, quoteId, actor.id, shipment.id, now) : undefined);
    // Create's idempotent response remains the original CREATED snapshot; dispatch runs only after commit.
    await this.autoDispatch.afterCreate();
    return created;
  }
}
