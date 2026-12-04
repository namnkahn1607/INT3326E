import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    clearMocks: true,
    // Each worker can host a PostgreSQL WASM instance; unbounded parallelism exhausts local RAM.
    maxWorkers: 1,
    minWorkers: 1,
    pool: 'forks',
    poolOptions: { forks: { execArgv: ['--wasm-num-compilation-tasks=1'] } },

    // Legacy feature fixtures opt out; dispatch/session suites explicitly enable their providers.
    env: { DRIVER_SINGLE_SESSION_ENABLED: 'false', AUTO_DISPATCH_ENABLED: 'false', SHIPMENT_PRICING_ENABLED: 'false' },
  },
});
