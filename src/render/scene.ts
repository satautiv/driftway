// Renderer, lights and an on-demand render loop (PLAN §3.4). The loop runs only while
// something animates or the camera moves, to save battery.
import * as THREE from 'three';
import { Tweens } from './anim';

export interface SceneOptions {
  /** Multiplies every animation duration (test mode). */
  timeScale?: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly tweens: Tweens;
  /** Called before each frame with the time in ms. Return true to keep the loop running. */
  readonly tickers = new Set<(now: number) => boolean>();
  /** Called after a resize with the new CSS size. */
  onResize: ((w: number, h: number) => void) | null = null;
  camera: THREE.Camera = new THREE.PerspectiveCamera();

  private raf = 0;
  private frames = 0;
  private fpsStart = 0;
  fps = 0;

  constructor(
    readonly container: HTMLElement,
    opts: SceneOptions = {},
  ) {
    this.tweens = new Tweens(opts.timeScale ?? 1);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.dataset.testid = 'board-canvas';
    container.appendChild(canvas);

    this.scene.background = new THREE.Color(0x16383b);
    const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x2a3a2a, 1.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.8);
    // From the camera side (south-west), so shadows fall away from the viewer, up the screen.
    sun.position.set(-7, 10, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = -11;
    sc.right = 11;
    sc.top = 11;
    sc.bottom = -11;
    sc.near = 1;
    sc.far = 40;
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 3;
    this.scene.add(sun);

    new ResizeObserver(() => {
      this.resize();
    }).observe(container);
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${String(w)}px`;
    this.renderer.domElement.style.height = `${String(h)}px`;
    this.onResize?.(w, h);
    this.requestRender();
  }

  requestRender(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    this.raf = 0;
    this.tweens.step(now);
    let keep = this.tweens.active;
    for (const t of this.tickers) keep = t(now) || keep;
    this.renderer.render(this.scene, this.camera);
    this.countFps(now);
    if (keep) this.raf = requestAnimationFrame(this.frame);
  };

  private countFps(now: number): void {
    this.frames++;
    if (now - this.fpsStart >= 1000) {
      this.fps = (this.frames * 1000) / (now - this.fpsStart);
      this.frames = 0;
      this.fpsStart = now;
    }
  }
}
