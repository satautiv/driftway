// The three.js BoardView (#31, #34): builds a level from a BoardSnapshot, keeps a
// piece → Object3D map and plays the gameplay animations from SPEC → Animation and feedback.
import * as THREE from 'three';
import type { BoardSnapshot, BoardView, BumpInfo, Dir, HintSnapshot } from '../game/types';
import { ease } from './anim';
import { arrowGeometry, buildLakeBed } from './board';
import { CameraRig } from './camera';
import { cellToWorld, DIR_WORLD, LAYER_BAND, localToTile, spotToWorld } from './coords';
import { COLORS } from './materials';
import { VoxelOverlay } from './overlay';
import { buildTile } from './placeholders';
import { Stage } from './scene';

export interface ViewOptions {
  debug?: boolean;
  reducedMotion?: boolean;
  /** Multiplies every animation duration (test mode). */
  timeScale?: number;
}

/** SPEC → Animation and feedback. */
export const TIMING = {
  slide: 140,
  bumpOut: 90,
  bumpBack: 130,
  flash: 650,
  exit: 900,
  fade: 60,
} as const;

export class ThreeBoardView implements BoardView {
  readonly stage: Stage;
  readonly rig = new CameraRig();
  private root = new THREE.Group();
  private readonly tiles = new Map<number, THREE.Group>();
  private readonly cellOf = new Map<number, number>();
  private board: BoardSnapshot | null = null;
  private readonly xray: VoxelOverlay;
  private readonly debug: VoxelOverlay | null;
  private readonly fx = new THREE.Group();
  private hint: { mesh: THREE.Object3D; tile: THREE.Object3D; since: number } | null = null;
  private fpsEl: HTMLElement | null = null;
  private hintBase = { x: 0, z: 0 };
  private hintDir = { x: 0, z: 0 };
  reducedMotion: boolean;

  constructor(container: HTMLElement, opts: ViewOptions = {}) {
    this.stage = new Stage(container, { timeScale: opts.timeScale ?? 1 });
    this.stage.camera = this.rig.camera;
    this.stage.onResize = (w, h) => {
      this.rig.resize(w, h);
    };
    this.stage.resize();
    this.reducedMotion = opts.reducedMotion ?? false;
    this.stage.scene.add(this.root, this.fx);

    const tiles = () => this.tiles;
    this.xray = new VoxelOverlay('xray', tiles);
    this.xray.visible = false;
    this.stage.scene.add(this.xray.mesh);
    this.debug = opts.debug ? new VoxelOverlay('debug', tiles) : null;
    if (this.debug) {
      this.stage.scene.add(this.debug.mesh);
      const grid = new THREE.GridHelper(9, 9, 0xffffff, 0xffffff);
      (grid.material as THREE.Material).opacity = 0.25;
      (grid.material as THREE.Material).transparent = true;
      grid.position.y = 0.02;
      this.stage.scene.add(grid);
      this.fpsEl = document.createElement('div');
      this.fpsEl.className = 'debug-readout';
      this.fpsEl.dataset.testid = 'debug-readout';
      container.appendChild(this.fpsEl);
    }
    this.stage.tickers.add((now) => this.tick(now));
  }

  /** Space taken by the HUD bars, so the board is fitted between them. */
  setInsets(top: number, bottom: number): void {
    this.rig.setInsets({ top, bottom });
    this.stage.requestRender();
  }

  // ── BoardView ────────────────────────────────────────────────────────────

  load(board: BoardSnapshot): void {
    this.stage.tweens.finishAll();
    this.board = board;
    this.stage.scene.remove(this.root);
    disposeTree(this.root);
    this.root = new THREE.Group();
    this.root.name = 'board';
    this.stage.scene.add(this.root);
    this.tiles.clear();
    this.cellOf.clear();
    this.clearFx();
    this.showHint(null);
    this.root.add(buildLakeBed(board));
    for (const p of board.pieces) {
      const g = buildTile(p);
      const w = cellToWorld(p.cell);
      g.position.set(w.x, 0, w.z);
      this.root.add(g);
      this.tiles.set(p.index, g);
      this.cellOf.set(p.index, p.cell);
    }
    this.xray.load(board.pieces);
    this.debug?.load(board.pieces);
    this.stage.requestRender();
  }

  async playSlide(piece: number, from: number, to: number): Promise<void> {
    const tile = this.tiles.get(piece);
    this.cellOf.set(piece, to);
    if (!tile) return;
    const a = cellToWorld(from);
    const b = cellToWorld(to);
    this.stage.requestRender();
    if (this.reducedMotion) {
      // Reduced motion (#45 completes it): no travel, just a short pause.
      tile.position.set(b.x, 0, b.z);
      await this.stage.tweens.wait(TIMING.fade);
      return;
    }
    await this.stage.tweens.add(
      TIMING.slide,
      (v) => {
        tile.position.set(a.x + (b.x - a.x) * v, 0, a.z + (b.z - a.z) * v);
      },
      ease.outCubic,
    );
  }

