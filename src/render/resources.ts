// GPU resource ownership for the view (#86). Geometries and materials cached for reuse
// (placeholders.ts boxes, materials.ts colours) are flagged `userData.shared` and live for
// the whole session; everything else belongs to the subtree it's in and is freed with it.
import * as THREE from 'three';

/** Flag a cached geometry or material so `disposeTree` never frees it. */
export function markShared<T extends THREE.BufferGeometry | THREE.Material>(x: T): T {
  x.userData.shared = true;
  return x;
}

export function isShared(x: THREE.BufferGeometry | THREE.Material): boolean {
  return x.userData.shared === true;
}

export function materialsOf(m: THREE.Object3D): THREE.Material[] {
  if (!(m instanceof THREE.Mesh)) return [];
  const mat: unknown = m.material;
  if (Array.isArray(mat))
    return mat.filter((x): x is THREE.Material => x instanceof THREE.Material);
  const out: THREE.Material[] = [];
  if (mat instanceof THREE.Material) out.push(mat as THREE.Material);
  return out;
}

/** Free every non-shared geometry and material in a subtree (each once). */
export function disposeTree(o: THREE.Object3D): void {
  const seen = new Set<THREE.BufferGeometry | THREE.Material>();
  const free = (x: THREE.BufferGeometry | THREE.Material): void => {
    if (isShared(x) || seen.has(x)) return;
    seen.add(x);
    x.dispose();
  };
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    if (c.geometry instanceof THREE.BufferGeometry) free(c.geometry);
    for (const m of materialsOf(c)) free(m);
  });
}

/**
 * Give a subtree its own transparent materials, so it can fade without touching shared ones.
 * The clones belong to the subtree; replaced one-off originals are freed here.
 */
export function fadeable(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      const originals = materialsOf(c);
      const cloned = originals.map((x) => {
        const y = x.clone();
        // clone() copies userData, and a clone of a shared material is not shared.
        delete y.userData.shared;
        y.transparent = true;
        return y;
      });
      c.material = cloned.length === 1 ? cloned[0] : cloned;
      for (const x of originals) if (!isShared(x)) x.dispose();
    }
  });
}

export function setOpacity(o: THREE.Object3D, a: number): void {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      for (const x of materialsOf(c)) x.opacity = a;
    }
  });
}
