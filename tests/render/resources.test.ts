// #86: the view frees its own geometries and materials, never the shared caches.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { COLORS, mat } from '../../src/render/materials';
import {
  disposeTree,
  fadeable,
  isShared,
  materialsOf,
  markShared,
} from '../../src/render/resources';

/** Count `dispose` calls per object. */
function track<T extends THREE.EventDispatcher<{ dispose: object }>>(
  x: T,
  counts: Map<T, number>,
): T {
  counts.set(x, 0);
  x.addEventListener('dispose', () => counts.set(x, (counts.get(x) ?? 0) + 1));
  return x;
}

describe('GPU resources (#86)', () => {
  it('cached colour materials are flagged shared', () => {
    expect(isShared(mat(COLORS.hull))).toBe(true);
  });

  it('disposeTree frees one-off geometries and materials once and keeps shared ones', () => {
    const counts = new Map<THREE.EventDispatcher<{ dispose: object }>, number>();
    const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
    const sharedMat = new THREE.MeshBasicMaterial();
    const ownGeo = new THREE.BufferGeometry();
    const ownMat = new THREE.MeshBasicMaterial();
    markShared(sharedGeo);
    markShared(sharedMat);
    for (const x of [sharedGeo, sharedMat, ownGeo, ownMat]) track(x, counts);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(sharedGeo, sharedMat));
    g.add(new THREE.Mesh(ownGeo, ownMat));
    g.add(new THREE.Mesh(sharedGeo, [sharedMat, ownMat])); // ownMat appears twice
    disposeTree(g);
    expect(counts.get(ownGeo)).toBe(1);
    expect(counts.get(ownMat)).toBe(1);
    expect(counts.get(sharedGeo)).toBe(0);
    expect(counts.get(sharedMat)).toBe(0);
  });

  it('fadeable clones are owned by the subtree, and replaced one-off originals are freed', () => {
    const counts = new Map<THREE.EventDispatcher<{ dispose: object }>, number>();
    const sharedMat = new THREE.MeshStandardMaterial();
    const sail = new THREE.MeshStandardMaterial();
    markShared(sharedMat);
    track(sharedMat, counts);
    track(sail, counts);
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BufferGeometry(), sharedMat);
    const sailMesh = new THREE.Mesh(new THREE.BufferGeometry(), sail);
    g.add(hull, sailMesh);
    fadeable(g);
    const clones = [...materialsOf(hull), ...materialsOf(sailMesh)];
    expect(clones).toHaveLength(2);
    for (const c of clones) {
      expect(c).not.toBe(sharedMat);
      expect(c.transparent).toBe(true);
      expect(isShared(c)).toBe(false);
      track(c, counts);
    }
    expect(counts.get(sail)).toBe(1); // the one-off original is freed
    expect(counts.get(sharedMat)).toBe(0);
    expect(sharedMat.transparent).toBe(false); // the shared one is untouched
    disposeTree(g);
    for (const c of clones) expect(counts.get(c)).toBe(1);
    expect(counts.get(sharedMat)).toBe(0);
  });
});
