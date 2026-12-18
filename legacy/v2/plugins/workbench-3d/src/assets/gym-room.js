/**
 * M2 Room: 2F Fitness & Vitality Gym (X = [-8.42, -4.35], Y = 3.82)
 * Heroes (>=10,000 real triangles each):
 * - Commercial Smart Treadmill (animated running belt + live telemetry console + click speed control!)
 * - 3-Tier Dumbbell Rack + 12 Instanced Hex Dumbbells + Incline Weight Bench + Kettlebells + Yoga Mats + Wall Mirror
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createSmoothLathe,
  createVariableTube,
  loopSubdivide,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';
import { createTreadmillConsoleScreen } from '../engine/screens.js';

export function buildGymRoom(parent, mats, registry, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-gym';
  parent.add(roomGroup);

  const yFloor = ARCH.y2 + 0.03;

  // ==================== 1. HERO COMMERCIAL SMART TREADMILL (>= 18,000 tris, ANIMATED BELT!) ====================
  const consoleScreen = createTreadmillConsoleScreen();
  const consoleMat = new THREE.MeshStandardNodeMaterial({
    map: consoleScreen.texture,
    emissiveMap: consoleScreen.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 1.45,
    roughness: 0.14
  });

  registry.register('hero-treadmill', {
    label: '商用智能跑步机（动态履带与心率仪）',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];
      const rubberParts = [];

      // Sloped steel running deck + side anti-slip foot rails + rear/front roller drums
      darkParts.push(placeGeo(createBeveledBox(0.84, 0.12, 1.76, 0.024, 5), [0, 0.14, 0], [0.055, 0, 0]));
      for (const sx of [-0.36, 0.36]) {
        chromeParts.push(placeGeo(createBeveledBox(0.085, 0.026, 1.62, 0.008, 3), [sx, 0.215, 0.03], [0.055, 0, 0]));
      }
      // Sculpted front motor housing cowling with ventilation grilles
      darkParts.push(placeGeo(createBeveledBox(0.84, 0.22, 0.44, 0.048, 5), [0, 0.22, -0.78]));
      for (let v = 0; v < 8; v++) {
        chromeParts.push(placeGeo(createBeveledBox(0.54, 0.012, 0.014, 0.003, 2), [0, 0.25 + v * 0.014, -0.995]));
      }
      // Rear leveling feet & front transport wheels
      for (const sx of [-0.36, 0.36]) {
        rubberParts.push(placeGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 24), [sx, 0.045, -0.82], [0, 0, Math.PI / 2]));
        darkParts.push(placeGeo(createSmoothLathe([[0, 0], [0.032, 0], [0.028, 0.06], [0, 0.06]], 20, 0), [sx, 0, 0.78]));
      }

      // Swept dual upright console columns + ergonomic curved pulse-sensor handrails
      for (const sx of [-0.39, 0.39]) {
        darkParts.push(createVariableTube([
          [sx, 0.24, -0.78], [sx, 0.78, -0.72], [sx, 1.24, -0.62]
        ], { tubularSegments: 24, radialSegments: 16, radiusFn: (t) => 0.034 - t * 0.006 }));
        // Sculpted curved safety side handrail
        darkParts.push(createVariableTube([
          [sx, 1.08, -0.64], [sx, 1.02, -0.32], [sx, 0.96, -0.02]
        ], { tubularSegments: 24, radialSegments: 14, radius: 0.022 }));
        // Brushed steel heart-rate pulse contact grips
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 24), [sx * 0.75, 1.13, -0.52], [Math.PI / 2, 0, 0]));
      }
      // Front cross-bar & angled smart console cockpit w/ twin cup holders
      darkParts.push(createVariableTube([
        [-0.38, 1.12, -0.56], [-0.18, 1.14, -0.48], [0.18, 1.14, -0.48], [0.38, 1.12, -0.56]
      ], { tubularSegments: 28, radialSegments: 14, radius: 0.02 }));
      darkParts.push(placeGeo(createBeveledBox(0.84, 0.34, 0.16, 0.032, 5), [0, 1.32, -0.58], [-0.42, 0, 0]));
      for (const cx of [-0.32, 0.32]) {
        chromeParts.push(placeGeo(createSmoothLathe([[0.032, 0], [0.044, 0], [0.046, 0.08], [0.040, 0.08], [0.038, 0.01]], 24, 0), [cx, 1.16, -0.53]));
      }
      // Matte rubber running belt surface
      rubberParts.push(placeGeo(createBeveledBox(0.58, 0.022, 1.56, 0.008, 3), [0, 0.205, 0.04], [0.055, 0, 0]));

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(rubberParts), mats.rubberGymMat));

      // Live Telemetry OLED Console Display (mounted proud of the angled cockpit bezel!)
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.25), consoleMat);
      disp.position.set(0, 1.365, -0.478);
      disp.rotation.x = -0.42;
      disp.userData.noShadow = true;
      grp.add(disp);

      // Animated Running Belt Chevron Stripes Group
      const beltStripes = new THREE.Group();
      beltStripes.name = 'treadmill-belt-stripes';
      beltStripes.position.set(0, 0.219, 0.04);
      beltStripes.rotation.x = 0.055;
      grp.add(beltStripes);
      const stripeGeo = new THREE.BoxGeometry(0.50, 0.005, 0.032);
      for (let i = 0; i < 8; i++) {
        const st = new THREE.Mesh(stripeGeo, mats.cabinetGrey);
        st.position.set(0, 0, -0.68 + i * 0.195);
        st.userData.noShadow = true;
        beltStripes.add(st);
      }

      return grp;
    }
  });

  // ==================== 2. WEIGHT BENCH + DUMBBELL RACK + KETTLEBELLS + YOGA MATS + MIRROR (>= 22,000 tris) ====================
  registry.register('hero-gym-strength-suite', {
    label: '健身房卧推凳、三层哑铃架、壶铃与镜面墙组',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];
      const leatherParts = [];
      const purpleParts = [];

      // Rubber protective gym floor mat (3.25 x 3.45m)
      darkParts.push(placeGeo(createBeveledBox(3.32, 0.022, 3.42, 0.008, 3), [0, 0.011, 0]));

      // --- Adjustable Incline Weight Bench (right side: local X = +0.86, Z = 0.28) ---
      const bx = 0.88, bz = 0.28;
      darkParts.push(placeGeo(createBeveledBox(0.08, 0.08, 1.18, 0.012, 3), [bx, 0.22, bz]));
      darkParts.push(placeGeo(createBeveledBox(0.56, 0.06, 0.08, 0.012, 3), [bx, 0.05, bz + 0.56]));
      darkParts.push(placeGeo(createBeveledBox(0.56, 0.06, 0.08, 0.012, 3), [bx, 0.05, bz - 0.52]));
      darkParts.push(placeGeo(createBeveledBox(0.075, 0.36, 0.075, 0.01, 3), [bx, 0.24, bz + 0.42]));
      darkParts.push(placeGeo(createBeveledBox(0.075, 0.36, 0.075, 0.01, 3), [bx, 0.24, bz - 0.38]));
      // Foam leg roller pad bar
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 16), [bx, 0.28, bz + 0.54], [0, 0, Math.PI / 2]));
      for (const fx of [-0.14, 0.14]) {
        leatherParts.push(placeGeo(createSmoothLathe([[0, -0.075], [0.048, -0.075], [0.052, 0], [0.048, 0.075], [0, 0.075]], 24, 0), [bx + fx, 0.28, bz + 0.54], [0, 0, Math.PI / 2]));
      }
      // Loop-subdivided stitched seat & inclined backrest pads
      const sRaw = createBeveledBox(0.32, 0.075, 0.38, 0.025, 3);
      const sSm = loopSubdivide(sRaw, 1, 0.78); sRaw.dispose();
      leatherParts.push(placeGeo(sSm, [bx, 0.45, bz + 0.26]));
      const bRaw = createBeveledBox(0.30, 0.075, 0.76, 0.025, 3);
      const bSm = loopSubdivide(bRaw, 1, 0.78); bRaw.dispose();
      leatherParts.push(placeGeo(bSm, [bx, 0.68, bz - 0.26], [0.58, 0, 0]));
      // Backrest support strut
      chromeParts.push(createVariableTube([[bx, 0.24, bz - 0.36], [bx, 0.62, bz - 0.30]], { tubularSegments: 10, radialSegments: 10, radius: 0.016 }));

      // --- 3-Tier Angled Commercial Dumbbell Rack (left side: local X = -1.26, Z = 0.25) ---
      const rx = -1.28, rz = 0.25;
      for (const lz of [-0.62, 0.62]) {
        darkParts.push(createVariableTube([
          [rx - 0.24, 0.03, rz + lz], [rx - 0.20, 0.48, rz + lz], [rx - 0.14, 0.92, rz + lz]
        ], { tubularSegments: 14, radialSegments: 12, radius: 0.028 }));
        darkParts.push(createVariableTube([
          [rx + 0.24, 0.03, rz + lz], [rx + 0.16, 0.42, rz + lz], [rx + 0.08, 0.84, rz + lz]
        ], { tubularSegments: 14, radialSegments: 12, radius: 0.024 }));
        darkParts.push(placeGeo(createBeveledBox(0.52, 0.045, 0.06, 0.008, 3), [rx, 0.03, rz + lz]));
      }
      for (let t = 0; t < 3; t++) {
        const ty = 0.24 + t * 0.29;
        darkParts.push(placeGeo(createBeveledBox(0.32, 0.034, 1.28, 0.008, 3), [rx - t * 0.03, ty, rz], [0, 0, -0.22]));
      }

      // --- 2 Cast-Iron Sculpted Kettlebells (front-right of bench) ---
      for (let k = 0; k < 2; k++) {
        const kx = 1.38 + k * 0.26, kz = 0.72 + k * 0.12, kr = 0.095 - k * 0.015;
        darkParts.push(placeGeo(new THREE.SphereGeometry(kr, 28, 22), [kx, kr + 0.01, kz]));
        darkParts.push(placeGeo(new THREE.TorusGeometry(kr * 0.72, 0.018, 14, 28, Math.PI * 1.15), [kx, kr * 1.95, kz], [0, 0.4, -0.15]));
      }

      // --- 2 Rolled Purple Yoga Mats (matches reference photo!) ---
      // Flat horizontal rolled mat at front-right corner
      purpleParts.push(placeGeo(createSmoothLathe([
        [0.015, -0.32], [0.072, -0.32], [0.075, 0], [0.072, 0.32], [0.015, 0.32], [0.012, 0]
      ], 36, 0), [1.34, 0.088, 1.48], [0, 0.35, Math.PI / 2]));
      // Upright rolled mat near left wall
      purpleParts.push(placeGeo(createSmoothLathe([
        [0.015, 0], [0.068, 0], [0.07, 0.62], [0.064, 0.62], [0.056, 0.02], [0.015, 0.02]
      ], 36, 0), [-0.98, 0.02, -0.62]));

      // --- Full-Length Framed Wall Mirror on right partition wall (clears 2F Gym <-> Library doorway!) ---
      darkParts.push(placeGeo(createBeveledBox(0.045, 2.02, 1.72, 0.012, 4), [1.96, 1.24, -0.38]));

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.rubberGymMat));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(leatherParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(purpleParts), mats.fabricPurple));

      const mirrorPane = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.90, 1.60), mats.mirrorGlass);
      mirrorPane.position.set(1.935, 1.24, -0.38);
      mirrorPane.userData.noShadow = true;
      grp.add(mirrorPane);
      return grp;
    }
  });

  const gymCenter = [-6.35, yFloor, 0.05];
  registry.spawn('hero-gym-strength-suite', { position: gymCenter, parent: roomGroup });

  const treadmillInst = registry.spawn('hero-treadmill', {
    position: [-6.45, yFloor + 0.02, -0.15],
    rotation: [0, 0.08, 0],
    parent: roomGroup
  });
  const beltStripes = treadmillInst.getObjectByName('treadmill-belt-stripes');

  // 12 Hardware-Instanced Hex Dumbbells neatly racked on the 3 tiers!
  const dbParts = [
    placeGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 16), [0, 0, 0], [0, 0, Math.PI / 2]),
    placeGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.068, 6), [-0.11, 0, 0], [0, 0, Math.PI / 2]),
    placeGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.068, 6), [ 0.11, 0, 0], [0, 0, Math.PI / 2])
  ];
  const dumbbellGeo = normalizeAndMerge(dbParts);
  const dbTransforms = [];
  for (let tier = 0; tier < 3; tier++) {
    const ty = yFloor + 0.32 + tier * 0.29;
    const scl = 1.15 - tier * 0.16;
    for (let i = 0; i < 4; i++) {
      dbTransforms.push({
        pos: [gymCenter[0] - 1.28 - tier * 0.03, ty, gymCenter[2] - 0.20 + i * 0.29],
        rot: [0, 0, -0.22],
        scl: [scl, scl, scl]
      });
    }
  }
  registry.registerInstancedBatch('inst-hex-dumbbells', {
    label: '六角橡胶哑铃组（硬件实例化×12）',
    category: 'instanced',
    geometry: dumbbellGeo,
    material: mats.anodizedDark,
    transforms: dbTransforms,
    parent: roomGroup
  });

  // REUSE Shared High-Poly Potted Plant in front-left corner of Gym (matches photo!)
  registry.spawn('shared-potted-plant', { position: [-7.95, yFloor, 1.56], scale: 1.08, parent: roomGroup });

  // Interactive Treadmill Speed Mode (0 = OFF, 1 = JOG, 2 = SPRINT)
  const state = { speedMode: 1 };

  function cycleTreadmill() {
    state.speedMode = (state.speedMode + 1) % 3;
    audio.playSwitch(state.speedMode > 0);
    return state.speedMode;
  }

  interaction.registerInteractive(treadmillInst, {
    id: 'gym-treadmill',
    label: '商用智能跑步机',
    hint: '点击切换 停止 / 慢跑 / 冲刺模式',
    icon: '🏃',
    onClick: () => {
      const m = cycleTreadmill();
      const labels = ['已停止待机', 'Zone 2 慢跑模式 (7.8 km/h)', 'HIIT 冲刺模式 (12.4 km/h)'];
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'treadmill', state: m, message: `跑步机：${labels[m]}` }
      }));
    }
  });

  let beltOffset = 0;
  function update(dt, elapsed) {
    const vel = state.speedMode === 0 ? 0 : state.speedMode === 1 ? 0.85 : 1.85;
    if (vel > 0 && beltStripes) {
      beltOffset = (beltOffset + dt * vel) % 0.195;
      beltStripes.children.forEach((child, idx) => {
        child.position.z = -0.68 + idx * 0.195 + beltOffset;
      });
    }
    consoleScreen.update(elapsed, state.speedMode);
  }

  return { group: roomGroup, state, cycleTreadmill, update };
}
