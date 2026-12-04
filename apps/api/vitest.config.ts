import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    clearMocks: true,
    // Legacy feature fixtures opt out; dispatch/session suites explicitly enable their providers.
    env: { DRIVER_SINGLE_SESSION_ENABLED: 'false', AUTO_DISPATCH_ENABLED: 'false', SHIPMENT_PRICING_ENABLED: 'false' },
  },
});
