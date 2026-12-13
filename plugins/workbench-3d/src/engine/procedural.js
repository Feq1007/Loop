/**
 * High-Poly Procedural Parametric Modeling Toolkit
 * Real geometric richness: Loop Subdivision, Bicubic Catmull-Rom Lofting,
 * Beveled Extrusion, High-Res Smooth Lathe, Variable-Radius Sweeps, & Mechanical Details.
 */

import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Exact triangle count for a BufferGeometry or entire Object3D hierarchy.
 */
export function countTriangles(target) {
  if (!target) return 0;
  if (target.isBufferGeometry) {
    if (target.index) return Math.floor(target.index.count / 3);
    const pos = target.getAttribute('position');
    return pos ? Math.floor(pos.count / 3) : 0;
  }
  let total = 0;
  if (target.traverse) {
    target.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        const base = countTriangles(obj.geometry);
        total += obj.isInstancedMesh ? base * obj.count : base;
      }
    });
  }
  return total;
}

/**
 * Normalizes attributes (non-indexed, position + normal + uv) and safely merges geometries.
 */
export function normalizeAndMerge(geometries, disposeInputs = true) {
  const cleaned = [];
  for (const raw of geometries) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      const uvs = new Float32Array(count * 2);
      const pos = g.getAttribute('position');
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = pos.getX(i) * 0.5 + 0.5;
        uvs[i * 2 + 1] = pos.getY(i) * 0.5 + 0.5;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    // Strip extraneous attributes so mergeGeometries never fails on mismatch
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    cleaned.push(g);
    if (disposeInputs) raw.dispose();
  }
  if (!cleaned.length) return new THREE.BufferGeometry();
  const merged = mergeGeometries(cleaned, false);
  for (const c of cleaned) c.dispose();
  if (!merged) throw new Error('normalizeAndMerge failed: incompatible geometry attributes');
  return merged;
}

/**
 * Creates a rounded/beveled box with real edge curvature.
 */
export function createBeveledBox(w, h, d, radius = 0.02, segments = 4) {
  const maxR = Math.min(w, h, d) * 0.45;
  return new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, maxR));
}

/**
 * High-resolution beveled 2D Shape extrusion.
 */
export function createBeveledExtrude(shape, opts = {}) {
  const {
    depth = 0.08,
    bevelEnabled = true,
    bevelThickness = 0.012,
    bevelSize = 0.01,
    bevelSegments = 5,
    curveSegments = 24,
    steps = 1,
    centerZ = true
  } = opts;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
    steps
  });
  if (centerZ) geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth high-resolution lathe with optional spline resampling of profile points.
 */
