/**
 * Single Master Audio Clock wrapping a single shared Web AudioContext.
 * Reads sampleRate dynamically (never hardcodes 44100 Hz).
 */
export class MasterAudioClock {
  private context: AudioContext | null = null;

  public getAudioContext(): AudioContext {
    if (!this.context) {
      const AudioCtx = globalThis.AudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API AudioContext is unavailable in this environment');
      }
      this.context = new AudioCtx({ latencyHint: 'interactive' });
    }
    return this.context;
  }

  public getCurrentTimeSec(): number {
    return this.context ? this.context.currentTime : 0;
  }

  public getSampleRate(): number {
    return this.getAudioContext().sampleRate;
  }

  public isRunning(): boolean {
    return this.context?.state === 'running';
  }

  public async resume(): Promise<AudioContext> {
    const ctx = this.getAudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx;
  }

  public async dispose(): Promise<void> {
    if (this.context && this.context.state !== 'closed') {
      await this.context.close();
    }
    this.context = null;
  }
}
