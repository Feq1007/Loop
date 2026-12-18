/**
 * M2 Room: 2F Personal Growth & Habit Studio (X = [2.27, 8.42], Y = 3.82)
 * Heroes (>=10,000 real triangles each):
 * - Framed Habit Tracking Whiteboard + Dark 5-Axis Capability Pentagon Radar Board + 4 Sculpted Hanging Achievement Medals
 * - Interactive Articulated Wooden Venetian Blinds on Right Window (slats tilt open/closed smoothly!)
 * - Center Study Table + Window Desk + Small Artist Easel + Reused Chair & Architect Lamp
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createReededCylinder,
  createSmoothLathe,
  createVariableTube,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';
import { createHabitBoardTexture, createRadarBoardTexture } from '../engine/screens.js';

export function buildGrowthRoom(parent, mats, registry, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-growth';
  parent.add(roomGroup);

  const yFloor = ARCH.y2 + 0.03;

  // ==================== 1. HABIT WHITEBOARD + RADAR PENTAGON BOARD + 4 SCULPTED MEDALS (>= 16,800 tris) ====================
  const habitTex = createHabitBoardTexture();
  const radarTex = createRadarBoardTexture();
  const habitMat = new THREE.MeshStandardNodeMaterial({ map: habitTex.texture, roughness: 0.45 });
  const radarMat = new THREE.MeshStandardNodeMaterial({
    map: radarTex.texture,
    emissiveMap: radarTex.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.35,
    roughness: 0.35
  });

  registry.register('hero-growth-boards-medals', {
    label: '习惯追踪白板、五维能力雷达图与荣誉奖牌墙',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const darkParts = [];
      const goldParts = [];
      const redParts = [];
      const blueParts = [];

      // Whiteboard Frame (local X = -1.15, Y = 1.65) + marker tray + 3 markers
      oakParts.push(placeGeo(createBeveledBox(1.52, 1.14, 0.045, 0.012, 4), [-1.15, 1.65, 0]));
      darkParts.push(placeGeo(createBeveledBox(1.42, 0.032, 0.075, 0.006, 3), [-1.15, 1.07, 0.045]));
      for (let m = 0; m < 3; m++) {
        redParts.push(placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.13, 14), [-1.45 + m * 0.18, 1.095, 0.055], [0, 0, Math.PI / 2]));
      }

      // Dark Radar Board Frame (local X = +0.52, Y = 1.65)
      darkParts.push(placeGeo(createBeveledBox(1.46, 1.14, 0.045, 0.012, 4), [0.52, 1.65, 0]));

      // 4 Sculpted Hanging Achievement Medals & V-Ribbons (local X = 1.55 .. 2.02, matches photo!)
      const medalCoords = [
        [1.58, 1.98, 'blue'], [1.96, 1.98, 'red'],
        [1.58, 1.48, 'red'],  [1.96, 1.48, 'blue']
      ];
      for (const [mx, my, col] of medalCoords) {
        // Wall peg
        oakParts.push(placeGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.042, 18), [mx, my + 0.18, 0.02], [Math.PI / 2, 0, 0]));
        // V-shaped folded cloth ribbon straps
        const rArr = col === 'red' ? redParts : blueParts;
        rArr.push(placeGeo(createBeveledBox(0.042, 0.24, 0.012, 0.004, 3), [mx - 0.036, my + 0.07, 0.025], [0, 0, -0.30]));
        rArr.push(placeGeo(createBeveledBox(0.042, 0.24, 0.012, 0.004, 3), [mx + 0.036, my + 0.07, 0.025], [0, 0,  0.30]));
        // Milled 48-tooth Gold Medallion with concentric embossed star bezel!
        goldParts.push(placeGeo(createReededCylinder(0.095, 0.022, 40, 0.004, 3), [mx, my - 0.06, 0.032]));
        goldParts.push(placeGeo(new THREE.TorusGeometry(0.072, 0.008, 12, 32), [mx, my - 0.06, 0.044]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(goldParts), mats.goldBullion));
      grp.add(new THREE.Mesh(normalizeAndMerge(redParts), mats.ribbonRed));
      grp.add(new THREE.Mesh(normalizeAndMerge(blueParts), mats.ribbonBlue));

      const wbPane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.04), habitMat);
      wbPane.position.set(-1.15, 1.65, 0.025);
      wbPane.userData.noShadow = true;
      grp.add(wbPane);

      const rdPane = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.04), radarMat);
      rdPane.position.set(0.52, 1.65, 0.025);
      rdPane.userData.noShadow = true;
      grp.add(rdPane);

      return grp;
    }
  });
  registry.spawn('hero-growth-boards-medals', { position: [5.52, yFloor, ARCH.zBack + 0.34], parent: roomGroup });

  // ==================== 2. INTERACTIVE WOODEN VENETIAN BLINDS ON RIGHT WINDOW (>= 11,800 tris) ====================
  const blindSlats = [];
  registry.register('hero-venetian-blinds', {
    label: '可调角度实木百叶窗帘',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const headParts = [];
      // Headrail cornice + tilt wand + woven ladder cords
      headParts.push(placeGeo(createBeveledBox(0.085, 0.072, 2.24, 0.012, 4), [0, 0.72, 0]));
      headParts.push(placeGeo(createBeveledBox(0.055, 0.032, 2.18, 0.008, 3), [0, -0.70, 0]));
      headParts.push(placeGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.92, 14), [-0.035, 0.24, 1.02]));
      for (const cz of [-0.72, 0, 0.72]) {
        headParts.push(placeGeo(new THREE.CylinderGeometry(0.003, 0.003, 1.42, 8), [0, 0.01, cz]));
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(headParts), mats.oakRafter));

      // 18 Articulated Beveled Wooden Slats (individual meshes so all slats rotate cleanly around Z!)
      const slatGeo = createBeveledBox(0.056, 0.009, 2.16, 0.003, 3);
      for (let i = 0; i < 18; i++) {
        const sy = 0.64 - i * 0.074;
        const slat = new THREE.Mesh(slatGeo, mats.oakPlinth);
        slat.position.set(0, sy, 0);
        slat.name = `blind-slat-${i}`;
        grp.add(slat);
      }
      return grp;
    }
  });
  const blindsInst = registry.spawn('hero-venetian-blinds', {
    position: [8.34, yFloor + 1.56, -0.05],
    parent: roomGroup
  });
  blindsInst.traverse((o) => {
    if (o.name && o.name.startsWith('blind-slat-')) blindSlats.push(o);
  });

  // ==================== 3. CENTER STUDY TABLE + RIGHT WINDOW DESK + MINI EASEL (>= 16,500 tris) ====================
  registry.register('hero-growth-furniture', {
    label: '成长室中心书桌、窗边书桌与小画架组',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const darkParts = [];
      const paperParts = [];

      // Center study table (local origin [0, 0, 0])
      oakParts.push(placeGeo(createBeveledBox(1.88, 0.055, 0.84, 0.015, 4), [0, 0.74, 0]));
      for (const lx of [-0.84, 0.84]) {
        for (const lz of [-0.34, 0.34]) {
          darkParts.push(placeGeo(createBeveledBox(0.048, 0.72, 0.048, 0.008, 3), [lx, 0.36, lz]));
        }
        darkParts.push(placeGeo(createBeveledBox(0.04, 0.04, 0.68, 0.006, 3), [lx, 0.14, 0]));
      }
      // Open planner notebook, stacked flashcards & woven trash basket under table
      paperParts.push(placeGeo(createBeveledBox(0.24, 0.016, 0.30, 0.004, 3), [-0.28, 0.78, 0.04], [0, 0.12, 0]));
      paperParts.push(placeGeo(createBeveledBox(0.22, 0.022, 0.28, 0.005, 3), [0.35, 0.785, -0.06], [0, -0.18, 0]));
      oakParts.push(placeGeo(createSmoothLathe([[0, 0], [0.12, 0], [0.155, 0.34], [0.145, 0.34], [0.11, 0.018], [0, 0.018]], 28, 12), [-0.52, 0, 0.08]));

      // Right Window Study Desk (local X = +2.10, Z = +0.18, faces right sunlit window!)
      const dx = 2.08, dz = 0.20;
      oakParts.push(placeGeo(createBeveledBox(0.78, 0.052, 1.62, 0.015, 4), [dx, 0.74, dz]));
      oakParts.push(placeGeo(createBeveledBox(0.68, 0.68, 0.44, 0.014, 4), [dx, 0.34, dz + 0.54]));
      for (const lx of [-0.32, 0.32]) {
        darkParts.push(placeGeo(createBeveledBox(0.045, 0.72, 0.045, 0.008, 3), [dx + lx, 0.36, dz - 0.72]));
      }
      paperParts.push(placeGeo(createBeveledBox(0.32, 0.018, 0.42, 0.004, 3), [dx + 0.04, 0.78, dz - 0.05]));

      // Small Wooden Artist Easel standing by the 2F staircase (local X = -1.92, Z = +0.28 — right where 七七 walks!)
      const ex = -1.88, ez = 0.32;
      oakParts.push(createVariableTube([[ex - 0.24, 0, ez + 0.16], [ex, 1.32, ez - 0.08]], { tubularSegments: 14, radialSegments: 10, radius: 0.018 }));
      oakParts.push(createVariableTube([[ex + 0.24, 0, ez + 0.16], [ex, 1.32, ez - 0.08]], { tubularSegments: 14, radialSegments: 10, radius: 0.018 }));
      oakParts.push(createVariableTube([[ex, 0, ez - 0.44], [ex, 1.28, ez - 0.08]], { tubularSegments: 14, radialSegments: 10, radius: 0.017 }));
      oakParts.push(placeGeo(createBeveledBox(0.56, 0.036, 0.065, 0.008, 3), [ex, 0.64, ez + 0.07]));
      paperParts.push(placeGeo(createBeveledBox(0.46, 0.58, 0.022, 0.006, 3), [ex, 0.94, ez + 0.02], [-0.18, 0, 0]));

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(paperParts), mats.paperWhite));
      return grp;
    }
  });
  registry.spawn('hero-growth-furniture', { position: [5.68, yFloor, 0.18], parent: roomGroup });

  // REUSE Shared Ergonomic Chair + Shared Architect Lamp at the window study desk (ZERO geometry rebuild!)
  registry.spawn('shared-ergo-chair', {
    position: [7.06, yFloor, 0.38],
    rotation: [0, -Math.PI / 2, 0],
    parent: roomGroup
  });
  registry.spawn('shared-architect-lamp', {
    position: [7.88, yFloor + 0.77, -0.22],
    rotation: [0, Math.PI * 0.75, 0],
    parent: roomGroup
  });

  // Interactive Venetian Blinds Tilt State (0 = open flat, 1 = tilted half, 2 = closed vertical)
  const state = { blindsMode: 0, currentAngle: 0.12 };

  function cycleBlinds() {
    state.blindsMode = (state.blindsMode + 1) % 3;
    audio.playSwitch(state.blindsMode !== 2);
    return state.blindsMode;
  }

  interaction.registerInteractive(blindsInst, {
    id: 'growth-blinds',
    label: '实木百叶窗帘',
    hint: '点击调节叶片进光角度（全开/半遮/闭合）',
    icon: '🪟',
    onClick: () => {
      const m = cycleBlinds();
      const map = ['百叶窗全开（最大采光）', '百叶窗 45° 柔光模式', '百叶窗已闭合遮光'];
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'venetianBlinds', state: m, message: map[m] }
      }));
    }
  });

  function update(dt) {
    const targets = [0.08, 0.68, 1.38];
    const targetAng = targets[state.blindsMode];
    state.currentAngle += (targetAng - state.currentAngle) * Math.min(1, dt * 8);
    for (const s of blindSlats) s.rotation.z = state.currentAngle;
  }

  return {
    group: roomGroup,
    state,
    cycleBlinds,
    updateBoardStats: (txt) => habitTex.render(txt),
    update
  };
}
