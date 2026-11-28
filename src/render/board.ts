// The lake bed and the gate (SPEC → Art direction, M3 placeholder version): a dark bed
// under the tiles, a rim around the board with an opening at the gate, and a channel of
// open water leading out through it.
import * as THREE from 'three';
import type { BoardSnapshot } from '../game/types';
import { DIR_WORLD, gateToWorld, PLATE_THICK } from './coords';
import { COLORS, mat } from './materials';

export function buildLakeBed(board: BoardSnapshot): THREE.Group {
  const g = new THREE.Group();
  g.name = 'lake-bed';
  const bed = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.3, 9.6), mat(COLORS.bed));
  bed.position.y = -PLATE_THICK - 0.15;
  bed.receiveShadow = true;
  g.add(bed);

  // The rim: 4 sides, each split into 3 segments; the gate's segment is left out.
  const rimH = 0.35;
  const rimW = 0.45;
  const sides = ['N', 'E', 'S', 'W'] as const;
  for (const side of sides) {
    for (let i = 0; i < 3; i++) {
      if (side === board.gate.side && i === board.gate.index) continue;
      const c = gateToWorld(side, i);
      const horizontal = side === 'N' || side === 'S';
      const len = 3 + (i === 0 || i === 2 ? rimW : 0);
      const shift = i === 0 ? -rimW / 2 : i === 2 ? rimW / 2 : 0;
      const geo = horizontal
        ? new THREE.BoxGeometry(len, rimH, rimW)
        : new THREE.BoxGeometry(rimW, rimH, len);
      const m = new THREE.Mesh(geo, mat(COLORS.rim));
      const out = DIR_WORLD[side];
      m.position.set(
        c.x + out.x * (rimW / 2 + 0.05) + (horizontal ? shift : 0),
        -PLATE_THICK + rimH / 2 - 0.1,
        c.z + out.z * (rimW / 2 + 0.05) + (horizontal ? 0 : shift),
      );
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
  }

  // The river mouth: open water leading away from the gate, with low banks on both sides.
  const gate = gateToWorld(board.gate.side, board.gate.index);
  const out = DIR_WORLD[board.gate.side];
  const len = 6;
  const horizontal = board.gate.side === 'N' || board.gate.side === 'S';
  const water = new THREE.Mesh(
    horizontal ? new THREE.BoxGeometry(2.9, 0.1, len) : new THREE.BoxGeometry(len, 0.1, 2.9),
    mat(COLORS.river),
  );
  water.position.set(gate.x + (out.x * len) / 2, -0.12, gate.z + (out.z * len) / 2);
  water.receiveShadow = true;
  water.name = 'river';
  g.add(water);
  for (const s of [-1, 1]) {
    const bank = new THREE.Mesh(
      horizontal ? new THREE.BoxGeometry(0.45, 0.3, len) : new THREE.BoxGeometry(len, 0.3, 0.45),
      mat(COLORS.rim),
    );
    bank.position.set(
      gate.x + (out.x * len) / 2 + (horizontal ? s * 1.7 : 0),
      -0.2,
      gate.z + (out.z * len) / 2 + (horizontal ? 0 : s * 1.7),
    );
    bank.receiveShadow = true;
    g.add(bank);
  }
  // A flat arrow in the channel, pointing out through the gate.
  const arrow = new THREE.Mesh(arrowGeometry(), mat(COLORS.gateArrow));
  arrow.rotation.x = -Math.PI / 2;
  arrow.rotation.z = Math.atan2(-out.z, out.x) - Math.PI / 2;
  arrow.position.set(gate.x + out.x * 1.6, -0.05, gate.z + out.z * 1.6);
  arrow.name = 'gate-arrow';
  g.add(arrow);

  // The wider lake around everything.
  const lake = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat(COLORS.lake));
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = -0.55;
  lake.receiveShadow = true;
  g.add(lake);
  return g;
}

/** A flat arrow pointing along +Y in its own plane (rotated flat by the caller). */
export function arrowGeometry(w = 1.2, h = 1.1): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, h / 2);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 5, 0);
  s.lineTo(w / 5, -h / 2);
  s.lineTo(-w / 5, -h / 2);
  s.lineTo(-w / 5, 0);
  s.lineTo(-w / 2, 0);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}
