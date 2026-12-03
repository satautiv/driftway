// M3 placeholder props (#31): height-correct boxes built from the collision voxels, so what
// you see is exactly what collides. Low (layer 1) = squat full-spot blocks up to 0.45, high
// (layer 2) = tall green blocks floating in the 1.1–2.2 band. The sloop gets a hull, a mast,
// a white boom at 1.3–1.6 and a sail that spans the boom. Real art comes in M4 (#39).
import * as THREE from 'three';
import type { PieceSnapshot } from '../game/types';
import { BOOM_BAND, LAYER_BAND, localToTile, PLATE, PLATE_THICK } from './coords';
import { markShared } from './resources';
import { COLORS, mat, voxelColor } from './materials';

const LOW_TOP = 0.45;
const VOX = 0.84;

const boxCache = new Map<string, THREE.BoxGeometry>();
function box(w: number, h: number, d: number): THREE.BoxGeometry {
  const k = `${String(w)}|${String(h)}|${String(d)}`;
  let g = boxCache.get(k);
  if (!g) {
    g = markShared(new THREE.BoxGeometry(w, h, d));
    boxCache.set(k, g);
  }
  return g;
}

function shadowed<T extends THREE.Mesh>(m: T): T {
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** The tile plate: water-coloured top, sand-coloured sides, top face at y = 0. */
function plate(): THREE.Mesh {
  const side = mat(COLORS.plateEdge);
  const top = mat(COLORS.plate);
  const m = new THREE.Mesh(box(PLATE, PLATE_THICK, PLATE), [side, side, top, side, side, side]);
  m.position.y = -PLATE_THICK / 2;
  m.receiveShadow = true;
  m.name = 'plate';
  return m;
}

function obstacle(p: PieceSnapshot, g: THREE.Group): void {
  const high = new Set(
    p.voxels.filter((v) => v.layer === 2).map((v) => `${String(v.dx)},${String(v.dy)}`),
  );
  for (const v of p.voxels) {
    if (v.layer === 0) continue;
    const { x, z } = localToTile(v.dx, v.dy);
    if (v.layer === 1) {
      const tree = high.has(`${String(v.dx)},${String(v.dy)}`);
      const color = tree ? COLORS.trunk : voxelColor(p.typeId, 1);
      const m = shadowed(new THREE.Mesh(box(VOX, LOW_TOP, VOX), mat(color)));
      m.position.set(x, LOW_TOP / 2, z);
      g.add(m);
      if (tree) {
        // A thin trunk joins the base to the canopy; the spot is blocked on both layers anyway.
        const t = shadowed(
          new THREE.Mesh(box(0.18, LAYER_BAND[2][0] - LOW_TOP + 0.1, 0.18), mat(COLORS.trunk)),
        );
        t.position.set(x, (LOW_TOP + LAYER_BAND[2][0]) / 2, z);
        g.add(t);
      }
    } else {
      const [lo, hi] = LAYER_BAND[2];
      const m = shadowed(new THREE.Mesh(box(VOX, hi - lo, VOX), mat(voxelColor(p.typeId, 2))));
      m.position.set(x, (lo + hi) / 2, z);
      g.add(m);
    }
  }
  for (const pr of p.props) {
    if (pr.model !== 'lily') continue;
    const { x, z } = localToTile(pr.dx, pr.dy);
    const lily = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32 * pr.scale, 0.32 * pr.scale, 0.04, 10),
      mat(COLORS.lily),
    );
    lily.position.set(x, 0.03, z);
    lily.receiveShadow = true;
    g.add(lily);
  }
}

/** The sloop at rotation 0 (bow north, boom across), rotated as a whole by the caller. */
function sloop(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sloop';
  // Hull: a pointed outline extruded upward, spots dy 0…2 along local −z…+z.
  const s = new THREE.Shape();
  s.moveTo(0, -1.45);
  s.quadraticCurveTo(0.42, -0.9, 0.4, -0.1);
  s.lineTo(0.36, 1.35);
  s.lineTo(-0.36, 1.35);
  s.lineTo(-0.4, -0.1);
  s.quadraticCurveTo(-0.42, -0.9, 0, -1.45);
  const hullGeo = new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, 0.45, 0);
  const hull = shadowed(new THREE.Mesh(hullGeo, mat(COLORS.hull)));
  g.add(hull);
  const stripe = shadowed(new THREE.Mesh(box(0.84, 0.08, 2.5), mat(COLORS.accent)));
  stripe.position.set(0, 0.4, 0.05);
  g.add(stripe);
  // Mast through the centre spot, up to the top of the high band.
  const mast = shadowed(new THREE.Mesh(box(0.16, 2.3 - 0.4, 0.16), mat(COLORS.boom)));
  mast.position.set(0, (2.3 + 0.4) / 2, 0);
  g.add(mast);
  // Boom: 5 spots wide (dx −1…3), at 1.3–1.6.
  const [b0, b1] = BOOM_BAND;
  const boom = shadowed(new THREE.Mesh(box(4.9, b1 - b0, 0.34), mat(COLORS.boom)));
  boom.position.set(0, (b0 + b1) / 2, 0);
  g.add(boom);
  // Sail: a triangle from the mast top down to both boom ends, so the whole high band of
  // the boat reads as one white shape.
  const sailGeo = new THREE.BufferGeometry();
  sailGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-2.4, b1, 0, 2.4, b1, 0, 0, 2.2, 0], 3),
  );
  sailGeo.computeVertexNormals();
  const sailMat = new THREE.MeshStandardMaterial({
    color: COLORS.sail,
    side: THREE.DoubleSide,
    flatShading: true,
    roughness: 0.9,
  });
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.castShadow = true;
  g.add(sail);
  return g;
}

/** A tile: plate + placeholder props, positioned by the caller at its cell centre. */
export function buildTile(p: PieceSnapshot): THREE.Group {
  const g = new THREE.Group();
  g.name = `piece-${String(p.index)}`;
  g.userData.piece = p.index;
  g.add(plate());
  if (p.kind === 'boat') {
    const s = sloop();
    // Clockwise from above: +X (east) toward +Z (south) is a negative turn about +Y.
    s.rotation.y = -THREE.MathUtils.degToRad(p.rot);
    g.add(s);
  } else {
    obstacle(p, g);
  }
  return g;
}
