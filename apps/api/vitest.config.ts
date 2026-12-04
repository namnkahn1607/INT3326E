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
  },
});
