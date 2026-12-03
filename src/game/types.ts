// Snapshot and intent types shared with render/ and ui/ (PLAN §3.1, §3.3).
// This is the only file in src/game that render/ and ui/ may import. It declares its own
// plain types instead of re-exporting engine ones, so render/ui never depend on the engine.

export type Dir = 'N' | 'E' | 'S' | 'W';
export type Side = Dir;
export type Layer = 0 | 1 | 2;

/** A collision voxel relative to its cell's top-left spot, already rotated. */
export interface VoxelSnapshot {
  dx: number;
  dy: number;
  layer: Layer;
  /** Reaches 1 spot past the cell edge. */
  overhang: boolean;
}

/** A visual object relative to its cell's top-left spot, already rotated. */
export interface PropSnapshot {
  model: string;
  dx: number;
  dy: number;
  /** Degrees, the level rotation included. */
  rot: number;
  scale: number;
}

export interface PieceSnapshot {
  index: number;
  typeId: string;
  kind: 'boat' | 'obstacle';
  /** Clockwise degrees. */
  rot: number;
  /** Cell at load time. Slides move it; the view tracks it from there. */
  cell: number;
  voxels: VoxelSnapshot[];
  props: PropSnapshot[];
}

/** Everything the view needs to build a level. Cells: `row·3 + col`, row 0 = north. */
export interface BoardSnapshot {
  levelId: string;
  pieces: PieceSnapshot[];
  gate: { side: Side; index: 0 | 1 | 2 };
  /** Edge cell next to the gate, and the direction of the exit slide. */
  gateCell: number;
  gateDir: Dir;
}

export type GameStatus = 'loading' | 'playing' | 'animating' | 'exiting' | 'complete';

export interface GameSnapshot {
  levelId: string;
  packId: string;
  /** 1-based position in the pack. */
  levelNumber: number;
  /** Loop-free path length from the start (#1 items 7, 18). */
  moves: number;
  optimal: number;
  /** Best moves for this level this session, or null. */
  best: number | null;
  bestStars: 0 | 1 | 2 | 3;
  hinted: boolean;
  /** Hints left; `null` = unlimited (the economy arrives in #51). */
  hints: number | null;
  canUndo: boolean;
  status: GameStatus;
  xray: boolean;
}

export interface LevelResult {
  levelId: string;
  moves: number;
  optimal: number;
  stars: 1 | 2 | 3;
  hinted: boolean;
  /** Best result for the level after this one was recorded. */
  best: number;
  newBest: boolean;
}

/** Absolute spot on the board (x, y from −1 to 9, the margin included). */
export interface SpotSnapshot {
  x: number;
  y: number;
  layer: Layer;
}

/** What a blocked move hit, for the bump animation and its red flash. */
export interface BumpInfo {
  /** Offset in spots at which the first hit happened (1–3). */
  k: number;
  /** The occupied spot the moving piece ran into. */
  spot: SpotSnapshot;
  /** The moving piece's voxel that hit it, relative to its own cell. */
  moverVoxel: { dx: number; dy: number; layer: Layer };
  /** The piece that holds `spot`. */
  otherPiece: number;
}

export interface HintSnapshot {
  /** Cell of the piece to move, and the direction. For the exit, the boat's cell and the gate direction. */
  cell: number;
  dir: Dir;
  exit: boolean;
}

/** The 3D board, implemented by render/. Every animation resolves when it ends. */
export interface BoardView {
  load(board: BoardSnapshot): void;
  playSlide(piece: number, from: number, to: number, dir: Dir): Promise<void>;
  playBump(piece: number, from: number, dir: Dir, bump: BumpInfo): Promise<void>;
  playExit(piece: number, dir: Dir): Promise<void>;
  showHint(hint: HintSnapshot | null): void;
  setXray(on: boolean): void;
}

/** What render/ and ui/ may ask the game to do. */
export interface Intents {
  /** Push the piece in `cell` toward `dir` (a swipe). */
  tryMove(cell: number, dir: Dir): void;
  /** A tap on a cell. */
  tapCell(cell: number): void;
  /** Slide the tile on the far side of the empty cell toward `dir` (arrow keys). */
  pushToward(dir: Dir): void;
  exit(): void;
  undo(): void;
  restart(): void;
  hint(): void;
  toggleXray(): void;
}

/** One level on the level-select screen. */
export interface LevelSummary {
  id: string;
  /** 1-based position in the pack. */
  number: number;
  optimal: number;
  best: number | null;
  stars: 0 | 1 | 2 | 3;
}

export interface PackSummary {
  id: string;
  name: string;
  levels: LevelSummary[];
}

/** Everything the UI may ask of the app: the in-level intents plus navigation. */
export interface AppIntents extends Intents {
  packs(): PackSummary[];
  /** Load a level and show it on the board. */
  play(levelId: string): void;
  /** The level after `levelId` in pack order, or null after the last one. */
  nextLevel(levelId: string): string | null;
}

/** Read-only hooks for the Playwright smoke test (`?test` only). */
export interface TestHooks {
  snapshot(): GameSnapshot;
  board(): number[];
  /** A visible screen point (CSS px) on a cell's tile, for taps. */
  cellScreen(cell: number): { x: number; y: number };
  /** The boat's cell, the exit direction, and a board direction's unit vector on screen. */
  boatCell(): number;
  gateDir(): Dir;
  screenDir(cell: number, dir: Dir): { x: number; y: number };
  /** Optimal solution from the start, as moves. */
  solution(levelId: string): ({ kind: 'slide'; cell: number; dir: Dir } | { kind: 'exit' })[];
  /** Live GPU geometries and textures (three.js `renderer.info.memory`), for leak checks. */
  gpuMemory(): { geometries: number; textures: number };
}
