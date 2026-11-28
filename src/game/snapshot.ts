// CompiledLevel + catalogue → the plain BoardSnapshot that render/ draws from.
import { isOverhang, type Catalogue, type CompiledLevel, type PropPlacement } from '../engine';
import type { BoardSnapshot, PropSnapshot } from './types';

/** Rotate a prop clockwise around the cell centre, the same way the engine rotates voxels. */
export function rotateProp(p: PropPlacement, rot: number): PropSnapshot {
  let { dx, dy } = p;
  for (let r = 0; r < rot; r += 90) {
    const t = dx;
    dx = 2 - dy;
    dy = t;
  }
  return { model: p.model, dx, dy, rot: (p.rot ?? 0) + rot, scale: p.scale ?? 1 };
}

export function boardSnapshot(cl: CompiledLevel, catalogue: Catalogue): BoardSnapshot {
  const types = new Map(catalogue.map((t) => [t.id, t]));
  return {
    levelId: cl.id,
    gate: { side: cl.gate.side, index: cl.gate.index },
    gateCell: cl.gateCell,
    gateDir: cl.gateDir,
    pieces: cl.pieces.map((p) => ({
      index: p.index,
      typeId: p.typeId,
      kind: p.kind,
      rot: p.rot,
      cell: cl.start.indexOf(p.index),
      voxels: p.voxels.map((v) => ({ ...v, overhang: isOverhang(v.dx, v.dy) })),
      props: (types.get(p.typeId)?.props ?? []).map((pr) => rotateProp(pr, p.rot)),
    })),
  };
}
