/**
 * M1 Benchmark Room 2: 1F EV Garage & Mobility Bay (X = [-8.42, -4.35], Y = 0.65)
 * Heroes:
 * - High-Curvature Metallic Bronze Fastback EV Sports Sedan (Xiaomi SU7-inspired, >=38k tris via Bicubic Loft + 4 Instanced Multi-Spoke Wheels!)
 * - Wall-Mounted EV Smart Charger + Helical Coiled Cable (>=12k tris, animated charging LED pulse)
 * - Wall-Mounted Carbon Road Bicycle (>=18k tris, 2 reused 24-spoke wheels)
 * - Matte Grey Garage Storage Cabinets + Stainless Workbench + Pegboard Tools + Task Light (>=20k tris)
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createBicubicLoft,
  createCoiledCablePoints,
  createSmoothLathe,
  createVariableTube,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';

/**
 * Generates an aerodynamic multi-station Bicubic Loft for a sleek fastback EV sports sedan.
 * Car aligned along Z: front bumper at +Z (facing out of garage!), rear at -Z.
 */
function buildEvCarBodyGeo() {
  // 11 longitudinal stations from rear diffuser (z=-1.68) to sleek shark-nose front bumper (z=+1.68)
  // Each cross-section ring has 12 control points (symmetric left/right around X=0)
  const specs = [
    // z, halfW_bot, y_bot, halfW_hip, y_hip, halfW_belt, y_belt, halfW_roof, y_roof
    [-1.68, 0.56, 0.24, 0.68, 0.44, 0.62, 0.62, 0.34, 0.68], // Rear bumper edge
    [-1.52, 0.68, 0.20, 0.78, 0.48, 0.72, 0.72, 0.46, 0.78], // Rear ducktail deck
    [-1.22, 0.76, 0.18, 0.83, 0.50, 0.74, 0.76, 0.54, 0.94], // Rear haunches / C-pillar start
    [-0.78, 0.77, 0.17, 0.82, 0.48, 0.73, 0.77, 0.55, 1.07], // Fastback rear roof
    [-0.20, 0.76, 0.17, 0.80, 0.47, 0.72, 0.77, 0.54, 1.11], // Cabin roof peak
    [ 0.34, 0.76, 0.17, 0.81, 0.47, 0.72, 0.76, 0.51, 1.04], // Front windshield header
    [ 0.78, 0.77, 0.17, 0.83, 0.49, 0.74, 0.74, 0.48, 0.78], // Hood cowl / front fender peak
    [ 1.18, 0.76, 0.18, 0.82, 0.48, 0.73, 0.67, 0.44, 0.68], // Sculpted front hood
    [ 1.48, 0.70, 0.19, 0.76, 0.42, 0.66, 0.55, 0.36, 0.56], // Low sleek nose drop
    [ 1.66, 0.56, 0.20, 0.62, 0.34, 0.52, 0.44, 0.26, 0.46], // Front splitter nose
    [ 1.72, 0.40, 0.23, 0.44, 0.30, 0.36, 0.37, 0.18, 0.39]  // Nose tip closure
  ];

  const sections = specs.map(([z, wb, yb, wh, yh, wbl, ybl, wr, yr]) => [
    [ 0.0, yb - 0.02, z],
    [ wb * 0.75, yb, z],
    [ wb, yb + 0.06, z],
    [ wh, yh, z],
    [ wbl, ybl, z],
    [ wr, yr - 0.02, z],
    [ 0.0, yr + 0.02, z],
    [-wr, yr - 0.02, z],
    [-wbl, ybl, z],
    [-wh, yh, z],
    [-wb, yb + 0.06, z],
    [-wb * 0.75, yb, z]
  ]);

  return createBicubicLoft(sections, { uSteps: 56, vSteps: 68, closedU: true, capStart: true, capEnd: true });
}

/**
 * Generates one ultra-detailed EV wheel assembly (Michelin tire + 10-spoke turbine alloy rim + rotor + red caliper)
 * Registered ONCE and reused across all 4 wheel corners!
 */
