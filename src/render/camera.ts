// Camera rig (SPEC → Scene and camera): about 55° down, yawed about 20°, fitted so the board
// fills about 90% of the width in portrait (the height in landscape), with room for the HUD.
// A 2-finger or right-button drag orbits ±45° around the vertical axis and springs back.
import * as THREE from 'three';

export const TILT_DEG = 55;
export const YAW_DEG = 20;
export const ORBIT_MAX_DEG = 45;

export interface Insets {
  /** CSS pixels covered by the top and bottom bars. */
  top: number;
  bottom: number;
}

/** Points the fit must keep on screen: the board, its rim and the tallest props. */
const FIT_POINTS: THREE.Vector3[] = [];
for (const x of [-5, 5])
  for (const z of [-5, 5]) for (const y of [-0.3, 2.3]) FIT_POINTS.push(new THREE.Vector3(x, y, z));

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private yawOffset = 0;
  private distance = 20;
  private width = 1;
  private height = 1;
  private insets: Insets = { top: 0, bottom: 0 };

  resize(w: number, h: number, insets: Insets = this.insets): void {
    this.width = w;
    this.height = h;
    this.insets = insets;
    this.camera.aspect = w / h;
    this.fit();
  }

  setInsets(insets: Insets): void {
    this.resize(this.width, this.height, insets);
  }

  /** Orbit offset in degrees, clamped to ±45°. */
  get orbit(): number {
    return this.yawOffset;
  }
  set orbit(deg: number) {
    this.yawOffset = Math.max(-ORBIT_MAX_DEG, Math.min(ORBIT_MAX_DEG, deg));
    this.place();
  }

  private place(): void {
    const tilt = THREE.MathUtils.degToRad(TILT_DEG);
    const yaw = THREE.MathUtils.degToRad(YAW_DEG + this.yawOffset);
    const d = this.distance;
    this.camera.position.set(
      d * Math.cos(tilt) * Math.sin(yaw),
      d * Math.sin(tilt),
      d * Math.cos(tilt) * Math.cos(yaw),
    );
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }

  /** NDC bounds of the fit points at the current distance (no view offset). */
  private bounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const v = new THREE.Vector3();
    for (const p of FIT_POINTS) {
      v.copy(p).project(this.camera);
      b.minX = Math.min(b.minX, v.x);
      b.maxX = Math.max(b.maxX, v.x);
      b.minY = Math.min(b.minY, v.y);
      b.maxY = Math.max(b.maxY, v.y);
    }
    return b;
  }

  /** Choose the distance so the board fits, then shift the view so it sits between the bars. */
  private fit(): void {
    const { width: w, height: h } = this;
    const availH = Math.max(1, h - this.insets.top - this.insets.bottom);
    const fracW = w <= availH ? 0.92 : 0.86;
    const fracH = 0.96;
    // NDC size the board may take: 2 = the full axis.
    const maxW = 2 * fracW;
    const maxH = (2 * availH * fracH) / h;
    let lo = 2;
    let hi = 200;
    for (let i = 0; i < 40; i++) {
      this.distance = (lo + hi) / 2;
      this.place();
      const b = this.bounds();
      if (b.maxX - b.minX > maxW || b.maxY - b.minY > maxH) lo = this.distance;
      else hi = this.distance;
    }
    this.distance = hi;
    this.place();
    // Centre the board's projected box inside the free area between the bars. The box is
    // measured at yaw offset 0, so the orbit doesn't make the board jump around.
    const saved = this.yawOffset;
    this.yawOffset = 0;
    this.place();
    const b = this.bounds();
    this.yawOffset = saved;
    this.place();
    const centreNdcY = (b.maxY + b.minY) / 2;
    const centreNdcX = (b.maxX + b.minX) / 2;
    // Desired centre in pixels from the top: the middle of the free band.
    const wantY = this.insets.top + availH / 2;
    const haveY = ((1 - centreNdcY) / 2) * h;
    const haveX = ((1 + centreNdcX) / 2) * w;
    this.camera.setViewOffset(w, h, haveX - w / 2, haveY - wantY, w, h);
    this.camera.updateProjectionMatrix();
  }
}
