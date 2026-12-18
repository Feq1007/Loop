/**
 * AssetRegistry: Zero-Redundant-Generation Prototype Registry + Hardware Instancing + GLB Hot-Swap
 * Guarantees every repeated element shares canonical BufferGeometry with live triangle & reuse telemetry.
 */

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { countTriangles } from './procedural.js';

export class AssetRegistry {
  constructor() {
    this.prototypes = new Map(); // id -> { id, label, category, template, protoTris, instances, glbSlot, glbLoaded, spawns }
    this.instancedBatches = [];
    this._gltfLoader = null;
  }

  _getLoader() {
    if (!this._gltfLoader) {
      const draco = new DRACOLoader();
      draco.setDecoderPath('/assets/three-r187/jsm/libs/draco/gltf/');
      const loader = new GLTFLoader();
      loader.setDRACOLoader(draco);
      this._gltfLoader = loader;
    }
    return this._gltfLoader;
  }

  /**
   * Registers a reusable high-poly asset prototype ONCE.
   * buildFn() returns an Object3D (Group or Mesh) whose BufferGeometries are shared by all spawned instances.
   */
  register(id, { label, category = 'prop', glbSlot = null, buildFn }) {
    if (this.prototypes.has(id)) return this.prototypes.get(id);
    const template = buildFn();
    template.name = `proto:${id}`;
    template.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = obj.userData.noShadow ? false : true;
        obj.receiveShadow = true;
      }
    });
    const protoTris = countTriangles(template);
    const rec = {
      id,
      label,
      category,
      template,
      protoTris,
      instances: 0,
      glbSlot,
      glbLoaded: false,
      spawns: []
    };
    this.prototypes.set(id, rec);
    return rec;
  }

  /**
   * Spawns a shallow-cloned hierarchy referencing the EXACT SAME BufferGeometries (zero geometry rebuild).
   */
  spawn(id, { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1], parent = null, name = '', userData = null } = {}) {
    const rec = this.prototypes.get(id);
    if (!rec) throw new Error(`AssetRegistry: unknown prototype "${id}"`);

    const inst = rec.template.clone(true);
    inst.name = name || `${id}#${rec.instances + 1}`;
    inst.position.set(position[0], position[1], position[2]);
    inst.rotation.set(rotation[0], rotation[1], rotation[2]);
    if (typeof scale === 'number') inst.scale.setScalar(scale);
    else inst.scale.set(scale[0], scale[1], scale[2]);

    if (userData) {
      Object.assign(inst.userData, userData);
    }

    rec.instances += 1;
    rec.spawns.push(inst);
    if (parent) parent.add(inst);
    return inst;
  }

  /**
   * Registers a single-geometry InstancedMesh batch into the audit registry (e.g. roof tiles, spindles, gold bars, server blades).
   */
  registerInstancedBatch(id, { label, category = 'instanced', geometry, material, transforms, colors = null, parent = null, castShadow = true, receiveShadow = true }) {
    const count = transforms.length;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = `inst:${id}`;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scl = new THREE.Vector3();
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const t = transforms[i];
      pos.set(t.pos[0], t.pos[1], t.pos[2]);
      if (t.rot) euler.set(t.rot[0], t.rot[1], t.rot[2]);
      else euler.set(0, 0, 0);
      quat.setFromEuler(euler);
      if (typeof t.scl === 'number') scl.setScalar(t.scl);
      else if (t.scl) scl.set(t.scl[0], t.scl[1], t.scl[2]);
      else scl.set(1, 1, 1);
      m.compose(pos, quat, scl);
      mesh.setMatrixAt(i, m);
      if (colors && colors[i]) {
        col.set(colors[i]);
        mesh.setColorAt(i, col);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (parent) parent.add(mesh);

    const singleTris = countTriangles(geometry);
    const existing = this.prototypes.get(id);
    if (existing) {
      existing.instances += count;
      existing.spawns.push(mesh);
    } else {
      this.prototypes.set(id, {
        id,
        label,
        category,
        template: null,
        protoTris: singleTris,
        instances: count,
        glbSlot: null,
        glbLoaded: false,
        spawns: [mesh],
        isHardwareInstanced: true
      });
    }
    this.instancedBatches.push(mesh);
    return mesh;
  }

  /**
   * Optional hot-swap: if a matching external .glb exists in plugins/workbench-3d/assets/models/<glbSlot>.glb,
   * loads it via GLTFLoader + Draco, auto-normalizes bounding box to match the procedural prototype, and replaces in-place!
   */
  async tryHotSwapGLB(id, baseUrl = '/plugins/workbench-3d/assets/models') {
    const rec = this.prototypes.get(id);
    if (!rec || !rec.glbSlot || !rec.spawns.length) return false;
    const url = `${baseUrl}/${rec.glbSlot}.glb`;
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok) return false;
      const gltf = await this._getLoader().loadAsync(url);
      const imported = gltf.scene;
      const targetBox = new THREE.Box3().setFromObject(rec.template);
      const targetSize = new THREE.Vector3();
      targetBox.getSize(targetSize);
      const srcBox = new THREE.Box3().setFromObject(imported);
      const srcSize = new THREE.Vector3();
      const srcCenter = new THREE.Vector3();
      srcBox.getSize(srcSize);
      srcBox.getCenter(srcCenter);
      const fitScale = Math.min(
        targetSize.x / Math.max(srcSize.x, 1e-4),
        targetSize.y / Math.max(srcSize.y, 1e-4),
        targetSize.z / Math.max(srcSize.z, 1e-4)
      );
      imported.scale.setScalar(fitScale);
      imported.position.set(-srcCenter.x * fitScale, -srcBox.min.y * fitScale, -srcCenter.z * fitScale);
      imported.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      const wrapper = new THREE.Group();
      wrapper.add(imported);
      rec.template = wrapper;
      rec.protoTris = countTriangles(wrapper);
      rec.glbLoaded = true;

      for (const spawn of rec.spawns) {
        spawn.clear();
        spawn.add(wrapper.clone(true));
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Computes live geometry & reuse audit telemetry for the Topology Inspector HUD.
   */
  getAuditReport() {
    const items = [];
    let uniqueTris = 0;
    let renderedTris = 0;
    let totalInstances = 0;
    let heroCount = 0;
    let heroPass10k = 0;

    for (const rec of this.prototypes.values()) {
      const effectiveInstances = Math.max(rec.instances, 1);
      const rendered = rec.protoTris * effectiveInstances;
      uniqueTris += rec.protoTris;
      renderedTris += rendered;
      totalInstances += effectiveInstances;

      const isHero = rec.category !== 'instanced';
      if (isHero) {
        heroCount += 1;
        if (rec.protoTris >= 10000) heroPass10k += 1;
      }

      items.push({
        id: rec.id,
        label: rec.label,
        category: rec.category,
        protoTris: rec.protoTris,
        instances: effectiveInstances,
        renderedTris: rendered,
        savedTris: Math.max(0, rendered - rec.protoTris),
        glbSlot: rec.glbSlot,
        glbLoaded: rec.glbLoaded,
        isHardwareInstanced: Boolean(rec.isHardwareInstanced),
        meets10k: !isHero || rec.protoTris >= 10000
      });
    }

    items.sort((a, b) => b.renderedTris - a.renderedTris);
    const reuseRatio = renderedTris > 0 ? ((renderedTris - uniqueTris) / renderedTris) * 100 : 0;

    return {
      prototypeCount: this.prototypes.size,
      totalInstances,
      uniqueTris,
      renderedTris,
      reuseRatio,
      heroCount,
      heroPass10k,
      items
    };
  }
}