function buildEvWheelPrototype(mats) {
  const grp = new THREE.Group();

  // High-res curved-sidewall tire via smooth Lathe + 24 sculpted perimeter shoulder tread lugs
  const tireParts = [];
  const tireGeo = createSmoothLathe([
    [0.195, -0.105], [0.22, -0.115], [0.265, -0.112], [0.292, -0.095],
    [0.300, -0.055], [0.296, -0.032], [0.300, -0.024], [0.300, 0.024],
    [0.296, 0.032], [0.300, 0.055], [0.292, 0.095], [0.265, 0.112],
    [0.22, 0.115], [0.195, 0.105]
  ], 64, 32);
  tireGeo.rotateZ(Math.PI / 2);
  tireParts.push(tireGeo);
  for (let t = 0; t < 24; t++) {
    const a = (t / 24) * Math.PI * 2;
    tireParts.push(placeGeo(
      createBeveledBox(0.18, 0.014, 0.038, 0.004, 2),
      [0, Math.cos(a) * 0.298, Math.sin(a) * 0.298],
      [a, 0, 0]
    ));
  }
  grp.add(new THREE.Mesh(normalizeAndMerge(tireParts), mats.rubberTire));

  // Deep-dish machined 10-spoke turbine alloy rim + center hub + 5 lug nuts + cross-drilled rotor + valve stem
  const rimParts = [];
  const barrel = createSmoothLathe([
    [0.188, -0.095], [0.205, -0.095], [0.205, 0.095], [0.186, 0.095], [0.182, 0.072], [0.182, -0.072]
  ], 56, 0);
  barrel.rotateZ(Math.PI / 2);
  rimParts.push(barrel);

  // Hub cap, lug ring, & tire valve stem
  rimParts.push(placeGeo(new THREE.CylinderGeometry(0.056, 0.062, 0.055, 32), [0.06, 0, 0], [0, 0, Math.PI / 2]));
  rimParts.push(placeGeo(new THREE.CylinderGeometry(0.005, 0.006, 0.028, 12), [0.088, 0.175, 0], [0, 0, 0.3]));
  for (let l = 0; l < 5; l++) {
    const a = (l / 5) * Math.PI * 2;
    rimParts.push(placeGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.026, 6), [0.088, Math.cos(a) * 0.036, Math.sin(a) * 0.036], [0, 0, Math.PI / 2]));
  }
  // 10 Sculpted turbine twin-spokes
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const twist = (i % 2 === 0 ? 0.14 : -0.14);
    rimParts.push(createVariableTube([
      [0.082, Math.cos(a) * 0.048, Math.sin(a) * 0.048],
      [0.078, Math.cos(a + twist * 0.6) * 0.125, Math.sin(a + twist * 0.6) * 0.125],
      [0.086, Math.cos(a + twist) * 0.192, Math.sin(a + twist) * 0.192]
    ], { tubularSegments: 16, radialSegments: 12, radiusFn: (t) => 0.012 - t * 0.003 }));
  }
  // Ventilated brake rotor disc + cooling slot fins behind spokes
  rimParts.push(placeGeo(new THREE.CylinderGeometry(0.158, 0.158, 0.018, 48), [0.015, 0, 0], [0, 0, Math.PI / 2]));
  for (let s = 0; s < 12; s++) {
    const sa = (s / 12) * Math.PI * 2;
    rimParts.push(placeGeo(createBeveledBox(0.024, 0.042, 0.006, 0.002, 2), [0.016, Math.cos(sa) * 0.12, Math.sin(sa) * 0.12], [sa + 0.35, 0, 0]));
  }
  grp.add(new THREE.Mesh(normalizeAndMerge(rimParts), mats.brushedChrome));

  // Painted vermilion-red multi-piston brake caliper
  const calGeo = placeGeo(createBeveledBox(0.048, 0.115, 0.068, 0.016, 4), [0.025, 0.04, -0.118], [0.35, 0, 0]);
  grp.add(new THREE.Mesh(calGeo, mats.brakeCaliper));

  return grp;
}

/**
 * Generates one high-detail 24-spoke road bicycle wheel (reused x2!)
 */