export function createSmoothLathe(profile2D, radialSegments = 48, splinePoints = 0) {
  let pts = profile2D.map((p) => (p.isVector2 ? p : new THREE.Vector2(p[0], p[1])));
  if (splinePoints > 0 && pts.length >= 3) {
    const curve = new THREE.SplineCurve(pts);
    pts = curve.getPoints(splinePoints);
  }
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bicubic Catmull-Rom Loft Surface across an array of cross-section stations.
 * Each section is an array of [x, y, z] or THREE.Vector3 with the SAME number of ring points.
 * Smoothly interpolates BOTH along the section loop (U) and longitudinally between stations (V).
 */
export function createBicubicLoft(sections, opts = {}) {
  const {
    uSteps = 48,
    vSteps = 64,
    closedU = true,
    closedV = false,
    capStart = true,
    capEnd = true
  } = opts;

  // Step 1: resample every cross-section ring uniformly along U via CatmullRomCurve3
  const resampledRings = sections.map((ring) => {
    const pts = ring.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
    const curve = new THREE.CatmullRomCurve3(pts, closedU, 'centripetal', 0.5);
    const out = [];
    for (let i = 0; i <= uSteps; i++) {
      const t = closedU ? (i % uSteps) / uSteps : i / uSteps;
      out.push(curve.getPoint(t));
    }
    return out;
  });

  // Step 2: for each U index, build a longitudinal CatmullRomCurve3 across stations and sample V
  const grid = Array.from({ length: vSteps + 1 }, () => new Array(uSteps + 1));
  for (let ui = 0; ui <= uSteps; ui++) {
    const railPts = resampledRings.map((ring) => ring[ui]);
    const railCurve = new THREE.CatmullRomCurve3(railPts, closedV, 'centripetal', 0.5);
    for (let vi = 0; vi <= vSteps; vi++) {
      const t = vi / vSteps;
      grid[vi][ui] = railCurve.getPoint(t);
    }
  }

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let vi = 0; vi <= vSteps; vi++) {
    for (let ui = 0; ui <= uSteps; ui++) {
      const p = grid[vi][ui];
      positions.push(p.x, p.y, p.z);
      uvs.push(ui / uSteps, vi / vSteps);
    }
  }

  const rowLen = uSteps + 1;
  for (let vi = 0; vi < vSteps; vi++) {
    for (let ui = 0; ui < uSteps; ui++) {
      const a = vi * rowLen + ui;
      const b = a + 1;
      const c = (vi + 1) * rowLen + ui;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Optional smooth fan caps
  const addCap = (ringIdx, flip) => {
    const center = new THREE.Vector3();
    for (let ui = 0; ui < uSteps; ui++) center.add(grid[ringIdx][ui]);
    center.divideScalar(uSteps);
    const cIdx = positions.length / 3;
    positions.push(center.x, center.y, center.z);
    uvs.push(0.5, ringIdx === 0 ? 0 : 1);
    const base = ringIdx * rowLen;
    for (let ui = 0; ui < uSteps; ui++) {
      if (flip) indices.push(cIdx, base + ui + 1, base + ui);
      else indices.push(cIdx, base + ui, base + ui + 1);
    }
  };
  if (capStart && closedU) addCap(0, false);
  if (capEnd && closedU) addCap(vSteps, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Automatic outward-normal guarantee for closed cross-section lofts (prevents inside-out culling!)
  if (closedU) {
    const posAttr = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');
    const midV = Math.floor(vSteps * 0.5);
    const center = new THREE.Vector3();
    for (let ui = 0; ui < uSteps; ui++) {
      const idx = midV * rowLen + ui;
      center.x += posAttr.getX(idx);
      center.y += posAttr.getY(idx);
      center.z += posAttr.getZ(idx);
    }
    center.divideScalar(uSteps);
    let radialDotSum = 0;
    for (let ui = 0; ui < uSteps; ui++) {
      const idx = midV * rowLen + ui;
      const dx = posAttr.getX(idx) - center.x;
      const dy = posAttr.getY(idx) - center.y;
      const dz = posAttr.getZ(idx) - center.z;
      radialDotSum += dx * normAttr.getX(idx) + dy * normAttr.getY(idx) + dz * normAttr.getZ(idx);
    }
    if (radialDotSum < 0) {
      const idxArr = geo.index.array;
      for (let i = 0; i < idxArr.length; i += 3) {
        const tmp = idxArr[i + 1];
        idxArr[i + 1] = idxArr[i + 2];
        idxArr[i + 2] = tmp;
      }
      geo.index.needsUpdate = true;
      geo.computeVertexNormals();
    }
  }
  return geo;
}

/**
 * True Loop Subdivision for manifold triangle meshes.
 * Smooths control cages into C2 curved surfaces while quadrupling face count per iteration.
 */
export function loopSubdivide(inputGeo, iterations = 1, smoothWeight = 1.0) {
  let geo = inputGeo.clone();
  if (!geo.index) {
    geo = mergeVertices(geo, 1e-4);
  }

  for (let iter = 0; iter < iterations; iter++) {
    const posAttr = geo.getAttribute('position');
    const uvAttr = geo.getAttribute('uv');
    const index = geo.index;
    const vCount = posAttr.count;
    const fCount = Math.floor(index.count / 3);

    const verts = [];
    const uvs = [];
    for (let i = 0; i < vCount; i++) {
      verts.push(new THREE.Vector3().fromBufferAttribute(posAttr, i));
      uvs.push(uvAttr ? new THREE.Vector2().fromBufferAttribute(uvAttr, i) : new THREE.Vector2(0, 0));
    }

    const edgeMap = new Map();
    const neighbors = Array.from({ length: vCount }, () => new Set());
    const boundaryNeighbors = Array.from({ length: vCount }, () => new Set());

    const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

    for (let f = 0; f < fCount; f++) {
      const i0 = index.getX(f * 3);
      const i1 = index.getX(f * 3 + 1);
      const i2 = index.getX(f * 3 + 2);
      const tri = [i0, i1, i2];
      for (let e = 0; e < 3; e++) {
        const a = tri[e];
        const b = tri[(e + 1) % 3];
        const opp = tri[(e + 2) % 3];
        neighbors[a].add(b);
        neighbors[b].add(a);
        const k = edgeKey(a, b);
        let rec = edgeMap.get(k);
        if (!rec) {
          rec = { a: Math.min(a, b), b: Math.max(a, b), opps: [opp], oddIdx: -1 };
          edgeMap.set(k, rec);
        } else {
          rec.opps.push(opp);
        }
      }
    }

    // Identify boundary vertices
    for (const rec of edgeMap.values()) {
      if (rec.opps.length === 1) {
        boundaryNeighbors[rec.a].add(rec.b);
        boundaryNeighbors[rec.b].add(rec.a);
      }
    }

    // Compute updated even vertices
    const nextVerts = new Array(vCount);
    const nextUvs = new Array(vCount);
    for (let i = 0; i < vCount; i++) {
      const bN = boundaryNeighbors[i];
      if (bN.size === 2) {
        const [n0, n1] = Array.from(bN);
        const p = verts[i].clone().multiplyScalar(0.75)
          .addScaledVector(verts[n0], 0.125)
          .addScaledVector(verts[n1], 0.125);
        nextVerts[i] = verts[i].clone().lerp(p, smoothWeight);
        nextUvs[i] = uvs[i].clone();
      } else if (bN.size > 0) {
        nextVerts[i] = verts[i].clone();
        nextUvs[i] = uvs[i].clone();
      } else {
        const nSet = neighbors[i];
        const n = nSet.size;
        if (n < 3) {
          nextVerts[i] = verts[i].clone();
        } else {
          const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
          const p = verts[i].clone().multiplyScalar(1 - n * beta);
          for (const nb of nSet) p.addScaledVector(verts[nb], beta);
          nextVerts[i] = verts[i].clone().lerp(p, smoothWeight);
        }
        nextUvs[i] = uvs[i].clone();
      }
    }

    // Create odd edge vertices
    for (const rec of edgeMap.values()) {
      rec.oddIdx = nextVerts.length;
      const mid = verts[rec.a].clone().add(verts[rec.b]).multiplyScalar(0.5);
      let p = mid;
      if (rec.opps.length === 2) {
        const smoothP = verts[rec.a].clone().add(verts[rec.b]).multiplyScalar(3 / 8)
          .addScaledVector(verts[rec.opps[0]], 1 / 8)
          .addScaledVector(verts[rec.opps[1]], 1 / 8);
        p = mid.clone().lerp(smoothP, smoothWeight);
      }
      nextVerts.push(p);
      nextUvs.push(uvs[rec.a].clone().add(uvs[rec.b]).multiplyScalar(0.5));
    }

    // Build subdivided triangles
    const nextIndices = [];
    for (let f = 0; f < fCount; f++) {
      const i0 = index.getX(f * 3);
      const i1 = index.getX(f * 3 + 1);
      const i2 = index.getX(f * 3 + 2);
      const m01 = edgeMap.get(edgeKey(i0, i1)).oddIdx;
      const m12 = edgeMap.get(edgeKey(i1, i2)).oddIdx;
      const m20 = edgeMap.get(edgeKey(i2, i0)).oddIdx;
      nextIndices.push(i0, m01, m20);
      nextIndices.push(m01, i1, m12);
      nextIndices.push(m20, m12, i2);
      nextIndices.push(m01, m12, m20);
    }

    const posArr = new Float32Array(nextVerts.length * 3);
    const uvArr = new Float32Array(nextUvs.length * 2);
    for (let i = 0; i < nextVerts.length; i++) {
      posArr[i * 3] = nextVerts[i].x;
      posArr[i * 3 + 1] = nextVerts[i].y;
      posArr[i * 3 + 2] = nextVerts[i].z;
      uvArr[i * 2] = nextUvs[i].x;
      uvArr[i * 2 + 1] = nextUvs[i].y;
    }

    geo.dispose();
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    geo.setIndex(nextIndices);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Variable-radius tube along a 3D Catmull-Rom curve.
 */
export function createVariableTube(points3D, opts = {}) {
  const {
    tubularSegments = 64,
    radialSegments = 16,
    radius = 0.02,
    radiusFn = null,
    closed = false
  } = opts;

  const vecs = points3D.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
  const curve = new THREE.CatmullRomCurve3(vecs, closed, 'centripetal');
  const frames = curve.computeFrenetFrames(tubularSegments, closed);

  const positions = [];
  const uvs = [];
  const indices = [];
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    const r = radiusFn ? radiusFn(t) : radius;
    for (let j = 0; j <= radialSegments; j++) {
      const ang = (j / radialSegments) * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = -Math.cos(ang);
      v.copy(P).addScaledVector(N, r * cosA).addScaledVector(B, r * sinA);
      positions.push(v.x, v.y, v.z);
      uvs.push(t, j / radialSegments);
    }
  }

  const ringStride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a 3D hanging helical coiled cable curve between two anchor points.
 */
export function createCoiledCablePoints(start, end, { turns = 9, coilRadius = 0.045, droop = 0.28, samplesPerTurn = 12 } = {}) {
  const s = start.isVector3 ? start : new THREE.Vector3(...start);
  const e = end.isVector3 ? end : new THREE.Vector3(...end);
  const total = Math.max(24, Math.floor(turns * samplesPerTurn));
  const pts = [];
  const dir = new THREE.Vector3().subVectors(e, s).normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up).normalize();
  const ortho = new THREE.Vector3().crossVectors(side, dir).normalize();

  for (let i = 0; i <= total; i++) {
    const t = i / total;
    const base = new THREE.Vector3().lerpVectors(s, e, t);
    base.y -= Math.sin(t * Math.PI) * droop;
    const envelope = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 7) * Math.PI * 0.5);
    const angle = t * turns * Math.PI * 2;
    base.addScaledVector(side, Math.cos(angle) * coilRadius * envelope);
    base.addScaledVector(ortho, Math.sin(angle) * coilRadius * envelope);
    pts.push(base);
  }
  return pts;
}

/**
 * Generates a reeded / milled coin or knurled dial cylinder with real tooth ribs.
 */
export function createReededCylinder(radius, thickness, teeth = 72, toothDepth = 0.008, radialProfileSegs = 4) {
  const shape = new THREE.Shape();
  const steps = teeth * 2;
  for (let i = 0; i <= steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : radius - toothDepth;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return createBeveledExtrude(shape, {
    depth: thickness,
    bevelThickness: Math.min(thickness * 0.16, 0.014),
    bevelSize: Math.min(toothDepth * 1.4, 0.012),
    bevelSegments: radialProfileSegs,
    curveSegments: 1,
    centerZ: true
  });
}

/**
 * Helper to create a rounded rectangle THREE.Shape centered at origin.
 */
export function createRoundedRectShape(w, h, r = 0.04) {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/**
 * Transforms a BufferGeometry in place by position, Euler rotation, and scale.
 */
export function placeGeo(geo, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    q,
    new THREE.Vector3(scl[0], scl[1], scl[2])
  );
  geo.applyMatrix4(m);
  return geo;
}
