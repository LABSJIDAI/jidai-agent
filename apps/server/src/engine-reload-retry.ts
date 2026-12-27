import { rolloverOutcomeApplied, type RolloverOutcome } from "./engine-pool.js";

type ReloadOutcome = RolloverOutcome | { action: "deferred" };

type EngineReloadRetryOptions = {
  reloadEngine: () => Promise<ReloadOutcome>;
  engineBusy: () => Promise<boolean>;
  logger: { warn(message: string, attributes?: Record<string, unknown>): void };
};

function retryDelayMs(): number {
  const configured = Number(process.env.JIDAI_ENGINE_RELOAD_RETRY_MS ?? "");
  return Number.isFinite(configured) && configured > 0 ? configured : 15_000;
}

/** Reloads the engine later, once no task runs in it. Asks again until a reload has gone through. */
export class EngineReloadRetry {
  private readonly delayMs = retryDelayMs();
  private pending = false;
  private revision = 0;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: EngineReloadRetryOptions) {}

  mark(): void {
    this.revision += 1;
    this.pending = true;
    this.schedule();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    if (this.stopped || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.attempt();
    }, this.delayMs);
    this.timer.unref();
  }

  private async attempt(): Promise<void> {
    if (!this.pending) return;
    if (await this.options.engineBusy().catch(() => false)) return this.schedule();
    if (this.stopped) return;
    const revision = this.revision;
    try {
      const outcome = await this.options.reloadEngine();
      if (revision === this.revision && outcome.action !== "deferred" && rolloverOutcomeApplied(outcome)) this.pending = false;
    } catch (error) {
      this.options.logger.warn("The engine could not be reloaded; trying again later", {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    if (this.pending) this.schedule();
  }
}