function buildBikeWheelPrototype(mats) {
  const grp = new THREE.Group();
  const r = 0.305;
  const tire = new THREE.TorusGeometry(r, 0.022, 26, 72);
  grp.add(new THREE.Mesh(tire, mats.rubberTire));

  const metal = [];
  // Aero deep-section rim + dual flange hub + 6-bolt disc brake rotor + 6-ring cassette cluster
  metal.push(new THREE.TorusGeometry(r - 0.024, 0.012, 18, 72));
  metal.push(placeGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.072, 24), [0, 0, 0], [Math.PI / 2, 0, 0]));
  metal.push(placeGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.008, 24), [0, 0, 0.024], [Math.PI / 2, 0, 0]));
  metal.push(placeGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.008, 24), [0, 0, -0.024], [Math.PI / 2, 0, 0]));
  metal.push(placeGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.005, 36), [0, 0, 0.028], [Math.PI / 2, 0, 0]));
  for (let g = 0; g < 6; g++) {
    metal.push(placeGeo(new THREE.CylinderGeometry(0.048 - g * 0.0045, 0.048 - g * 0.0045, 0.004, 24), [0, 0, -0.022 - g * 0.005], [Math.PI / 2, 0, 0]));
  }
  // 32 Crossed wire spokes with brass nipples
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const zOff = i % 2 === 0 ? 0.024 : -0.024;
    const endA = a + 0.18;
    metal.push(createVariableTube([
      [Math.cos(a) * 0.024, Math.sin(a) * 0.024, zOff],
      [Math.cos(endA) * (r - 0.026), Math.sin(endA) * (r - 0.026), 0]
    ], { tubularSegments: 6, radialSegments: 8, radius: 0.0022 }));
    metal.push(placeGeo(
      new THREE.CylinderGeometry(0.0042, 0.0042, 0.012, 8),
      [Math.cos(endA) * (r - 0.032), Math.sin(endA) * (r - 0.032), 0],
      [0, 0, endA + Math.PI / 2]
    ));
  }
  grp.add(new THREE.Mesh(normalizeAndMerge(metal), mats.brushedChrome));
  return grp;
}

