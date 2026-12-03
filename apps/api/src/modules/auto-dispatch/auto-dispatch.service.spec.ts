import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutoDispatchService } from './auto-dispatch.service';
import type { AutoDispatchRepository } from './auto-dispatch.repository';

afterEach(() => vi.useRealTimers());
function setup(enabled: boolean) {
  const run = vi.fn<() => Promise<unknown>>().mockResolvedValue({ status: 'COMPLETED', assigned: [], offered: [], waiting: 0 });
  const repository = { run, setPolicy: vi.fn(), policy: vi.fn().mockResolvedValue({ enabled: false }) };
  const service = new AutoDispatchService(repository as unknown as AutoDispatchRepository, enabled);
  return { service, repository, run };
}
describe('Automatic dispatch runtime', () => {
  it('does not scan, create a timer, enable or manually run while runtime is off', async () => {
    vi.useFakeTimers(); const { service, run } = setup(false);
    service.onApplicationBootstrap(); await service.afterCreate(); await vi.advanceTimersByTimeAsync(30000);
    expect(run).not.toHaveBeenCalled(); expect(() => service.run()).toThrow();
    await expect(service.setPolicy('admin', true)).rejects.toThrow(); service.onModuleDestroy();
  });
  it('scans every ten seconds after completion and stops on module shutdown', async () => {
    vi.useFakeTimers(); const { service, run } = setup(true);
    service.onApplicationBootstrap(); await vi.advanceTimersByTimeAsync(1000); expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10000); expect(run).toHaveBeenCalledTimes(2);
    service.onModuleDestroy(); await vi.advanceTimersByTimeAsync(30000); expect(run).toHaveBeenCalledTimes(2);
  });
  it('does not start another periodic scan while the previous one is running', async () => {
    vi.useFakeTimers(); const { service, run } = setup(true);
    let resolve!: () => void; run.mockImplementation(() => new Promise<void>(done => { resolve = done; }));
    service.onApplicationBootstrap(); await vi.advanceTimersByTimeAsync(30000); expect(run).toHaveBeenCalledTimes(1);
    service.onModuleDestroy(); resolve(); await vi.advanceTimersByTimeAsync(20000); expect(run).toHaveBeenCalledTimes(1);
  });
  it('never turns a successful order creation into failure if dispatch fails', async () => {
    const { service, run } = setup(true); run.mockRejectedValue(new Error('Dependency unavailable'));
    await expect(service.afterCreate()).resolves.toBeUndefined(); service.onModuleDestroy();
  });
  it('starts a scan on enable without a separate run action and does not scan on disable', async () => {
    const { service, run } = setup(true);
    await service.setPolicy('admin', true); expect(run).toHaveBeenCalledTimes(1);
    await service.setPolicy('admin', false); expect(run).toHaveBeenCalledTimes(1);
    service.onModuleDestroy();
  });
});
