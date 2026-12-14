// Instancing for props that repeat and stand still (streetlights, bins, benches, rooftop clutter,
// crates…): every copy of the same mesh part (same geometry and material) is drawn by one
// THREE.InstancedMesh, so 48 streetlights of 5 parts cost 5 draw calls instead of 240.
//
// The props stay in the scene graph as usual, so placing, parenting (rooftop props ride on their
// tower), raycasts and removing them work as before; their meshes are only hidden. Just before
// each render the instancer copies each hidden part's world matrix into its InstancedMesh, so a
// prop that moves, or a tower that sinks with its roof props, still looks right.
//
//   const inst = createInstancer(stage.scene);
//   inst.add(obj);     // after the prop is in the scene (its static, non-skinned mesh parts)
//   inst.remove(obj);  // before or after it leaves the scene
//   inst.dispose();
//
// Skinned (animated) meshes, multi-material meshes and parts marked userData.screen (billboard
// screens, one material each) or userData.own are left as they are.

import * as THREE from 'three';

export function createInstancer(scene) {
  const root = new THREE.Group();
  root.name = 'instancedProps';
  scene.add(root);
  const pools = new Map(); // `${geometry.uuid}|${material.uuid}` → { geometry, material, mesh, parts: Set<Mesh> }

  const usable = (o) => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !Array.isArray(o.material)
    && !o.userData.screen && !o.userData.own && !o.userData.instancedBy;

  function add(obj) {
    obj?.traverse((o) => {
      if (!usable(o)) return;
      const key = `${o.geometry.uuid}|${o.material.uuid}`;
      let pool = pools.get(key);
      if (!pool) pools.set(key, pool = { geometry: o.geometry, material: o.material, mesh: null, parts: new Set() });
      pool.parts.add(o);
      o.userData.instancedBy = pool;
      o.visible = false;
    });
  }

  function remove(obj) {
    obj?.traverse((o) => {
      const pool = o.userData.instancedBy;
      if (!pool) return;
      pool.parts.delete(o);
      delete o.userData.instancedBy;
      o.visible = true;
    });
  }

  // Shown when every ancestor is visible and the chain reaches the scene (still placed).
  function shown(o) {
    for (let p = o.parent; p; p = p.parent) {
      if (!p.visible) return false;
      if (p === scene) return true;
    }
    return false;
  }

  function update() {
    for (const pool of pools.values()) {
      const need = pool.parts.size;
      if (!pool.mesh || pool.mesh.instanceMatrix.count < need) {
        if (pool.mesh) { root.remove(pool.mesh); pool.mesh.dispose(); }
        if (!need) { pool.mesh = null; continue; }
        pool.mesh = new THREE.InstancedMesh(pool.geometry, pool.material, Math.max(8, need * 2));
        pool.mesh.frustumCulled = false; // copies all over the board: one bounding sphere won't do
        pool.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        root.add(pool.mesh);
      }
      const mesh = pool.mesh;
      let n = 0;
      for (const o of pool.parts) if (shown(o)) mesh.setMatrixAt(n++, o.matrixWorld);
      if (n !== mesh.count || n) mesh.instanceMatrix.needsUpdate = true;
      mesh.count = n;
    }
  }

  hook(scene).add(update);

  return {
    add,
    remove,
    // For tests and the FPS read-outs: how many parts each draw call stands for.
    stats: () => [...pools.values()].map((p) => ({ parts: p.parts.size, drawn: p.mesh?.count ?? 0 })),
    dispose() {
      hook(scene).delete(update);
      for (const pool of pools.values()) {
        for (const o of pool.parts) { delete o.userData.instancedBy; o.visible = true; }
        pool.mesh?.dispose();
      }
      pools.clear();
      root.removeFromParent();
    },
  };
}

// Scene.onBeforeRender runs after the world matrices are updated and before anything is culled
// or uploaded, so the copies are in place for that very frame. One hook per scene, shared.
function hook(scene) {
  if (!scene.userData.beforeRender) {
    const fns = new Set();
    const previous = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) {
      previous?.apply(this, args);
      for (const fn of fns) fn();
    };
    scene.userData.beforeRender = fns;
  }
  return scene.userData.beforeRender;
}