  async playBump(piece: number, from: number, dir: Dir, bump: BumpInfo): Promise<void> {
    const tile = this.tiles.get(piece);
    if (!tile) return;
    this.flash(piece, bump);
    const a = cellToWorld(from);
    const d = DIR_WORLD[dir];
    const reach = this.reducedMotion ? 0 : Math.max(0.15, bump.k - 0.3);
    const set = (s: number) => {
      tile.position.set(a.x + d.x * s, 0, a.z + d.z * s);
    };
    this.stage.requestRender();
    await this.stage.tweens.add(
      TIMING.bumpOut,
      (v) => {
        set(reach * v);
      },
      ease.outCubic,
    );
    await this.stage.tweens.add(
      TIMING.bumpBack,
      (v) => {
        set(reach * (1 - v));
      },
      ease.outBack,
    );
    set(0);
  }

  async playExit(piece: number, dir: Dir): Promise<void> {
    const tile = this.tiles.get(piece);
    if (!tile) return;
    const start = tile.position.clone();
    const d = DIR_WORLD[dir];
    // The tile plate stays behind as open water; only the boat sails out.
    const boat = tile.getObjectByName('sloop');
    const plate = tile.getObjectByName('plate');
    if (boat && plate) {
      tile.remove(boat);
      const w = new THREE.Group();
      w.position.copy(start);
      w.add(boat);
      this.fx.add(w);
      fadeable(boat);
      const travel = 6;
      await this.stage.tweens.add(
        TIMING.exit,
        (v) => {
          w.position.set(start.x + d.x * travel * v, 0, start.z + d.z * travel * v);
          setOpacity(boat, v < 0.6 ? 1 : 1 - (v - 0.6) / 0.4);
        },
        ease.inOutSine,
      );
      return;
    }
    await this.stage.tweens.wait(TIMING.exit);
  }

  showHint(hint: HintSnapshot | null): void {
    if (this.hint) {
      this.hint.tile.scale.set(1, 1, 1);
      this.fx.remove(this.hint.mesh);
      this.hint = null;
    }
    if (!hint || !this.board) {
      this.stage.requestRender();
      return;
    }
    const piece = [...this.cellOf].find(([, c]) => c === hint.cell)?.[0];
    const tile = piece === undefined ? undefined : this.tiles.get(piece);
    if (!tile) return;
    const d = DIR_WORLD[hint.dir];
    const arrow = new THREE.Mesh(
      arrowGeometry(1.7, 1.9),
      new THREE.MeshBasicMaterial({
        color: COLORS.hint,
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
      }),
    );
    arrow.renderOrder = 20;
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = Math.atan2(-d.z, d.x) - Math.PI / 2;
    const w = cellToWorld(hint.cell);
    // Flat on the hinted tile, drawn over everything, so perspective can't move it onto
    // a neighbour.
    arrow.position.set(w.x + d.x * 0.35, 0.12, w.z + d.z * 0.35);
    arrow.name = 'hint-arrow';
    this.fx.add(arrow);
    this.hint = { mesh: arrow, tile, since: -1 };
    this.hintBase = { x: w.x, z: w.z };
    this.hintDir = d;
    this.stage.requestRender();
  }

  setXray(on: boolean): void {
    this.xray.visible = on;
    this.xray.update();
    this.stage.requestRender();
  }

  // ── Picking support (#33) ───────────────────────────────────────────────

