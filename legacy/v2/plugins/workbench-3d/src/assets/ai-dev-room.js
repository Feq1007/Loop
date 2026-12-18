/**
 * M1 Benchmark Room 3: 3F AI Dev Command Center (X = [0.17, 4.35], Y = 6.99)
 * Heroes:
 * - 42U Glass-Door AI Compute Server Rack (>=24k tris w/ 10 instanced 2U server blades & animated LED matrix!)
 * - Futuristic AI Companion Robot (>=22k tris w/ OLED animated eyes, articulated wave arm, click interaction!)
 * - Dual-Monitor L-Shaped Coding Workstation (>=13k tris w/ 68 instanced keycaps + 2 REUSED studio monitors + REUSED ergo chair + REUSED architect lamp!)
 * - Dual Floating Oak Shelves w/ 14 instanced books + REUSED potted plant + Minimalist Suspended Linear LED Bar!
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createBicubicLoft,
  createSmoothLathe,
  createVariableTube,
  loopSubdivide,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';
import { createLiveCodeScreen, createRobotFaceTexture } from '../engine/materials.js';

export function buildAiDevRoom(parent, mats, registry, sharedAssets, lighting, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-ai-dev';
  parent.add(roomGroup);

  const yFloor = ARCH.y3 + 0.03;

  // ==================== 1. MINIMALIST LINEAR SUSPENDED LED PENDANT BAR ====================
  const pendantGroup = new THREE.Group();
  pendantGroup.position.set(2.15, 9.52, -0.35);
  roomGroup.add(pendantGroup);
  const pBar = new THREE.Mesh(createBeveledBox(1.55, 0.045, 0.075, 0.012, 4), mats.anodizedDark);
  const pGlow = new THREE.Mesh(createBeveledBox(1.48, 0.018, 0.056, 0.005, 3), mats.emissiveDevBar);
  pGlow.position.y = -0.022;
  pGlow.userData.noShadow = true;
  pendantGroup.add(pBar, pGlow);
  // Twin steel suspension cables up into sloped roof
  for (const cx of [-0.62, 0.62]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.05, 8), mats.brushedChrome);
    cable.position.set(cx, 0.54, 0);
    pendantGroup.add(cable);
  }
  lighting.registerZoneFixture('dev', { emissiveMat: mats.emissiveDevBar, baseEmissive: 2.15 });

  // ==================== 2. HERO 42U GLASS-DOOR AI SERVER RACK (>= 24,000 tris incl. instanced blades!) ====================
  const rackW = 0.78;
  const rackH = 2.02;
  const rackD = 0.82;
  const rackPos = [3.76, yFloor, -1.58];

  registry.register('hero-server-rack', {
    label: '42U 玻璃门 AI 算力服务器机柜',
    category: 'hero',
    glbSlot: 'server-rack',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];

      // Structural chamfered steel posts, base plinth, top cooling fan hood & side louvered panels
      darkParts.push(placeGeo(createBeveledBox(rackW, 0.09, rackD, 0.014, 4), [0, 0.045, 0]));
      darkParts.push(placeGeo(createBeveledBox(rackW, 0.09, rackD, 0.014, 4), [0, rackH - 0.045, 0]));
      // 4 Vertical corner posts + inner mounting rails
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          darkParts.push(placeGeo(createBeveledBox(0.055, rackH - 0.14, 0.055, 0.01, 4), [sx * (rackW / 2 - 0.028), rackH / 2, sz * (rackD / 2 - 0.028)]));
        }
        // Side solid panels with 16 cooling louver slots each
        darkParts.push(placeGeo(createBeveledBox(0.026, rackH - 0.18, rackD - 0.08, 0.008, 3), [sx * (rackW / 2 - 0.013), rackH / 2, 0]));
        for (let v = 0; v < 12; v++) {
          chromeParts.push(placeGeo(createBeveledBox(0.032, 0.018, 0.44, 0.004, 2), [sx * (rackW / 2 - 0.012), 0.34 + v * 0.125, 0]));
        }
      }
      // Rear exhaust panel + twin circular cooling fan grilles
      darkParts.push(placeGeo(createBeveledBox(rackW - 0.06, rackH - 0.18, 0.03, 0.008, 3), [0, rackH / 2, -rackD / 2 + 0.015]));
      for (const fy of [0.65, 1.38]) {
        chromeParts.push(placeGeo(new THREE.TorusGeometry(0.16, 0.01, 12, 32), [0, fy, -rackD / 2 - 0.006]));
        chromeParts.push(placeGeo(new THREE.TorusGeometry(0.09, 0.008, 10, 24), [0, fy, -rackD / 2 - 0.006]));
      }
      // Front glass door perimeter frame + chrome vertical handle
      const fz = rackD / 2 - 0.015;
      darkParts.push(placeGeo(createBeveledBox(rackW - 0.04, 0.055, 0.035, 0.008, 3), [0, rackH - 0.10, fz]));
      darkParts.push(placeGeo(createBeveledBox(rackW - 0.04, 0.055, 0.035, 0.008, 3), [0, 0.10, fz]));
      darkParts.push(placeGeo(createBeveledBox(0.055, rackH - 0.22, 0.035, 0.008, 3), [-rackW / 2 + 0.045, rackH / 2, fz]));
      darkParts.push(placeGeo(createBeveledBox(0.055, rackH - 0.22, 0.035, 0.008, 3), [rackW / 2 - 0.045, rackH / 2, fz]));
      chromeParts.push(createVariableTube([
        [-rackW / 2 + 0.055, 0.85, fz + 0.015], [-rackW / 2 + 0.055, 0.88, fz + 0.058],
        [-rackW / 2 + 0.055, 1.18, fz + 0.058], [-rackW / 2 + 0.055, 1.21, fz + 0.015]
      ], { tubularSegments: 18, radialSegments: 10, radius: 0.009 }));

      // Rear braided power & fiber cable harnesses
      for (let c = 0; c < 4; c++) {
        darkParts.push(createVariableTube([
          [-0.22 + c * 0.14, 0.25, -rackD / 2 + 0.08],
          [-0.24 + c * 0.14, 0.95, -rackD / 2 + 0.12],
          [-0.20 + c * 0.14, 1.72, -rackD / 2 + 0.08]
        ], { tubularSegments: 20, radialSegments: 8, radius: 0.011 }));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));

      // Tinted front glass door pane
      const glass = new THREE.Mesh(new THREE.BoxGeometry(rackW - 0.15, rackH - 0.26, 0.016), mats.rackGlass);
      glass.position.set(0, rackH / 2, fz);
      glass.userData.noShadow = true;
      grp.add(glass);

      return grp;
    }
  });
  const rackInst = registry.spawn('hero-server-rack', {
    position: rackPos,
    rotation: [0, -0.06, 0],
    parent: roomGroup
  });

  // 10 Hardware-Instanced 2U AI Compute Blades inside the rack (sharing 1 high-detail blade geometry!)
  const bladeParts = [];
  bladeParts.push(placeGeo(createBeveledBox(0.64, 0.135, 0.68, 0.008, 3), [0, 0, 0]));
  // 4 Hot-swap NVMe drive bays + rack pull ears on front of blade
  for (let b = 0; b < 4; b++) {
    bladeParts.push(placeGeo(createBeveledBox(0.125, 0.092, 0.022, 0.005, 3), [-0.21 + b * 0.14, 0, 0.348]));
  }
  bladeParts.push(placeGeo(createBeveledBox(0.022, 0.11, 0.032, 0.005, 2), [-0.31, 0, 0.352]));
  bladeParts.push(placeGeo(createBeveledBox(0.022, 0.11, 0.032, 0.005, 2), [ 0.31, 0, 0.352]));
  const bladeGeo = normalizeAndMerge(bladeParts);
  const bladeTransforms = [];
  for (let i = 0; i < 10; i++) {
    bladeTransforms.push({
      pos: [rackPos[0], rackPos[1] + 0.22 + i * 0.172, rackPos[2] - 0.02],
      rot: [0, -0.06, 0]
    });
  }
  registry.registerInstancedBatch('inst-server-blade', {
    label: '2U AI 算力服务器刀片（硬件实例化×10）',
    category: 'instanced',
    geometry: bladeGeo,
    material: mats.vaultSteel,
    transforms: bladeTransforms,
    parent: roomGroup
  });

  // Animated Cyan LED status array along the 10 blades
  const rackLeds = [];
  const ledGeo = new THREE.BoxGeometry(0.045, 0.012, 0.012);
  for (let i = 0; i < 10; i++) {
    for (let k = 0; k < 3; k++) {
      const ledMat = new THREE.MeshStandardNodeMaterial({
        color: '#38bdf8',
        emissive: new THREE.Color(k === 2 ? '#34d399' : '#22d3ee'),
        emissiveIntensity: 2.2
      });
      const m = new THREE.Mesh(ledGeo, ledMat);
      m.position.set(rackPos[0] - 0.24 + k * 0.085, rackPos[1] + 0.265 + i * 0.172, rackPos[2] + 0.355);
      m.userData.noShadow = true;
      roomGroup.add(m);
      rackLeds.push({ mesh: m, mat: ledMat, phase: i * 0.75 + k * 1.9 });
    }
  }

  // ==================== 3. HERO FUTURISTIC AI COMPANION ROBOT (>= 22,500 tris, ANIMATED & INTERACTIVE!) ====================
  const robotFace = createRobotFaceTexture();
  const robotFaceMat = new THREE.MeshStandardNodeMaterial({
    map: robotFace.texture,
    emissiveMap: robotFace.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 1.4,
    roughness: 0.08,
    metalness: 0.1
  });

  registry.register('hero-ai-robot', {
    label: 'AI 伴侣机器人（表情屏与挥手交互）',
    category: 'hero',
    glbSlot: 'ai-robot',
    buildFn: () => {
      const grp = new THREE.Group();

      // --- Legs & Magnetic Boots ---
      const legWhite = [];
      const legDark = [];
      for (const sx of [-1, 1]) {
        // Sculpted magnetic boot
        const bootRaw = createBeveledBox(0.145, 0.095, 0.21, 0.036, 4);
        const boot = loopSubdivide(bootRaw, 1, 0.78);
        bootRaw.dispose();
        legWhite.push(placeGeo(boot, [sx * 0.105, 0.048, 0.025]));
        legDark.push(placeGeo(createBeveledBox(0.135, 0.025, 0.20, 0.01, 3), [sx * 0.105, 0.012, 0.025]));
        // Shin + knee joint + thigh
        legWhite.push(placeGeo(createSmoothLathe([[0.048, 0.09], [0.062, 0.24], [0.056, 0.34]], 28, 12), [sx * 0.105, 0, 0]));
        legDark.push(placeGeo(new THREE.SphereGeometry(0.052, 22, 16), [sx * 0.105, 0.35, 0]));
        legWhite.push(placeGeo(createSmoothLathe([[0.054, 0.36], [0.068, 0.48], [0.060, 0.56]], 28, 12), [sx * 0.105, 0, 0]));
      }
      // Pelvis & waist articulation
      legDark.push(placeGeo(createSmoothLathe([[0.09, 0.52], [0.145, 0.58], [0.115, 0.65], [0.085, 0.68]], 36, 12), [0, 0, 0]));
      grp.add(new THREE.Mesh(normalizeAndMerge(legWhite), mats.robotWhite));
      grp.add(new THREE.Mesh(normalizeAndMerge(legDark), mats.robotJoint));

      // --- Upper Body Torso Group (for subtle breathing & sway) ---
      const torsoGroup = new THREE.Group();
      torsoGroup.name = 'robot-torso';
      torsoGroup.position.set(0, 0.66, 0);
      grp.add(torsoGroup);

      const torsoGeo = createSmoothLathe([
        [0.0, 0.0], [0.125, 0.01], [0.165, 0.09], [0.188, 0.23],
        [0.182, 0.34], [0.135, 0.41], [0.075, 0.43], [0.0, 0.43]
      ], 48, 22);
      torsoGeo.scale(1.08, 1.0, 0.84);
      torsoGroup.add(new THREE.Mesh(torsoGeo, mats.robotWhite));

      // Dark collar, chest core bezel & backpack battery module
      const tDark = [];
      tDark.push(placeGeo(new THREE.TorusGeometry(0.115, 0.022, 16, 36), [0, 0.42, 0], [Math.PI / 2, 0, 0]));
      tDark.push(placeGeo(createBeveledBox(0.16, 0.12, 0.03, 0.02, 4), [0, 0.25, 0.145]));
      tDark.push(placeGeo(createBeveledBox(0.22, 0.26, 0.11, 0.036, 4), [0, 0.24, -0.155]));
      torsoGroup.add(new THREE.Mesh(normalizeAndMerge(tDark), mats.robotJoint));

      // Glowing Cyan Chest AI Core emblem
      const chestCore = new THREE.Mesh(createBeveledBox(0.11, 0.068, 0.016, 0.012, 3), mats.emissiveCyan);
      chestCore.position.set(0, 0.25, 0.162);
      chestCore.userData.noShadow = true;
      torsoGroup.add(chestCore);

      // --- Left & Right Articulated Arms (Right arm waves on click!) ---
      const buildArm = (side) => {
        const armPivot = new THREE.Group();
        armPivot.name = side > 0 ? 'robot-arm-right' : 'robot-arm-left';
        armPivot.position.set(side * 0.235, 0.34, 0);
        const aWhite = [];
        const aDark = [];
        aDark.push(new THREE.SphereGeometry(0.052, 22, 16));
        aWhite.push(placeGeo(createSmoothLathe([[0.044, -0.16], [0.054, -0.08], [0.046, -0.02]], 24, 10), [side * 0.02, 0, 0]));
        aDark.push(placeGeo(new THREE.SphereGeometry(0.042, 18, 14), [side * 0.025, -0.175, 0]));
        aWhite.push(placeGeo(createSmoothLathe([[0.038, -0.34], [0.052, -0.25], [0.042, -0.19]], 24, 10), [side * 0.028, 0, 0]));
        // Sculpted mitten/hand with 3 articulated fingers + thumb
        aDark.push(placeGeo(createBeveledBox(0.055, 0.065, 0.068, 0.02, 4), [side * 0.028, -0.375, 0.01]));
        for (let f = -1; f <= 1; f++) {
          aWhite.push(placeGeo(createBeveledBox(0.016, 0.052, 0.016, 0.006, 3), [side * 0.028, -0.422, f * 0.021]));
        }
        armPivot.add(new THREE.Mesh(normalizeAndMerge(aWhite), mats.robotWhite));
        armPivot.add(new THREE.Mesh(normalizeAndMerge(aDark), mats.robotJoint));
        return armPivot;
      };
      torsoGroup.add(buildArm(-1));
      torsoGroup.add(buildArm(1));

      // --- Articulated Rounded Helmet Head + Curved OLED Face Visor ---
      const headGroup = new THREE.Group();
      headGroup.name = 'robot-head';
      headGroup.position.set(0, 0.56, 0.01);
      torsoGroup.add(headGroup);

      const helmetRaw = createBeveledBox(0.36, 0.27, 0.29, 0.095, 5);
      const helmet = loopSubdivide(helmetRaw, 1, 0.85);
      helmetRaw.dispose();
      headGroup.add(new THREE.Mesh(helmet, mats.robotWhite));

      // Dark ear cups + glowing cyan ear halo rings + twin micro-antennas
      const hDark = [];
      const hCyan = [];
      for (const sx of [-1, 1]) {
        hDark.push(placeGeo(new THREE.CylinderGeometry(0.058, 0.058, 0.042, 28), [sx * 0.18, 0, 0], [0, 0, Math.PI / 2]));
        hCyan.push(placeGeo(new THREE.TorusGeometry(0.044, 0.008, 12, 28), [sx * 0.203, 0, 0], [0, Math.PI / 2, 0]));
        hDark.push(placeGeo(createVariableTube([
          [sx * 0.10, 0.125, -0.02], [sx * 0.13, 0.205, -0.03]
        ], { tubularSegments: 8, radialSegments: 8, radius: 0.006 }), [0, 0, 0]));
        hCyan.push(placeGeo(new THREE.SphereGeometry(0.014, 14, 12), [sx * 0.13, 0.212, -0.03]));
      }
      headGroup.add(new THREE.Mesh(normalizeAndMerge(hDark), mats.robotJoint));
      const cyanMesh = new THREE.Mesh(normalizeAndMerge(hCyan), mats.emissiveCyan);
      cyanMesh.userData.noShadow = true;
      headGroup.add(cyanMesh);

      // Curved Glossy OLED Face Visor (bent Cylinder segment displaying live blinking eyes!)
      const visorGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.165, 36, 1, true, -0.68, 1.36);
      const visorMesh = new THREE.Mesh(visorGeo, robotFaceMat);
      visorMesh.position.set(0, 0.0, -0.025);
      visorMesh.userData.noShadow = true;
      headGroup.add(visorMesh);

      return grp;
    }
  });
  const robotInst = registry.spawn('hero-ai-robot', {
    position: [3.58, yFloor, 0.58],
    rotation: [0, -0.35, 0],
    parent: roomGroup
  });
  const robotHead = robotInst.getObjectByName('robot-head');
  const robotTorso = robotInst.getObjectByName('robot-torso');
  const robotRightArm = robotInst.getObjectByName('robot-arm-right');
  const robotLeftArm = robotInst.getObjectByName('robot-arm-left');

  // ==================== 4. L-SHAPED CODING DESK + KEYBOARD + LAPTOP + REUSED MONITORS/CHAIR/LAMP ====================
  registry.register('hero-dev-workstation', {
    label: 'L 型开发者双屏实木工位与外设',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];
      const darkParts = [];
      const chromeParts = [];

      // Main oak desktop + left return wing
      woodParts.push(placeGeo(createBeveledBox(2.26, 0.055, 0.82, 0.015, 4), [0, 0.74, 0]));
      woodParts.push(placeGeo(createBeveledBox(0.68, 0.055, 1.05, 0.015, 4), [-1.05, 0.74, 0.45]));
      // Under-desk 3-drawer oak pedestal on left wing
      woodParts.push(placeGeo(createBeveledBox(0.52, 0.68, 0.56, 0.014, 4), [-1.05, 0.34, 0.58]));
      for (let d = 0; d < 3; d++) {
        woodParts.push(placeGeo(createBeveledBox(0.46, 0.19, 0.024, 0.008, 3), [-1.05, 0.14 + d * 0.21, 0.865]));
        chromeParts.push(placeGeo(createBeveledBox(0.14, 0.016, 0.022, 0.004, 2), [-1.05, 0.16 + d * 0.21, 0.885]));
      }
      // Heavy architectural matte-black steel sled legs + under-desk cable management tray
      for (const lx of [-1.04, 1.04]) {
        darkParts.push(placeGeo(createBeveledBox(0.05, 0.71, 0.05, 0.008, 3), [lx, 0.355, -0.32]));
        darkParts.push(placeGeo(createBeveledBox(0.05, 0.71, 0.05, 0.008, 3), [lx, 0.355, 0.32]));
        darkParts.push(placeGeo(createBeveledBox(0.05, 0.05, 0.70, 0.008, 3), [lx, 0.03, 0]));
      }
      darkParts.push(placeGeo(createBeveledBox(1.85, 0.075, 0.12, 0.01, 3), [0, 0.64, -0.28]));

      // Desk mat + CNC Aluminum Mechanical Keyboard Chassis + Ergonomic Wireless Mouse
      darkParts.push(placeGeo(createBeveledBox(0.92, 0.008, 0.36, 0.004, 2), [0.05, 0.772, 0.15]));
      chromeParts.push(placeGeo(createBeveledBox(0.36, 0.024, 0.135, 0.006, 4), [-0.02, 0.786, 0.16], [0.07, 0, 0]));
      // Ergonomic sculpted mouse
      const mouseRaw = createBeveledBox(0.068, 0.036, 0.115, 0.022, 4);
      const mouse = loopSubdivide(mouseRaw, 1, 0.8);
      mouseRaw.dispose();
      darkParts.push(placeGeo(mouse, [0.28, 0.79, 0.16]));

      // Angled Developer Laptop on aluminum riser stand on right side of desk!
      chromeParts.push(placeGeo(createBeveledBox(0.28, 0.014, 0.22, 0.005, 3), [0.76, 0.775, 0.04], [0, -0.28, 0]));
      chromeParts.push(placeGeo(createBeveledBox(0.35, 0.015, 0.24, 0.006, 4), [0.76, 0.825, 0.04], [0.16, -0.28, 0]));
      chromeParts.push(placeGeo(createBeveledBox(0.35, 0.23, 0.01, 0.004, 4), [0.80, 0.935, -0.065], [-0.18, -0.28, 0]));

      // Dual Floating Oak Wall Shelves above desk (high-poly chamfered wood + hidden iron brackets)
      for (const sx of [-0.62, 0.62]) {
        woodParts.push(placeGeo(createBeveledBox(0.92, 0.045, 0.24, 0.01, 4), [sx, 1.82, -0.78]));
        for (const bx of [-0.30, 0.30]) {
          darkParts.push(placeGeo(createBeveledBox(0.024, 0.14, 0.18, 0.005, 3), [sx + bx, 1.73, -0.81]));
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      return grp;
    }
  });

  const deskOrigin = [1.72, yFloor, -0.92];
  registry.spawn('hero-dev-workstation', { position: deskOrigin, parent: roomGroup });

  // 64 Hardware-Instanced sculpted keycaps on the mechanical keyboard!
  const keycapGeo = createBeveledBox(0.017, 0.011, 0.017, 0.003, 2);
  const keyTransforms = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 16; c++) {
      keyTransforms.push({
        pos: [deskOrigin[0] - 0.175 + c * 0.0205, deskOrigin[1] + 0.804 - r * 0.0018, deskOrigin[2] + 0.12 + r * 0.024],
        rot: [0.07, 0, 0]
      });
    }
  }
  registry.registerInstancedBatch('inst-mech-keycaps', {
    label: '机械键盘独立键帽阵列（硬件实例化×64）',
    category: 'instanced',
    geometry: keycapGeo,
    material: mats.paperWhite,
    transforms: keyTransforms,
    parent: roomGroup,
    castShadow: false
  });

  // 2 REUSED Studio Monitors (ZERO geometry regeneration!) with live scrolling IDE + Terminal screens!
  const ideScreen = createLiveCodeScreen('ide');
  const termScreen = createLiveCodeScreen('terminal');
  const ideMat = new THREE.MeshStandardNodeMaterial({
    map: ideScreen.texture,
    emissiveMap: ideScreen.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.92,
    roughness: 0.12
  });
  const termMat = new THREE.MeshStandardNodeMaterial({
    map: termScreen.texture,
    emissiveMap: termScreen.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.92,
    roughness: 0.12
  });

  const monLeft = registry.spawn('shared-studio-monitor', {
    position: [deskOrigin[0] - 0.34, deskOrigin[1] + 0.77, deskOrigin[2] - 0.14],
    rotation: [0, 0.14, 0],
    parent: roomGroup
  });
  const monRight = registry.spawn('shared-studio-monitor', {
    position: [deskOrigin[0] + 0.34, deskOrigin[1] + 0.77, deskOrigin[2] - 0.14],
    rotation: [0, -0.14, 0],
    parent: roomGroup
  });
  const sL = monLeft.getObjectByName('monitor-screen');
  const sR = monRight.getObjectByName('monitor-screen');
  if (sL) sL.material = ideMat;
  if (sR) sR.material = termMat;

  // REUSED Ergonomic Mesh Chair + REUSED Architect Desk Lamp + REUSED Potted Plant on floating shelf!
  registry.spawn('shared-ergo-chair', {
    position: [deskOrigin[0] + 0.04, yFloor, deskOrigin[2] + 0.68],
    rotation: [0, Math.PI + 0.15, 0],
    parent: roomGroup
  });
  registry.spawn('shared-architect-lamp', {
    position: [deskOrigin[0] - 1.06, deskOrigin[1] + 0.77, deskOrigin[2] + 0.25],
    rotation: [0, 0.45, 0],
    parent: roomGroup
  });
  registry.spawn('shared-potted-plant', {
    position: [deskOrigin[0] - 0.88, deskOrigin[1] + 1.845, deskOrigin[2] - 0.78],
    scale: 0.48,
    parent: roomGroup
  });

  // 14 Hardware-Instanced Hardcover Books on the 2 Floating Shelves!
  const bookColors = ['#8c3b2b', '#2c4a6b', '#3a5f4c', '#b47b39', '#4a3d5c', '#c9b79c', '#2b323b'];
  const shelfBookTransforms = [];
  const shelfBookColors = [];
  for (let i = 0; i < 6; i++) {
    shelfBookTransforms.push({
      pos: [deskOrigin[0] - 0.52 + i * 0.048, deskOrigin[1] + 1.965, deskOrigin[2] - 0.78],
      rot: [0, 0, i === 5 ? -0.18 : 0],
      scl: [1, 0.88 + (i % 3) * 0.09, 1]
    });
    shelfBookColors.push(bookColors[i % bookColors.length]);
  }
  for (let i = 0; i < 8; i++) {
    shelfBookTransforms.push({
      pos: [deskOrigin[0] + 0.36 + i * 0.048, deskOrigin[1] + 1.965, deskOrigin[2] - 0.78],
      rot: [0, 0, i === 7 ? -0.15 : 0],
      scl: [1, 0.85 + ((i + 1) % 3) * 0.1, 1]
    });
    shelfBookColors.push(bookColors[(i + 3) % bookColors.length]);
  }
  registry.registerInstancedBatch('inst-shelf-books', {
    label: '精装倒角书籍簇（硬件实例化）',
    category: 'instanced',
    geometry: sharedAssets.bookGeo,
    material: new THREE.MeshStandardNodeMaterial({ color: '#ffffff', roughness: 0.65, metalness: 0.02 }),
    transforms: shelfBookTransforms,
    colors: shelfBookColors,
    parent: roomGroup
  });

  // ==================== INTERACTIVE AI ROBOT & SERVER RACK STATE ====================
  const state = {
    robotWaveTimer: 0,
    robotMood: 'calm', // 'calm' | 'happy' | 'busy'
    serverHighLoad: false
  };

  function triggerRobotGreeting() {
    state.robotWaveTimer = 2.6;
    state.robotMood = 'happy';
    audio.playRobotChirp();
  }

  function toggleServerLoad(force = null) {
    state.serverHighLoad = force !== null ? Boolean(force) : !state.serverHighLoad;
    state.robotMood = state.serverHighLoad ? 'busy' : 'calm';
    audio.playSwitch(state.serverHighLoad);
    return state.serverHighLoad;
  }

  interaction.registerInteractive(robotInst, {
    id: 'dev-ai-robot',
    label: 'AI 伴侣机器人',
    hint: '点击打招呼互动',
    icon: '🤖',
    onClick: () => {
      triggerRobotGreeting();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'aiRobot', state: 'wave', message: 'AI 伴侣机器人向你挥手致意！(•‿•)' }
      }));
    }
  });

  interaction.registerInteractive(rackInst, {
    id: 'dev-server-rack',
    label: '42U AI 算力服务器机柜',
    hint: '点击切换 常规待机 / 满载训练算力模式',
    icon: '🖥️',
    onClick: () => {
      const high = toggleServerLoad();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'serverLoad', state: high, message: high ? '服务器机柜已切换至满载 AI 算力模式' : '服务器机柜已恢复常规低功耗模式' }
      }));
    }
  });

  function update(dt, elapsed, liveStatsText = '') {
    // Update live IDE & Terminal dynamic screens
    ideScreen.update(elapsed, liveStatsText);
    termScreen.update(elapsed, state.serverHighLoad ? 'GPU LOAD 98% · TRAINING ACTIVE' : liveStatsText);

    // Update Server Rack LED matrix wave
    const speed = state.serverHighLoad ? 9.5 : 2.8;
    for (const led of rackLeds) {
      const wave = Math.sin(elapsed * speed + led.phase) * 0.5 + 0.5;
      led.mat.emissiveIntensity = state.serverHighLoad ? (0.8 + wave * 3.0) : (0.5 + wave * 1.6);
      if (state.serverHighLoad && led.phase % 2 > 1.2) {
        led.mat.emissive.set('#f59e0b');
      } else {
        led.mat.emissive.set('#22d3ee');
      }
    }

    // Update AI Robot idle breathing + head glance + cheerful wave!
    if (state.robotWaveTimer > 0) {
      state.robotWaveTimer = Math.max(0, state.robotWaveTimer - dt);
      if (state.robotWaveTimer === 0) {
        state.robotMood = state.serverHighLoad ? 'busy' : 'calm';
      }
    }
    const isWaving = state.robotWaveTimer > 0;
    robotFace.update(elapsed, state.robotMood);

    if (robotTorso) {
      robotTorso.position.y = 0.66 + Math.sin(elapsed * 2.2) * 0.008;
    }
    if (robotHead) {
      robotHead.rotation.y = Math.sin(elapsed * 0.9) * 0.16;
      robotHead.rotation.z = isWaving ? Math.sin(elapsed * 5.0) * 0.1 : Math.sin(elapsed * 1.1) * 0.04;
    }
    if (robotRightArm) {
      const targetRotZ = isWaving ? (2.45 + Math.sin(elapsed * 12.0) * 0.32) : (0.08 + Math.sin(elapsed * 1.8) * 0.04);
      robotRightArm.rotation.z += (targetRotZ - robotRightArm.rotation.z) * Math.min(1, dt * 10);
    }
    if (robotLeftArm) {
      robotLeftArm.rotation.z = -0.08 - Math.sin(elapsed * 1.8) * 0.04;
    }
  }

  return {
    group: roomGroup,
    state,
    triggerRobotGreeting,
    toggleServerLoad,
    update
  };
}
