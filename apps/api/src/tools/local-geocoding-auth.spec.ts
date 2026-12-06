import 'reflect-metadata';
import { ServiceUnavailableException, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../config/app.config';
import { TOKEN_VERIFIER } from '../modules/auth/interfaces/token-verifier.interface';
import { GeocodingService } from '../modules/geocoding/geocoding.service';
import { LocalGeocodingTokenVerifier } from './local-geocoding-auth';
import { LocalGeocodingModule } from './serve-geocoding';

describe('Local geocoding Cloud authentication', () => {
  const request = vi.fn<typeof fetch>();
  const verifier = new LocalGeocodingTokenVerifier(request);
  beforeEach(() => { request.mockReset(); });

  it.each(['CUSTOMER', 'ADMIN', 'DRIVER'])('accepts verified %s from the fixed trusted API', async role => {
    request.mockResolvedValue(Response.json({ uid: 'verified-uid', email: 'test@example.com', role }));
    expect(await verifier.verify('test-token')).toEqual({ uid: 'verified-uid', email: 'test@example.com', role });
    expect(request).toHaveBeenCalledWith('https://backend-service-wcvss3dnxa-as.a.run.app/v1/auth/me', {
      headers: { Authorization: 'Bearer test-token' }, redirect: 'error', signal: expect.any(AbortSignal),
    });
  });
  it.each([401, 403])('rejects denied or revoked identity (%s)', async status => {
    request.mockResolvedValue(new Response(null, { status }));
    await expect(verifier.verify('test-token')).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it.each([
    null, [], {}, { uid: '', role: 'CUSTOMER' }, { uid: 'uid', role: 'OWNER' },
    { uid: 'uid', role: 'ADMIN', email: {} },
  ])('fails closed for malformed identity %j', async body => {
    request.mockResolvedValue(Response.json(body));
    await expect(verifier.verify('test-token')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('fails closed for unavailable, redirected, timed out or oversized upstream responses', async () => {
    for (const response of [new Response(null, { status: 503 }), new Response(null, { status: 302 }),
      new Response('x'.repeat(8_193)), new Response('not-json')]) {
      request.mockResolvedValueOnce(response);
      await expect(verifier.verify('test-token')).rejects.toBeInstanceOf(ServiceUnavailableException);
    }
    request.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'));
    await expect(verifier.verify('test-token')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('Local geocoding HTTP guards (mock Cloud auth and VietMap)', () => {
  let app: INestApplication;
  let base: string;
  const auth = vi.fn<typeof fetch>();
  const reverse = vi.fn().mockResolvedValue(null);
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [LocalGeocodingModule] })
      .overrideProvider(TOKEN_VERIFIER).useValue(new LocalGeocodingTokenVerifier(auth))
      .overrideProvider(GeocodingService).useValue({ reverse }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });
  beforeEach(() => { auth.mockReset(); reverse.mockClear(); });
  afterAll(async () => { await app?.close(); });
  const post = (token?: string) => fetch(`${base}/v1/geocoding/reverse`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ lat: 21.036, lng: 105.782 }),
  });
  it('never invokes geocoding without a verified session', async () => {
    expect((await post()).status).toBe(401);
    expect(auth).not.toHaveBeenCalled();
    auth.mockResolvedValue(new Response(null, { status: 401 }));
    expect((await post('invalid')).status).toBe(401);
    expect(reverse).not.toHaveBeenCalled();
  });
  it('returns 503 without invoking geocoding when Cloud authentication is unavailable', async () => {
    auth.mockResolvedValue(new Response(null, { status: 503 }));
    expect((await post('test-token')).status).toBe(503);
    expect(reverse).not.toHaveBeenCalled();
  });
  it('passes only the verified actor to geocoding and exposes no business endpoints', async () => {
    auth.mockResolvedValue(Response.json({ uid: 'verified-uid', role: 'CUSTOMER' }));
    const response = await post('test-token');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: null });
    expect(reverse).toHaveBeenCalledWith('verified-uid', { lat: 21.036, lng: 105.782 });
    expect((await fetch(`${base}/v1/shipments`, { headers: { Authorization: 'Bearer test-token' } })).status).toBe(404);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });
});
