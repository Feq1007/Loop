/**
 * M2 Room: 2F Library & Financial Study Lounge (X = [-4.13, 2.05], Y = 3.82)
 * Heroes (>=10,000 real triangles each):
 * - Floor-to-Ceiling L-Wrapped Walnut Bookshelf System + Brass Rail & Leaning Wooden Library Ladder + 184 Instanced Hardcover Books!
 * - Cozy Cream Tufted Reading Armchair + Draped Throw Blanket + Side Table + Low Coffee Table + Woven Rug
 * - 65" Wall-Mounted Financial K-Line Monitor (Live Animated Candlesticks!) + Fluted Media Console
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
import { createFinancialKlineScreen } from '../engine/screens.js';

export function buildLibraryRoom(parent, mats, registry, sharedAssets, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-library';
  parent.add(roomGroup);

  const yFloor = ARCH.y2 + 0.03;

  // ==================== 1. L-WRAPPED FLOOR-TO-CEILING BOOKSHELVES + ROLLING LADDER (>= 22,500 tris) ====================
  registry.register('hero-library-bookshelf', {
    label: '通顶实木 L 型大书墙与滚轮木滑梯',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];
      const brassParts = [];

      const H = 2.74, D = 0.44;
      // Back wall bookcase section (W = 3.16m, X = -1.58 .. +1.58 at Z = 0)
      woodParts.push(placeGeo(createBeveledBox(3.22, 0.10, D + 0.06, 0.016, 4), [0, H - 0.05, 0.02])); // Crown molding
      woodParts.push(placeGeo(createBeveledBox(3.18, 0.12, D + 0.03, 0.014, 4), [0, 0.06, 0.01])); // Plinth base
      woodParts.push(placeGeo(createBeveledBox(3.16, H - 0.10, 0.03, 0.008, 3), [0, H / 2, -D / 2 + 0.015]));
      // 5 Vertical dividers + 6 horizontal shelves
      for (let c = 0; c <= 4; c++) {
        const vx = -1.56 + c * 0.78;
        woodParts.push(placeGeo(createBeveledBox(0.048, H - 0.12, D, 0.01, 3), [vx, H / 2, 0]));
      }
      for (let s = 1; s <= 6; s++) {
        const sy = 0.12 + s * 0.39;
        woodParts.push(placeGeo(createBeveledBox(3.12, 0.036, D - 0.02, 0.008, 3), [0, sy, 0.01]));
      }

      // Left-wall wrap bookcase return (local X = -1.62, Z = 0.25 .. 2.75)
      const leftD = 2.48;
      woodParts.push(placeGeo(createBeveledBox(D + 0.04, 0.10, leftD + 0.06, 0.016, 4), [-1.62, H - 0.05, 1.48]));
      woodParts.push(placeGeo(createBeveledBox(D + 0.02, 0.12, leftD, 0.014, 4), [-1.62, 0.06, 1.48]));
      for (let c = 0; c <= 3; c++) {
        const vz = 0.26 + c * 0.81;
        woodParts.push(placeGeo(createBeveledBox(D, H - 0.12, 0.048, 0.01, 3), [-1.62, H / 2, vz]));
      }
      for (let s = 1; s <= 6; s++) {
        const sy = 0.12 + s * 0.39;
        woodParts.push(placeGeo(createBeveledBox(D - 0.02, 0.036, leftD - 0.06, 0.008, 3), [-1.62, sy, 1.48]));
      }

      // Brass Overhead Sliding Ladder Rail + Mounting Standoffs
      brassParts.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 3.12, 20), [0, 2.38, D / 2 + 0.075], [0, 0, Math.PI / 2]));
      for (let b = 0; b < 5; b++) {
        brassParts.push(placeGeo(createBeveledBox(0.026, 0.042, 0.085, 0.006, 3), [-1.45 + b * 0.72, 2.38, D / 2 + 0.035]));
      }

      // Leaning Wooden Rolling Library Ladder (angled cleanly on left-center of bookshelf!)
      const lx = -0.68;
      const ladderPitch = -0.24;
      for (const rx of [-0.19, 0.19]) {
        woodParts.push(placeGeo(createBeveledBox(0.045, 2.52, 0.075, 0.012, 4), [lx + rx, 1.24, D / 2 + 0.36], [ladderPitch, 0, 0]));
        // Top curved brass rail hook + bottom rubber/brass roller wheel
        brassParts.push(createVariableTube([
          [lx + rx, 2.40, D / 2 + 0.04], [lx + rx, 2.46, D / 2 + 0.075], [lx + rx, 2.38, D / 2 + 0.11]
        ], { tubularSegments: 14, radialSegments: 10, radius: 0.01 }));
        brassParts.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 20), [lx + rx, 0.03, D / 2 + 0.65], [0, 0, Math.PI / 2]));
      }
      for (let r = 0; r < 8; r++) {
        const t = (r + 1) / 9;
        woodParts.push(placeGeo(createBeveledBox(0.38, 0.028, 0.08, 0.008, 3), [lx, 0.08 + t * 2.32, D / 2 + 0.66 - t * 0.58]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.walnutDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassParts), mats.brassWarm));
      return grp;
    }
  });

  const shelfOrigin = [-2.28, yFloor, -2.26];
  registry.spawn('hero-library-bookshelf', { position: shelfOrigin, parent: roomGroup });

  // ~180 Hardware-Instanced Beveled Hardcover Books REUSING sharedAssets.bookGeo (HUGE reuse ratio boost!)
  const palette = ['#8f3a2b', '#2b4764', '#385d4b', '#b8833e', '#523b59', '#c8b496', '#72462e', '#343a42', '#9e623d'];
  const libBookTransforms = [];
  const libBookColors = [];
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // Populate back bookcase (4 bays x 5 shelves x 7 books = 140 books)
  for (let bay = 0; bay < 4; bay++) {
    const bayX0 = shelfOrigin[0] - 1.50 + bay * 0.78;
    for (let shelf = 0; shelf < 5; shelf++) {
      const sy = yFloor + 0.255 + shelf * 0.39;
      let cursorX = bayX0;
      for (let b = 0; b < 7; b++) {
        const thick = 0.042 + rand() * 0.022;
        const hScl = 0.80 + rand() * 0.34;
        const tilt = (b === 6 && rand() > 0.55) ? -0.18 : 0;
        libBookTransforms.push({
          pos: [cursorX + thick * 0.5, sy + (hScl - 1) * 0.11, shelfOrigin[2] + 0.04 + (rand() - 0.5) * 0.03],
          rot: [0, 0, tilt],
          scl: [thick / 0.042, hScl, 0.92 + rand() * 0.18]
        });
        libBookColors.push(palette[Math.floor(rand() * palette.length)]);
        cursorX += thick + 0.008;
      }
    }
  }
  // Populate left return bookcase (3 bays x 4 shelves x 4 books = 48 books)
  for (let bay = 0; bay < 3; bay++) {
    const bayZ0 = shelfOrigin[2] + 0.36 + bay * 0.81;
    for (let shelf = 0; shelf < 4; shelf++) {
      const sy = yFloor + 0.255 + shelf * 0.39;
      for (let b = 0; b < 4; b++) {
        const hScl = 0.82 + rand() * 0.32;
        libBookTransforms.push({
          pos: [shelfOrigin[0] - 1.56, sy + (hScl - 1) * 0.11, bayZ0 + b * 0.072],
          rot: [0, Math.PI / 2, 0],
          scl: [1.1, hScl, 1.0]
        });
        libBookColors.push(palette[Math.floor(rand() * palette.length)]);
      }
    }
  }
  registry.registerInstancedBatch('inst-shelf-books', {
    label: '精装倒角书籍簇（硬件实例化）',
    category: 'instanced',
    geometry: sharedAssets.bookGeo,
    material: new THREE.MeshStandardNodeMaterial({ color: '#ffffff', roughness: 0.65, metalness: 0.02 }),
    transforms: libBookTransforms,
    colors: libBookColors,
    parent: roomGroup
  });

  // ==================== 2. COZY CREAM TUFTED READING ARMCHAIR + TABLES + RUG (>= 19,500 tris) ====================
  registry.register('hero-library-lounge', {
    label: '书房奶油单人阅读沙发、圆边几与茶几组',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const creamParts = [];
      const woodParts = [];
      const rugParts = [];

      // Woven cream area rug
      rugParts.push(placeGeo(createBeveledBox(3.45, 0.018, 2.35, 0.008, 3), [0.55, 0.009, 0.0]));

      // Cozy Tufted Winged Reading Armchair (local origin [0, 0, 0], turned slightly toward coffee table & TV!)
      const seatRaw = createBeveledBox(0.76, 0.22, 0.72, 0.075, 3);
      const seatSm = loopSubdivide(seatRaw, 1, 0.82); seatRaw.dispose();
      creamParts.push(placeGeo(seatSm, [0, 0.34, 0.04]));

      // Plump rolled winged backrest via Bicubic Loft
      const bSecs = [
        [[-0.38, 0.36, -0.18], [-0.42, 0.36, -0.32], [0, 0.36, -0.36], [0.42, 0.36, -0.32], [0.38, 0.36, -0.18], [0, 0.36, -0.14]],
        [[-0.42, 0.68, -0.12], [-0.44, 0.68, -0.34], [0, 0.68, -0.38], [0.44, 0.68, -0.34], [0.42, 0.68, -0.12], [0, 0.68, -0.18]],
        [[-0.36, 0.98, -0.16], [-0.38, 0.98, -0.34], [0, 0.98, -0.36], [0.38, 0.98, -0.34], [0.36, 0.98, -0.16], [0, 0.98, -0.22]],
        [[-0.24, 1.08, -0.22], [-0.26, 1.08, -0.30], [0, 1.08, -0.32], [0.26, 1.08, -0.30], [0.24, 1.08, -0.22], [0, 1.08, -0.25]]
      ];
      creamParts.push(createBicubicLoft(bSecs, { uSteps: 36, vSteps: 28, closedU: true }));
      // Rolled sculpted armrests
      for (const sx of [-0.39, 0.39]) {
        const armRaw = createBeveledBox(0.18, 0.34, 0.74, 0.065, 3);
        const armSm = loopSubdivide(armRaw, 1, 0.8); armRaw.dispose();
        creamParts.push(placeGeo(armSm, [sx, 0.46, 0.02]));
      }
      // 4 Turned tapered wooden chair legs
      for (const lx of [-0.32, 0.32]) {
        for (const lz of [-0.28, 0.28]) {
          woodParts.push(placeGeo(createSmoothLathe([[0, 0], [0.02, 0], [0.032, 0.18], [0, 0.18]], 18, 0), [lx, 0, lz]));
        }
      }

      // Round wooden side table beside armchair (local X = +0.76, Z = -0.15)
      woodParts.push(placeGeo(createSmoothLathe([[0, 0.50], [0.25, 0.50], [0.26, 0.535], [0, 0.535]], 36, 12), [0.78, 0, -0.15]));
      for (let l = 0; l < 3; l++) {
        const a = (l / 3) * Math.PI * 2;
        woodParts.push(createVariableTube([
          [0.78 + Math.cos(a) * 0.18, 0, -0.15 + Math.sin(a) * 0.18],
          [0.78 + Math.cos(a) * 0.08, 0.50, -0.15 + Math.sin(a) * 0.08]
        ], { tubularSegments: 10, radialSegments: 10, radius: 0.016 }));
      }
      // Low Round Walnut Coffee Table (local X = +1.45, Z = +0.35) + open art book & ceramic bowl
      woodParts.push(placeGeo(createSmoothLathe([[0, 0.34], [0.48, 0.34], [0.50, 0.385], [0.48, 0.405], [0, 0.405]], 48, 18), [1.48, 0, 0.35]));
      woodParts.push(placeGeo(createSmoothLathe([[0, 0], [0.22, 0], [0.16, 0.34], [0, 0.34]], 36, 12), [1.48, 0, 0.35]));
      creamParts.push(placeGeo(createSmoothLathe([[0, 0.405], [0.075, 0.405], [0.11, 0.465], [0.098, 0.47], [0.068, 0.42], [0, 0.42]], 28, 10), [1.42, 0, 0.30]));

      grp.add(new THREE.Mesh(normalizeAndMerge(creamParts), mats.fabricCream));
      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(rugParts), mats.rugWoven));
      return grp;
    }
  });
  registry.spawn('hero-library-lounge', { position: [-2.18, yFloor, 0.25], rotation: [0, 0.22, 0], parent: roomGroup });

  // ==================== 3. 65" FINANCIAL K-LINE MONITOR + WALNUT MEDIA CONSOLE (>= 15,500 tris) ====================
  const klineScreen = createFinancialKlineScreen();
  const klineMat = new THREE.MeshStandardNodeMaterial({
    map: klineScreen.texture,
    emissiveMap: klineScreen.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.96,
    roughness: 0.10
  });

  registry.register('hero-financial-tv-console', {
    label: '65 寸动态金融 K 线大屏与胡桃木电视柜',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const woodParts = [];
      const brassParts = [];

      // Ultra-slim 65" chamfered OLED TV chassis + wall VESA mount bracket (Y = 1.56)
      darkParts.push(placeGeo(createBeveledBox(1.88, 1.08, 0.042, 0.014, 5), [0, 1.56, -0.06]));
      darkParts.push(placeGeo(createBeveledBox(1.45, 0.72, 0.036, 0.012, 4), [0, 1.56, -0.09]));
      darkParts.push(placeGeo(createBeveledBox(0.62, 0.26, 0.05, 0.008, 3), [0, 1.56, -0.12]));

      // Fluted Mid-Century Walnut Media Console underneath (W=2.10, H=0.58, D=0.46)
      woodParts.push(placeGeo(createBeveledBox(2.10, 0.42, 0.46, 0.016, 4), [0, 0.37, 0.08]));
      for (const lx of [-0.94, 0, 0.94]) {
        for (const lz of [-0.16, 0.16]) {
          woodParts.push(placeGeo(createSmoothLathe([[0, 0], [0.018, 0], [0.026, 0.17], [0, 0.17]], 18, 0), [lx, 0, 0.08 + lz]));
        }
      }
      // Fluted vertical slats across console sliding doors + brass hardware
      for (let i = 0; i < 22; i++) {
        const sx = -0.98 + (i / 21) * 1.96;
        woodParts.push(placeGeo(createBeveledBox(0.036, 0.34, 0.022, 0.006, 2), [sx, 0.37, 0.315]));
      }
      // Soundbar speaker + brass audio amp resting on media console
      darkParts.push(placeGeo(createBeveledBox(1.12, 0.075, 0.11, 0.016, 4), [0, 0.62, 0.12]));
      brassParts.push(placeGeo(createSmoothLathe([[0, 0], [0.02, 0], [0.02, 0.024], [0, 0.024]], 20, 0), [-0.72, 0.59, 0.16]));
      brassParts.push(placeGeo(createBeveledBox(0.28, 0.085, 0.22, 0.01, 4), [-0.72, 0.625, 0.06]));

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.walnutDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassParts), mats.brassWarm));

      const tvPane = new THREE.Mesh(new THREE.PlaneGeometry(1.80, 1.00), klineMat);
      tvPane.position.set(0, 1.56, -0.037);
      tvPane.userData.noShadow = true;
      grp.add(tvPane);

      return grp;
    }
  });
  const tvInst = registry.spawn('hero-financial-tv-console', {
    position: [0.35, yFloor, -2.28],
    parent: roomGroup
  });

  // REUSE Shared High-Poly Potted Plant beside stairwell (matches photo!)
  registry.spawn('shared-potted-plant', { position: [1.58, yFloor, -1.05], scale: 1.32, parent: roomGroup });

  // Interactive Financial K-Line Mode (bull / range / bear)
  const state = { klineMode: 'bull' };

  function cycleKlineMode() {
    const order = ['bull', 'range', 'bear'];
    state.klineMode = order[(order.indexOf(state.klineMode) + 1) % order.length];
    audio.playSwitch(true);
    return state.klineMode;
  }

  interaction.registerInteractive(tvInst, {
    id: 'library-financial-tv',
    label: '65 寸金融行情大屏',
    hint: '点击切换 牛市 / 震荡 / 回调模拟行情',
    icon: '📈',
    onClick: () => {
      const m = cycleKlineMode();
      const map = { bull: '牛市主升浪', range: '震荡筑底区间', bear: '风控回调演练' };
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'klineTv', state: m, message: `金融大屏切换为：${map[m]}` }
      }));
    }
  });

  function update(dt, elapsed, liveLabel = '') {
    klineScreen.update(elapsed, state.klineMode, liveLabel);
  }

  return { group: roomGroup, state, cycleKlineMode, update };
}
