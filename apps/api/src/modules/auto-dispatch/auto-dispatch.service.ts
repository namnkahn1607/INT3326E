import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { AutoDispatchRepository } from './auto-dispatch.repository';

export const AUTO_DISPATCH_RUNTIME = Symbol('AUTO_DISPATCH_RUNTIME');
export const autoDispatchRuntimeProvider = { provide: AUTO_DISPATCH_RUNTIME, useFactory: () => {
  const value = process.env.AUTO_DISPATCH_ENABLED ?? 'false';
  if (!['true', 'false'].includes(value)) throw new Error('AUTO_DISPATCH_ENABLED must be true or false');
  return value === 'true';
} };

@Injectable()
export class AutoDispatchService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private readonly logger = new Logger(AutoDispatchService.name);
  constructor(@Inject(AutoDispatchRepository) private readonly repository: AutoDispatchRepository,
    @Inject(AUTO_DISPATCH_RUNTIME) readonly runtimeEnabled: boolean) {}
  async policy() { return { ...await this.repository.policy(), runtimeEnabled: this.runtimeEnabled }; }
  async setPolicy(actorId: string, enabled: boolean) {
    if (enabled && !this.runtimeEnabled) throw new ServiceUnavailableException('Automatic dispatch runtime is not enabled');
    await this.repository.setPolicy(actorId, enabled);
    if (enabled) await this.afterCreate();
    return this.policy();
  }
  run() {
    if (!this.runtimeEnabled) throw new ServiceUnavailableException('Automatic dispatch runtime is not enabled');
    return this.repository.run();
  }
  async afterCreate(): Promise<void> {
    if (!this.runtimeEnabled) return;
    try { await this.repository.run(); }
    catch { this.logger.warn('Automatic dispatch scan deferred; inspect the persisted order state before retrying'); }
  }
  onApplicationBootstrap() {
    if (!this.runtimeEnabled) return;
    const tick = async () => {
      await this.afterCreate();
      if (!this.stopped) { this.timer = setTimeout(() => { void tick(); }, 10000); this.timer.unref(); }
    };
    this.timer = setTimeout(() => { void tick(); }, 1000); this.timer.unref();
  }
  onModuleDestroy() { this.stopped = true; clearTimeout(this.timer); }
}
