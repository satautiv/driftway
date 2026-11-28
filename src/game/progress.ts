// Session-only progress (the real save arrives in #49). Keeps the best result per level
// across attempts (#1 item 9).
export interface LevelProgress {
  best: number;
  stars: 0 | 1 | 2 | 3;
  hinted: boolean;
}

export class Progress {
  private readonly levels = new Map<string, LevelProgress>();

  get(levelId: string): LevelProgress | undefined {
    return this.levels.get(levelId);
  }

  /** Record a solve; returns true if `moves` beat the previous best. */
  record(levelId: string, moves: number, stars: 1 | 2 | 3, hinted: boolean): boolean {
    const old = this.levels.get(levelId);
    const newBest = !old || moves < old.best;
    this.levels.set(levelId, {
      best: old ? Math.min(old.best, moves) : moves,
      stars: old ? (Math.max(old.stars, stars) as 1 | 2 | 3) : stars,
      hinted: old ? old.hinted && hinted : hinted,
    });
    return newBest;
  }
}
