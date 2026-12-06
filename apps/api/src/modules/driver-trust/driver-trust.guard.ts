import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiProblem } from '../../common/api-problem';
import { CUSTOMER_REGISTRATION } from '../auth/decorators/customer-registration.decorator';
import { PUBLIC_KEY } from '../auth/decorators/public.decorator';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { TOKEN_VERIFIER, type TokenVerifier } from '../auth/interfaces/token-verifier.interface';
import { driverTrustEnabled } from './driver-trust.rules';
import { DriverTrustStore } from './driver-trust.store';

@Injectable()
export class DriverTrustGuard implements CanActivate {
  constructor(@Inject(DriverTrustStore) private readonly store: DriverTrustStore,
    @Inject(TOKEN_VERIFIER) private readonly verifier: TokenVerifier, @Inject(Reflector) private readonly reflector: Reflector) {
    driverTrustEnabled();
  }
  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY,[context.getHandler(),context.getClass()])) return true;
    if (!driverTrustEnabled()) return true;
    const request=context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token=/^Bearer\s+(\S+)$/i.exec(request.headers.authorization?.trim()??'')?.[1];
    if (!request.user&&!token) return true;
    const identity=request.user??await this.verifier.verify(token!,!!this.reflector.get(CUSTOMER_REGISTRATION,context.getHandler()));
    if (identity.role!=='DRIVER') return true;
    const result=await this.store.query(`SELECT r.suspended FROM driver_restrictions r JOIN users u ON u.id=r."driverId" WHERE u."firebaseUid"=$1`,[identity.uid]);
    if (result.rows[0]?.suspended) throw new ApiProblem(423,'DRIVER_SUSPENDED','Tài khoản tài xế đang bị khóa. Vui lòng liên hệ quản trị viên');
    return true;
  }
}
