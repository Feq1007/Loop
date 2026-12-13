/**
 * M1 Benchmark Room 1: 1F Wealth Vault & Executive Study (X = [0.67, 4.35], Y = 0.65)
 * Heroes:
 * - Heavy Mechanical Bank Vault Safe (>=26k tris, animated capstan wheel + sliding bolts + hinged door + interior LED + instanced gold bars!)
 * - Desktop Mini Safe (>=11k tris, openable)
 * - Illuminated Golden Bitcoin ₿ Medallion (>=13k tris, 72-tooth reeded edge + sculpted glyph)
 * - Executive Walnut Desk + Laptop + Ledgers (>=14k tris)
 * - Tufted Leather Executive Swivel Chair (>=16k tris)
 * - 4-Drawer Steel Filing Cabinet (>=11k tris)
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createBeveledExtrude,
  createBicubicLoft,
  createReededCylinder,
  createRoundedRectShape,
  createSmoothLathe,
  createVariableTube,
  loopSubdivide,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';

function createBitcoinGlyphGeo() {
  const parts = [];
  // Vertical double bars
  for (const bx of [-0.055, 0.045]) {
    parts.push(placeGeo(createBeveledBox(0.036, 0.44, 0.045, 0.008, 4), [bx, 0, 0]));
  }
  // Main B vertical spine
  parts.push(placeGeo(createBeveledBox(0.052, 0.34, 0.048, 0.01, 4), [-0.085, 0, 0]));

  // Upper & lower sculpted rounded B bowls via curved tube + flat bevel webs
  const makeBowl = (cy, rx, ry) => {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const a = -Math.PI * 0.5 + (i / 18) * Math.PI;
      pts.push([-0.08 + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0]);
    }
    return createVariableTube(pts, { tubularSegments: 24, radialSegments: 14, radius: 0.028 });
  };
  parts.push(makeBowl(0.082, 0.175, 0.082));
  parts.push(makeBowl(-0.085, 0.195, 0.088));
  // Horizontal top/mid/bottom serifs
  parts.push(placeGeo(createBeveledBox(0.14, 0.048, 0.048, 0.01, 3), [-0.05, 0.16, 0]));
  parts.push(placeGeo(createBeveledBox(0.14, 0.048, 0.048, 0.01, 3), [-0.05, 0.0, 0]));
  parts.push(placeGeo(createBeveledBox(0.15, 0.048, 0.048, 0.01, 3), [-0.05, -0.168, 0]));

  return normalizeAndMerge(parts);
}

export function buildVaultRoom(parent, mats, registry, lighting, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-vault';
  parent.add(roomGroup);

  const yFloor = ARCH.y1 + 0.04;

  // ==================== 1. HERO HEAVY MECHANICAL BANK VAULT SAFE (>= 26,000 tris) ====================
  const safeW = 0.94;
  const safeH = 1.56;
  const safeD = 0.78;
  const wallT = 0.085;

  let vaultDoorPivot = null;
  let vaultWheelGroup = null;
  let vaultBoltsGroup = null;
  let vaultInteriorLight = null;
  let vaultLedMesh = null;

  registry.register('hero-vault-safe', {
    label: '重型机械金库保险箱（可解锁开门）',
    category: 'hero',
    glbSlot: 'vault-safe',
    buildFn: () => {
      const grp = new THREE.Group();
      const steelParts = [];
      const darkParts = [];
      const chromeParts = [];
      const brassParts = [];

      // Heavy armored chamfered outer shell (hollow interior cavity so opening door reveals treasures!)
      // Bottom floor + heavy plinth feet
      steelParts.push(placeGeo(createBeveledBox(safeW, wallT, safeD, 0.018, 4), [0, wallT / 2 + 0.04, 0]));
      for (const fx of [-0.36, 0.36]) {
        for (const fz of [-0.28, 0.28]) {
          darkParts.push(placeGeo(createSmoothLathe([[0, 0], [0.06, 0], [0.055, 0.045], [0, 0.045]], 24, 0), [fx, 0, fz]));
        }
      }
      // Top crown + decorative chamfered cornice collar
      steelParts.push(placeGeo(createBeveledBox(safeW, wallT, safeD, 0.02, 5), [0, safeH - wallT / 2, 0]));
      steelParts.push(placeGeo(createBeveledBox(safeW + 0.03, 0.045, safeD + 0.03, 0.012, 4), [0, safeH + 0.012, 0]));
      // Back wall
      steelParts.push(placeGeo(createBeveledBox(safeW, safeH - 0.04, wallT, 0.018, 4), [0, safeH / 2 + 0.02, -safeD / 2 + wallT / 2]));
      // Left & right armored side walls
      steelParts.push(placeGeo(createBeveledBox(wallT, safeH - 0.04, safeD, 0.018, 4), [-safeW / 2 + wallT / 2, safeH / 2 + 0.02, 0]));
      steelParts.push(placeGeo(createBeveledBox(wallT, safeH - 0.04, safeD, 0.018, 4), [safeW / 2 - wallT / 2, safeH / 2 + 0.02, 0]));

      // Recessed inner door frame rabbet + bolt receiver pockets on left jamb
      darkParts.push(placeGeo(createBeveledBox(0.035, safeH - wallT * 2, 0.07, 0.008, 3), [-safeW / 2 + wallT + 0.01, safeH / 2 + 0.02, safeD / 2 - 0.09]));
      for (let b = 0; b < 4; b++) {
        const by = 0.34 + b * 0.31;
        chromeParts.push(placeGeo(new THREE.TorusGeometry(0.024, 0.006, 12, 24), [-safeW / 2 + wallT + 0.012, by, safeD / 2 - 0.095], [0, Math.PI / 2, 0]));
      }

      // 3 Heavy machined exterior barrel hinges on right vertical frame
      for (const hy of [0.34, 0.82, 1.30]) {
        steelParts.push(placeGeo(createBeveledBox(0.07, 0.09, 0.06, 0.012, 4), [safeW / 2 - 0.01, hy, safeD / 2 - 0.01]));
        chromeParts.push(placeGeo(createSmoothLathe([
          [0, -0.075], [0.024, -0.075], [0.028, -0.055], [0.028, 0.055], [0.024, 0.075], [0, 0.075]
        ], 28, 0), [safeW / 2 + 0.018, hy, safeD / 2 + 0.015]));
        brassParts.push(placeGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.168, 20), [safeW / 2 + 0.018, hy, safeD / 2 + 0.015]));
      }

      // Interior felt lining & 3 sturdy beveled shelves + cold-storage hardware wallet + ledgers
      const carpetParts = [];
      carpetParts.push(placeGeo(createBeveledBox(safeW - wallT * 2 - 0.02, 0.025, safeD - wallT - 0.14, 0.006, 2), [0, wallT + 0.05, -0.02]));
      for (const sy of [0.56, 0.96, 1.28]) {
        carpetParts.push(placeGeo(createBeveledBox(safeW - wallT * 2 - 0.03, 0.032, safeD - wallT - 0.16, 0.008, 3), [0, sy, -0.02]));
        chromeParts.push(placeGeo(createBeveledBox(safeW - wallT * 2 - 0.04, 0.014, 0.016, 0.004, 2), [0, sy, safeD / 2 - 0.17]));
      }
      // Titanium Hardware Cold Wallet sitting on top shelf
      chromeParts.push(placeGeo(createBeveledBox(0.16, 0.026, 0.09, 0.008, 4), [-0.14, 1.312, 0.04], [0, 0.22, 0]));
      // Stacked leather asset binders on top shelf
      darkParts.push(placeGeo(createBeveledBox(0.24, 0.055, 0.30, 0.012, 4), [0.16, 1.325, -0.04], [0, -0.08, 0]));
      darkParts.push(placeGeo(createBeveledBox(0.22, 0.050, 0.28, 0.012, 4), [0.15, 1.378, -0.04], [0, 0.06, 0]));

      // Assemble cabinet static meshes
      grp.add(new THREE.Mesh(normalizeAndMerge(steelParts), mats.vaultSteel));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.vaultSteelDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassParts), mats.brassWarm));
      grp.add(new THREE.Mesh(normalizeAndMerge(carpetParts), mats.vaultInteriorCarpet));

      // Interior LED strip diffuser (glows when door opens!)
      const ledStrip = new THREE.Mesh(createBeveledBox(0.62, 0.022, 0.045, 0.006, 3), mats.emissiveVaultInterior);
      ledStrip.position.set(0, safeH - wallT - 0.02, 0.08);
      ledStrip.name = 'vault-led-strip';
      ledStrip.userData.noShadow = true;
      grp.add(ledStrip);

      // ==================== ARTICULATED ARMORED VAULT DOOR (HINGED ON RIGHT EDGE) ====================
      const doorW = safeW - wallT * 1.4; // ~0.82
      const doorH = safeH - wallT * 1.6; // ~1.42
      const doorT = 0.095;

      const doorPivot = new THREE.Group();
      doorPivot.name = 'vault-door-pivot';
      doorPivot.position.set(safeW / 2 - wallT * 0.7, safeH / 2 + 0.02, safeD / 2 - 0.01);
      grp.add(doorPivot);

      const dSteel = [];
      const dDark = [];
      const dChrome = [];
      const dBrass = [];

      // Main armored slab offset so right edge sits at X = 0 (hinge axis!)
      const dcx = -doorW / 2;
      dSteel.push(placeGeo(createBeveledBox(doorW, doorH, doorT, 0.018, 5), [dcx, 0, 0]));
      // Inner recessed security bevel step on rear of door
      dDark.push(placeGeo(createBeveledBox(doorW - 0.09, doorH - 0.09, 0.045, 0.01, 4), [dcx, 0, -doorT / 2 - 0.018]));
      // Decorative recessed outer border molding + 16 perimeter forged hex rivets
      dDark.push(placeGeo(createBeveledBox(doorW - 0.10, doorH - 0.10, 0.018, 0.008, 3), [dcx, 0, doorT / 2 + 0.004]));
      dSteel.push(placeGeo(createBeveledBox(doorW - 0.15, doorH - 0.15, 0.022, 0.01, 4), [dcx, 0, doorT / 2 + 0.008]));
      for (let i = 0; i < 6; i++) {
        const ry = -doorH / 2 + 0.11 + (i / 5) * (doorH - 0.22);
        dChrome.push(placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 6), [dcx - doorW / 2 + 0.055, ry, doorT / 2 + 0.012], [Math.PI / 2, 0, 0]));
        dChrome.push(placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 6), [dcx + doorW / 2 - 0.055, ry, doorT / 2 + 0.012], [Math.PI / 2, 0, 0]));
      }

      // Knurled Mechanical Combination Dial (top-center of door!)
      dDark.push(placeGeo(createSmoothLathe([[0, 0], [0.088, 0], [0.082, 0.024], [0.072, 0.032], [0, 0.032]], 40, 0), [dcx, 0.34, doorT / 2 + 0.016], [Math.PI / 2, 0, 0]));
      dChrome.push(placeGeo(createReededCylinder(0.062, 0.036, 48, 0.004, 3), [dcx, 0.34, doorT / 2 + 0.052]));
      dBrass.push(placeGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.044, 24), [dcx, 0.34, doorT / 2 + 0.055], [Math.PI / 2, 0, 0]));

      // Backlit Electronic Keypad Module beside dial
      dDark.push(placeGeo(createBeveledBox(0.14, 0.20, 0.026, 0.008, 4), [dcx + 0.21, 0.34, doorT / 2 + 0.024]));
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          dChrome.push(placeGeo(
            createBeveledBox(0.026, 0.024, 0.014, 0.004, 2),
            [dcx + 0.172 + c * 0.038, 0.39 - r * 0.036, doorT / 2 + 0.039]
          ));
        }
      }
      // Small brass brand nameplate
      dBrass.push(placeGeo(createBeveledBox(0.24, 0.048, 0.012, 0.005, 3), [dcx, 0.56, doorT / 2 + 0.02]));

      doorPivot.add(new THREE.Mesh(normalizeAndMerge(dSteel), mats.vaultSteel));
      doorPivot.add(new THREE.Mesh(normalizeAndMerge(dDark), mats.vaultSteelDark));
      doorPivot.add(new THREE.Mesh(normalizeAndMerge(dChrome), mats.brushedChrome));
      doorPivot.add(new THREE.Mesh(normalizeAndMerge(dBrass), mats.brassWarm));

      // Status LED on keypad (red when locked, emerald when unlocked)
      const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 12), mats.emissiveEmerald);
      statusLed.position.set(dcx + 0.21, 0.425, doorT / 2 + 0.04);
      statusLed.userData.noShadow = true;
      doorPivot.add(statusLed);

      // Animated 5-Spoke Machined Chrome Capstan Wheel (center of door)
      const wheelGroup = new THREE.Group();
      wheelGroup.name = 'vault-wheel';
      wheelGroup.position.set(dcx, -0.05, doorT / 2 + 0.095);
      doorPivot.add(wheelGroup);

      const wChrome = [];
      const wBrass = [];
      // Central heavy turned hub & shaft collar
      wChrome.push(placeGeo(createSmoothLathe([
        [0, -0.09], [0.058, -0.09], [0.052, -0.02], [0.068, 0.0], [0.062, 0.035], [0.032, 0.052], [0, 0.055]
      ], 44, 16), [0, 0, 0], [Math.PI / 2, 0, 0]));
      wBrass.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.018, 28), [0, 0, 0.054], [Math.PI / 2, 0, 0]));
      // Outer machined torus rim
      wChrome.push(new THREE.TorusGeometry(0.215, 0.018, 24, 64));
      // 5 Tapered lathed spokes + ergonomic ball-end grips
      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const spoke = createSmoothLathe([
          [0.018, 0.05], [0.013, 0.16], [0.015, 0.215], [0.022, 0.245], [0.012, 0.268], [0, 0.272]
        ], 20, 0);
        wChrome.push(placeGeo(spoke, [0, 0, 0], [0, 0, ang]));
        // Front protruding grip pin on each spoke
        const gx = -Math.sin(ang) * 0.215;
        const gy = Math.cos(ang) * 0.215;
        wChrome.push(placeGeo(createSmoothLathe([
          [0, 0], [0.014, 0], [0.011, 0.04], [0.020, 0.065], [0.014, 0.082], [0, 0.085]
        ], 20, 0), [gx, gy, 0.01], [Math.PI / 2, 0, 0]));
      }
      wheelGroup.add(new THREE.Mesh(normalizeAndMerge(wChrome), mats.brushedChrome));
      wheelGroup.add(new THREE.Mesh(normalizeAndMerge(wBrass), mats.brassWarm));

      // 4 Sliding Chrome Steel Locking Bolts on left edge of door!
      const boltsGroup = new THREE.Group();
      boltsGroup.name = 'vault-bolts';
      doorPivot.add(boltsGroup);
      const bParts = [];
      for (let b = 0; b < 4; b++) {
        const by = -0.46 + b * 0.31;
        bParts.push(placeGeo(
          createSmoothLathe([[0, 0], [0.020, 0], [0.020, 0.11], [0.014, 0.125], [0, 0.128]], 24, 0),
          [-doorW + 0.03, by, -0.02],
          [0, 0, Math.PI / 2]
        ));
      }
      boltsGroup.add(new THREE.Mesh(normalizeAndMerge(bParts), mats.brushedChrome));

      return grp;
    }
  });

  const safePos = [3.62, yFloor, -1.68];
  const safeInst = registry.spawn('hero-vault-safe', {
    position: safePos,
    rotation: [0, -0.06, 0],
    parent: roomGroup
  });
  vaultDoorPivot = safeInst.getObjectByName('vault-door-pivot');
  vaultWheelGroup = safeInst.getObjectByName('vault-wheel');
  vaultBoltsGroup = safeInst.getObjectByName('vault-bolts');
  vaultLedMesh = safeInst.getObjectByName('vault-led-strip');

  // Interior warm treasure point light (controlled by safe open state!)
  vaultInteriorLight = new THREE.PointLight('#ffd27a', 0, 2.6, 1.8);
  vaultInteriorLight.position.set(safePos[0], safePos[1] + 1.32, safePos[2] + 0.08);
  roomGroup.add(vaultInteriorLight);

  // Hardware-instanced 24K Gold Bullion Ingots neatly stacked inside the Vault Safe!
  const ingotShape = new THREE.Shape();
  ingotShape.moveTo(-0.042, 0);
  ingotShape.lineTo(0.042, 0);
  ingotShape.lineTo(0.030, 0.046);
  ingotShape.lineTo(-0.030, 0.046);
  ingotShape.closePath();
  const goldBarGeo = createBeveledExtrude(ingotShape, {
    depth: 0.175,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 4,
    curveSegments: 4,
    centerZ: true
  });
  const goldTransforms = [];
  // Middle shelf pyramid (3 + 2 + 1 = 6 bars left, 6 bars right)
  for (const gxOff of [-0.18, 0.14]) {
    for (let i = 0; i < 3; i++) goldTransforms.push({ pos: [safePos[0] + gxOff + (i - 1) * 0.092, safePos[1] + 0.985, safePos[2] - 0.02], rot: [0, -0.06, 0] });
    for (let i = 0; i < 2; i++) goldTransforms.push({ pos: [safePos[0] + gxOff + (i - 0.5) * 0.092, safePos[1] + 1.036, safePos[2] - 0.02], rot: [0, -0.06, 0] });
    goldTransforms.push({ pos: [safePos[0] + gxOff, safePos[1] + 1.087, safePos[2] - 0.02], rot: [0, -0.06, 0] });
  }
  // Lower shelf double row (6 bars)
  for (let i = 0; i < 6; i++) {
    goldTransforms.push({
      pos: [safePos[0] - 0.25 + i * 0.098, safePos[1] + 0.585, safePos[2] - 0.04],
      rot: [0, -0.06 + (i % 2) * 0.04, 0]
    });
  }
  registry.registerInstancedBatch('inst-gold-bullion', {
    label: '24K 倒角金条簇（硬件实例化）',
    category: 'instanced',
    geometry: goldBarGeo,
    material: mats.goldBullion,
    transforms: goldTransforms,
    parent: roomGroup
  });

  // ==================== 2. GOLDEN BITCOIN ₿ ILLUMINATED WALL EMBLEM (>= 13,000 tris) ====================
  registry.register('hero-bitcoin-emblem', {
    label: '金色 ₿ 浮雕发光壁徽',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const goldParts = [];
      // 72-tooth milled coin body + double concentric chamfered bezel rings
      goldParts.push(createReededCylinder(0.42, 0.068, 72, 0.011, 4));
      goldParts.push(placeGeo(new THREE.TorusGeometry(0.365, 0.022, 20, 72), [0, 0, 0.038]));
      goldParts.push(placeGeo(new THREE.TorusGeometry(0.315, 0.011, 14, 64), [0, 0, 0.042]));
      // Radial micro-circuit relief bars around rim
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        goldParts.push(placeGeo(createBeveledBox(0.012, 0.038, 0.016, 0.003, 2), [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.040], [0, 0, a + Math.PI / 2]));
      }
      // Sculpted 3D ₿ glyph
      goldParts.push(placeGeo(createBitcoinGlyphGeo(), [0.01, 0, 0.056], [0, 0, -0.18]));
      grp.add(new THREE.Mesh(normalizeAndMerge(goldParts), mats.goldBitcoinEmissive));

      // Warm backlit halo ring behind medallion
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.016, 16, 64), mats.emissiveWarmLamp);
      halo.position.z = -0.036;
      halo.userData.noShadow = true;
      grp.add(halo);
      return grp;
    }
  });
  const btcEmblem = registry.spawn('hero-bitcoin-emblem', {
    position: [2.62, yFloor + 2.04, ARCH.zBack + 0.34],
    parent: roomGroup
  });

  // ==================== 3. DESKTOP MINI SAFE + SIDE CABINET (>= 11,500 tris) ====================
  registry.register('hero-mini-safe', {
    label: '桌面机械小保险箱与边柜',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      // Small walnut pedestal cabinet underneath with brass feet & machined drawer pulls
      const woodParts = [];
      const brassTrim = [];
      woodParts.push(placeGeo(createBeveledBox(0.56, 0.68, 0.48, 0.018, 4), [0, 0.38, 0]));
      woodParts.push(placeGeo(createBeveledBox(0.58, 0.035, 0.50, 0.012, 4), [0, 0.73, 0]));
      for (const dy of [0.22, 0.54]) {
        woodParts.push(placeGeo(createBeveledBox(0.48, 0.27, 0.024, 0.008, 4), [0, dy, 0.242]));
        brassTrim.push(createVariableTube([
          [-0.07, dy, 0.252], [-0.06, dy, 0.28], [0.06, dy, 0.28], [0.07, dy, 0.252]
        ], { tubularSegments: 16, radialSegments: 10, radius: 0.006 }));
      }
      for (const fx of [-0.23, 0.23]) {
        for (const fz of [-0.19, 0.19]) {
          brassTrim.push(placeGeo(createSmoothLathe([[0, 0], [0.028, 0], [0.024, 0.045], [0, 0.045]], 20, 0), [fx, 0, fz]));
        }
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.walnutDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassTrim), mats.brassWarm));

      // Mini safe chassis sitting on top (Y = 0.75)
      const sParts = [];
      const sy = 0.75;
      sParts.push(placeGeo(createBeveledBox(0.42, 0.04, 0.38, 0.012, 4), [0, sy + 0.02, 0]));
      sParts.push(placeGeo(createBeveledBox(0.42, 0.04, 0.38, 0.012, 4), [0, sy + 0.36, 0]));
      sParts.push(placeGeo(createBeveledBox(0.42, 0.34, 0.04, 0.012, 4), [0, sy + 0.19, -0.17]));
      sParts.push(placeGeo(createBeveledBox(0.04, 0.34, 0.38, 0.012, 4), [-0.19, sy + 0.19, 0]));
      sParts.push(placeGeo(createBeveledBox(0.04, 0.34, 0.38, 0.012, 4), [0.19, sy + 0.19, 0]));
      grp.add(new THREE.Mesh(normalizeAndMerge(sParts), mats.vaultSteel));

      // Gold bullion ingot + 5 milled gold coins stacked inside mini safe!
      const miniGold = [placeGeo(createBeveledBox(0.14, 0.055, 0.08, 0.012, 4), [-0.05, sy + 0.07, -0.02])];
      for (let c = 0; c < 5; c++) {
        miniGold.push(placeGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.009, 28), [0.09, sy + 0.048 + c * 0.011, 0.01]));
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(miniGold), mats.goldBullion));

      // Articulated mini door with knurled dial, 9 keypad buttons & dual locking bolts
      const miniDoor = new THREE.Group();
      miniDoor.name = 'mini-safe-door';
      miniDoor.position.set(0.18, sy + 0.19, 0.17);
      grp.add(miniDoor);
      const mdSteel = placeGeo(createBeveledBox(0.36, 0.31, 0.042, 0.012, 4), [-0.18, 0, 0]);
      const mdHardware = [
        placeGeo(createReededCylinder(0.052, 0.028, 36, 0.004, 3), [-0.23, 0.01, 0.032]),
        placeGeo(createBeveledBox(0.024, 0.09, 0.032, 0.006, 3), [-0.07, -0.03, 0.034]),
        placeGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 16), [-0.365, 0.065, -0.01], [0, 0, Math.PI / 2]),
        placeGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 16), [-0.365, -0.065, -0.01], [0, 0, Math.PI / 2])
      ];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          mdHardware.push(placeGeo(createBeveledBox(0.018, 0.016, 0.012, 0.003, 2), [-0.12 + c * 0.025, 0.09 - r * 0.024, 0.028]));
        }
      }
      miniDoor.add(new THREE.Mesh(mdSteel, mats.vaultSteel));
      miniDoor.add(new THREE.Mesh(normalizeAndMerge(mdHardware), mats.brushedChrome));
      return grp;
    }
  });
  const miniSafeInst = registry.spawn('hero-mini-safe', {
    position: [2.48, yFloor, -1.78],
    parent: roomGroup
  });
  const miniSafeDoor = miniSafeInst.getObjectByName('mini-safe-door');

  // ==================== 4. 4-DRAWER STEEL FILING CABINET (>= 11,500 tris) ====================
  registry.register('hero-filing-cabinet', {
    label: '四抽屉重型钢制档案柜',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const bodyParts = [];
      const chromeParts = [];
      bodyParts.push(placeGeo(createBeveledBox(0.52, 1.36, 0.58, 0.018, 4), [0, 0.71, 0]));
      // 4 machined leveling feet + side ventilation louvers
      for (const fx of [-0.21, 0.21]) {
        for (const fz of [-0.23, 0.23]) {
          chromeParts.push(placeGeo(createSmoothLathe([[0, 0], [0.024, 0], [0.02, 0.035], [0, 0.035]], 18, 0), [fx, 0, fz]));
        }
        for (let v = 0; v < 8; v++) {
          bodyParts.push(placeGeo(createBeveledBox(0.012, 0.018, 0.28, 0.004, 2), [fx < 0 ? -0.262 : 0.262, 0.24 + v * 0.14, 0]));
        }
      }
      for (let i = 0; i < 4; i++) {
        const dy = 0.22 + i * 0.32;
        bodyParts.push(placeGeo(createBeveledBox(0.46, 0.285, 0.034, 0.01, 4), [0, dy, 0.295]));
        // Recessed chrome label card frame + thumb latch + arched drawer pull
        chromeParts.push(placeGeo(createBeveledBox(0.12, 0.055, 0.014, 0.004, 3), [0, dy + 0.068, 0.315]));
        chromeParts.push(placeGeo(createBeveledBox(0.028, 0.024, 0.018, 0.004, 3), [0.145, dy + 0.068, 0.315]));
        chromeParts.push(createVariableTube([
          [-0.075, dy - 0.025, 0.31], [-0.065, dy - 0.025, 0.345],
          [0.065, dy - 0.025, 0.345], [0.075, dy - 0.025, 0.31]
        ], { tubularSegments: 22, radialSegments: 12, radius: 0.008 }));
      }
      // Top lock cylinder + stacked archive binder boxes on top of cabinet
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 24), [0.18, 1.33, 0.305], [Math.PI / 2, 0, 0]));
      bodyParts.push(placeGeo(createBeveledBox(0.36, 0.085, 0.28, 0.01, 4), [-0.02, 1.435, -0.02], [0, 0.06, 0]));
      bodyParts.push(placeGeo(createBeveledBox(0.34, 0.075, 0.26, 0.01, 4), [-0.01, 1.515, -0.01], [0, -0.09, 0]));
      grp.add(new THREE.Mesh(normalizeAndMerge(bodyParts), mats.cabinetGrey));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      return grp;
    }
  });
  registry.spawn('hero-filing-cabinet', {
    position: [1.85, yFloor, -1.78],
    parent: roomGroup
  });

  // ==================== 5. EXECUTIVE WALNUT DESK + LAPTOP + LEDGERS (>= 14,800 tris) ====================
  registry.register('hero-executive-desk', {
    label: '胡桃木大班台与财务案头',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];
      const brassParts = [];
      const darkParts = [];
      const paperParts = [];

      // Thick chamfered walnut tabletop with stepped architectural molding
      woodParts.push(placeGeo(createBeveledBox(1.82, 0.072, 0.88, 0.02, 5), [0, 0.745, 0]));
      woodParts.push(placeGeo(createBeveledBox(1.74, 0.04, 0.80, 0.012, 4), [0, 0.695, 0]));
      // Front modesty panel with framed wainscoting recesses
      woodParts.push(placeGeo(createBeveledBox(0.94, 0.56, 0.055, 0.012, 4), [0, 0.40, 0.28]));
      woodParts.push(placeGeo(createBeveledBox(0.76, 0.40, 0.024, 0.01, 4), [0, 0.40, 0.31]));
      // Dual drawer pedestals (left & right) with 3 framed drawers + machined brass pulls each
      for (const sx of [-0.66, 0.66]) {
        woodParts.push(placeGeo(createBeveledBox(0.46, 0.68, 0.76, 0.016, 4), [sx, 0.34, 0]));
        for (let d = 0; d < 3; d++) {
          const dy = 0.14 + d * 0.205;
          woodParts.push(placeGeo(createBeveledBox(0.39, 0.175, 0.026, 0.008, 4), [sx, dy, -0.382]));
          brassParts.push(createVariableTube([
            [sx - 0.06, dy, -0.395], [sx - 0.05, dy, -0.422], [sx + 0.05, dy, -0.422], [sx + 0.06, dy, -0.395]
          ], { tubularSegments: 16, radialSegments: 10, radius: 0.0065 }));
        }
      }
      // Leather desk blotter pad
      darkParts.push(placeGeo(createBeveledBox(0.76, 0.012, 0.44, 0.005, 3), [0.0, 0.785, -0.02]));

      // Sleek aluminum laptop on left-center of desk
      const lapX = -0.36;
      const lapZ = -0.02;
      darkParts.push(placeGeo(createBeveledBox(0.34, 0.016, 0.24, 0.006, 4), [lapX, 0.796, lapZ], [0, 0.22, 0]));
      darkParts.push(placeGeo(createBeveledBox(0.34, 0.225, 0.012, 0.005, 4), [lapX - 0.025, 0.898, lapZ + 0.10], [-0.24, 0.22, 0]));

      // Stacked financial ledgers & brass desk lamp/pen cup on right
      paperParts.push(placeGeo(createBeveledBox(0.24, 0.032, 0.31, 0.006, 3), [0.56, 0.80, -0.04], [0, -0.12, 0]));
      paperParts.push(placeGeo(createBeveledBox(0.22, 0.028, 0.29, 0.006, 3), [0.55, 0.832, -0.03], [0, 0.08, 0]));
      paperParts.push(placeGeo(createBeveledBox(0.20, 0.026, 0.27, 0.006, 3), [0.56, 0.86, -0.04], [0, -0.04, 0]));
      // Open ledger book in center
      paperParts.push(placeGeo(createBeveledBox(0.18, 0.016, 0.24, 0.004, 3), [-0.09, 0.798, -0.03], [0, 0, -0.06]));
      paperParts.push(placeGeo(createBeveledBox(0.18, 0.016, 0.24, 0.004, 3), [0.09, 0.798, -0.03], [0, 0, 0.06]));
      // Turned brass pen cup + fountain pens
      brassParts.push(placeGeo(createSmoothLathe([[0, 0], [0.038, 0], [0.042, 0.105], [0.036, 0.105], [0.034, 0.012], [0, 0.012]], 28, 0), [0.32, 0.782, 0.18]));

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.walnutDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(brassParts), mats.brassWarm));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(paperParts), mats.paperWhite));
      return grp;
    }
  });
  registry.spawn('hero-executive-desk', {
    position: [2.90, yFloor, 0.56],
    parent: roomGroup
  });

  // ==================== 6. HIGH-POLY LEATHER EXECUTIVE CHAIR (>= 15,500 tris) ====================
  registry.register('hero-leather-chair', {
    label: '真皮绗缝大班转椅',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const leatherParts = [];
      const metalParts = [];
      const darkParts = [];

      // Plump Loop-subdivided leather seat cushion
      const seatRaw = createBeveledBox(0.58, 0.12, 0.54, 0.045, 4);
      const seat = loopSubdivide(seatRaw, 1, 0.82);
      seatRaw.dispose();
      leatherParts.push(placeGeo(seat, [0, 0.49, 0.02]));

      // Tall sculpted tufted executive backrest via Bicubic Loft (ribbed bolster profile!)
      const bSecs = [];
      const yArr = [0.54, 0.70, 0.88, 1.06, 1.24, 1.34];
      const zArr = [-0.21, -0.20, -0.23, -0.26, -0.27, -0.25];
      const wArr = [0.27, 0.285, 0.275, 0.26, 0.23, 0.18];
      for (let k = 0; k < yArr.length; k++) {
        const w = wArr[k];
        const y = yArr[k];
        const z = zArr[k];
        bSecs.push([
          [-w, y, z + 0.075], [-w * 0.65, y, z + 0.035], [0, y, z + 0.025], [w * 0.65, y, z + 0.035], [w, y, z + 0.075],
          [w * 0.92, y, z - 0.03], [0, y, z - 0.055], [-w * 0.92, y, z - 0.03]
        ]);
      }
      leatherParts.push(createBicubicLoft(bSecs, { uSteps: 40, vSteps: 32, closedU: true }));

      // Horizontal leather bolster stitch channels on front of backrest
      for (const cy of [0.72, 0.92, 1.12]) {
        leatherParts.push(placeGeo(createBeveledBox(0.46, 0.05, 0.055, 0.02, 4), [0, cy, -0.205]));
      }

      // Swept chrome & leather-wrapped loop armrests
      for (const side of [-1, 1]) {
        metalParts.push(createVariableTube([
          [side * 0.27, 0.47, -0.14], [side * 0.31, 0.65, -0.12],
          [side * 0.31, 0.69, 0.12], [side * 0.28, 0.48, 0.14]
        ], { tubularSegments: 28, radialSegments: 14, radius: 0.017 }));
        leatherParts.push(placeGeo(createBeveledBox(0.068, 0.038, 0.26, 0.016, 4), [side * 0.31, 0.70, 0.0]));
      }

      // Gas lift + 5-star curved brass/chrome executive base + twin casters
      metalParts.push(placeGeo(createSmoothLathe([[0.03, 0.10], [0.03, 0.32], [0.02, 0.33], [0.02, 0.44]], 28, 0), [0, 0, 0]));
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        metalParts.push(createVariableTube([
          [c * 0.04, 0.14, s * 0.04], [c * 0.18, 0.115, s * 0.18], [c * 0.33, 0.085, s * 0.33]
        ], { tubularSegments: 16, radialSegments: 12, radiusFn: (t) => 0.022 - t * 0.006 }));
        darkParts.push(placeGeo(new THREE.CylinderGeometry(0.027, 0.027, 0.036, 20), [c * 0.33, 0.027, s * 0.33], [Math.PI / 2, 0, ang]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(leatherParts), mats.leatherBrown));
      grp.add(new THREE.Mesh(normalizeAndMerge(metalParts), mats.brassWarm));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      return grp;
    }
  });
  registry.spawn('hero-leather-chair', {
    position: [2.90, yFloor, -0.08],
    rotation: [0, 0.18, 0],
    parent: roomGroup
  });

  // ==================== INTERACTIVE STATE MACHINE FOR VAULT SAFE, MINI SAFE & BITCOIN EMBLEM ====================
  const state = {
    safeOpen: false,
    safeProgress: 0, // 0..0.35 wheel spins & bolts retract; 0.35..1.0 door swings open + interior LED fades on!
    miniOpen: false,
    miniProgress: 0,
    btcMode: 'steady' // 'steady' | 'pulse' | 'off'
  };

  function toggleSafe(forceState = null) {
    state.safeOpen = forceState !== null ? Boolean(forceState) : !state.safeOpen;
    audio.playVaultMechanism(state.safeOpen);
    return state.safeOpen;
  }

  function toggleMiniSafe() {
    state.miniOpen = !state.miniOpen;
    audio.playSwitch(state.miniOpen);
    return state.miniOpen;
  }

  function cycleBitcoinGlow() {
    const order = ['steady', 'pulse', 'off'];
    state.btcMode = order[(order.indexOf(state.btcMode) + 1) % order.length];
    audio.playSwitch(state.btcMode !== 'off');
    return state.btcMode;
  }

  // Register clickable 3D objects!
  interaction.registerInteractive(safeInst, {
    id: 'vault-safe-door',
    label: '重型机械金库保险箱',
    hint: '点击开/关门（或中控输入密码）',
    icon: '🔐',
    onClick: () => {
      const opened = toggleSafe();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'vaultSafe', state: opened, message: opened ? '保险箱手轮解锁，金库门已开启！' : '保险箱厚重门闩已重新上锁' }
      }));
    }
  });

  interaction.registerInteractive(miniSafeInst, {
    id: 'vault-mini-safe',
    label: '桌面小保险箱',
    hint: '点击开关门',
    icon: '🧰',
    onClick: () => {
      const opened = toggleMiniSafe();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'miniSafe', state: opened, message: opened ? '桌面小保险箱已打开' : '桌面小保险箱已关闭' }
      }));
    }
  });

  interaction.registerInteractive(btcEmblem, {
    id: 'vault-btc-emblem',
    label: '金色 ₿ 发光壁徽',
    hint: '点击切换 常亮 / 脉动 / 关闭',
    icon: '₿',
    onClick: () => {
      const mode = cycleBitcoinGlow();
      const map = { steady: '常亮', pulse: '呼吸脉动', off: '已熄灭' };
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'btcGlow', state: mode, message: `₿ 发光壁徽：${map[mode]}` }
      }));
    }
  });

  // Register Bitcoin emblem with vault lighting zone gently
  lighting.registerZoneFixture('vault', { emissiveMat: mats.emissiveWarmLamp, baseEmissive: 1.8 });

  function update(dt, elapsed) {
    // Animate main vault safe: staged wheel -> bolts -> heavy damped door swing -> interior light
    const target = state.safeOpen ? 1 : 0;
    const speed = state.safeOpen ? 0.72 : 0.92;
    if (state.safeProgress !== target) {
      const dir = Math.sign(target - state.safeProgress);
      state.safeProgress = THREE.MathUtils.clamp(state.safeProgress + dir * dt * speed, 0, 1);
    }
    const p = state.safeProgress;
    // Stage 1 (0 .. 0.35): capstan wheel rotates 360° & 4 steel bolts retract
    const wheelPhase = THREE.MathUtils.smoothstep(p, 0.0, 0.36);
    if (vaultWheelGroup) vaultWheelGroup.rotation.z = -wheelPhase * Math.PI * 2;
    if (vaultBoltsGroup) vaultBoltsGroup.position.x = wheelPhase * 0.075;
    // Stage 2 (0.32 .. 1.0): heavy door pivots 108° outward + interior LED brightens
    const doorPhase = THREE.MathUtils.smoothstep(p, 0.30, 1.0);
    if (vaultDoorPivot) vaultDoorPivot.rotation.y = doorPhase * 1.92;
    const ledGlow = THREE.MathUtils.smoothstep(p, 0.42, 0.85);
    if (vaultInteriorLight) vaultInteriorLight.intensity = ledGlow * 3.8;
    if (vaultLedMesh) mats.emissiveVaultInterior.emissiveIntensity = ledGlow * 2.6;

    // Animate desktop mini safe
    const mTarget = state.miniOpen ? 1 : 0;
    state.miniProgress += (mTarget - state.miniProgress) * Math.min(1, dt * 6);
    if (miniSafeDoor) miniSafeDoor.rotation.y = state.miniProgress * 1.85;

    // Animate Bitcoin wall emblem glow
    if (state.btcMode === 'steady') {
      mats.goldBitcoinEmissive.emissiveIntensity = 0.48;
    } else if (state.btcMode === 'pulse') {
      mats.goldBitcoinEmissive.emissiveIntensity = 0.25 + (Math.sin(elapsed * 2.6) * 0.5 + 0.5) * 0.78;
    } else {
      mats.goldBitcoinEmissive.emissiveIntensity = 0.0;
    }
  }

  return {
    group: roomGroup,
    state,
    toggleSafe,
    toggleMiniSafe,
    cycleBitcoinGlow,
    update
  };
}
