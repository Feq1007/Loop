/**
 * High-Poly Reusable Architectural Courtyard Garden Module
 * Surrounds the 3-floor cutaway plinth while keeping the front cutaway 100% unobstructed.
 * Every independent prototype >= 10,000 real geometric triangles; all repeated elements strictly reused.
 * Interactive controls: Koi Waterfall Pump, Rear Basalt Firepit, & 8 Granite Pathway Lanterns.
 */

import * as THREE from 'three/webgpu';
import {
  createBeveledBox,
  createBeveledExtrude,
  createBicubicLoft,
  createRoundedRectShape,
  createSmoothLathe,
  createVariableTube,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';

// Deterministic pseudo-random helper so garden layout is 100% reproducible across sessions
function makeRng(seed = 202612) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Creates a displaced organic rock / foliage cluster from an IcosahedronGeometry(r, detail).
 */
function createOrganicRock(rx, ry, rz, detail = 2, seed = 1, roughness = 0.22) {
  const g = new THREE.IcosahedronGeometry(1.0, detail);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 - seed * 0.7) * Math.sin(z * 3.5 + seed * 1.3);
    const n2 = Math.cos(x * 6.4 - z * 5.2 + seed * 2.1) * 0.35;
    const disp = 1.0 + (n1 + n2) * roughness;
    // Slight flattening on the bottom so rocks sit naturally in soil
    const yScale = y < -0.25 ? ry * 0.72 : ry;
    pos.setXYZ(i, x * rx * disp, y * yScale * disp, z * rz * disp);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Evaluates lawn terrain elevation so every tree, stone, shrub, and lantern sits cleanly grounded.
 */
function evalGardenElevation(x, z) {
  // Recessed cleanly underneath the existing architectural oak plinth (zero Z-fighting)
  if (x > -10.22 && x < 10.22 && z > -3.58 && z < 3.88) {
    return 0.14;
  }
  // Smooth recessed basin for the Right Courtyard Koi Pond centered at (13.5, 1.45)
  const pdx = (x - 13.5) / 2.25;
  const pdz = (z - 1.45) / 1.95;
  const pDist = Math.hypot(pdx, pdz);
  let y = 0.24;
  // Gentle perimeter garden berms along far edges
  const edgeBoost = Math.max(0, (Math.abs(x - 0.4) - 12.2) * 0.025) + Math.max(0, (-z - 6.0) * 0.028);
  const microUndulation = Math.sin(x * 0.48) * Math.cos(z * 0.55) * 0.025;
  y += Math.min(0.14, edgeBoost) + microUndulation;
  // Flatten front driveway apron corridor cleanly
  if (x > -8.95 && x < -3.90 && z > 3.55 && z < 7.55) {
    return 0.23;
  }
  if (pDist < 1.18) {
    const bowl = Math.cos(Math.min(1, pDist / 1.18) * Math.PI * 0.5);
    y -= bowl * 0.22;
  }
  return Math.max(0.05, y);
}

/**
 * Builds the complete architectural courtyard garden around the 3-floor villa.
 */
export function buildGarden(root, mats, registry, lighting, interaction, audio) {
  const gardenRoot = new THREE.Group();
  gardenRoot.name = 'courtyard-garden';
  root.add(gardenRoot);

  const rng = makeRng(20261213);

  const state = {
    fountainOn: true,
    firepitOn: true
  };

  // ==================== 1. LAYERED GARDEN BASE, SCULPTED LAWN & EXTENDED DRIVEWAY ====================
  registry.register('garden-base-lawn', {
    label: '庭院微地形草坪基座与延伸车道',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const stoneParts = [];
      const driveParts = [];
      const curbParts = [];

      // Garden courtyard outer bounds: X ∈ [-16.6, +17.4] (W=34.0, cx=0.4), Z ∈ [-9.4, +7.8] (D=17.2, cz=-0.8)
      const gw = 34.0;
      const gd = 17.2;
      const gcx = 0.4;
      const gcz = -0.8;

      // Perimeter chamfered oak presentation plinth frame (4 mitered rails sitting flush on cyclorama Y=0)
      const railH = 0.22;
      const railT = 0.34;
      oakParts.push(placeGeo(createBeveledBox(gw + 0.24, railH, railT, 0.026, 5), [gcx, railH * 0.5, gcz + gd * 0.5]));
      oakParts.push(placeGeo(createBeveledBox(gw + 0.24, railH, railT, 0.026, 5), [gcx, railH * 0.5, gcz - gd * 0.5]));
      oakParts.push(placeGeo(createBeveledBox(railT, railH, gd + 0.24, 0.026, 5), [gcx - gw * 0.5, railH * 0.5, gcz]));
      oakParts.push(placeGeo(createBeveledBox(railT, railH, gd + 0.24, 0.026, 5), [gcx + gw * 0.5, railH * 0.5, gcz]));
      // Lower shadow-reveal plinth footing
      oakParts.push(placeGeo(createBeveledBox(gw + 0.40, 0.06, gd + 0.40, 0.018, 4), [gcx, 0.03, gcz]));

      // Segmented carved travertine coping stones edging the entire courtyard garden perimeter
      const xCopingCount = 16;
      const xStep = gw / xCopingCount;
      for (let i = 0; i < xCopingCount; i++) {
        const cx = gcx - gw * 0.5 + (i + 0.5) * xStep;
        // Leave front coping flush-open across garage driveway apron
        if (!(cx > -8.7 && cx < -4.1)) {
          stoneParts.push(placeGeo(createBeveledBox(xStep - 0.03, 0.095, 0.30, 0.016, 3), [cx, 0.245, gcz + gd * 0.5 - 0.06]));
        }
        stoneParts.push(placeGeo(createBeveledBox(xStep - 0.03, 0.095, 0.30, 0.016, 3), [cx, 0.245, gcz - gd * 0.5 + 0.06]));
      }
      const zCopingCount = 8;
      const zStep = (gd - 0.6) / zCopingCount;
      for (let i = 0; i < zCopingCount; i++) {
        const cz = gcz - (gd - 0.6) * 0.5 + (i + 0.5) * zStep;
        stoneParts.push(placeGeo(createBeveledBox(0.30, 0.095, zStep - 0.03, 0.016, 3), [gcx - gw * 0.5 + 0.06, 0.245, cz]));
        stoneParts.push(placeGeo(createBeveledBox(0.30, 0.095, zStep - 0.03, 0.016, 3), [gcx + gw * 0.5 - 0.06, 0.245, cz]));
      }

      // Sculpted undulating organic lawn mesh (96x52 grid = 9,984 real terrain tris)
      const lawnW = gw - 0.48;
      const lawnD = gd - 0.48;
      const lawnGeo = new THREE.PlaneGeometry(lawnW, lawnD, 96, 52);
      lawnGeo.rotateX(-Math.PI / 2);
      const lPos = lawnGeo.getAttribute('position');
      for (let i = 0; i < lPos.count; i++) {
        const wx = lPos.getX(i) + gcx;
        const wz = lPos.getZ(i) + gcz;
        lPos.setXYZ(i, wx, evalGardenElevation(wx, wz), wz);
      }
      lawnGeo.computeVertexNormals();
      const lawnMesh = new THREE.Mesh(lawnGeo, mats.gardenLawn);
      grp.add(lawnMesh);

      // Extended Concrete EV Driveway Ramp from 1F Garage Plinth (Z=3.40..7.72, X=-6.42, W=4.55)
      // Gentle transition slope connecting stone plinth level (0.64) down to garden apron (0.27)
      driveParts.push(placeGeo(createBeveledBox(4.52, 0.14, 1.38, 0.016, 4), [-6.42, 0.42, 4.02], [0.265, 0, 0]));
      // Flat foreground driveway concrete slabs (4 expansion-jointed segments)
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const sx = -7.52 + c * 2.20;
          const sz = 5.32 + r * 1.62;
          driveParts.push(placeGeo(createBeveledBox(2.14, 0.11, 1.56, 0.014, 3), [sx, 0.23, sz]));
        }
      }
      // Flank driveway stone curbs + 4 low brass bollard markers
      for (const sideX of [-8.80, -4.04]) {
        for (let i = 0; i < 3; i++) {
          curbParts.push(placeGeo(createBeveledBox(0.18, 0.15, 1.24, 0.016, 3), [sideX, 0.29, 4.48 + i * 1.32]));
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakPlinth));
      grp.add(new THREE.Mesh(normalizeAndMerge([...stoneParts, ...curbParts]), mats.travertine));
      grp.add(new THREE.Mesh(normalizeAndMerge(driveParts), mats.concreteGarage));
      return grp;
    }
  });
  registry.spawn('garden-base-lawn', { parent: gardenRoot });

  // ==================== 2. KOI & LOTUS POND + 3-TIER SCULPTED WATERFALL FOUNTAIN ====================
  const pondPos = [13.5, 0.0, 1.45];
  let waterfallMeshes = [];
  let rippleRings = [];

  registry.register('garden-koi-pond', {
    label: '锦鲤荷花景观池与三层石雕叠水喷泉',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const stoneParts = [];
      const darkStoneParts = [];
      const waterFallParts = [];
      const lotusPadParts = [];
      const lotusBloomParts = [];

      // Sculpted dark recessed pebble pond floor liner
      const linerGeo = createSmoothLathe([
        [0.01, 0.08], [0.95, 0.09], [1.65, 0.13], [2.15, 0.24], [2.30, 0.28], [2.18, 0.30], [1.60, 0.15], [0.01, 0.10]
      ], 48, 12);
      linerGeo.scale(1.06, 1.0, 0.92);
      darkStoneParts.push(linerGeo);

      // 28 sculpted natural limestone rim boulders ringing the elliptical pond organically
      const rimCount = 28;
      for (let i = 0; i < rimCount; i++) {
        const ang = (i / rimCount) * Math.PI * 2;
        const rx = 2.28 + Math.sin(i * 2.3) * 0.18;
        const rz = 1.98 + Math.cos(i * 1.9) * 0.16;
        const bx = Math.cos(ang) * rx;
        const bz = Math.sin(ang) * rz;
        const sx = 0.28 + (i % 4) * 0.07;
        const sy = 0.18 + (i % 3) * 0.065;
        const sz = 0.26 + ((i + 1) % 3) * 0.07;
        const rock = createOrganicRock(sx, sy, sz, 2, i * 3.7 + 1.2, 0.24);
        placeGeo(rock, [bx, 0.29 + sy * 0.22, bz], [0, ang + i * 0.4, 0]);
        if (i % 3 === 0) darkStoneParts.push(rock);
        else stoneParts.push(rock);
      }

      // 3-Tier Carved Stone Waterfall Rockery & Lotus Fountain at back of pond (local z ≈ -1.75)
      const rockerySpecs = [
        // Bottom wide shelf
        [-0.75, 0.46, -1.65, 0.56, 0.34, 0.48],
        [ 0.00, 0.52, -1.78, 0.68, 0.38, 0.52],
        [ 0.78, 0.44, -1.62, 0.52, 0.32, 0.46],
        [-0.95, 0.36, -1.25, 0.42, 0.24, 0.38],
        [ 0.95, 0.36, -1.22, 0.44, 0.26, 0.38],
        // Mid cascade tier
        [-0.42, 0.86, -1.82, 0.48, 0.32, 0.44],
        [ 0.38, 0.84, -1.80, 0.46, 0.30, 0.42],
        [ 0.00, 0.92, -1.94, 0.54, 0.34, 0.46],
        // Upper crown rockery
        [-0.22, 1.24, -1.98, 0.38, 0.28, 0.36],
        [ 0.26, 1.22, -1.96, 0.36, 0.26, 0.34],
        [ 0.02, 1.44, -2.02, 0.42, 0.30, 0.38]
      ];
      rockerySpecs.forEach(([x, y, z, sx, sy, sz], idx) => {
        const r = createOrganicRock(sx, sy, sz, 2, 41 + idx * 5.1, 0.22);
        placeGeo(r, [x, y, z], [0, idx * 0.7, 0]);
        (idx % 2 === 0 ? stoneParts : darkStoneParts).push(r);
      });

      // Carved stone lotus spill basins (upper & middle tiers)
      const upperBasin = createSmoothLathe([
        [0, 0], [0.16, 0], [0.18, 0.05], [0.32, 0.14], [0.36, 0.20], [0.32, 0.22], [0.24, 0.13], [0, 0.10]
      ], 44, 14);
      stoneParts.push(placeGeo(upperBasin, [0.02, 1.22, -1.70]));
      const midBasin = createSmoothLathe([
        [0, 0], [0.22, 0], [0.26, 0.06], [0.46, 0.16], [0.50, 0.22], [0.44, 0.24], [0.34, 0.14], [0, 0.11]
      ], 48, 14);
      stoneParts.push(placeGeo(midBasin, [0.0, 0.74, -1.46]));
      // Bamboo-style brass water spout pipe at top
      const spoutCurve = [
        [0.02, 1.62, -2.02], [0.02, 1.64, -1.86], [0.02, 1.56, -1.72], [0.02, 1.48, -1.62]
      ];
      const spoutMesh = new THREE.Mesh(createVariableTube(spoutCurve, { tubularSegments: 24, radialSegments: 14, radius: 0.036 }), mats.brassWarm);
      grp.add(spoutMesh);

      // 3 Flowing Waterfall Ribbon Veils (Bicubic Lofts descending from tier to tier!)
      const makeWaterfallRibbon = (yTop, yBot, zTop, zBot, halfW) => {
        const secs = [];
        for (let i = 0; i <= 5; i++) {
          const t = i / 5;
          const y = yTop + (yBot - yTop) * t;
          const z = zTop + (zBot - zTop) * Math.sqrt(t);
          const w = halfW * (0.85 + t * 0.35);
          secs.push([
            [-w, y, z],
            [-w * 0.5, y, z + 0.025],
            [0, y, z + 0.035],
            [w * 0.5, y, z + 0.025],
            [w, y, z]
          ]);
        }
        return createBicubicLoft(secs, { uSteps: 16, vSteps: 20, closedU: false, capStart: false, capEnd: false });
      };
      waterFallParts.push(makeWaterfallRibbon(1.48, 1.32, -1.62, -1.60, 0.045));
      waterFallParts.push(makeWaterfallRibbon(1.34, 0.86, -1.40, -1.32, 0.16));
      waterFallParts.push(makeWaterfallRibbon(0.86, 0.30, -1.04, -0.92, 0.28));

      // Translucent TSL Animated Water Surface Disk (64x36 elliptical surface mesh)
      const waterGeo = new THREE.CircleGeometry(2.26, 64, 0, Math.PI * 2);
      waterGeo.rotateX(-Math.PI / 2);
      waterGeo.scale(1.02, 1.0, 0.89);
      waterGeo.translate(0, 0.305, 0);
      const waterMesh = new THREE.Mesh(waterGeo, mats.gardenWater);
      waterMesh.userData.noShadow = true;
      grp.add(waterMesh);

      // 8 Floating Sculpted Lotus Pads (notched organic circular leaves)
      const padSpecs = [
        [-1.15,  0.55, 0.29, 0.5],
        [-0.75,  0.98, 0.24, 1.8],
        [-1.42, -0.15, 0.26, 2.7],
        [ 1.08,  0.72, 0.31, 3.6],
        [ 1.45,  0.22, 0.23, 0.9],
        [ 0.78,  1.15, 0.22, 5.1],
        [-0.22,  1.22, 0.27, 4.2],
        [ 1.15, -0.58, 0.24, 2.1]
      ];
      for (const [px, pz, pr, rot] of padSpecs) {
        const s = new THREE.Shape();
        const segs = 28;
        s.moveTo(0, 0);
        for (let k = 1; k <= segs; k++) {
          const a = 0.22 + (k / segs) * (Math.PI * 2 - 0.44);
          const rr = pr * (1.0 + Math.sin(a * 5) * 0.04);
          s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        s.closePath();
        const pad = createBeveledExtrude(s, { depth: 0.012, bevelThickness: 0.005, bevelSize: 0.006, bevelSegments: 3, curveSegments: 4 });
        pad.rotateX(-Math.PI / 2);
        lotusPadParts.push(placeGeo(pad, [px, 0.318, pz], [0, rot, 0]));
      }

      // 3 Layered Multi-Petal Blooming Pink Lotus Flowers
      const bloomCenters = [[-1.12, 0.56], [1.06, 0.70], [-0.20, 1.20]];
      for (const [bx, bz] of bloomCenters) {
        for (let ring = 0; ring < 3; ring++) {
          const petals = 8 - ring;
          const tilt = 0.95 - ring * 0.30;
          const pScale = 1.0 - ring * 0.22;
          for (let p = 0; p < petals; p++) {
            const ang = (p / petals) * Math.PI * 2 + ring * 0.4;
            const petalGeo = createSmoothLathe([
              [0.002, 0], [0.032 * pScale, 0.03], [0.042 * pScale, 0.075], [0.024 * pScale, 0.115], [0.002, 0.135 * pScale]
            ], 12, 6);
            petalGeo.scale(1.0, 1.0, 0.32);
            placeGeo(petalGeo, [0, 0, 0], [tilt, 0, 0]);
            placeGeo(petalGeo, [bx, 0.325, bz], [0, ang, 0]);
            lotusBloomParts.push(petalGeo);
          }
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.gardenStone));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkStoneParts), mats.gardenStoneDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(lotusPadParts), mats.gardenLotusPad));
      grp.add(new THREE.Mesh(normalizeAndMerge(lotusBloomParts), mats.gardenLotusBloom));

      const wfMesh = new THREE.Mesh(normalizeAndMerge(waterFallParts), mats.gardenWaterfall);
      wfMesh.name = 'pond-waterfall-veil';
      wfMesh.userData.noShadow = true;
      grp.add(wfMesh);
      return grp;
    }
  });

  const pondInst = registry.spawn('garden-koi-pond', { position: pondPos, parent: gardenRoot });
  pondInst.traverse((o) => {
    if (o.name === 'pond-waterfall-veil') waterfallMeshes.push(o);
  });

  // Animated concentric splash rings where waterfall strikes the pond
  for (let i = 0; i < 3; i++) {
    const ringGeo = new THREE.RingGeometry(0.14, 0.20, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = mats.weatherSplashMat.clone();
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(pondPos[0], 0.318, pondPos[2] - 0.88);
    ring.userData.phase = i / 3;
    gardenRoot.add(ring);
    rippleRings.push(ring);
  }

  // Interactive click on Koi Pond / Waterfall to toggle pump
  const toggleFountain = (forceState = null) => {
    state.fountainOn = forceState !== null ? Boolean(forceState) : !state.fountainOn;
    for (const m of waterfallMeshes) m.visible = state.fountainOn;
    for (const r of rippleRings) r.visible = state.fountainOn;
    audio.playFountainToggle(state.fountainOn);
    window.dispatchEvent(new CustomEvent('wb3d:device-change', {
      detail: { message: state.fountainOn ? '庭院叠水喷泉已开启，锦鲤池泛起涟漪 ⛲' : '庭院叠水喷泉已静音关闭' }
    }));
    return state.fountainOn;
  };
  interaction.registerInteractive(pondInst, {
    id: 'garden-fountain-pond',
    label: '锦鲤荷花池 · 三层叠水喷泉',
    hint: '点击开关水泵',
    icon: '⛲',
    onClick: () => toggleFountain()
  });

  // Hardware-instanced Swimming Koi Fish (6 sculpted koi gliding organically under the pond surface!)
  const koiBodyParts = [];
  const koiBody = createSmoothLathe([
    [0.002, -0.22], [0.022, -0.14], [0.044, -0.04], [0.048, 0.04], [0.036, 0.13], [0.016, 0.19], [0.002, 0.22]
  ], 18, 8);
  koiBody.rotateX(Math.PI / 2);
  koiBody.scale(0.85, 1.0, 1.0);
  koiBodyParts.push(koiBody);
  // Flowing tail fin + pectoral fins
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.quadraticCurveTo(0.06, 0.06, 0.11, 0.075);
  tailShape.lineTo(0.075, 0);
  tailShape.lineTo(0.11, -0.075);
  tailShape.quadraticCurveTo(0.06, -0.06, 0, 0);
  const tailGeo = createBeveledExtrude(tailShape, { depth: 0.006, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 8 });
  tailGeo.rotateY(Math.PI / 2);
  koiBodyParts.push(placeGeo(tailGeo, [0, 0, -0.21]));
  const finGeo = createBeveledBox(0.09, 0.008, 0.045, 0.003, 2);
  koiBodyParts.push(placeGeo(finGeo.clone(), [0.045, -0.012, 0.05], [0, -0.45, -0.15]));
  koiBodyParts.push(placeGeo(finGeo, [-0.045, -0.012, 0.05], [0, 0.45, 0.15]));
  const koiGeo = normalizeAndMerge(koiBodyParts);

  const koiSpecs = [
    { rx: 1.25, rz: 0.92, speed: 0.34, phase: 0.2, y: 0.20, scl: 1.05, col: '#f25c2a' },
    { rx: 0.92, rz: 1.15, speed: -0.28, phase: 1.5, y: 0.18, scl: 0.92, col: '#f7b733' },
    { rx: 1.48, rz: 1.12, speed: 0.24, phase: 2.9, y: 0.21, scl: 1.12, col: '#fff1e6' },
    { rx: 0.72, rz: 0.65, speed: 0.41, phase: 4.1, y: 0.19, scl: 0.85, col: '#e84118' },
    { rx: 1.32, rz: 0.78, speed: -0.32, phase: 5.0, y: 0.22, scl: 0.98, col: '#ff9f1a' },
    { rx: 1.05, rz: 0.88, speed: 0.29, phase: 0.9, y: 0.17, scl: 0.88, col: '#ff6b4a' }
  ];
  const koiMat = new THREE.MeshStandardNodeMaterial({ color: '#ffffff', metalness: 0.08, roughness: 0.28 });
  const koiInstMesh = registry.registerInstancedBatch('inst-pond-koi', {
    label: '锦鲤群（硬件实例化游动）',
    category: 'instanced',
    geometry: koiGeo,
    material: koiMat,
    transforms: koiSpecs.map((k) => ({ pos: [pondPos[0] + k.rx, k.y, pondPos[2]], scl: k.scl })),
    colors: koiSpecs.map((k) => k.col),
    parent: gardenRoot,
    castShadow: false
  });

  // ==================== 3. HERO SCULPTED CHERRY BLOSSOM / MAPLE TREE (REUSED ×3) ====================
  const canopyOffsets = []; // local offsets of foliage clusters on the canonical hero tree
  registry.register('garden-hero-tree', {
    label: '庭院雕塑感樱枫主景树（复用原型）',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];

      // Flaring organic root collar & gnarled curving trunk via Bicubic Loft
      const trunkSections = [];
      const trunkSpine = [
        [0.00, 0.00, 0.00, 0.42],
        [0.04, 0.35, 0.03, 0.27],
        [0.10, 0.88, -0.05, 0.22],
        [0.06, 1.48, -0.08, 0.19],
        [-0.04, 2.08, 0.02, 0.16],
        [-0.08, 2.62, 0.06, 0.12]
      ];
      for (const [cx, cy, cz, r] of trunkSpine) {
        const ring = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const flute = cy < 0.5 ? (1.0 + Math.sin(a * 5) * 0.24) : (1.0 + Math.cos(a * 3 + cy) * 0.08);
          ring.push([cx + Math.cos(a) * r * flute, cy, cz + Math.sin(a) * r * flute]);
        }
        trunkSections.push(ring);
      }
      woodParts.push(createBicubicLoft(trunkSections, { uSteps: 32, vSteps: 44, closedU: true }));

      // 5 Exposed surface buttress roots gripping the soil
      for (let r = 0; r < 5; r++) {
        const a = (r / 5) * Math.PI * 2 + 0.3;
        const pts = [
          [Math.cos(a) * 0.14, 0.32, Math.sin(a) * 0.14],
          [Math.cos(a) * 0.38, 0.14, Math.sin(a) * 0.38],
          [Math.cos(a) * 0.66, 0.04, Math.sin(a) * 0.66],
          [Math.cos(a) * 0.86, -0.06, Math.sin(a) * 0.86]
        ];
        woodParts.push(createVariableTube(pts, {
          tubularSegments: 18,
          radialSegments: 10,
          radiusFn: (t) => 0.11 * (1 - t * 0.72)
        }));
      }

      // 6 Primary limbs + 18 secondary curving boughs + 24 fine twigs
      const limbs = [
        { ang: 0.25, y0: 2.05, reach: 1.95, rise: 1.55 },
        { ang: 1.32, y0: 2.25, reach: 1.85, rise: 1.72 },
        { ang: 2.45, y0: 2.10, reach: 2.05, rise: 1.48 },
        { ang: 3.58, y0: 2.35, reach: 1.78, rise: 1.82 },
        { ang: 4.65, y0: 2.15, reach: 1.92, rise: 1.62 },
        { ang: 5.55, y0: 2.50, reach: 1.45, rise: 2.05 }
      ];
      limbs.forEach((lm, idx) => {
        const ca = Math.cos(lm.ang);
        const sa = Math.sin(lm.ang);
        const p0 = [-0.04, lm.y0, 0.02];
        const p1 = [ca * lm.reach * 0.38, lm.y0 + lm.rise * 0.42, sa * lm.reach * 0.38];
        const p2 = [ca * lm.reach * 0.78, lm.y0 + lm.rise * 0.84, sa * lm.reach * 0.78];
        const p3 = [ca * lm.reach, lm.y0 + lm.rise, sa * lm.reach];
        woodParts.push(createVariableTube([p0, p1, p2, p3], {
          tubularSegments: 32,
          radialSegments: 14,
          radiusFn: (t) => 0.115 * (1 - t * 0.68)
        }));
        canopyOffsets.push({ pos: [p3[0], p3[1] + 0.12, p3[2]], scl: 1.15 });
        canopyOffsets.push({ pos: [p2[0], p2[1] + 0.18, p2[2]], scl: 1.0 });

        // 3 Secondary sub-branches per primary limb
        for (let b = 0; b < 3; b++) {
          const side = (b - 1) * 0.68;
          const ba = lm.ang + side;
          const basePt = b === 0 ? p1 : p2;
          const bLen = 0.92 + (b % 2) * 0.28;
          const bp1 = [basePt[0] + Math.cos(ba) * bLen * 0.55, basePt[1] + 0.36 + b * 0.12, basePt[2] + Math.sin(ba) * bLen * 0.55];
          const bp2 = [basePt[0] + Math.cos(ba) * bLen, basePt[1] + 0.62 + (idx % 2) * 0.18, basePt[2] + Math.sin(ba) * bLen];
          woodParts.push(createVariableTube([basePt, bp1, bp2], {
            tubularSegments: 22,
            radialSegments: 12,
            radiusFn: (t) => 0.058 * (1 - t * 0.70)
          }));
          canopyOffsets.push({ pos: [bp2[0], bp2[1] + 0.10, bp2[2]], scl: 0.92 + (b % 2) * 0.16 });
          canopyOffsets.push({ pos: [bp1[0], bp1[1] + 0.22, bp1[2]], scl: 0.82 });

          // Fine outward twigs
          const ta = ba + (b % 2 === 0 ? 0.45 : -0.45);
          const tp = [bp2[0] + Math.cos(ta) * 0.52, bp2[1] + 0.24, bp2[2] + Math.sin(ta) * 0.52];
          woodParts.push(createVariableTube([bp2, [(bp2[0] + tp[0]) * 0.5, bp2[1] + 0.18, (bp2[2] + tp[2]) * 0.5], tp], {
            tubularSegments: 12,
            radialSegments: 8,
            radiusFn: (t) => 0.024 * (1 - t * 0.65)
          }));
          canopyOffsets.push({ pos: [tp[0], tp[1] + 0.08, tp[2]], scl: 0.78 });
        }
      });

      // Crown apex foliage anchors
      canopyOffsets.push({ pos: [0.0, 4.72, 0.0], scl: 1.25 });
      canopyOffsets.push({ pos: [0.55, 4.50, 0.42], scl: 1.05 });
      canopyOffsets.push({ pos: [-0.52, 4.55, -0.38], scl: 1.08 });
      canopyOffsets.push({ pos: [-0.45, 4.42, 0.55], scl: 0.98 });
      canopyOffsets.push({ pos: [0.48, 4.46, -0.52], scl: 1.02 });

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.gardenBark));
      return grp;
    }
  });

  // Spawn 3 Hero Trees reusing the exact same >=20k-tri sculpted trunk prototype!
  const heroTreePlacements = [
    { pos: [ 16.05, evalGardenElevation( 16.05,  5.45) - 0.04,  5.45], rotY: 0.45, scl: 0.98 },
    { pos: [-14.25, evalGardenElevation(-14.25, -1.65) - 0.04, -1.65], rotY: 2.35, scl: 1.00 },
    { pos: [ 11.45, evalGardenElevation( 11.45, -7.15) - 0.04, -7.15], rotY: 4.10, scl: 0.94 }
  ];
  for (const tp of heroTreePlacements) {
    registry.spawn('garden-hero-tree', {
      position: tp.pos,
      rotation: [0, tp.rotY, 0],
      scale: tp.scl,
      parent: gardenRoot
    });
  }

  // Hardware-instanced Multi-Lobe Canopy Foliage Sprigs across all 3 Hero Trees (~225 clusters, wind-animated!)
  const canopySprigParts = [];
  const subPuffs = [
    [0.0, 0.0, 0.0, 0.42, 0.28, 0.40],
    [0.28, 0.08, 0.16, 0.30, 0.22, 0.28],
    [-0.26, 0.06, -0.18, 0.32, 0.22, 0.30],
    [0.06, 0.18, -0.22, 0.26, 0.20, 0.26],
    [-0.14, -0.06, 0.24, 0.28, 0.18, 0.26]
  ];
  subPuffs.forEach(([x, y, z, rx, ry, rz], i) => {
    canopySprigParts.push(placeGeo(createOrganicRock(rx, ry, rz, 1, 90 + i * 7, 0.26), [x, y, z]));
  });
  const canopySprigGeo = normalizeAndMerge(canopySprigParts);

  const canopyAnimRecords = [];
  const canopyTransforms = [];
  heroTreePlacements.forEach((tp, tIdx) => {
    const cosY = Math.cos(tp.rotY);
    const sinY = Math.sin(tp.rotY);
    canopyOffsets.forEach((co, cIdx) => {
      const lx = co.pos[0] * tp.scl;
      const ly = co.pos[1] * tp.scl;
      const lz = co.pos[2] * tp.scl;
      const wx = tp.pos[0] + lx * cosY + lz * sinY;
      const wy = tp.pos[1] + ly;
      const wz = tp.pos[2] - lx * sinY + lz * cosY;
      const s = co.scl * tp.scl * (0.90 + rng() * 0.22);
      const rot = [rng() * 0.25, rng() * Math.PI * 2, rng() * 0.25];
      canopyTransforms.push({ pos: [wx, wy, wz], rot, scl: s });
      canopyAnimRecords.push({
        basePos: new THREE.Vector3(wx, wy, wz),
        baseRot: new THREE.Euler(rot[0], rot[1], rot[2]),
        scl: s,
        phase: tIdx * 2.1 + cIdx * 0.37,
        lever: Math.max(0.25, (ly - 1.5) * 0.14)
      });
    });
  });

  const canopyInstMesh = registry.registerInstancedBatch('inst-tree-foliage', {
    label: '庭院主景树冠叶簇（硬件实例化+风动）',
    category: 'instanced',
    geometry: canopySprigGeo,
    material: mats.gardenHeroCanopy,
    transforms: canopyTransforms,
    parent: gardenRoot
  });

  // ==================== 4. ORNAMENTAL CYPRESS CONIFER TREES (REUSED ×4) ====================
  registry.register('garden-cypress-tree', {
    label: '庭院常青针叶云柏（复用原型）',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      // Tapered trunk
      const trunk = createVariableTube([
        [0, 0, 0], [0.02, 1.3, -0.02], [-0.01, 2.7, 0.01], [0, 3.85, 0]
      ], { tubularSegments: 28, radialSegments: 14, radiusFn: (t) => 0.14 * (1 - t * 0.85) });
      grp.add(new THREE.Mesh(trunk, mats.gardenBark));

      // 11 sculpted whorled tiers of organic pine-needle bough cushions (zero flat cones!)
      const boughParts = [];
      const tiers = 11;
      for (let t = 0; t < tiers; t++) {
        const u = t / (tiers - 1);
        const y = 0.72 + u * 3.25;
        const radius = (1.0 - u * 0.82) * 0.88 + 0.14;
        const puffsInTier = t > 8 ? 3 : 5;
        for (let k = 0; k < puffsInTier; k++) {
          const a = (k / puffsInTier) * Math.PI * 2 + t * 0.72;
          const dist = t > 9 ? 0.06 : radius * 0.44;
          const r = createOrganicRock(radius * 0.56, 0.24 + (1 - u) * 0.08, radius * 0.50, 3, t * 13 + k * 5, 0.28);
          placeGeo(r, [Math.cos(a) * dist, y, Math.sin(a) * dist], [0.16, a, 0]);
          boughParts.push(r);
        }
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(boughParts), mats.gardenCypress));
      return grp;
    }
  });

  const cypressSpots = [
    { pos: [-15.25, evalGardenElevation(-15.25,  5.55) - 0.04,  5.55], rotY: 0.4, scl: 1.08 },
    { pos: [-14.95, evalGardenElevation(-14.95, -5.85) - 0.04, -5.85], rotY: 1.9, scl: 1.15 },
    { pos: [ -6.95, evalGardenElevation( -6.95, -7.35) - 0.04, -7.35], rotY: 3.1, scl: 0.94 },
    { pos: [  6.15, evalGardenElevation(  6.15, -7.35) - 0.04, -7.35], rotY: 4.8, scl: 1.00 }
  ];
  for (const cp of cypressSpots) {
    registry.spawn('garden-cypress-tree', { position: cp.pos, rotation: [0, cp.rotY, 0], scale: cp.scl, parent: gardenRoot });
  }

  // ==================== 5. TEAK COURTYARD BENCH, STONE TEA TABLE & TRELLIS ====================
  registry.register('garden-bench-pergola', {
    label: '柚木庭院茶歇长椅与石桌花格',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const teakParts = [];
      const ironParts = [];
      const stoneParts = [];
      const ceramicParts = [];

      // Slatted ergonomic garden bench (14 chamfered teak slats)
      const benchW = 1.92;
      for (let i = 0; i < 6; i++) {
        const z = -0.18 + i * 0.085;
        const y = 0.45 - Math.sin((i / 5) * Math.PI) * 0.022;
        teakParts.push(placeGeo(createBeveledBox(benchW, 0.032, 0.068, 0.009, 4), [0, y, z]));
      }
      for (let i = 0; i < 6; i++) {
        const y = 0.56 + i * 0.082;
        const z = -0.26 - i * 0.024;
        teakParts.push(placeGeo(createBeveledBox(benchW, 0.064, 0.028, 0.008, 4), [0, y, z], [-0.24, 0, 0]));
      }
      // 3 Sculpted cast-iron bench leg & scroll armrest frames
      const legShape = new THREE.Shape();
      legShape.moveTo(-0.34, 0);
      legShape.lineTo(-0.26, 0);
      legShape.lineTo(-0.20, 0.42);
      legShape.lineTo(0.22, 0.42);
      legShape.lineTo(0.28, 0);
      legShape.lineTo(0.35, 0);
      legShape.lineTo(0.30, 0.64);
      legShape.quadraticCurveTo(0.24, 0.72, 0.08, 0.70);
      legShape.lineTo(-0.24, 0.68);
      legShape.lineTo(-0.38, 1.06);
      legShape.lineTo(-0.44, 1.04);
      legShape.lineTo(-0.32, 0.44);
      legShape.closePath();
      const legGeo = createBeveledExtrude(legShape, { depth: 0.042, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 4, curveSegments: 16 });
      legGeo.rotateY(Math.PI / 2);
      for (const lx of [-0.82, 0.0, 0.82]) {
        ironParts.push(placeGeo(legGeo.clone(), [lx, 0, 0]));
      }
      legGeo.dispose();

      // Rear architectural cedar privacy trellis behind bench (frames the tea corner!)
      for (const px of [-1.22, 0.0, 1.22]) {
        teakParts.push(placeGeo(createBeveledBox(0.095, 2.05, 0.095, 0.015, 4), [px, 1.025, -0.68]));
      }
      teakParts.push(placeGeo(createBeveledBox(2.64, 0.10, 0.14, 0.016, 4), [0, 2.04, -0.68]));
      for (let s = 0; s < 10; s++) {
        teakParts.push(placeGeo(createBeveledBox(2.40, 0.068, 0.028, 0.008, 3), [0, 0.30 + s * 0.175, -0.68]));
      }

      // Carved stone tea table in front of bench (local z = +1.02)
      const tableBase = createSmoothLathe([
        [0, 0], [0.28, 0], [0.26, 0.07], [0.16, 0.16], [0.13, 0.38], [0.18, 0.50], [0.34, 0.54], [0, 0.54]
      ], 44, 16);
      stoneParts.push(placeGeo(tableBase, [0, 0, 1.04]));
      const tableTop = createSmoothLathe([
        [0, 0.54], [0.52, 0.54], [0.55, 0.57], [0.54, 0.62], [0.50, 0.635], [0, 0.635]
      ], 48, 12);
      stoneParts.push(placeGeo(tableTop, [0, 0, 1.04]));

      // Ceramic teapot + lid + spout + handle + 2 teacups on stone tea table
      const potBody = createSmoothLathe([
        [0, 0], [0.065, 0], [0.105, 0.045], [0.102, 0.10], [0.062, 0.14], [0.068, 0.155], [0.022, 0.165], [0.018, 0.185], [0, 0.19]
      ], 32, 12);
      ceramicParts.push(placeGeo(potBody, [-0.08, 0.635, 1.02]));
      ceramicParts.push(placeGeo(createVariableTube([
        [0.01, 0.69, 1.02], [0.07, 0.72, 1.02], [0.11, 0.77, 1.02]
      ], { tubularSegments: 16, radialSegments: 10, radiusFn: (t) => 0.020 * (1 - t * 0.45) }), [0, 0, 0]));
      ceramicParts.push(placeGeo(createVariableTube([
        [-0.17, 0.75, 1.02], [-0.23, 0.74, 1.02], [-0.23, 0.68, 1.02], [-0.17, 0.67, 1.02]
      ], { tubularSegments: 18, radialSegments: 10, radius: 0.012 }), [0, 0, 0]));
      for (const [cx, cz] of [[0.18, 0.92], [0.16, 1.18]]) {
        const cup = createSmoothLathe([
          [0, 0], [0.028, 0], [0.040, 0.032], [0.042, 0.068], [0.036, 0.068], [0.032, 0.024], [0, 0.014]
        ], 26, 8);
        ceramicParts.push(placeGeo(cup, [cx, 0.635, cz]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(teakParts), mats.gardenTeak));
      grp.add(new THREE.Mesh(normalizeAndMerge(ironParts), mats.gardenIron));
      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.travertine));
      grp.add(new THREE.Mesh(normalizeAndMerge(ceramicParts), mats.gardenCeramic));
      return grp;
    }
  });
  registry.spawn('garden-bench-pergola', {
    position: [14.1, evalGardenElevation(14.1, -4.65) - 0.01, -4.65],
    rotation: [0, -0.35, 0],
    parent: gardenRoot
  });

  // ==================== 6. RAISED CEDAR HERB PLANTER BEDS (REUSED ×2) ====================
  registry.register('garden-planter-bed', {
    label: '雪松高架香草种植箱与园艺器皿（复用原型）',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];
      const terraParts = [];
      const foliageParts = [];
      const metalParts = [];

      const bw = 2.45;
      const bd = 1.18;
      const bh = 0.56;
      // 4 corner posts + 16 horizontal cedar wall boards + mitered top coping rim
      for (const [px, pz] of [[-bw / 2, -bd / 2], [bw / 2, -bd / 2], [-bw / 2, bd / 2], [bw / 2, bd / 2]]) {
        woodParts.push(placeGeo(createBeveledBox(0.11, bh + 0.04, 0.11, 0.014, 4), [px, (bh + 0.04) * 0.5, pz]));
      }
      for (let r = 0; r < 4; r++) {
        const y = 0.08 + r * 0.132;
        woodParts.push(placeGeo(createBeveledBox(bw - 0.04, 0.118, 0.045, 0.008, 3), [0, y, bd / 2]));
        woodParts.push(placeGeo(createBeveledBox(bw - 0.04, 0.118, 0.045, 0.008, 3), [0, y, -bd / 2]));
        woodParts.push(placeGeo(createBeveledBox(0.045, 0.118, bd - 0.04, 0.008, 3), [-bw / 2, y, 0]));
        woodParts.push(placeGeo(createBeveledBox(0.045, 0.118, bd - 0.04, 0.008, 3), [bw / 2, y, 0]));
      }
      // Top ledge lip
      woodParts.push(placeGeo(createBeveledBox(bw + 0.16, 0.046, 0.14, 0.012, 4), [0, bh + 0.025, bd / 2]));
      woodParts.push(placeGeo(createBeveledBox(bw + 0.16, 0.046, 0.14, 0.012, 4), [0, bh + 0.025, -bd / 2]));
      woodParts.push(placeGeo(createBeveledBox(0.14, 0.046, bd + 0.16, 0.012, 4), [-bw / 2, bh + 0.025, 0]));
      woodParts.push(placeGeo(createBeveledBox(0.14, 0.046, bd + 0.16, 0.012, 4), [bw / 2, bh + 0.025, 0]));

      // Sculpted organic dark soil mound inside bed
      const soilGeo = new THREE.PlaneGeometry(bw - 0.14, bd - 0.14, 32, 16);
      soilGeo.rotateX(-Math.PI / 2);
      const sp = soilGeo.getAttribute('position');
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i);
        const z = sp.getZ(i);
        sp.setY(i, bh - 0.05 + Math.cos(x * 1.4) * Math.cos(z * 2.2) * 0.045 + Math.sin(x * 5.2 + z * 4.1) * 0.016);
      }
      soilGeo.computeVertexNormals();
      grp.add(new THREE.Mesh(soilGeo, mats.gardenSoil));

      // Lush sculpted rosemary & basil herb clusters planted in 2 neat rows
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 5; c++) {
          const hx = -0.88 + c * 0.44;
          const hz = -0.26 + r * 0.52;
          const bush = createOrganicRock(0.19, 0.22 + ((c + r) % 2) * 0.06, 0.18, 2, 15 + c * 7 + r * 11, 0.28);
          foliageParts.push(placeGeo(bush, [hx, bh + 0.12, hz]));
        }
      }

      // 2 Terracotta herb pots seated beside the planter + copper watering can on top rim
      for (const [px, pz, s] of [[bw * 0.5 + 0.28, 0.26, 1.0], [bw * 0.5 + 0.24, -0.28, 0.82]]) {
        const pot = createSmoothLathe([
          [0, 0], [0.11 * s, 0], [0.15 * s, 0.22 * s], [0.17 * s, 0.26 * s], [0.16 * s, 0.30 * s], [0.13 * s, 0.30 * s], [0.12 * s, 0.22 * s], [0, 0.18 * s]
        ], 36, 10);
        terraParts.push(placeGeo(pot, [px, 0, pz]));
        foliageParts.push(placeGeo(createOrganicRock(0.15 * s, 0.17 * s, 0.15 * s, 2, 70 + px * 5, 0.25), [px, 0.32 * s, pz]));
      }

      // Copper watering can perched on corner ledge
      const canBody = createSmoothLathe([
        [0, 0], [0.095, 0], [0.10, 0.19], [0.065, 0.22], [0.058, 0.21], [0, 0.20]
      ], 32, 10);
      metalParts.push(placeGeo(canBody, [-0.95, bh + 0.05, bd * 0.5]));
      metalParts.push(createVariableTube([
        [-0.86, bh + 0.10, bd * 0.5], [-0.74, bh + 0.22, bd * 0.5], [-0.66, bh + 0.28, bd * 0.5]
      ], { tubularSegments: 18, radialSegments: 10, radiusFn: (t) => 0.018 * (1 - t * 0.35) }));
      metalParts.push(createVariableTube([
        [-1.04, bh + 0.22, bd * 0.5], [-1.11, bh + 0.21, bd * 0.5], [-1.10, bh + 0.11, bd * 0.5], [-1.04, bh + 0.10, bd * 0.5]
      ], { tubularSegments: 18, radialSegments: 10, radius: 0.011 }));

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.gardenCedar));
      grp.add(new THREE.Mesh(normalizeAndMerge(terraParts), mats.terracotta));
      grp.add(new THREE.Mesh(normalizeAndMerge(foliageParts), mats.gardenFoliage));
      grp.add(new THREE.Mesh(normalizeAndMerge(metalParts), mats.copperAccent));
      return grp;
    }
  });
  registry.spawn('garden-planter-bed', { position: [-13.1, evalGardenElevation(-13.1, 2.15) - 0.01, 2.15], rotation: [0, 0.06, 0], parent: gardenRoot });
  registry.spawn('garden-planter-bed', { position: [-13.1, evalGardenElevation(-13.1, 4.65) - 0.01, 4.65], rotation: [0, -0.05, 0], parent: gardenRoot });

  // ==================== 7. REAR ZEN ARCHWAY / MOON TRELLIS ====================
  registry.register('garden-arch-trellis', {
    label: '后院实木拱门花架与攀缘绿藤',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const stoneParts = [];
      const woodParts = [];
      const vineParts = [];
      const span = 2.60;
      const postH = 2.15;

      // 4 Carved stone plinth column footings
      for (const sx of [-span * 0.5, span * 0.5]) {
        for (const sz of [-0.46, 0.46]) {
          stoneParts.push(placeGeo(createBeveledBox(0.32, 0.36, 0.32, 0.022, 4), [sx, 0.18, sz]));
          stoneParts.push(placeGeo(createBeveledBox(0.38, 0.08, 0.38, 0.016, 4), [sx, 0.38, sz]));
          woodParts.push(placeGeo(createBeveledBox(0.14, postH, 0.14, 0.016, 4), [sx, 0.40 + postH * 0.5, sz]));
        }
        // Side horizontal & diamond lattice rails
        for (let r = 0; r < 7; r++) {
          woodParts.push(placeGeo(createBeveledBox(0.055, 0.055, 0.88, 0.01, 3), [sx, 0.62 + r * 0.28, 0]));
        }
        for (let d = 0; d < 4; d++) {
          const cy = 0.84 + d * 0.42;
          woodParts.push(placeGeo(createBeveledBox(0.036, 0.52, 0.036, 0.008, 3), [sx, cy, 0], [0.76, 0, 0]));
          woodParts.push(placeGeo(createBeveledBox(0.036, 0.52, 0.036, 0.008, 3), [sx, cy, 0], [-0.76, 0, 0]));
        }
      }

      // 2 Curved Arch Beams spanning across top (front & back of arch depth)
      for (const sz of [-0.46, 0.46]) {
        const archPts = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          const a = Math.PI * (1 - t);
          archPts.push([Math.cos(a) * (span * 0.54), 2.52 + Math.sin(a) * 0.92, sz]);
        }
        woodParts.push(createVariableTube(archPts, { tubularSegments: 40, radialSegments: 14, radius: 0.072 }));
      }
      // 11 Overhead timber purlins linking the twin arch curves
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (0.08 + (i / 10) * 0.84);
        const ax = Math.cos(a) * (span * 0.54);
        const ay = 2.52 + Math.sin(a) * 0.92 + 0.08;
        woodParts.push(placeGeo(createBeveledBox(0.068, 0.068, 1.32, 0.012, 3), [ax, ay, 0], [0, 0, a - Math.PI * 0.5]));
      }

      // Helical climbing vines spiraling up both sides & across the arch
      for (const side of [-1, 1]) {
        const vinePts = [];
        for (let i = 0; i <= 26; i++) {
          const t = i / 26;
          if (t < 0.7) {
            const u = t / 0.7;
            const ang = u * Math.PI * 4.5;
            vinePts.push([side * (span * 0.5) + Math.cos(ang) * 0.14, 0.42 + u * 2.1, Math.sin(ang) * 0.48]);
          } else {
            const u = (t - 0.7) / 0.3;
            const a = side < 0 ? Math.PI * (1 - u * 0.5) : Math.PI * (u * 0.5);
            vinePts.push([Math.cos(a) * (span * 0.52), 2.56 + Math.sin(a) * 0.92, Math.sin(u * 8) * 0.36]);
          }
        }
        vineParts.push(createVariableTube(vinePts, { tubularSegments: 44, radialSegments: 10, radiusFn: (t) => 0.028 * (1 - t * 0.45) }));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.travertine));
      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.gardenCedar));
      grp.add(new THREE.Mesh(normalizeAndMerge(vineParts), mats.gardenFoliage));
      return grp;
    }
  });
  registry.spawn('garden-arch-trellis', { position: [-0.2, evalGardenElevation(-0.2, -7.35) - 0.01, -7.35], parent: gardenRoot });

  // ==================== 8. INTERACTIVE BASALT STONE FIREPIT (REAR COURTYARD) ====================
  let fireFlameGroup = null;
  let fireLight = null;
  const firePos = [3.85, evalGardenElevation(3.85, -5.85) - 0.01, -5.85];

  registry.register('garden-firepit', {
    label: '后院玄武岩石砌篝火炉（可点熄火焰）',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const stoneParts = [];
      const woodParts = [];
      const ironParts = [];

      // 2 staggered circular courses of 12 beveled basalt stone blocks (= 24 masonry stones!)
      const blocksPerCourse = 12;
      for (let c = 0; c < 2; c++) {
        for (let i = 0; i < blocksPerCourse; i++) {
          const a = (i / blocksPerCourse) * Math.PI * 2 + c * (Math.PI / blocksPerCourse);
          const bx = Math.cos(a) * 0.68;
          const bz = Math.sin(a) * 0.68;
          stoneParts.push(placeGeo(createBeveledBox(0.32, 0.19, 0.24, 0.024, 4), [bx, 0.10 + c * 0.195, bz], [0, -a + Math.PI * 0.5, 0]));
        }
      }
      // Carved stone cap coping ring
      const capRing = createSmoothLathe([
        [0.52, 0.39], [0.84, 0.39], [0.86, 0.44], [0.83, 0.48], [0.54, 0.48], [0.52, 0.44]
      ], 48, 8);
      stoneParts.push(capRing);

      // Cast-iron recessed fire bowl & brass spark rim
      const bowl = createSmoothLathe([
        [0, 0.16], [0.32, 0.18], [0.51, 0.34], [0.53, 0.42], [0.49, 0.42], [0.47, 0.34], [0.30, 0.20], [0, 0.18]
      ], 42, 10);
      ironParts.push(bowl);

      // Glowing ember mound inside bowl
      const emberGeo = createOrganicRock(0.40, 0.09, 0.40, 2, 133, 0.18);
      placeGeo(emberGeo, [0, 0.24, 0]);
      grp.add(new THREE.Mesh(emberGeo, mats.gardenEmberGlow));

      // 6 stacked firewood logs arranged in teepee/campfire nest
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.25;
        const pts = [
          [Math.cos(a) * 0.36, 0.26, Math.sin(a) * 0.36],
          [Math.cos(a) * 0.18, 0.41, Math.sin(a) * 0.18],
          [-Math.cos(a) * 0.08, 0.54, -Math.sin(a) * 0.08]
        ];
        woodParts.push(createVariableTube(pts, { tubularSegments: 18, radialSegments: 12, radius: 0.044 }));
      }

      // Sculpted dancing flame tongues (grouped for live animation & toggle!)
      const flames = new THREE.Group();
      flames.name = 'firepit-flames';
      const flameParts = [];
      for (let f = 0; f < 6; f++) {
        const a = (f / 6) * Math.PI * 2;
        const r = f === 0 ? 0.0 : 0.12;
        const h = f === 0 ? 0.54 : 0.36 + (f % 2) * 0.10;
        const tongue = createSmoothLathe([
          [0.002, 0], [0.085, 0.06], [0.105, 0.16], [0.068, 0.30], [0.025, h * 0.85], [0.002, h]
        ], 18, 8);
        flameParts.push(placeGeo(tongue, [Math.cos(a) * r, 0.30, Math.sin(a) * r], [0.08 * Math.sin(a), a, 0.08 * Math.cos(a)]));
      }
      const flameMesh = new THREE.Mesh(normalizeAndMerge(flameParts), mats.gardenFireGlow);
      flameMesh.userData.noShadow = true;
      flames.add(flameMesh);
      grp.add(flames);

      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.gardenStoneDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(ironParts), mats.gardenIron));
      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.gardenBark));
      return grp;
    }
  });
  const fireInst = registry.spawn('garden-firepit', { position: firePos, parent: gardenRoot });
  fireInst.traverse((o) => {
    if (o.name === 'firepit-flames') fireFlameGroup = o;
  });
  fireLight = new THREE.PointLight('#ff8432', 4.6, 8.5, 1.8);
  fireLight.position.set(firePos[0], firePos[1] + 0.92, firePos[2]);
  gardenRoot.add(fireLight);

  const toggleFirepit = (forceState = null) => {
    state.firepitOn = forceState !== null ? Boolean(forceState) : !state.firepitOn;
    if (fireFlameGroup) fireFlameGroup.visible = state.firepitOn;
    if (fireLight) fireLight.intensity = state.firepitOn ? 4.6 : 0.0;
    mats.gardenEmberGlow.emissiveIntensity = state.firepitOn ? 1.9 : 0.08;
    audio.playFireToggle(state.firepitOn);
    window.dispatchEvent(new CustomEvent('wb3d:device-change', {
      detail: { message: state.firepitOn ? '后院玄武岩篝火已点燃，暖光摇曳 🔥' : '后院篝火已熄灭' }
    }));
    return state.firepitOn;
  };
  interaction.registerInteractive(fireInst, {
    id: 'garden-firepit-ctrl',
    label: '后院玄武岩篝火石炉',
    hint: '点击点燃/熄灭',
    icon: '🔥',
    onClick: () => toggleFirepit()
  });

  // ==================== 9. SCULPTED GRANITE & BRASS PATHWAY LANTERNS (REUSED ×8) ====================
  registry.register('garden-lantern', {
    label: '花岗岩黄铜庭院景观石灯（复用原型）',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const stoneParts = [];
      const brassParts = [];

      // Carved granite plinth + lotus-turned shaft
      const shaft = createSmoothLathe([
        [0, 0], [0.24, 0], [0.23, 0.06], [0.19, 0.09], [0.16, 0.12], [0.11, 0.16],
        [0.095, 0.34], [0.14, 0.40], [0.19, 0.44], [0.19, 0.49], [0, 0.49]
      ], 56, 28);
      stoneParts.push(shaft);
      // Stepped carved octagonal stone plinth collar
      stoneParts.push(placeGeo(createBeveledBox(0.42, 0.048, 0.42, 0.012, 4), [0, 0.024, 0]));

      // Firebox platform + 4 beveled corner columns + 12 delicate brass lattice mullions
      stoneParts.push(placeGeo(createBeveledBox(0.32, 0.055, 0.32, 0.012, 4), [0, 0.515, 0]));
      stoneParts.push(placeGeo(createBeveledBox(0.34, 0.055, 0.34, 0.012, 4), [0, 0.775, 0]));
      for (const sx of [-0.125, 0.125]) {
        for (const sz of [-0.125, 0.125]) {
          brassParts.push(placeGeo(createBeveledBox(0.026, 0.24, 0.026, 0.005, 3), [sx, 0.645, sz]));
          // Corner upturned eave ornamental studs
          brassParts.push(placeGeo(createBeveledBox(0.032, 0.032, 0.032, 0.008, 3), [sx * 1.95, 0.805, sz * 1.95]));
        }
      }
      // Fine brass grid bars on all 4 lantern faces
      for (let i = -1; i <= 1; i++) {
        const off = i * 0.068;
        brassParts.push(placeGeo(createBeveledBox(0.012, 0.22, 0.012, 0.003, 3), [off, 0.645, 0.125]));
        brassParts.push(placeGeo(createBeveledBox(0.012, 0.22, 0.012, 0.003, 3), [off, 0.645, -0.125]));
        brassParts.push(placeGeo(createBeveledBox(0.012, 0.22, 0.012, 0.003, 3), [0.125, 0.645, off]));
        brassParts.push(placeGeo(createBeveledBox(0.012, 0.22, 0.012, 0.003, 3), [-0.125, 0.645, off]));
      }
      // Horizontal mid muntin ring + top brass collar
      brassParts.push(placeGeo(createBeveledBox(0.26, 0.014, 0.26, 0.004, 3), [0, 0.645, 0]));
      brassParts.push(placeGeo(createSmoothLathe([[0, 0.53], [0.11, 0.53], [0.10, 0.555], [0, 0.555]], 36, 8), [0, 0, 0]));

      // Curved pagoda granite cap + turned lotus finial
      const roofCap = createSmoothLathe([
        [0, 0.79], [0.27, 0.79], [0.29, 0.82], [0.24, 0.87], [0.15, 0.94],
        [0.08, 0.99], [0.05, 1.03], [0.065, 1.06], [0.03, 1.11], [0, 1.14]
      ], 56, 28);
      stoneParts.push(roofCap);

      // Glowing frosted warm glass inner cylinder
      const glowCore = createSmoothLathe([
        [0, 0.54], [0.095, 0.54], [0.10, 0.645], [0.095, 0.75], [0, 0.75]
      ], 36, 12);

      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.gardenStone));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassParts), mats.brassWarm));
      const coreMesh = new THREE.Mesh(glowCore, mats.gardenLanternGlow);
      coreMesh.userData.noShadow = true;
      grp.add(coreMesh);
      return grp;
    }
  });

  const lanternPositions = [
    [-3.55, 6.45],
    [ 2.25, 6.20],
    [ 8.55, 5.45],
    [11.00, 2.75],
    [15.95, 0.45],
    [12.15, -4.25],
    [ 1.55, -5.60],
    [-5.15, -5.75]
  ];
  const lanternGroup = new THREE.Group();
  lanternGroup.name = 'garden-lanterns-group';
  gardenRoot.add(lanternGroup);
  for (const [lx, lz] of lanternPositions) {
    registry.spawn('garden-lantern', {
      position: [lx, evalGardenElevation(lx, lz) - 0.01, lz],
      scale: 0.76,
      parent: lanternGroup
    });
  }
  // Register garden lantern emissives + 2 additional outdoor warm PointLights with lighting zone 'garden'
  const lanternLightFront = new THREE.PointLight('#ffca7a', 3.4, 11.5, 1.8);
  lanternLightFront.position.set(4.5, 2.1, 6.0);
  gardenRoot.add(lanternLightFront);
  const lanternLightBack = new THREE.PointLight('#ffca7a', 3.2, 12.0, 1.8);
  lanternLightBack.position.set(-1.5, 2.2, -6.2);
  gardenRoot.add(lanternLightBack);

  lighting.registerZoneFixture('garden', { light: lanternLightFront, baseIntensity: 3.4, emissiveMat: mats.gardenLanternGlow, baseEmissive: 2.35 });
  lighting.registerZoneFixture('garden', { light: lanternLightBack, baseIntensity: 3.2 });

  interaction.registerInteractive(lanternGroup, {
    id: 'garden-lanterns-toggle',
    label: '庭院 8 盏花岗岩景观石灯',
    hint: '点击开关庭院灯',
    icon: '🏮',
    onClick: () => {
      const on = lighting.toggleRoomLight('garden');
      audio.playSwitch(on);
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { message: on ? '庭院 8 盏花岗岩景观石灯已点亮 🏮' : '庭院景观石灯已关闭' }
      }));
    }
  });

  // ==================== 10. ARCHITECTURAL CEDAR LOUVER FENCE MODULE (REUSED ×13) ====================
  registry.register('garden-fence-module', {
    label: '石基雪松格栅庭院围栏（复用原型）',
    category: 'garden',
    buildFn: () => {
      const grp = new THREE.Group();
      const stoneParts = [];
      const woodParts = [];
      const brassParts = [];
      const segW = 3.36;

      // Low carved stone plinth wall + coping cap
      stoneParts.push(placeGeo(createBeveledBox(segW, 0.30, 0.24, 0.02, 4), [0, 0.15, 0]));
      stoneParts.push(placeGeo(createBeveledBox(segW + 0.04, 0.065, 0.30, 0.014, 4), [0, 0.325, 0]));
      // Left & right cedar posts + brass caps
      for (const sx of [-segW * 0.5 + 0.06, segW * 0.5 - 0.06]) {
        woodParts.push(placeGeo(createBeveledBox(0.11, 1.48, 0.11, 0.016, 4), [sx, 1.06, 0]));
        brassParts.push(placeGeo(createBeveledBox(0.135, 0.045, 0.135, 0.01, 4), [sx, 1.81, 0]));
      }
      // 9 Horizontal chamfered louver slats + center vertical stiffener + brass brackets
      for (let s = 0; s < 9; s++) {
        woodParts.push(placeGeo(createBeveledBox(segW - 0.14, 0.095, 0.032, 0.008, 4), [0, 0.48 + s * 0.145, 0]));
      }
      woodParts.push(placeGeo(createBeveledBox(0.065, 1.38, 0.055, 0.01, 3), [0, 1.08, -0.025]));
      for (const bx of [-segW * 0.5 + 0.14, segW * 0.5 - 0.14]) {
        for (const by of [0.56, 1.12, 1.62]) {
          brassParts.push(placeGeo(createBeveledBox(0.06, 0.032, 0.06, 0.006, 3), [bx, by, 0]));
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.travertine));
      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.gardenCedar));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassParts), mats.brassWarm));
      return grp;
    }
  });

  // Back wall perimeter (9 reused modules spanning X=-15.3..+15.3 at Z=-8.85) + 2 left & 2 right outer side wings
  for (let i = 0; i < 9; i++) {
    const fx = -13.44 + i * 3.36;
    registry.spawn('garden-fence-module', {
      position: [fx, 0.22, -8.82],
      rotation: [0, 0, 0],
      parent: gardenRoot
    });
  }
  for (const fz of [-7.05, -3.69]) {
    registry.spawn('garden-fence-module', { position: [-16.02, 0.22, fz], rotation: [0, Math.PI * 0.5, 0], parent: gardenRoot });
    registry.spawn('garden-fence-module', { position: [ 16.82, 0.22, fz], rotation: [0, Math.PI * 0.5, 0], parent: gardenRoot });
  }

  // ==================== 11. HARDWARE-INSTANCED BOTANICAL & LANDSCAPE DETAILS ====================
  // 11a. Stepping Stone Walkway (28 natural chamfered limestone flagstones!)
  const stepStoneShape = createRoundedRectShape(0.68, 0.48, 0.14);
  const stepStoneGeo = createBeveledExtrude(stepStoneShape, { depth: 0.055, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 10 });
  stepStoneGeo.rotateX(-Math.PI / 2);

  const pathPoints = [
    // Front curved plaza walkway from driveway -> center entrance -> right koi pond
    [-3.1, 6.2], [-2.1, 5.9], [-1.0, 5.75], [0.1, 5.65], [1.2, 5.65], [2.3, 5.65], [3.4, 5.60],
    [4.5, 5.55], [5.6, 5.45], [6.7, 5.28], [7.8, 5.05], [8.9, 4.75], [9.95, 4.30], [10.85, 3.65],
    // Path looping around right side of building toward tea bench & rear garden
    [11.35, -1.35], [11.65, -2.55], [12.05, -3.70], [11.20, -4.95], [10.05, -5.65],
    // Rear zen footpath past firepit & archway
    [8.60, -5.80], [7.15, -5.85], [5.65, -5.85], [1.95, -5.95], [0.60, -6.15],
    [-0.85, -6.15], [-2.35, -5.95], [-3.85, -5.80], [-5.35, -5.65]
  ];
  registry.registerInstancedBatch('inst-stepping-stone', {
    label: '庭院洞石步汀石板（硬件实例化）',
    category: 'instanced',
    geometry: stepStoneGeo,
    material: mats.travertine,
    transforms: pathPoints.map(([x, z], idx) => ({
      pos: [x, evalGardenElevation(x, z) + 0.025, z],
      rot: [0, Math.sin(idx * 1.1) * 0.25, 0],
      scl: [0.92 + (idx % 3) * 0.09, 1.0, 0.90 + ((idx + 1) % 3) * 0.08]
    })),
    parent: gardenRoot
  });

  // 11b. Sculpted Boxwood / Hydrangea Shrubs (36 reused instances framing house plinth & beds)
  const shrubGeo = normalizeAndMerge([
    createOrganicRock(0.46, 0.34, 0.44, 2, 210, 0.22),
    placeGeo(createOrganicRock(0.32, 0.26, 0.30, 1, 223, 0.24), [0.22, 0.06, 0.14]),
    placeGeo(createOrganicRock(0.30, 0.24, 0.30, 1, 237, 0.24), [-0.20, 0.05, -0.14])
  ]);
  const shrubCoords = [
    // Low manicured shrubs along front house plinth border (kept low Y < 0.65m so cutaway is unobstructed!)
    [-3.1, 4.35, 0.72], [-1.5, 4.30, 0.65], [0.3, 4.32, 0.68], [2.1, 4.32, 0.70], [4.1, 4.32, 0.68], [6.2, 4.30, 0.74], [8.3, 4.30, 0.76], [9.8, 4.18, 0.80],
    // Right courtyard & pond backdrop shrubs
    [10.8, 0.4, 0.85], [10.8, -1.8, 0.82], [16.1, 2.5, 0.96], [16.2, -1.4, 0.95], [16.0, -3.4, 0.92], [15.5, -6.5, 1.05], [13.2, -7.8, 0.98],
    // Left herb garden & driveway edge shrubs
    [-9.8, 4.3, 0.78], [-10.9, 6.2, 0.82], [-12.6, 6.4, 0.86], [-15.2, 3.2, 0.92], [-15.3, 0.4, 0.95], [-15.2, -3.4, 1.02], [-13.2, -6.8, 1.08],
    // Rear zen garden borders
    [-10.4, -7.8, 1.02], [-8.4, -7.6, 0.92], [-4.8, -7.9, 0.95], [-2.5, -7.8, 0.88], [2.4, -7.8, 0.90], [4.4, -7.9, 0.96], [8.2, -7.8, 1.02],
    [-8.6, -4.1, 0.82], [-5.2, -4.1, 0.78], [-1.8, -4.1, 0.80], [2.6, -4.1, 0.78], [6.8, -4.1, 0.84], [9.4, -4.1, 0.86], [13.5, 6.2, 0.88]
  ];
  registry.registerInstancedBatch('inst-garden-shrub', {
    label: '修剪黄杨与绣球灌木丛（硬件实例化）',
    category: 'instanced',
    geometry: shrubGeo,
    material: mats.gardenFoliage,
    transforms: shrubCoords.map(([x, z, s], i) => ({
      pos: [x, evalGardenElevation(x, z) + 0.16 * s, z],
      rot: [0, i * 0.9, 0],
      scl: [s, s * 0.86, s]
    })),
    parent: gardenRoot
  });

  // 11c. Multi-Petal Garden Flowers (190 colorful blooms in 5 botanical palettes!)
  const flowerParts = [];
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const pet = createSmoothLathe([[0.002, 0], [0.022, 0.018], [0.024, 0.045], [0.002, 0.058]], 8, 0);
    pet.scale(1.0, 1.0, 0.35);
    placeGeo(pet, [Math.cos(a) * 0.015, 0.08, Math.sin(a) * 0.015], [1.05, a, 0]);
    flowerParts.push(pet);
  }
  const stem = new THREE.CylinderGeometry(0.006, 0.008, 0.09, 6);
  flowerParts.push(placeGeo(stem, [0, 0.045, 0]));
  const flowerGeo = normalizeAndMerge(flowerParts);

  const flowerPalette = ['#f59db6', '#b89be8', '#ffdf8c', '#f28b74', '#fff7ee'];
  const flowerTransforms = [];
  const flowerColors = [];
  const flowerClusters = [
    [-2.4, 4.65, 1.1], [0.8, 4.65, 1.3], [4.8, 4.65, 1.3], [8.8, 4.60, 1.1],
    [11.3, 3.8, 1.2], [15.6, 3.3, 1.1], [15.4, -1.9, 1.0], [12.8, -6.2, 1.2],
    [-11.4, 5.5, 1.1], [-14.8, 1.8, 1.0], [-12.2, -5.2, 1.2], [-3.2, -7.0, 1.3], [2.4, -7.1, 1.2]
  ];
  for (const [cx, cz, rad] of flowerClusters) {
    for (let k = 0; k < 15; k++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * rad;
      const fx = cx + Math.cos(a) * d;
      const fz = cz + Math.sin(a) * d;
      // Avoid placing flowers inside koi pond water
      if (Math.hypot((fx - 13.5) / 2.35, (fz - 1.45) / 2.05) < 1.0) continue;
      flowerTransforms.push({
        pos: [fx, evalGardenElevation(fx, fz), fz],
        rot: [(rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25],
        scl: 0.85 + rng() * 0.75
      });
      flowerColors.push(flowerPalette[Math.floor(rng() * flowerPalette.length)]);
    }
  }
  registry.registerInstancedBatch('inst-garden-flower', {
    label: '四季花境多瓣花卉（硬件实例化）',
    category: 'instanced',
    geometry: flowerGeo,
    material: mats.gardenFlowerInst,
    transforms: flowerTransforms,
    colors: flowerColors,
    parent: gardenRoot,
    castShadow: false
  });

  // 11d. Curved Multi-Blade Grass Tufts (360 lush border tufts!)
  const bladeParts = [];
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + 0.2;
    const h = 0.14 + (b % 3) * 0.04;
    const blade = createVariableTube([
      [Math.cos(a) * 0.015, 0, Math.sin(a) * 0.015],
      [Math.cos(a) * 0.045, h * 0.55, Math.sin(a) * 0.045],
      [Math.cos(a) * 0.095, h, Math.sin(a) * 0.095]
    ], { tubularSegments: 5, radialSegments: 4, radiusFn: (t) => 0.013 * (1 - t * 0.88) });
    bladeParts.push(blade);
  }
  const grassTuftGeo = normalizeAndMerge(bladeParts);

  const grassTransforms = [];
  let attempts = 0;
  while (grassTransforms.length < 360 && attempts < 1400) {
    attempts++;
    const gx = -15.6 + rng() * 32.0;
    const gz = -8.4 + rng() * 15.2;
    // Skip building plinth, driveway, and koi pond interior
    if (gx > -10.35 && gx < 10.35 && gz > -3.7 && gz < 4.0) continue;
    if (gx > -9.0 && gx < -3.8 && gz > 3.4) continue;
    if (Math.hypot((gx - 13.5) / 2.45, (gz - 1.45) / 2.15) < 1.0) continue;
    grassTransforms.push({
      pos: [gx, evalGardenElevation(gx, gz) - 0.01, gz],
      rot: [0, rng() * Math.PI * 2, 0],
      scl: 0.78 + rng() * 0.72
    });
  }
  registry.registerInstancedBatch('inst-grass-tuft', {
    label: '庭院柔曲草簇（硬件实例化）',
    category: 'instanced',
    geometry: grassTuftGeo,
    material: mats.gardenGrassInst,
    transforms: grassTransforms,
    parent: gardenRoot,
    castShadow: false
  });

  // 11e. Smooth River Pebbles edging the Koi Pond & Garden Paths (120 pebbles)
  const pebbleGeo = createOrganicRock(0.11, 0.055, 0.09, 1, 305, 0.16);
  const pebbleTransforms = [];
  for (let i = 0; i < 120; i++) {
    if (i < 72) {
      // Ring around Koi Pond outer skirt
      const a = (i / 72) * Math.PI * 2 + rng() * 0.1;
      const rBoost = 1.06 + rng() * 0.18;
      const px = pondPos[0] + Math.cos(a) * 2.38 * rBoost;
      const pz = pondPos[2] + Math.sin(a) * 2.08 * rBoost;
      pebbleTransforms.push({ pos: [px, evalGardenElevation(px, pz) + 0.02, pz], rot: [0, rng() * 6.28, 0], scl: 0.65 + rng() * 0.9 });
    } else {
      // Scatter gently along rear zen path & driveway curbs
      const idx = i - 72;
      const px = -8.6 + (idx % 12) * 1.55 + (rng() - 0.5) * 0.4;
      const pz = idx < 24 ? -4.75 - rng() * 2.2 : 4.2 + rng() * 2.8;
      if (px > -8.9 && px < -3.9 && pz > 3.4) continue;
      pebbleTransforms.push({ pos: [px, evalGardenElevation(px, pz) + 0.015, pz], rot: [0, rng() * 6.28, 0], scl: 0.6 + rng() * 0.85 });
    }
  }
  registry.registerInstancedBatch('inst-garden-pebble', {
    label: '庭院鹅卵石景石（硬件实例化）',
    category: 'instanced',
    geometry: pebbleGeo,
    material: mats.gardenPebble,
    transforms: pebbleTransforms,
    parent: gardenRoot,
    castShadow: false
  });

  // ==================== LIVE GARDEN ANIMATION UPDATE ====================
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  function update(dt, elapsed, { windStrength = 0.22 } = {}) {
    // 1. Swimming Koi Fish gliding smoothly inside the pond
    for (let i = 0; i < koiSpecs.length; i++) {
      const k = koiSpecs[i];
      const ang = elapsed * k.speed + k.phase;
      const x = pondPos[0] + Math.cos(ang) * k.rx;
      const z = pondPos[2] + Math.sin(ang) * k.rz + Math.sin(ang * 2) * 0.12;
      const dx = -Math.sin(ang) * k.rx * k.speed;
      const dz = (Math.cos(ang) * k.rz + Math.cos(ang * 2) * 0.24) * k.speed;
      const yaw = Math.atan2(dx, dz) + Math.sin(elapsed * 7.5 + i * 1.7) * 0.11;
      _p.set(x, k.y + Math.sin(elapsed * 2.0 + i) * 0.012, z);
      _e.set(0, yaw, 0);
      _q.setFromEuler(_e);
      _s.setScalar(k.scl);
      _m.compose(_p, _q, _s);
      koiInstMesh.setMatrixAt(i, _m);
    }
    koiInstMesh.instanceMatrix.needsUpdate = true;

    // 2. Waterfall shimmer & expanding splash rings
    if (state.fountainOn) {
      mats.gardenWaterfall.opacity = 0.62 + Math.sin(elapsed * 9.5) * 0.08;
      for (const r of rippleRings) {
        const cyc = (elapsed * 0.65 + r.userData.phase) % 1.0;
        const sc = 0.45 + cyc * 3.1;
        r.scale.setScalar(sc);
        r.material.opacity = (1.0 - cyc) * 0.52;
      }
    }

    // 3. Flickering Firepit flames & warm dancing light
    if (state.firepitOn && fireFlameGroup && fireLight) {
      const f1 = 1.0 + Math.sin(elapsed * 14.0) * 0.12 + Math.cos(elapsed * 23.0) * 0.07;
      const f2 = 1.0 + Math.cos(elapsed * 11.5) * 0.10;
      fireFlameGroup.scale.set(f2, f1, f2);
      fireFlameGroup.rotation.y = elapsed * 0.85;
      fireLight.intensity = 4.4 + Math.sin(elapsed * 17.0) * 0.75 + Math.cos(elapsed * 29.0) * 0.35;
    }

    // 4. Organic Wind Sway on Hero Tree Canopies (225 instanced sprigs responding to live weather wind!)
    const swayAmp = 0.03 + windStrength * 0.24;
    const swayFreq = 1.35 + windStrength * 2.4;
    for (let i = 0; i < canopyAnimRecords.length; i++) {
      const rec = canopyAnimRecords[i];
      const w = Math.sin(elapsed * swayFreq + rec.phase) * swayAmp * rec.lever;
      const w2 = Math.cos(elapsed * swayFreq * 0.78 + rec.phase * 1.3) * swayAmp * rec.lever * 0.55;
      _p.set(rec.basePos.x + w, rec.basePos.y + Math.abs(w2) * 0.18, rec.basePos.z + w2);
      _e.set(rec.baseRot.x + w2 * 0.55, rec.baseRot.y, rec.baseRot.z - w * 0.72);
      _q.setFromEuler(_e);
      _s.setScalar(rec.scl);
      _m.compose(_p, _q, _s);
      canopyInstMesh.setMatrixAt(i, _m);
    }
    canopyInstMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    root: gardenRoot,
    state,
    toggleFountain,
    toggleFirepit,
    update
  };
}
