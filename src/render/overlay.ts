// Voxel overlays (#32): the `?debug` wireframe of every collision voxel (layer 1 brown,
// layer 2 green, overhangs orange) and the x-ray, which outlines the layer-2 voxels through
// everything. One InstancedMesh per overlay; instance matrices follow the tiles every frame.
import * as THREE from 'three';
import type { PieceSnapshot } from '../game/types';
import { LAYER_BAND, localToTile } from './coords';

interface Entry {
  piece: number;
  local: THREE.Vector3;
  size: THREE.Vector3;
  color: THREE.Color;
}

let borderTex: THREE.Texture | null = null;
/** An alpha map: opaque border, faint fill. Works for any colour. */
function borderTexture(): THREE.Texture {
  if (borderTex) return borderTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgb(60,60,60)';
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgb(255,255,255)';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 56, 56);
  }
  borderTex = new THREE.CanvasTexture(c);
  return borderTex;
}

const DEBUG_COLORS = { 1: 0xa0662a, 2: 0x3cd35a, overhang: 0xff9a1f } as const;
const XRAY_COLOR = 0x9ff3ff;

export class VoxelOverlay {
  readonly mesh: THREE.InstancedMesh;
  private entries: Entry[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly t = new THREE.Matrix4();

  constructor(
    private readonly mode: 'debug' | 'xray',
    private readonly tiles: () => ReadonlyMap<number, THREE.Object3D>,
    capacity = 128,
  ) {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      alphaMap: borderTexture(),
      transparent: true,
      depthWrite: false,
      depthTest: mode === 'debug',
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, capacity);
    this.mesh.name = `overlay-${mode}`;
    this.mesh.renderOrder = mode === 'xray' ? 10 : 5;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  set visible(v: boolean) {
    this.mesh.visible = v;
  }
  get visible(): boolean {
    return this.mesh.visible;
  }

  load(pieces: readonly PieceSnapshot[]): void {
    this.entries = [];
    for (const p of pieces) {
      for (const v of p.voxels) {
        if (v.layer === 0) continue;
        if (this.mode === 'xray' && v.layer !== 2) continue;
        const [lo, hi] = LAYER_BAND[v.layer];
        const { x, z } = localToTile(v.dx, v.dy);
        const color =
          this.mode === 'xray'
            ? XRAY_COLOR
            : v.overhang
              ? DEBUG_COLORS.overhang
              : DEBUG_COLORS[v.layer];
        this.entries.push({
          piece: p.index,
          local: new THREE.Vector3(x, (lo + hi) / 2, z),
          size: new THREE.Vector3(0.96, hi - lo, 0.96),
          color: new THREE.Color(color),
        });
      }
    }
    this.mesh.count = Math.min(this.entries.length, this.mesh.instanceMatrix.count);
    this.entries.forEach((e, i) => {
      if (i < this.mesh.count) this.mesh.setColorAt(i, e.color);
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.update();
  }

  /** Follow the tiles: call before rendering a frame in which tiles moved. */
  update(): void {
    if (!this.mesh.visible) return;
    const tiles = this.tiles();
    for (let i = 0; i < this.mesh.count; i++) {
      const e = this.entries[i];
      const tile = e ? tiles.get(e.piece) : undefined;
      if (!e || !tile) continue;
      tile.updateMatrixWorld();
      this.t.makeTranslation(e.local.x, e.local.y, e.local.z);
      this.m
        .makeScale(e.size.x, e.size.y, e.size.z)
        .premultiply(this.t)
        .premultiply(tile.matrixWorld);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
