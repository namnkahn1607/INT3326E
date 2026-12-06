import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { upstreamJson } from '../common/upstream-json';
import { UserRole } from '../modules/auth/enums/user-role.enum';
import type { AuthenticatedUser } from '../modules/auth/interfaces/authenticated-user.interface';
import type { TokenVerifier } from '../modules/auth/interfaces/token-verifier.interface';

// Fixed trusted destination: a local setting must never redirect bearer tokens elsewhere.
const AUTH_ENDPOINT = 'https://backend-service-wcvss3dnxa-as.a.run.app/v1/auth/me';

export class LocalGeocodingTokenVerifier implements TokenVerifier {
  constructor(private readonly request: typeof fetch = fetch) {}

  async verify(token: string): Promise<AuthenticatedUser> {
    try {
      const response = await this.request(AUTH_ENDPOINT, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel();
        throw new UnauthorizedException();
      }
      const value = await upstreamJson(response, 8_192);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid identity');
      const { uid, email, role } = value as Record<string, unknown>;
      if (typeof uid !== 'string' || !uid.trim() || uid.length > 128
        || !Object.values(UserRole).includes(role as UserRole)
        || (email !== undefined && (typeof email !== 'string' || email.length > 320))) {
        throw new Error('Invalid identity');
      }
      return { uid, role: role as UserRole, ...(typeof email === 'string' ? { email } : {}) };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException('Authentication service temporarily unavailable');
    }
  }
}