  /** The cell under a canvas point (CSS px), through the props first, then the board plane. */
  pickCell(px: number, py: number): number {
    const canvas = this.stage.renderer.domElement;
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((px - r.left) / r.width) * 2 - 1,
      -((py - r.top) / r.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.rig.camera);
    const hits = ray.intersectObjects([...this.tiles.values()], true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.piece === undefined) o = o.parent;
      const piece = o?.userData.piece as number | undefined;
      if (piece !== undefined) return this.cellOf.get(piece) ?? -1;
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, p)) return -1;
    const col = Math.floor((p.x + 4.5) / 3);
    const row = Math.floor((p.z + 4.5) / 3);
    return col < 0 || col > 2 || row < 0 || row > 2 ? -1 : row * 3 + col;
  }

  /** Where each board direction points on screen at a cell (CSS px vectors). */
  screenDirs(cell: number): Record<Dir, { x: number; y: number }> {
    const c = cellToWorld(cell);
    const at = (x: number, z: number) => {
      const v = new THREE.Vector3(x, 0, z).project(this.rig.camera);
      return { x: v.x, y: -v.y };
    };
    const o = at(c.x, c.z);
    const out = {} as Record<Dir, { x: number; y: number }>;
    for (const d of ['N', 'E', 'S', 'W'] as const) {
      const p = at(c.x + DIR_WORLD[d].x, c.z + DIR_WORLD[d].z);
      out[d] = {
        x: (p.x - o.x) * this.stage.container.clientWidth,
        y: (p.y - o.y) * this.stage.container.clientHeight,
      };
    }
    return out;
  }

  /** CSS-pixel centre of a cell on screen (tests and the tutorial hand later). */
  cellScreen(cell: number): { x: number; y: number } {
    const c = cellToWorld(cell);
    const v = new THREE.Vector3(c.x, 0.3, c.z).project(this.rig.camera);
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /**
   * A screen point (CSS px) that picks `cell`: the cell centre if nothing covers it, otherwise
   * the first visible spot of that tile. For tests and the tutorial hand (#46).
   */
  visiblePoint(cell: number): { x: number; y: number } {
    const c = cellToWorld(cell);
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    const offsets = [0, -0.6, 0.6, -1.2, 1.2];
    for (const dz of offsets) {
      for (const dx of offsets) {
        const v = new THREE.Vector3(c.x + dx, 0.05, c.z + dz).project(this.rig.camera);
        const p = { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
        if (this.pickCell(p.x, p.y) === cell) return p;
      }
    }
    return this.cellScreen(cell);
  }

  // ── Internals ────────────────────────────────────────────────────────────

  /** Red boxes on the exact colliding voxels: the mover's (moving with it) and the other piece's. */
  private flash(piece: number, bump: BumpInfo): void {
    const [lo, hi] = LAYER_BAND[bump.spot.layer];
    const make = () => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1.02, hi - lo + 0.06, 1.02),
        new THREE.MeshBasicMaterial({
          color: COLORS.flash,
          transparent: true,
          opacity: 0.85,
          depthTest: false,
        }),
      );
      m.renderOrder = 15;
      m.name = 'flash';
      return m;
    };
    const mine = make();
    const ml = localToTile(bump.moverVoxel.dx, bump.moverVoxel.dy);
    mine.position.set(ml.x, (lo + hi) / 2, ml.z);
    this.tiles.get(piece)?.add(mine);
    const theirs = make();
    const sw = spotToWorld(bump.spot.x, bump.spot.y);
    theirs.position.set(sw.x, (lo + hi) / 2, sw.z);
    // Attach to the other tile so it stays put on that tile.
    const other = this.tiles.get(bump.otherPiece);
    if (other) other.attach(theirs);
    else this.fx.add(theirs);
    void this.stage.tweens
      .add(TIMING.flash, (v) => {
        const o = v < 0.5 ? 0.85 : 0.85 * (1 - (v - 0.5) / 0.5);
        mine.material.opacity = o;
        theirs.material.opacity = o;
      })
      .then(() => {
        for (const m of [mine, theirs]) {
          m.removeFromParent();
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
        this.stage.requestRender();
      });
  }

  private clearFx(): void {
    for (const c of [...this.fx.children]) {
      this.fx.remove(c);
      disposeTree(c);
    }
    this.hint = null;
  }

  private tick(now: number): boolean {
    this.xray.update();
    this.debug?.update();
    if (this.fpsEl) {
      this.fpsEl.textContent = `${this.stage.fps.toFixed(0)} fps · ${String(this.stage.renderer.info.render.calls)} draws`;
    }
    if (this.hint) {
      if (this.hint.since < 0) this.hint.since = now;
      const t = (now - this.hint.since) / 1000;
      const s = 1 + 0.04 * Math.sin(t * Math.PI * 3);
      this.hint.tile.scale.set(s, 1, s);
      const m = 0.3 + 0.12 * Math.sin(t * Math.PI * 3);
      this.hint.mesh.position.x = this.hintBase.x + this.hintDir.x * m;
      this.hint.mesh.position.z = this.hintBase.z + this.hintDir.z * m;
      return !this.reducedMotion;
    }
    return !!this.fpsEl;
  }
}

function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh && c.geometry instanceof THREE.BufferGeometry) {
      // Shared box geometries are cached in placeholders.ts; only dispose one-offs.
      if (!c.geometry.userData.shared) c.geometry.dispose();
    }
  });
}

/** Give a subtree its own transparent materials, so it can fade without touching shared ones. */
function fadeable(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      const cloned = materialsOf(c).map((x) => {
        const y = x.clone();
        y.transparent = true;
        return y;
      });
      c.material = cloned.length === 1 ? cloned[0] : cloned;
    }
  });
}

function setOpacity(o: THREE.Object3D, a: number): void {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      for (const x of materialsOf(c)) x.opacity = a;
    }
  });
}

function materialsOf(m: THREE.Object3D): THREE.Material[] {
  if (!(m instanceof THREE.Mesh)) return [];
  const mat: unknown = m.material;
  if (Array.isArray(mat))
    return mat.filter((x): x is THREE.Material => x instanceof THREE.Material);
  const out: THREE.Material[] = [];
  if (mat instanceof THREE.Material) out.push(mat as THREE.Material);
  return out;
}
