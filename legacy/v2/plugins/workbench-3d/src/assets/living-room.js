/**
 * M2 Room: 1F Cozy Living Room & Cat Lounge (X = [4.57, 8.42], Y = 0.65)
 * Heroes (>=10,000 real triangles each):
 * - Beige Linen 3-Seat Sofa + Loop-Subdivided Cushions/Throw Pillows + Coffee Table + Woven Rug + Plush Cat Bed
 * - Mid-Century Oak Sideboard + Interactive Italian Espresso Machine (animated steam!) + Wood Door + Framed Art
 * - Sculpted Floor-to-Ceiling Sheer Linen Curtains (Bicubic Loft drapery) + Warm Dome Pendant Lamp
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

export function buildLivingRoom(parent, mats, registry, lighting, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-living';
  parent.add(roomGroup);

  const yFloor = ARCH.y1 + 0.04;

  // ==================== 1. HERO 3-SEAT LINEN SOFA + COFFEE TABLE + RUG + CAT BED (>= 24,000 tris) ====================
  registry.register('hero-living-sofa-set', {
    label: '客厅布艺三人沙发、茶几地毯与猫窝组',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const sofaParts = [];
      const pillowParts = [];
      const oakParts = [];
      const rugParts = [];

      // Woven beveled area rug
      rugParts.push(placeGeo(createBeveledBox(2.25, 0.018, 2.35, 0.008, 3), [-0.25, 0.009, 0.05]));
      // Sofa oriented facing -X (against right window wall at local X = +0.55)
      const sx = 0.56;
      // Oak base frame + 4 tapered oak legs
      oakParts.push(placeGeo(createBeveledBox(0.84, 0.09, 2.02, 0.016, 4), [sx, 0.22, 0]));
      for (const lx of [-0.34, 0.34]) {
        for (const lz of [-0.90, 0.90]) {
          oakParts.push(placeGeo(createSmoothLathe([[0, 0], [0.022, 0], [0.034, 0.19], [0, 0.19]], 20, 0), [sx + lx, 0, lz]));
        }
      }
      // Sculpted track armrests (front & rear ends of sofa) + outer backrest shell
      sofaParts.push(placeGeo(createBeveledBox(0.84, 0.44, 0.14, 0.036, 4), [sx, 0.46, -0.96]));
      sofaParts.push(placeGeo(createBeveledBox(0.84, 0.44, 0.14, 0.036, 4), [sx, 0.46,  0.96]));
      sofaParts.push(placeGeo(createBeveledBox(0.16, 0.56, 2.04, 0.036, 4), [sx + 0.35, 0.52, 0]));

      // 3 Plump Loop-Subdivided Seat Cushions + 3 Sculpted Backrest Cushions
      for (let i = -1; i <= 1; i++) {
        const cz = i * 0.59;
        const sRaw = createBeveledBox(0.74, 0.18, 0.57, 0.055, 3);
        const sSmooth = loopSubdivide(sRaw, 1, 0.8);
        sRaw.dispose();
        sofaParts.push(placeGeo(sSmooth, [sx - 0.04, 0.35, cz]));

        const bRaw = createBeveledBox(0.22, 0.44, 0.56, 0.06, 3);
        const bSmooth = loopSubdivide(bRaw, 1, 0.82);
        bRaw.dispose();
        sofaParts.push(placeGeo(bSmooth, [sx + 0.20, 0.62, cz], [0, 0, -0.15]));
      }
      // 3 Plump cream throw pillows tucked in corners
      const pSpecs = [
        { pos: [sx + 0.06, 0.56, -0.72], rot: [0.22, 0.35, -0.22] },
        { pos: [sx + 0.06, 0.56,  0.72], rot: [-0.22, -0.35, -0.22] },
        { pos: [sx + 0.08, 0.54,  0.14], rot: [0.08, -0.15, -0.25] }
      ];
      for (const ps of pSpecs) {
        const pr = createBeveledBox(0.14, 0.30, 0.30, 0.055, 3);
        const pSm = loopSubdivide(pr, 1, 0.85);
        pr.dispose();
        pillowParts.push(placeGeo(pSm, ps.pos, ps.rot));
      }

      // Low oval oak coffee table (local X = -0.45, Z = 0.05) + tray & ceramic mugs
      const cx = -0.45, cz = 0.08;
      oakParts.push(placeGeo(createSmoothLathe([[0, 0.36], [0.46, 0.36], [0.48, 0.385], [0.46, 0.405], [0, 0.405]], 44, 16), [cx, 0, cz], [0, 0, 0], [0.85, 1, 1.32]));
      for (const lx of [-0.24, 0.24]) {
        for (const lz of [-0.36, 0.36]) {
          oakParts.push(placeGeo(createSmoothLathe([[0, 0], [0.018, 0], [0.026, 0.37], [0, 0.37]], 18, 0), [cx + lx, 0, cz + lz]));
        }
      }
      // Ceramic cups & saucer on coffee table
      pillowParts.push(placeGeo(createSmoothLathe([[0, 0], [0.042, 0], [0.046, 0.068], [0.040, 0.068], [0.036, 0.01], [0, 0.01]], 24, 0), [cx - 0.08, 0.405, cz - 0.14]));
      pillowParts.push(placeGeo(createSmoothLathe([[0, 0], [0.042, 0], [0.046, 0.068], [0.040, 0.068], [0.036, 0.01], [0, 0.01]], 24, 0), [cx + 0.10, 0.405, cz + 0.12]));

      // Cozy Plush Round Cat Bed near front-right corner (matches photo!)
      const bedGeo = createSmoothLathe([
        [0, 0], [0.27, 0], [0.31, 0.08], [0.29, 0.17], [0.24, 0.18], [0.20, 0.12], [0.18, 0.06], [0, 0.065]
      ], 44, 20);
      pillowParts.push(placeGeo(bedGeo, [0.58, 0.01, 1.48]));

      grp.add(new THREE.Mesh(normalizeAndMerge(sofaParts), mats.fabricBeige));
      grp.add(new THREE.Mesh(normalizeAndMerge(pillowParts), mats.fabricCream));
      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(rugParts), mats.rugWoven));
      return grp;
    }
  });
  registry.spawn('hero-living-sofa-set', { position: [7.02, yFloor, 0.06], parent: roomGroup });

  // ==================== 2. SIDEBOARD + INTERACTIVE ESPRESSO MACHINE + WOOD DOOR & ART (>= 19,500 tris) ====================
  registry.register('hero-living-sideboard-coffee', {
    label: '实木边柜、意式咖啡机（微蒸汽）与实木门',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const darkParts = [];
      const chromeParts = [];
      const artParts = [];

      // Mid-century oak sideboard credenza (W=1.32, H=0.76, D=0.46)
      oakParts.push(placeGeo(createBeveledBox(1.32, 0.56, 0.46, 0.016, 4), [0, 0.48, 0]));
      for (const lx of [-0.56, 0.56]) {
        for (const lz of [-0.17, 0.17]) {
          oakParts.push(placeGeo(createSmoothLathe([[0, 0], [0.018, 0], [0.028, 0.21], [0, 0.21]], 18, 0), [lx, 0, lz]));
        }
      }
      // 2 Left/Right doors + 3 center drawers with machined brass/chrome knobs
      for (const dx of [-0.43, 0.43]) {
        oakParts.push(placeGeo(createBeveledBox(0.39, 0.48, 0.024, 0.008, 3), [dx, 0.48, 0.235]));
        chromeParts.push(placeGeo(new THREE.SphereGeometry(0.016, 16, 12), [dx + (dx < 0 ? 0.14 : -0.14), 0.52, 0.26]));
      }
      for (let d = 0; d < 3; d++) {
        const dy = 0.31 + d * 0.165;
        oakParts.push(placeGeo(createBeveledBox(0.39, 0.145, 0.024, 0.008, 3), [0, dy, 0.235]));
        chromeParts.push(placeGeo(new THREE.SphereGeometry(0.014, 16, 12), [0, dy, 0.26]));
      }

      // Detailed Italian Espresso Coffee Machine sitting on left-center of credenza (Y = 0.76)
      const ex = -0.28, ey = 0.765, ez = 0.02;
      darkParts.push(placeGeo(createBeveledBox(0.30, 0.36, 0.28, 0.02, 4), [ex, ey + 0.18, ez - 0.02]));
      chromeParts.push(placeGeo(createBeveledBox(0.28, 0.06, 0.30, 0.01, 4), [ex, ey + 0.03, ez + 0.02]));
      chromeParts.push(placeGeo(createBeveledBox(0.28, 0.10, 0.10, 0.012, 4), [ex, ey + 0.31, ez + 0.09]));
      // Group head cylinder + portafilter basket + angled walnut handle + pressure gauge + steam wand!
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.055, 28), [ex, ey + 0.235, ez + 0.11]));
      oakParts.push(placeGeo(createSmoothLathe([[0, 0], [0.016, 0], [0.014, 0.12], [0.018, 0.15], [0, 0.155]], 20, 0), [ex, ey + 0.21, ez + 0.14], [Math.PI / 2, 0, 0]));
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.014, 24), [ex + 0.08, ey + 0.31, ez + 0.145], [Math.PI / 2, 0, 0]));
      chromeParts.push(createVariableTube([
        [ex - 0.09, ey + 0.27, ez + 0.10], [ex - 0.11, ey + 0.19, ez + 0.12], [ex - 0.12, ey + 0.11, ez + 0.10]
      ], { tubularSegments: 16, radialSegments: 10, radius: 0.005 }));
      // Cup warmer railing on top
      chromeParts.push(createVariableTube([
        [ex - 0.12, ey + 0.39, ez - 0.12], [ex - 0.12, ey + 0.39, ez + 0.08],
        [ex + 0.12, ey + 0.39, ez + 0.08], [ex + 0.12, ey + 0.39, ez - 0.12]
      ], { tubularSegments: 24, radialSegments: 8, radius: 0.005 }));
      // Espresso mug under portafilter + coffee bean canister beside machine
      artParts.push(placeGeo(createSmoothLathe([[0, 0], [0.032, 0], [0.038, 0.068], [0.032, 0.068], [0.028, 0.01], [0, 0.01]], 24, 0), [ex, ey + 0.06, ez + 0.11]));
      darkParts.push(placeGeo(createSmoothLathe([[0, 0], [0.06, 0], [0.06, 0.17], [0.052, 0.18], [0, 0.18]], 28, 0), [ex + 0.45, ey, ez]));

      // Recessed-panel solid wood interior door on left side of back wall (local X = -1.02)
      oakParts.push(placeGeo(createBeveledBox(0.92, 2.22, 0.08, 0.016, 4), [-1.04, 1.11, -0.22]));
      oakParts.push(placeGeo(createBeveledBox(0.70, 0.88, 0.03, 0.01, 3), [-1.04, 1.58, -0.175]));
      oakParts.push(placeGeo(createBeveledBox(0.70, 0.78, 0.03, 0.01, 3), [-1.04, 0.62, -0.175]));
      chromeParts.push(placeGeo(createVariableTube([[-0.68, 1.04, -0.16], [-0.68, 1.04, -0.10], [-0.79, 1.04, -0.10]], { tubularSegments: 14, radialSegments: 10, radius: 0.01 }), [0, 0, 0]));

      // 2 Framed minimalist botanical art frames above sideboard
      for (const [fx, fy, fw, fh] of [[-0.22, 1.88, 0.44, 0.56], [0.34, 1.76, 0.42, 0.42]]) {
        oakParts.push(placeGeo(createBeveledBox(fw, fh, 0.032, 0.008, 3), [fx, fy, -0.24]));
        artParts.push(placeGeo(createBeveledBox(fw - 0.07, fh - 0.07, 0.014, 0.004, 2), [fx, fy, -0.222]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.walnutDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(artParts), mats.paperWhite));

      // Glowing power/brew indicator LED on espresso machine
      const brewLed = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 10), mats.emissiveEmerald);
      brewLed.position.set(ex - 0.09, ey + 0.31, ez + 0.145);
      brewLed.userData.noShadow = true;
      grp.add(brewLed);

      return grp;
    }
  });
  const coffeeInst = registry.spawn('hero-living-sideboard-coffee', {
    position: [5.95, yFloor, -2.02],
    parent: roomGroup
  });

  // Animated Coffee Steam Wisps rising from espresso mug!
  const steamGroup = new THREE.Group();
  steamGroup.position.set(5.95 - 0.28, yFloor + 0.90, -2.02 + 0.13);
  roomGroup.add(steamGroup);
  const steamMat = new THREE.MeshStandardNodeMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.42,
    roughness: 1.0,
    depthWrite: false
  });
  const steamPuffs = [];
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.022 + i * 0.005, 14, 10), steamMat);
    puff.userData.noShadow = true;
    steamGroup.add(puff);
    steamPuffs.push({ mesh: puff, phase: i / 6 });
  }

  // ==================== 3. SCULPTED FLOOR-TO-CEILING SHEER CURTAINS + WARM DOME PENDANT (>= 11,500 tris) ====================
  registry.register('hero-living-curtain-pendant', {
    label: '客厅落地飘逸纱帘与穹顶吊灯',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const curtainParts = [];
      const metalParts = [];

      // Sculpted wavy drapery curtain panels via high-res Bicubic Loft framing right sunlit window
      for (const cz of [-1.22, 1.42]) {
        const secs = [];
        for (let yIdx = 0; yIdx <= 6; yIdx++) {
          const y = 0.04 + (yIdx / 6) * 2.52;
          const flare = (1 - yIdx / 6) * 0.05;
          const row = [];
          for (let f = 0; f < 11; f++) {
            const t = f / 10;
            const z = cz - 0.30 + t * 0.60;
            const rippleX = Math.sin(f * 1.45) * (0.052 + flare);
            row.push([rippleX, y, z]);
          }
          secs.push(row);
        }
        curtainParts.push(createBicubicLoft(secs, { uSteps: 40, vSteps: 36, closedU: false, capStart: false, capEnd: false }));
      }
      // Curtain rod + finials + wall brackets + 16 brass curtain grommet rings!
      metalParts.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 3.15, 24), [0, 2.58, 0.1], [Math.PI / 2, 0, 0]));
      for (const ez of [-1.52, 1.72]) {
        metalParts.push(placeGeo(createSmoothLathe([[0, 0], [0.028, 0.01], [0.032, 0.03], [0.018, 0.055], [0, 0.062]], 24, 10), [0, 2.58, ez], [ez < 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0]));
      }
      for (const bz of [-1.42, 0.1, 1.62]) {
        metalParts.push(placeGeo(createBeveledBox(0.095, 0.024, 0.024, 0.005, 3), [0.045, 2.58, bz]));
      }
      for (let r = 0; r < 8; r++) {
        metalParts.push(placeGeo(new THREE.TorusGeometry(0.024, 0.0045, 12, 24), [0, 2.575, -1.46 + r * 0.072]));
        metalParts.push(placeGeo(new THREE.TorusGeometry(0.024, 0.0045, 12, 24), [0, 2.575,  1.16 + r * 0.072]));
      }

      // Warm Sculpted Fluted Ceramic Dome Pendant Lamp suspended at center of Living Room (local X = -1.78)
      const px = -1.78, py = 2.28, pz = -0.35;
      metalParts.push(placeGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 16), [px, py + 0.38, pz]));
      metalParts.push(placeGeo(createSmoothLathe([[0, 0], [0.07, 0], [0.06, 0.04], [0, 0.04]], 28, 0), [px, py + 0.62, pz]));
      metalParts.push(placeGeo(createSmoothLathe([[0, 0], [0.036, 0], [0.032, 0.05], [0.022, 0.07], [0, 0.07]], 28, 0), [px, py + 0.175, pz]));
      const domeGeo = createSmoothLathe([
        [0.015, 0.18], [0.05, 0.175], [0.16, 0.14], [0.26, 0.06], [0.29, 0.0], [0.275, 0.0], [0.245, 0.055], [0.145, 0.13], [0.015, 0.165]
      ], 64, 30);
      const domeMesh = new THREE.Mesh(placeGeo(domeGeo, [px, py, pz]), mats.fabricCream);
      grp.add(domeMesh);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 18), mats.emissiveLivingPendant);
      bulb.position.set(px, py + 0.06, pz);
      bulb.userData.noShadow = true;
      grp.add(bulb);

      grp.add(new THREE.Mesh(normalizeAndMerge(curtainParts), mats.fabricCurtain));
      grp.add(new THREE.Mesh(normalizeAndMerge(metalParts), mats.brassWarm));
      return grp;
    }
  });
  registry.spawn('hero-living-curtain-pendant', { position: [8.26, yFloor, 0.0], parent: roomGroup });

  // REUSE Shared High-Poly Potted Plants in front-left & back-right corners (matches photo!)
  registry.spawn('shared-potted-plant', { position: [5.02, yFloor, 1.46], scale: 1.05, parent: roomGroup });
  registry.spawn('shared-potted-plant', { position: [7.62, yFloor, -1.68], scale: 1.38, parent: roomGroup });

  lighting.registerZoneFixture('living', { emissiveMat: mats.emissiveLivingPendant, baseEmissive: 2.1 });

  // Interactive Espresso Machine State
  const state = { brewing: true };

  function toggleCoffee(force = null) {
    state.brewing = force !== null ? Boolean(force) : !state.brewing;
    if (state.brewing) audio.playEspressoBrew();
    else audio.playSwitch(false);
    return state.brewing;
  }

  interaction.registerInteractive(coffeeInst, {
    id: 'living-coffee-machine',
    label: '意式半自动咖啡机',
    hint: '点击启停萃取与热蒸汽',
    icon: '☕',
    onClick: () => {
      const on = toggleCoffee();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'coffeeMachine', state: on, message: on ? '意式咖啡机开始萃取，热蒸汽袅袅升起 ☕' : '咖啡机已进入保温待机' }
      }));
    }
  });

  function update(dt, elapsed) {
    steamGroup.visible = state.brewing;
    if (state.brewing) {
      for (const p of steamPuffs) {
        const life = (elapsed * 0.55 + p.phase) % 1.0;
        p.mesh.position.set(Math.sin(elapsed * 2.2 + p.phase * 12) * 0.028 * life, life * 0.34, Math.cos(elapsed * 1.9 + p.phase * 10) * 0.022 * life);
        const s = 0.65 + life * 1.15;
        p.mesh.scale.setScalar(s);
      }
    }
  }

  return {
    group: roomGroup,
    state,
    toggleCoffee,
    update
  };
}