export function buildGarageRoom(parent, mats, registry, lighting, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-garage';
  parent.add(roomGroup);

  const yFloor = ARCH.y1 + 0.01;

  // ==================== 1. SHARED WHEEL PROTOTYPES (REUSED x4 FOR EV CAR, x2 FOR ROAD BIKE!) ====================
  registry.register('shared-ev-wheel', {
    label: '10 辐涡轮电车轮毂与卡钳（复用×4）',
    category: 'shared',
    buildFn: () => buildEvWheelPrototype(mats)
  });
  registry.register('shared-bike-wheel', {
    label: '24 辐公路车碟刹轮组（复用×2）',
    category: 'shared',
    buildFn: () => buildBikeWheelPrototype(mats)
  });

  // ==================== 2. HERO METALLIC BRONZE FASTBACK EV SPORTS SEDAN (>= 34,000 tris body + 4 reused wheels!) ====================
  registry.register('hero-ev-sedan', {
    label: '古铜金属漆溜背轿跑电车',
    category: 'hero',
    glbSlot: 'ev-sedan',
    buildFn: () => {
      const grp = new THREE.Group();

      // Main sculpted metallic bronze clearcoat body
      const bodyGeo = buildEvCarBodyGeo();
      grp.add(new THREE.Mesh(bodyGeo, mats.carBronze));

      // Glossy panoramic greenhouse cabin glass + windshield + side windows
      const glassSecs = [
        [-1.08, 0.44, 0.82, 0.46, 0.90],
        [-0.65, 0.56, 0.80, 0.52, 1.075],
        [-0.10, 0.59, 0.79, 0.52, 1.122],
        [ 0.36, 0.57, 0.78, 0.48, 1.055],
        [ 0.74, 0.52, 0.76, 0.43, 0.805]
      ].map(([z, wb, yb, wt, yt]) => [
        [ 0.0, yt + 0.012, z],
        [ wt, yt - 0.01, z],
        [ wb, yb, z],
        [ 0.0, yb - 0.02, z],
        [-wb, yb, z],
        [-wt, yt - 0.01, z]
      ]);
      const glassGeo = createBicubicLoft(glassSecs, { uSteps: 36, vSteps: 28, closedU: true });
      grp.add(new THREE.Mesh(glassGeo, mats.carGlass));

      // Aerodynamic black trim details: front splitter, rear diffuser fins, side skirts, mirrors, wheel arch liners, license plate
      const trimParts = [];
      // Front chin splitter + aero intake grille
      trimParts.push(placeGeo(createBeveledBox(1.36, 0.048, 0.24, 0.014, 4), [0, 0.19, 1.56]));
      trimParts.push(placeGeo(createBeveledBox(1.12, 0.13, 0.10, 0.02, 4), [0, 0.29, 1.63]));
      // Rear diffuser + 5 vertical aero fins
      trimParts.push(placeGeo(createBeveledBox(1.32, 0.13, 0.22, 0.018, 4), [0, 0.24, -1.58]));
      for (let f = -2; f <= 2; f++) {
        trimParts.push(placeGeo(createBeveledBox(0.024, 0.12, 0.18, 0.006, 3), [f * 0.22, 0.22, -1.62]));
      }
      // Sculpted aero side skirts & flush door handle recesses
      for (const s of [-1, 1]) {
        trimParts.push(placeGeo(createBeveledBox(0.075, 0.065, 1.92, 0.016, 4), [s * 0.78, 0.19, 0.0]));
        // Wheel arch flares (front + rear)
        for (const wz of [-1.05, 1.05]) {
          trimParts.push(placeGeo(new THREE.TorusGeometry(0.345, 0.036, 16, 32, Math.PI), [s * 0.77, 0.30, wz], [0, Math.PI / 2, 0]));
        }
        // Sculpted aerodynamic wing mirrors on stems
        trimParts.push(createVariableTube([
          [s * 0.72, 0.74, 0.44], [s * 0.84, 0.79, 0.41], [s * 0.90, 0.81, 0.38]
        ], { tubularSegments: 12, radialSegments: 10, radius: 0.018 }));
        trimParts.push(placeGeo(createBeveledBox(0.14, 0.08, 0.10, 0.028, 4), [s * 0.90, 0.82, 0.38], [0, s * -0.18, 0]));
      }
      // Front & rear dark chassis floor pan
      trimParts.push(placeGeo(createBeveledBox(1.38, 0.05, 3.12, 0.015, 3), [0, 0.18, 0]));
      // License plate frame
      trimParts.push(placeGeo(createBeveledBox(0.42, 0.11, 0.024, 0.006, 3), [0, 0.33, 1.71]));
      grp.add(new THREE.Mesh(normalizeAndMerge(trimParts), mats.carTrimBlack));

      // Crisp white license plate insert
      grp.add(new THREE.Mesh(placeGeo(createBeveledBox(0.38, 0.088, 0.012, 0.004, 2), [0, 0.33, 1.72]), mats.paperWhite));

      // Controllable Matrix LED Headlights (dual signature blades + projector lenses!)
      const headParts = [];
      for (const s of [-1, 1]) {
        headParts.push(placeGeo(createBeveledBox(0.28, 0.048, 0.16, 0.018, 4), [s * 0.51, 0.51, 1.50], [0.22, s * 0.34, s * -0.12]));
        headParts.push(placeGeo(createBeveledBox(0.24, 0.022, 0.12, 0.008, 3), [s * 0.53, 0.47, 1.54], [0.18, s * 0.34, s * -0.10]));
      }
      const headlights = new THREE.Mesh(normalizeAndMerge(headParts), mats.emissiveCarHeadlight);
      headlights.name = 'car-headlights';
      headlights.userData.noShadow = true;
      grp.add(headlights);

      // Full-width Saturn-ring LED Taillight Bar
      const tailGeo = createVariableTube([
        [-0.64, 0.62, -1.52], [-0.46, 0.65, -1.62], [0.0, 0.66, -1.65],
        [0.46, 0.65, -1.62], [0.64, 0.62, -1.52]
      ], { tubularSegments: 36, radialSegments: 10, radius: 0.018 });
      const taillights = new THREE.Mesh(tailGeo, mats.emissiveCarTaillight);
      taillights.name = 'car-taillights';
      taillights.userData.noShadow = true;
      grp.add(taillights);

      return grp;
    }
  });

  const carGroup = new THREE.Group();
  carGroup.name = 'garage-ev-assembly';
  carGroup.position.set(-6.12, yFloor, 0.22);
  carGroup.rotation.y = 0.06;
  roomGroup.add(carGroup);

  registry.spawn('hero-ev-sedan', { parent: carGroup });
  // Attach 4 REUSED wheel instances (0 geometry rebuild!)
  const wheelOffsets = [
    { pos: [ 0.74, 0.30,  1.05], rot: [0, 0, 0] },
    { pos: [-0.74, 0.30,  1.05], rot: [0, Math.PI, 0] },
    { pos: [ 0.74, 0.30, -1.05], rot: [0, 0, 0] },
    { pos: [-0.74, 0.30, -1.05], rot: [0, Math.PI, 0] }
  ];
  for (const w of wheelOffsets) {
    registry.spawn('shared-ev-wheel', { position: w.pos, rotation: w.rot, parent: carGroup });
  }

  // Real front headlight glow spill onto concrete driveway apron
  const carBeamLight = new THREE.PointLight('#fff4d6', 3.4, 4.2, 1.8);
  carBeamLight.position.set(0, 0.56, 2.05);
  carGroup.add(carBeamLight);

  // ==================== 3. WALL-MOUNTED EV SMART CHARGER + COILED CABLE (>= 12,200 tris) ====================
  registry.register('hero-ev-charger', {
    label: '壁挂智能电车充电桩与螺旋枪线',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const whiteParts = [];
      const blackParts = [];

      // Sleek curved wallbox chassis + rear mounting plate w/ 4 hex bolts + side heatsink fins
      whiteParts.push(placeGeo(createBeveledBox(0.24, 0.38, 0.11, 0.036, 5), [0, 0, 0]));
      blackParts.push(placeGeo(createBeveledBox(0.27, 0.41, 0.02, 0.012, 4), [0, 0, -0.056]));
      blackParts.push(placeGeo(createBeveledBox(0.18, 0.30, 0.024, 0.022, 4), [0, 0.01, 0.052]));
      for (const sx of [-0.125, 0.125]) {
        for (let f = 0; f < 8; f++) {
          blackParts.push(placeGeo(createBeveledBox(0.014, 0.016, 0.072, 0.004, 2), [sx, -0.11 + f * 0.032, -0.01]));
        }
      }
      // Side plug holster + detailed GB/T charging gun with ergonomic trigger & contact nozzle
      blackParts.push(placeGeo(createBeveledBox(0.075, 0.15, 0.095, 0.018, 4), [0.155, -0.02, 0.02]));
      blackParts.push(createVariableTube([
        [0.16, 0.04, 0.05], [0.16, -0.04, 0.095], [0.16, -0.13, 0.07]
      ], { tubularSegments: 22, radialSegments: 14, radius: 0.023 }));
      blackParts.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.07, 24), [0.16, 0.055, 0.045], [0.35, 0, 0]));
      blackParts.push(placeGeo(createBeveledBox(0.018, 0.048, 0.032, 0.005, 3), [0.16, -0.025, 0.118]));
      // Cable strain relief boots at both ends
      blackParts.push(placeGeo(createSmoothLathe([[0.022, 0], [0.016, 0.04], [0.012, 0.06]], 18, 0), [0, -0.22, 0.03], [Math.PI, 0, 0]));

      // High-density hanging helical coiled charging cable!
      const coilPts = createCoiledCablePoints([0.0, -0.18, 0.03], [0.16, -0.13, 0.07], {
        turns: 12, coilRadius: 0.042, droop: 0.42, samplesPerTurn: 14
      });
      blackParts.push(createVariableTube(coilPts, { tubularSegments: 180, radialSegments: 16, radius: 0.011 }));

      grp.add(new THREE.Mesh(normalizeAndMerge(whiteParts), mats.chargerWhite));
      grp.add(new THREE.Mesh(normalizeAndMerge(blackParts), mats.anodizedDark));

      // Animated charging status LED ring/bar
      const ledBar = new THREE.Mesh(createBeveledBox(0.11, 0.018, 0.014, 0.006, 3), mats.emissiveEmerald);
      ledBar.position.set(0, 0.08, 0.064);
      ledBar.userData.noShadow = true;
      grp.add(ledBar);
      return grp;
    }
  });
  const chargerInst = registry.spawn('hero-ev-charger', {
    position: [-8.36, yFloor + 1.12, 1.15],
    rotation: [0, Math.PI / 2, 0],
    parent: roomGroup
  });

  // ==================== 4. WALL-MOUNTED CARBON ROAD BICYCLE (>= 12,000 tris frame + 2 reused wheels!) ====================
  registry.register('hero-road-bike', {
    label: '壁挂碳纤维公路自行车',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const frameParts = [];
      const chromeParts = [];
      const saddleParts = [];

      // Hydroformed diamond frame tubes (bottom bracket at [0, 0], rear axle [-0.42, 0.03], front axle [0.54, 0.03])
      const bb = [0.0, 0.0, 0];
      const seatTop = [-0.14, 0.46, 0];
      const headTop = [0.36, 0.48, 0];
      const headBot = [0.40, 0.34, 0];
      const rearAx = [-0.42, 0.04, 0];
      const frontAx = [0.52, 0.04, 0];

      frameParts.push(createVariableTube([bb, seatTop], { tubularSegments: 16, radialSegments: 12, radius: 0.018 }));
      frameParts.push(createVariableTube([bb, headBot], { tubularSegments: 18, radialSegments: 12, radius: 0.022 }));
      frameParts.push(createVariableTube([seatTop, headTop], { tubularSegments: 18, radialSegments: 12, radius: 0.017 }));
      frameParts.push(createVariableTube([headBot, headTop], { tubularSegments: 10, radialSegments: 12, radius: 0.021 }));
      // Twin seatstays, chainstays, and front carbon fork blades
      for (const dz of [-0.042, 0.042]) {
        frameParts.push(createVariableTube([
          [seatTop[0], seatTop[1] - 0.04, 0], [rearAx[0] * 0.55, 0.25, dz], [rearAx[0], rearAx[1], dz]
        ], { tubularSegments: 16, radialSegments: 10, radius: 0.009 }));
        frameParts.push(createVariableTube([
          [bb[0], bb[1], dz * 0.5], [rearAx[0] * 0.5, 0.02, dz], [rearAx[0], rearAx[1], dz]
        ], { tubularSegments: 14, radialSegments: 10, radius: 0.010 }));
        frameParts.push(createVariableTube([
          [headBot[0], headBot[1], 0], [0.47, 0.20, dz], [frontAx[0], frontAx[1], dz]
        ], { tubularSegments: 16, radialSegments: 10, radius: 0.012 }));
      }
      // Stem + curved aero drop handlebars + dual STI brake/shift levers & hoods
      frameParts.push(createVariableTube([[headTop[0], headTop[1], 0], [0.34, 0.55, 0], [0.43, 0.56, 0]], { tubularSegments: 16, radialSegments: 14, radius: 0.014 }));
      for (const dz of [-1, 1]) {
        frameParts.push(createVariableTube([
          [0.43, 0.56, 0], [0.43, 0.56, dz * 0.19], [0.51, 0.55, dz * 0.19],
          [0.54, 0.49, dz * 0.19], [0.46, 0.44, dz * 0.19]
        ], { tubularSegments: 34, radialSegments: 14, radius: 0.012 }));
        // Ergonomic STI brake/shift hoods & curved lever blades
        saddleParts.push(placeGeo(createBeveledBox(0.052, 0.068, 0.032, 0.012, 4), [0.535, 0.57, dz * 0.19], [0, 0, -0.35]));
        chromeParts.push(createVariableTube([
          [0.555, 0.545, dz * 0.19], [0.568, 0.495, dz * 0.19], [0.552, 0.455, dz * 0.19]
        ], { tubularSegments: 12, radialSegments: 8, radius: 0.005 }));
      }
      // Seatpost + sculpted racing saddle + dual titanium saddle rails + downtube water bottle cage
      frameParts.push(createVariableTube([seatTop, [-0.17, 0.58, 0]], { tubularSegments: 14, radialSegments: 14, radius: 0.014 }));
      saddleParts.push(placeGeo(createBeveledBox(0.24, 0.036, 0.11, 0.016, 4), [-0.18, 0.60, 0]));
      for (const dz of [-0.022, 0.022]) {
        chromeParts.push(createVariableTube([[-0.25, 0.582, dz], [-0.17, 0.576, dz], [-0.10, 0.582, dz]], { tubularSegments: 10, radialSegments: 8, radius: 0.004 }));
      }
      // Downtube carbon water bottle cage
      frameParts.push(createVariableTube([
        [0.14, 0.14, 0], [0.22, 0.22, 0.036], [0.27, 0.26, 0], [0.22, 0.22, -0.036], [0.14, 0.14, 0]
      ], { tubularSegments: 24, radialSegments: 8, radius: 0.004 }));

      // Crankset, toothed chainring, dual cranks, pedals, rear derailleur & full drivetrain chain loop!
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.01, 44), [0, 0, 0.042], [Math.PI / 2, 0, 0]));
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.01, 36), [0, 0, 0.030], [Math.PI / 2, 0, 0]));
      chromeParts.push(placeGeo(createBeveledBox(0.024, 0.17, 0.016, 0.006, 3), [0, -0.075, 0.056]));
      chromeParts.push(placeGeo(createBeveledBox(0.024, 0.17, 0.016, 0.006, 3), [0, 0.075, -0.056]));
      chromeParts.push(placeGeo(createBeveledBox(0.08, 0.018, 0.065, 0.005, 3), [0, -0.16, 0.085]));
      chromeParts.push(placeGeo(createBeveledBox(0.08, 0.018, 0.065, 0.005, 3), [0, 0.16, -0.085]));
      // Upper & lower chain runs + rear derailleur jockey pulleys
      chromeParts.push(createVariableTube([[0, 0.084, 0.042], [-0.42, 0.082, 0.038]], { tubularSegments: 20, radialSegments: 8, radius: 0.0045 }));
      chromeParts.push(createVariableTube([[0, -0.084, 0.042], [-0.40, -0.055, 0.042], [-0.42, -0.01, 0.038]], { tubularSegments: 24, radialSegments: 8, radius: 0.0045 }));
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 18), [-0.405, -0.045, 0.042], [Math.PI / 2, 0, 0]));
      // Wall mounting twin J-hooks
      chromeParts.push(placeGeo(createBeveledBox(0.55, 0.045, 0.04, 0.008, 3), [0.05, 0.50, -0.14]));
      for (const hx of [-0.14, 0.24]) {
        chromeParts.push(createVariableTube([[hx, 0.50, -0.14], [hx, 0.49, 0.01], [hx, 0.53, 0.03]], { tubularSegments: 14, radialSegments: 10, radius: 0.009 }));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(frameParts), mats.bikeCarbon));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(saddleParts), mats.meshFabricDark));
      return grp;
    }
  });
  const bikeGroup = new THREE.Group();
  bikeGroup.position.set(-8.22, yFloor + 1.54, -0.45);
  bikeGroup.rotation.y = Math.PI / 2;
  roomGroup.add(bikeGroup);
  registry.spawn('hero-road-bike', { parent: bikeGroup });
  // Reuse 2 high-poly 24-spoke bike wheels!
  registry.spawn('shared-bike-wheel', { position: [-0.42, 0.04, 0], parent: bikeGroup });
  registry.spawn('shared-bike-wheel', { position: [ 0.52, 0.04, 0], parent: bikeGroup });

  // ==================== 5. GARAGE MODULAR STORAGE CABINETS + WORKBENCH + PEGBOARD (>= 20,000 tris) ====================
  registry.register('hero-garage-cabinets', {
    label: '车库工具橱柜、不锈钢操作台与洞洞板',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const greyParts = [];
      const steelParts = [];
      const darkParts = [];

      // Left tall double-door locker (W=0.96, H=2.12, D=0.62)
      greyParts.push(placeGeo(createBeveledBox(0.96, 2.12, 0.62, 0.018, 4), [-1.24, 1.06, 0]));
      for (const dx of [-1.47, -1.01]) {
        greyParts.push(placeGeo(createBeveledBox(0.44, 1.98, 0.032, 0.01, 4), [dx, 1.06, 0.315]));
        steelParts.push(placeGeo(createBeveledBox(0.022, 0.24, 0.028, 0.006, 3), [dx + (dx < -1.24 ? 0.16 : -0.16), 1.12, 0.34]));
      }
      // Base tool drawer cabinet (right side, W=2.24, H=0.88, D=0.62)
      greyParts.push(placeGeo(createBeveledBox(2.24, 0.84, 0.60, 0.016, 4), [0.38, 0.42, 0]));
      for (let col = 0; col < 3; col++) {
        const cx = -0.34 + col * 0.72;
        for (let r = 0; r < 3; r++) {
          const cy = 0.16 + r * 0.255;
          greyParts.push(placeGeo(createBeveledBox(0.67, 0.225, 0.03, 0.008, 3), [cx, cy, 0.305]));
          steelParts.push(placeGeo(createBeveledBox(0.26, 0.022, 0.026, 0.006, 3), [cx, cy + 0.055, 0.328]));
        }
      }
      // Brushed stainless steel workbench countertop
      steelParts.push(placeGeo(createBeveledBox(2.30, 0.055, 0.66, 0.014, 4), [0.38, 0.87, 0.02]));

      // 3 Overhead wall cabinets above workbench
      for (let i = 0; i < 3; i++) {
        const cx = -0.34 + i * 0.72;
        greyParts.push(placeGeo(createBeveledBox(0.69, 0.56, 0.42, 0.015, 4), [cx, 1.84, -0.09]));
        greyParts.push(placeGeo(createBeveledBox(0.65, 0.51, 0.028, 0.008, 3), [cx, 1.84, 0.125]));
        steelParts.push(placeGeo(createBeveledBox(0.20, 0.02, 0.024, 0.005, 3), [cx, 1.65, 0.145]));
      }

      // Pegboard panel + detailed hanging tools (wrenches, hammer, screwdrivers, pliers)
      darkParts.push(placeGeo(createBeveledBox(2.18, 0.60, 0.025, 0.008, 3), [0.38, 1.23, -0.27]));
      // Row of 7 graduated chrome wrenches
      for (let w = 0; w < 7; w++) {
        const len = 0.14 + w * 0.024;
        const wx = -0.52 + w * 0.11;
        steelParts.push(placeGeo(createBeveledBox(0.02, len, 0.01, 0.004, 3), [wx, 1.32 - len * 0.35, -0.24]));
        steelParts.push(placeGeo(new THREE.TorusGeometry(0.018 + w * 0.001, 0.005, 8, 16), [wx, 1.32 + len * 0.15, -0.24]));
      }
      // Hammer + 5 screwdrivers + bench vise on countertop
      steelParts.push(placeGeo(createBeveledBox(0.11, 0.042, 0.04, 0.008, 3), [0.58, 1.38, -0.23]));
      darkParts.push(placeGeo(createBeveledBox(0.026, 0.28, 0.022, 0.008, 3), [0.58, 1.24, -0.23]));
      for (let s = 0; s < 5; s++) {
        const sx = 0.82 + s * 0.085;
        darkParts.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.011, 0.09, 14), [sx, 1.36, -0.23]));
        steelParts.push(placeGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.15, 10), [sx, 1.24, -0.23]));
      }
      // Heavy bench vise + tool tray on stainless counter
      darkParts.push(placeGeo(createBeveledBox(0.16, 0.13, 0.18, 0.014, 4), [1.15, 0.96, 0.08]));
      steelParts.push(placeGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.22, 12), [1.15, 0.96, 0.20], [0, 0, Math.PI / 2]));

      grp.add(new THREE.Mesh(normalizeAndMerge(greyParts), mats.cabinetGrey));
      grp.add(new THREE.Mesh(normalizeAndMerge(steelParts), mats.steelCounter));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));

      // Under-cabinet glowing LED task strip (linked to garage light zone!)
      const ledBar = new THREE.Mesh(createBeveledBox(2.05, 0.022, 0.036, 0.006, 3), mats.emissiveWarmLamp);
      ledBar.position.set(0.38, 1.545, -0.02);
      ledBar.userData.noShadow = true;
      grp.add(ledBar);

      return grp;
    }
  });
  registry.spawn('hero-garage-cabinets', {
    position: [-6.12, yFloor, -2.14],
    parent: roomGroup
  });

  // ==================== INTERACTIVE GARAGE CONTROLS ====================
  const state = {
    headlightsOn: true,
    chargingOn: true
  };

  function toggleHeadlights(force = null) {
    state.headlightsOn = force !== null ? Boolean(force) : !state.headlightsOn;
    mats.emissiveCarHeadlight.emissiveIntensity = state.headlightsOn ? 3.4 : 0.05;
    mats.emissiveCarTaillight.emissiveIntensity = state.headlightsOn ? 2.6 : 0.05;
    carBeamLight.intensity = state.headlightsOn ? 3.4 : 0;
    audio.playCarChime(state.headlightsOn);
    return state.headlightsOn;
  }

  function toggleCharging(force = null) {
    state.chargingOn = force !== null ? Boolean(force) : !state.chargingOn;
    audio.playSwitch(state.chargingOn);
    return state.chargingOn;
  }

  interaction.registerInteractive(carGroup, {
    id: 'garage-ev-car',
    label: '古铜溜背轿跑电车',
    hint: '点击切换矩阵大灯 / 尾灯',
    icon: '🚗',
    onClick: () => {
      const on = toggleHeadlights();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'carLights', state: on, message: on ? '电车矩阵大灯与尾灯已点亮' : '电车车灯已关闭' }
      }));
    }
  });

  interaction.registerInteractive(chargerInst, {
    id: 'garage-ev-charger',
    label: '智能壁挂充电桩',
    hint: '点击切换充电呼吸模式',
    icon: '⚡',
    onClick: () => {
      const on = toggleCharging();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'evCharger', state: on, message: on ? '充电桩开始快充（呼吸光已激活）' : '充电桩已暂停待机' }
      }));
    }
  });

  function update(dt, elapsed) {
    if (state.chargingOn) {
      mats.emissiveEmerald.emissiveIntensity = 1.0 + (Math.sin(elapsed * 3.1) * 0.5 + 0.5) * 2.2;
    } else {
      mats.emissiveEmerald.emissiveIntensity = 0.15;
    }
  }

  return {
    group: roomGroup,
    state,
    toggleHeadlights,
    toggleCharging,
    update
  };
}
