import { afterEach, expect, it, vi } from 'vitest';
import { autoDispatchRuntimeProvider } from '../modules/auto-dispatch/auto-dispatch.service';
import { driverSessionEnabledProvider } from '../modules/driver-sessions/driver-sessions.service';

afterEach(() => vi.unstubAllEnvs());
it.each([
  ['DRIVER_SINGLE_SESSION_ENABLED', driverSessionEnabledProvider.useFactory],
  ['AUTO_DISPATCH_ENABLED', autoDispatchRuntimeProvider.useFactory],
] as const)('%s defaults to enabled and permits only explicit boolean overrides', (key, factory) => {
  vi.stubEnv(key, undefined);
  expect(factory()).toBe(true);
  vi.stubEnv(key, 'false');
  expect(factory()).toBe(false);
  vi.stubEnv(key, 'true');
  expect(factory()).toBe(true);
  vi.stubEnv(key, 'tru');
  expect(factory).toThrow(key + ' must be true or false');
});
