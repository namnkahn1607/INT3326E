import { AuthenticatedUser } from './authenticated-user.interface';

export const TOKEN_VERIFIER = Symbol('TOKEN_VERIFIER');

export interface TokenVerifier {
  verify(token: string, customerRegistration?: boolean): Promise<AuthenticatedUser>;
}
