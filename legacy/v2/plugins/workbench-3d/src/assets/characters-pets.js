/**
 * Living Characters & Pets (all >= 10,000 real triangles with smooth organic curvature):
 * - 美短银虎斑猫“七七” (2F Growth Studio beside staircase & easel, clickable purr & tail perk!)
 * - 三花猫“糖糖” (1F Cozy Living Room lounging on rug, clickable purr & cozy stretch!)
 * - 开发者主角 (Stylized collector-grade avatar, switchable across 5 rooms or hidden for 100% pure-architecture shot!)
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
import { createCatFurTexture } from '../engine/screens.js';

function buildSculptedCatHead(furMat, mats, eyeColorHex = '#d99b32') {
  const headGrp = new THREE.Group();
  const furParts = [];
  const pinkParts = [];
  const darkParts = [];

  // Smooth Loop-subdivided rounded feline cranium + plump cheek muzzle puffs
  const craniumRaw = createBeveledBox(0.165, 0.145, 0.165, 0.068, 3);
  const cranium = loopSubdivide(craniumRaw, 2, 0.85); craniumRaw.dispose();
  furParts.push(placeGeo(cranium, [0, 0, 0]));
  for (const sx of [-0.026, 0.026]) {
    furParts.push(placeGeo(new THREE.SphereGeometry(0.032, 18, 14), [sx, -0.024, 0.072]));
  }
  // Sculpted upright pointed cat ears + inner pink ear hollows
  for (const sx of [-1, 1]) {
    const ear = createSmoothLathe([[0, 0.075], [0.012, 0.06], [0.032, 0.02], [0.040, 0], [0, 0]], 20, 10);
    ear.scale(0.85, 1.0, 0.55);
    furParts.push(placeGeo(ear, [sx * 0.056, 0.052, -0.008], [0.12, sx * -0.18, sx * -0.26]));
    const inner = createSmoothLathe([[0, 0.052], [0.018, 0.012], [0.024, 0], [0, 0]], 14, 0);
    inner.scale(0.75, 1.0, 0.35);
    pinkParts.push(placeGeo(inner, [sx * 0.056, 0.054, 0.004], [0.12, sx * -0.18, sx * -0.26]));
  }
  // Cute triangular pink nose
  pinkParts.push(placeGeo(new THREE.SphereGeometry(0.012, 14, 10), [0, -0.012, 0.095]));

  // 6 Fine whisker filaments
  for (const sx of [-1, 1]) {
    for (const dy of [-0.012, 0, 0.012]) {
      darkParts.push(createVariableTube([
        [sx * 0.042, -0.022 + dy * 0.5, 0.076],
        [sx * 0.115, -0.024 + dy * 1.4, 0.068]
      ], { tubularSegments: 8, radialSegments: 6, radius: 0.0018 }));
    }
  }
  // Glossy almond feline eyes + dark vertical pupils
  const eyeMat = new THREE.MeshPhysicalNodeMaterial({
    color: eyeColorHex,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0
  });
  const eyeParts = [];
  for (const sx of [-0.038, 0.038]) {
    eyeParts.push(placeGeo(new THREE.SphereGeometry(0.017, 18, 14), [sx, 0.010, 0.072]));
    darkParts.push(placeGeo(new THREE.SphereGeometry(0.009, 14, 10), [sx, 0.010, 0.085], [0, 0, 0], [0.6, 1.15, 0.6]));
  }

  headGrp.add(new THREE.Mesh(normalizeAndMerge(furParts), furMat));
  headGrp.add(new THREE.Mesh(normalizeAndMerge(pinkParts), new THREE.MeshStandardNodeMaterial({ color: '#e6a5a5', roughness: 0.65 })));
  headGrp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
  headGrp.add(new THREE.Mesh(normalizeAndMerge(eyeParts), eyeMat));
  return headGrp;
}

export function buildCharactersAndPets(parent, mats, registry, interaction, audio) {
  const group = new THREE.Group();
  group.name = 'living-characters-pets';
  parent.add(group);

  // ==================== 1. 美短银虎斑猫“七七” (2F Growth Studio, >= 14,000 tris!) ====================
  const tabbyMat = new THREE.MeshStandardNodeMaterial({
    map: createCatFurTexture('tabby'),
    roughness: 0.84,
    metalness: 0.0
  });

  registry.register('hero-cat-qiqi', {
    label: '美短银虎斑猫“七七”（2F 成长室互动）',
    category: 'hero',
    glbSlot: 'cat-qiqi',
    buildFn: () => {
      const grp = new THREE.Group();
      const bodyParts = [];

      // Sculpted strolling feline body via Bicubic Loft (aligned along +Z forward)
      const stations = [
        [-0.22, 0.045, 0.25], [-0.16, 0.088, 0.255], [-0.06, 0.095, 0.245],
        [ 0.05, 0.092, 0.250], [ 0.15, 0.088, 0.268], [ 0.21, 0.055, 0.285]
      ];
      const secs = stations.map(([z, r, cy]) => {
        const ring = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          ring.push([Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 1.05, z]);
        }
        return ring;
      });
      bodyParts.push(createBicubicLoft(secs, { uSteps: 36, vSteps: 32, closedU: true }));

      // 4 Sculpted walking legs + rounded cushioned paws (subtle stride pose matching photo!)
      const legSpecs = [
        { x: -0.052, z:  0.14, stride:  0.04 },
        { x:  0.052, z:  0.14, stride: -0.03 },
        { x: -0.055, z: -0.14, stride: -0.04 },
        { x:  0.055, z: -0.14, stride:  0.035 }
      ];
      for (const l of legSpecs) {
        bodyParts.push(createVariableTube([
          [l.x, 0.23, l.z],
          [l.x, 0.12, l.z + l.stride * 0.5],
          [l.x, 0.025, l.z + l.stride]
        ], { tubularSegments: 16, radialSegments: 14, radiusFn: (t) => 0.032 - t * 0.010 }));
        bodyParts.push(placeGeo(new THREE.SphereGeometry(0.025, 16, 12), [l.x, 0.022, l.z + l.stride + 0.012], [0, 0, 0], [0.95, 0.72, 1.25]));
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(bodyParts), tabbyMat));

      // Articulated Head Pivot
      const head = buildSculptedCatHead(tabbyMat, mats, '#79a854');
      head.name = 'qiqi-head';
      head.position.set(0, 0.315, 0.235);
      grp.add(head);

      // Articulated Upright S-Curved Tabby Tail!
      const tailPivot = new THREE.Group();
      tailPivot.name = 'qiqi-tail';
      tailPivot.position.set(0, 0.265, -0.20);
      grp.add(tailPivot);
      const tailGeo = createVariableTube([
        [0, 0, 0], [0, 0.06, -0.08], [0, 0.18, -0.11], [0, 0.29, -0.06], [0, 0.34, -0.09]
      ], { tubularSegments: 28, radialSegments: 14, radiusFn: (t) => 0.024 - t * 0.008 });
      tailPivot.add(new THREE.Mesh(tailGeo, tabbyMat));

      return grp;
    }
  });

  const qiqiInst = registry.spawn('hero-cat-qiqi', {
    position: [3.68, ARCH.y2 + 0.03, 0.96],
    rotation: [0, Math.PI * 0.42, 0],
    scale: 1.18,
    parent: group
  });
  const qiqiHead = qiqiInst.getObjectByName('qiqi-head');
  const qiqiTail = qiqiInst.getObjectByName('qiqi-tail');

  // ==================== 2. 三花猫“糖糖” (1F Cozy Living Room, >= 13,800 tris!) ====================
  const calicoMat = new THREE.MeshStandardNodeMaterial({
    map: createCatFurTexture('calico'),
    roughness: 0.85,
    metalness: 0.0
  });

  registry.register('hero-cat-tangtang', {
    label: '三花猫“糖糖”（1F 客厅互动）',
    category: 'hero',
    glbSlot: 'cat-tangtang',
    buildFn: () => {
      const grp = new THREE.Group();
      const bodyParts = [];

      // Cozy loafing / curled lounging body via Bicubic Loft + tucked paws
      const stations = [
        [-0.21, 0.048, 0.07], [-0.13, 0.105, 0.095], [0.0, 0.118, 0.105],
        [ 0.12, 0.105, 0.105], [ 0.19, 0.068, 0.12]
      ];
      const secs = stations.map(([z, r, cy]) => {
        const ring = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const yOff = Math.sin(a) < 0 ? Math.sin(a) * r * 0.65 : Math.sin(a) * r * 0.92;
          ring.push([Math.cos(a) * r * 1.15, Math.max(0.01, cy + yOff), z]);
        }
        return ring;
      });
      bodyParts.push(createBicubicLoft(secs, { uSteps: 36, vSteps: 30, closedU: true }));
      // Cute tucked front paws peeking out beneath chest
      for (const sx of [-0.052, 0.052]) {
        bodyParts.push(placeGeo(new THREE.SphereGeometry(0.032, 18, 14), [sx, 0.025, 0.195], [0, 0, 0], [0.95, 0.65, 1.4]));
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(bodyParts), calicoMat));

      const head = buildSculptedCatHead(calicoMat, mats, '#e09d38');
      head.name = 'tangtang-head';
      head.position.set(0.01, 0.188, 0.175);
      head.rotation.set(0.12, -0.25, 0.06);
      grp.add(head);

      // Curled resting tail hugging the flank
      const tailPivot = new THREE.Group();
      tailPivot.name = 'tangtang-tail';
      tailPivot.position.set(0, 0.055, -0.18);
      grp.add(tailPivot);
      const tailGeo = createVariableTube([
        [0, 0, 0], [0.09, -0.01, -0.04], [0.15, -0.015, 0.06], [0.14, -0.01, 0.17]
      ], { tubularSegments: 26, radialSegments: 14, radiusFn: (t) => 0.025 - t * 0.008 });
      tailPivot.add(new THREE.Mesh(tailGeo, calicoMat));

      return grp;
    }
  });

  const tangInst = registry.spawn('hero-cat-tangtang', {
    position: [6.88, ARCH.y1 + 0.058, 0.94],
    rotation: [0, -0.65, 0],
    scale: 1.24,
    parent: group
  });
  const tangHead = tangInst.getObjectByName('tangtang-head');
  const tangTail = tangInst.getObjectByName('tangtang-tail');

  // ==================== 3. DEVELOPER AVATAR (SWITCHABLE ACROSS 5 ROOMS OR HIDDEN, >= 18,000 tris!) ====================
  registry.register('hero-dev-avatar', {
    label: '工作台开发者主角（可换 5 房间 / 一键隐藏）',
    category: 'hero',
    glbSlot: 'dev-avatar',
    buildFn: () => {
      const grp = new THREE.Group();
      const hoodieParts = [];
      const pantsParts = [];
      const skinParts = [];
      const hairParts = [];
      const shoeParts = [];
      const metalParts = [];

      // --- Sculpted Sneakers & Slim Trousers (height 0 .. 0.86m) ---
      for (const sx of [-0.105, 0.105]) {
        // Detailed designer sneaker
        const shRaw = createBeveledBox(0.105, 0.085, 0.22, 0.032, 3);
        const shSm = loopSubdivide(shRaw, 1, 0.78); shRaw.dispose();
        shoeParts.push(placeGeo(shSm, [sx, 0.045, 0.035]));
        // Tapered trouser leg via Smooth Lathe
        pantsParts.push(placeGeo(createSmoothLathe([
          [0.052, 0.08], [0.062, 0.42], [0.078, 0.72], [0.084, 0.86]
        ], 28, 12), [sx, 0, 0]));
      }
      // Pelvis / waist
      pantsParts.push(placeGeo(createBeveledBox(0.32, 0.18, 0.21, 0.065, 4), [0, 0.84, 0]));

      // --- Sculpted Hoodie Torso + Collar Hood + Kangaroo Pocket (height 0.86 .. 1.38m) ---
      const tRaw = createBeveledBox(0.38, 0.50, 0.24, 0.085, 3);
      const tSm = loopSubdivide(tRaw, 2, 0.8); tRaw.dispose();
      hoodieParts.push(placeGeo(tSm, [0, 1.12, 0]));
      // Draped hood around neck + drawstrings
      hoodieParts.push(placeGeo(new THREE.TorusGeometry(0.115, 0.042, 16, 36), [0, 1.34, -0.02], [Math.PI / 2 + 0.18, 0, 0]));
      shoeParts.push(createVariableTube([[-0.045, 1.32, 0.11], [-0.048, 1.18, 0.125]], { tubularSegments: 10, radialSegments: 8, radius: 0.005 }));
      shoeParts.push(createVariableTube([[ 0.045, 1.32, 0.11], [ 0.048, 1.18, 0.125]], { tubularSegments: 10, radialSegments: 8, radius: 0.005 }));

      // --- Neck, Smooth Stylized Head, Parted Dark Hair & Minimalist Glasses ---
      skinParts.push(placeGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.11, 24), [0, 1.40, 0]));
      const headRaw = createBeveledBox(0.20, 0.23, 0.21, 0.088, 3);
      const headSm = loopSubdivide(headRaw, 2, 0.86); headRaw.dispose();
      skinParts.push(placeGeo(headSm, [0, 1.535, 0.005]));
      // Subtle ears
      for (const sx of [-0.102, 0.102]) {
        skinParts.push(placeGeo(new THREE.SphereGeometry(0.024, 14, 10), [sx, 1.53, -0.005], [0, 0, 0], [0.55, 1.0, 0.75]));
      }
      // Sculpted voluminous hair cap + swept side fringe
      const hairRaw = createBeveledBox(0.225, 0.145, 0.23, 0.068, 3);
      const hairSm = loopSubdivide(hairRaw, 2, 0.84); hairRaw.dispose();
      hairParts.push(placeGeo(hairSm, [0, 1.61, -0.015], [-0.12, 0, 0]));
      hairParts.push(placeGeo(createBeveledBox(0.20, 0.14, 0.08, 0.036, 4), [0, 1.54, -0.095]));

      // Minimalist metallic spectacles (bridge + twin rims + temples)
      for (const sx of [-0.046, 0.046]) {
        metalParts.push(placeGeo(new THREE.TorusGeometry(0.028, 0.004, 10, 28), [sx, 1.54, 0.108]));
        metalParts.push(createVariableTube([[sx * 1.65, 1.54, 0.10], [sx * 2.1, 1.54, 0.01]], { tubularSegments: 8, radialSegments: 6, radius: 0.003 }));
      }
      metalParts.push(placeGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.032, 8), [0, 1.54, 0.112], [0, 0, Math.PI / 2]));

      // Articulated Arms (pivoted at shoulders for subtle typing / thinking idle gesture!)
      const makeArm = (side) => {
        const piv = new THREE.Group();
        piv.name = side < 0 ? 'avatar-arm-left' : 'avatar-arm-right';
        piv.position.set(side * 0.23, 1.30, 0);
        const sleeve = createVariableTube([
          [0, 0, 0], [side * 0.04, -0.22, 0.04], [side * 0.02, -0.40, 0.16]
        ], { tubularSegments: 22, radialSegments: 16, radiusFn: (t) => 0.052 - t * 0.012 });
        const hand = placeGeo(new THREE.SphereGeometry(0.036, 18, 14), [side * 0.02, -0.43, 0.20], [0, 0, 0], [0.85, 0.72, 1.15]);
        piv.add(new THREE.Mesh(sleeve, mats.hoodieNavy));
        piv.add(new THREE.Mesh(hand, mats.skinWarm));
        return piv;
      };
      grp.add(makeArm(-1));
      grp.add(makeArm(1));

      grp.add(new THREE.Mesh(normalizeAndMerge(hoodieParts), mats.hoodieNavy));
      grp.add(new THREE.Mesh(normalizeAndMerge(pantsParts), mats.pantsCharcoal));
      grp.add(new THREE.Mesh(normalizeAndMerge(skinParts), mats.skinWarm));
      grp.add(new THREE.Mesh(normalizeAndMerge(hairParts), mats.hairDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(shoeParts), mats.paperWhite));
      grp.add(new THREE.Mesh(normalizeAndMerge(metalParts), mats.anodizedDark));
      return grp;
    }
  });

  const avatarStations = {
    dev:      { label: '3F 开发室', pos: [2.72, ARCH.y3 + 0.03, -0.18], rotY: -0.62 },
    library:  { label: '2F 书房',   pos: [-0.72, ARCH.y2 + 0.03, -0.65], rotY: 0.42 },
    workshop: { label: '1F 工坊',   pos: [-2.68, ARCH.y1 + 0.04, -0.78], rotY: -0.82 },
    gym:      { label: '2F 健身房', pos: [-5.62, ARCH.y2 + 0.05, -0.58], rotY: 0.38 },
    living:   { label: '1F 客厅',   pos: [6.05, ARCH.y1 + 0.04,  0.58], rotY: 0.65 }
  };

  const avatarInst = registry.spawn('hero-dev-avatar', {
    position: avatarStations.dev.pos,
    rotation: [0, avatarStations.dev.rotY, 0],
    parent: group
  });
  const avArmL = avatarInst.getObjectByName('avatar-arm-left');
  const avArmR = avatarInst.getObjectByName('avatar-arm-right');

  // ==================== INTERACTIVE PETTING & AVATAR STATION SWITCHING ====================
  const state = {
    qiqiHappyTimer: 0,
    tangHappyTimer: 0,
    avatarStation: 'dev' // 'dev' | 'library' | 'workshop' | 'gym' | 'living' | 'hidden'
  };

  function petQiqi() {
    state.qiqiHappyTimer = 3.2;
    audio.playCatPurr();
  }

  function petTangtang() {
    state.tangHappyTimer = 3.2;
    audio.playCatPurr();
  }

  function setAvatarStation(stationKey) {
    state.avatarStation = stationKey;
    if (stationKey === 'hidden') {
      avatarInst.visible = false;
      audio.playSwitch(false);
      return 'hidden';
    }
    const st = avatarStations[stationKey] || avatarStations.dev;
    avatarInst.visible = true;
    avatarInst.position.set(...st.pos);
    avatarInst.rotation.set(0, st.rotY, 0);
    audio.playSwitch(true);
    return stationKey;
  }

  interaction.registerInteractive(qiqiInst, {
    id: 'pet-cat-qiqi',
    label: '美短银虎斑“七七”',
    hint: '点击撸猫（呼噜+翘尾巴）',
    icon: '🐱',
    onClick: () => {
      petQiqi();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'qiqi', state: 'purr', message: '美短“七七”开心地翘起尾巴蹭了蹭你！(=^･ω･^=)' }
      }));
    }
  });

  interaction.registerInteractive(tangInst, {
    id: 'pet-cat-tangtang',
    label: '三花猫“糖糖”',
    hint: '点击撸猫（呼噜+伸懒腰）',
    icon: '🐈',
    onClick: () => {
      petTangtang();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'tangtang', state: 'purr', message: '三花“糖糖”在客厅地毯上舒服地发出呼噜声~ (=^-ω-^=)' }
      }));
    }
  });

  interaction.registerInteractive(avatarInst, {
    id: 'char-dev-avatar',
    label: '工作台开发者主角',
    hint: '点击切换至下一个房间工位',
    icon: '🧑🏻‍💻',
    onClick: () => {
      const order = ['dev', 'library', 'workshop', 'gym', 'living'];
      const next = order[(order.indexOf(state.avatarStation) + 1) % order.length];
      setAvatarStation(next);
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'avatar', state: next, message: `开发者主角已前往：${avatarStations[next].label}` }
      }));
    }
  });

  function update(dt, elapsed) {
    // Animate 七七 (breathing, gentle stroll head look, lively S-tail sway + happy perk!)
    if (state.qiqiHappyTimer > 0) state.qiqiHappyTimer = Math.max(0, state.qiqiHappyTimer - dt);
    const qHappy = state.qiqiHappyTimer > 0;
    if (qiqiHead) {
      qiqiHead.rotation.y = Math.sin(elapsed * 1.1) * 0.22;
      qiqiHead.rotation.z = qHappy ? Math.sin(elapsed * 6.0) * 0.16 : Math.sin(elapsed * 0.7) * 0.04;
    }
    if (qiqiTail) {
      qiqiTail.rotation.z = Math.sin(elapsed * (qHappy ? 9.0 : 2.6)) * (qHappy ? 0.36 : 0.18);
      qiqiTail.rotation.x = qHappy ? 0.18 : 0.0;
    }

    // Animate 糖糖 (cozy breathing scale, sleepy head bob, gentle tail tip wag!)
    if (state.tangHappyTimer > 0) state.tangHappyTimer = Math.max(0, state.tangHappyTimer - dt);
    const tHappy = state.tangHappyTimer > 0;
    tangInst.scale.y = 1.24 + Math.sin(elapsed * 2.0) * 0.025;
    if (tangHead) {
      tangHead.rotation.x = tHappy ? -0.14 : (0.12 + Math.sin(elapsed * 1.2) * 0.04);
      tangHead.rotation.y = -0.25 + Math.sin(elapsed * (tHappy ? 4.5 : 0.8)) * (tHappy ? 0.22 : 0.08);
    }
    if (tangTail) {
      tangTail.rotation.y = Math.sin(elapsed * (tHappy ? 7.5 : 1.9)) * (tHappy ? 0.28 : 0.10);
    }

    // Animate Developer Avatar subtle breathing & hand gestures
    if (avatarInst.visible) {
      if (avArmL) avArmL.rotation.x = -0.28 + Math.sin(elapsed * 2.4) * 0.08;
      if (avArmR) avArmR.rotation.x = -0.32 + Math.cos(elapsed * 2.8) * 0.09;
    }
  }

  return {
    group,
    state,
    avatarStations,
    petQiqi,
    petTangtang,
    setAvatarStation,
    update
  };
}
