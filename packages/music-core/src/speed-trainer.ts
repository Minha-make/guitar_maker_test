export interface SpeedTrainerOptions {
  startPct: number;
  targetPct: number;
  stepPct: number;
  passThresholdPct: number;
}

export interface SpeedTrainerStepResult {
  previousSpeedPct: number;
  nextSpeedPct: number;
  advanced: boolean;
  reachedTarget: boolean;
  completedLoops: number;
  passedLoops: number;
}

export const MIN_SPEED_PCT = 50;
export const MAX_SPEED_PCT = 125;

function clampSpeedPct(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(MIN_SPEED_PCT, Math.min(MAX_SPEED_PCT, Math.round(value)));
}

/**
 * Pure finite-state machine controlling automatic tempo progression inside an A-B loop.
 */
export class SpeedTrainerFsm {
  private startPct: number;
  private targetPct: number;
  private stepPct: number;
  private passThresholdPct: number;
  private currentSpeedPct: number;
  private completedLoops = 0;
  private passedLoops = 0;

  public constructor(options: SpeedTrainerOptions) {
    this.startPct = clampSpeedPct(options.startPct);
    this.targetPct = Math.max(this.startPct, clampSpeedPct(options.targetPct));
    this.stepPct = Math.max(1, Math.min(25, Math.round(options.stepPct)));
    this.passThresholdPct = Math.max(0, Math.min(100, options.passThresholdPct));
    this.currentSpeedPct = this.startPct;
  }

  public getCurrentSpeedPct(): number {
    return this.currentSpeedPct;
  }

  public getCompletedLoops(): number {
    return this.completedLoops;
  }

  public getPassedLoops(): number {
    return this.passedLoops;
  }

  public isAtTarget(): boolean {
    return this.currentSpeedPct >= this.targetPct;
  }

  public recordLoopResult(accuracyPct: number): SpeedTrainerStepResult {
    const previousSpeedPct = this.currentSpeedPct;
    this.completedLoops += 1;

    let advanced = false;
    if (accuracyPct >= this.passThresholdPct) {
      this.passedLoops += 1;
      if (this.currentSpeedPct < this.targetPct) {
        this.currentSpeedPct = Math.min(this.targetPct, this.currentSpeedPct + this.stepPct);
        advanced = this.currentSpeedPct > previousSpeedPct;
      }
    }

    return {
      previousSpeedPct,
      nextSpeedPct: this.currentSpeedPct,
      advanced,
      reachedTarget: this.isAtTarget(),
      completedLoops: this.completedLoops,
      passedLoops: this.passedLoops,
    };
  }

  public reset(nextOptions?: Partial<SpeedTrainerOptions>): void {
    if (nextOptions) {
      this.startPct = clampSpeedPct(nextOptions.startPct ?? this.startPct);
      this.targetPct = Math.max(
        this.startPct,
        clampSpeedPct(nextOptions.targetPct ?? this.targetPct),
      );
      if (nextOptions.stepPct !== undefined) {
        this.stepPct = Math.max(1, Math.min(25, Math.round(nextOptions.stepPct)));
      }
      if (nextOptions.passThresholdPct !== undefined) {
        this.passThresholdPct = Math.max(0, Math.min(100, nextOptions.passThresholdPct));
      }
    }
    this.currentSpeedPct = this.startPct;
    this.completedLoops = 0;
    this.passedLoops = 0;
  }
}
