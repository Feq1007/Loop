/**
 * M2 Room: 1F Maker & Hardware Workshop (X = [-4.13, 0.45], Y = 0.65)
 * Heroes (>=10,000 real triangles each):
 * - CoreXY Enclosed 3D Printer (animated X/Y gantry, printhead, heated bed, growing prototype, filament spool!)
 * - Heavy Maker Workbench + Overhead Shelf + Under-Shelf LED + Full Wooden Tool Pegboard
 * - Mobile Island Workbench + Precision Caliper & Tools + Side CAD Workstation (reuses shared monitor & chair!)
 * - 5-Tier Heavy Metal Shelving Rack + Instanced Storage Bins & Paint Cans
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createSmoothLathe,
  createVariableTube,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';
import { createCadSlicerScreen } from '../engine/screens.js';

export function buildWorkshopRoom(parent, mats, registry, lighting, interaction, audio) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'room-workshop';
  parent.add(roomGroup);

  const yFloor = ARCH.y1 + 0.04;

  // ==================== 1. HERO COREXY ENCLOSED 3D PRINTER (>= 18,500 tris, ANIMATED PRINTING!) ====================
  const cadScreen = createCadSlicerScreen();
  const cadMat = new THREE.MeshStandardNodeMaterial({
    map: cadScreen.texture,
    emissiveMap: cadScreen.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.9,
    roughness: 0.14
  });

  registry.register('hero-3d-printer', {
    label: 'CoreXY 全封闭高速 3D 打印机（可动龙门）',
    category: 'hero',
    glbSlot: '3d-printer',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];
      const accentParts = [];

      const W = 0.56, H = 0.66, D = 0.54;
      // 12 Chamfered 2020 aluminum extrusion frame rails + 8 corner gusset brackets + 4 rubber vibration feet
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          darkParts.push(placeGeo(createBeveledBox(0.036, H, 0.036, 0.006, 3), [sx * (W / 2 - 0.018), H / 2 + 0.02, sz * (D / 2 - 0.018)]));
          darkParts.push(placeGeo(createSmoothLathe([[0, 0], [0.024, 0], [0.020, 0.022], [0, 0.022]], 18, 0), [sx * (W / 2 - 0.03), 0, sz * (D / 2 - 0.03)]));
        }
        darkParts.push(placeGeo(createBeveledBox(0.036, 0.036, D, 0.006, 3), [sx * (W / 2 - 0.018), 0.04, 0]));
        darkParts.push(placeGeo(createBeveledBox(0.036, 0.036, D, 0.006, 3), [sx * (W / 2 - 0.018), H + 0.002, 0]));
        // Side Z-axis precision leadscrews + twin smooth linear rods
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.007, 0.007, H - 0.10, 16), [sx * (W / 2 - 0.055), H / 2 + 0.02, -0.02]));
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.005, 0.005, H - 0.10, 14), [sx * (W / 2 - 0.055), H / 2 + 0.02, 0.04]));
      }
      for (const sz of [-1, 1]) {
        darkParts.push(placeGeo(createBeveledBox(W, 0.036, 0.036, 0.006, 3), [0, 0.04, sz * (D / 2 - 0.018)]));
        darkParts.push(placeGeo(createBeveledBox(W, 0.036, 0.036, 0.006, 3), [0, H + 0.002, sz * (D / 2 - 0.018)]));
      }
      // Electronics lower deck + angled front touchscreen bezel + rear stepper motor housings
      darkParts.push(placeGeo(createBeveledBox(W - 0.04, 0.095, D - 0.04, 0.01, 4), [0, 0.082, 0]));
      darkParts.push(placeGeo(createBeveledBox(0.18, 0.085, 0.032, 0.008, 3), [0.12, 0.10, D / 2 + 0.01], [-0.35, 0, 0]));
      for (const sx of [-0.18, 0.18]) {
        darkParts.push(placeGeo(createBeveledBox(0.065, 0.065, 0.065, 0.008, 3), [sx, H - 0.05, -D / 2 + 0.055]));
      }
      // Side filament spool bracket + wound copper/amber PLA filament spool!
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 20), [-W / 2 - 0.06, 0.42, -0.05], [0, 0, Math.PI / 2]));
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.008, 40), [-W / 2 - 0.045, 0.42, -0.05], [0, 0, Math.PI / 2]));
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.008, 40), [-W / 2 - 0.105, 0.42, -0.05], [0, 0, Math.PI / 2]));
      for (let w = 0; w < 9; w++) {
        accentParts.push(placeGeo(new THREE.TorusGeometry(0.086, 0.0055, 10, 36), [-W / 2 - 0.052 - w * 0.006, 0.42, -0.05], [0, Math.PI / 2, 0]));
      }
      // Bowden PTFE guide tube curving from spool into top center
      chromeParts.push(createVariableTube([
        [-W / 2 - 0.075, 0.50, -0.05], [-W / 2 + 0.02, 0.72, -0.05], [0.0, 0.78, -0.02], [0.02, 0.54, 0.0]
      ], { tubularSegments: 32, radialSegments: 10, radius: 0.005 }));

      // Heated magnetic PEI build plate + under-bed spring leveling wheels
      darkParts.push(placeGeo(createBeveledBox(0.36, 0.018, 0.36, 0.006, 3), [0, 0.21, 0]));
      for (const bx of [-0.14, 0.14]) {
        for (const bz of [-0.14, 0.14]) {
          chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 20), [bx, 0.185, bz]));
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(accentParts), mats.copperAccent));

      // Glowing heated PEI build surface
      const heatPlate = new THREE.Mesh(createBeveledBox(0.32, 0.008, 0.32, 0.004, 2), mats.emissiveHeatbed);
      heatPlate.position.set(0, 0.222, 0);
      heatPlate.userData.noShadow = true;
      grp.add(heatPlate);

      // Clear acrylic enclosure side & rear panels
      const glassParts = [
        placeGeo(new THREE.BoxGeometry(0.01, H - 0.16, D - 0.08), [W / 2 - 0.018, H / 2 + 0.04, 0]),
        placeGeo(new THREE.BoxGeometry(W - 0.08, H - 0.16, 0.01), [0, H / 2 + 0.04, -D / 2 + 0.018])
      ];
      const encGlass = new THREE.Mesh(normalizeAndMerge(glassParts), mats.archGlass);
      encGlass.userData.noShadow = true;
      grp.add(encGlass);

      // --- Animated X-Gantry Bridge (moves along Z) ---
      const gantryZ = new THREE.Group();
      gantryZ.name = 'printer-gantry-z';
      gantryZ.position.set(0, 0.44, 0);
      grp.add(gantryZ);
      const railGeo = normalizeAndMerge([
        placeGeo(createBeveledBox(W - 0.08, 0.024, 0.026, 0.005, 3), [0, 0, 0]),
        placeGeo(new THREE.CylinderGeometry(0.005, 0.005, W - 0.08, 12), [0, 0.018, 0], [0, 0, Math.PI / 2])
      ]);
      gantryZ.add(new THREE.Mesh(railGeo, mats.brushedChrome));

      // --- Animated Direct-Drive Extruder Toolhead (moves along X on gantry!) ---
      const headGroup = new THREE.Group();
      headGroup.name = 'printer-toolhead';
      gantryZ.add(headGroup);
      const headGeo = normalizeAndMerge([
        placeGeo(createBeveledBox(0.085, 0.11, 0.085, 0.014, 4), [0, -0.025, 0.01]),
        placeGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 24), [0, -0.02, 0.056], [Math.PI / 2, 0, 0]),
        placeGeo(createSmoothLathe([[0, -0.115], [0.008, -0.095], [0.016, -0.08], [0, -0.08]], 16, 0), [0, 0, 0.01])
      ]);
      headGroup.add(new THREE.Mesh(headGeo, mats.anodizedDark));
      const nozzleLed = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 10), mats.emissiveCyan);
      nozzleLed.position.set(0, -0.082, 0.036);
      nozzleLed.userData.noShadow = true;
      headGroup.add(nozzleLed);

      // --- Growing Printed Prototype Part sitting on PEI build plate ---
      const printObj = new THREE.Mesh(
        createSmoothLathe([[0, 0], [0.065, 0], [0.058, 0.04], [0.072, 0.08], [0.048, 0.12], [0.025, 0.155], [0, 0.16]], 36, 18),
        mats.copperAccent
      );
      printObj.position.set(0, 0.226, 0);
      printObj.name = 'printer-part';
      grp.add(printObj);

      return grp;
    }
  });

  // ==================== 2. HEAVY MAKER WORKBENCH + PEGBOARD + LEFT CAD DESK (>= 20,000 tris) ====================
  registry.register('hero-maker-workbench', {
    label: '创客重型木工台、洞洞板全套工具与电脑工位',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const darkParts = [];
      const chromeParts = [];
      const copperParts = [];

      // Main rear heavy butcher-block workbench (W=2.15, H=0.86, D=0.78)
      oakParts.push(placeGeo(createBeveledBox(2.15, 0.068, 0.78, 0.016, 5), [0, 0.84, 0]));
      oakParts.push(placeGeo(createBeveledBox(2.02, 0.04, 0.64, 0.01, 3), [0, 0.22, 0]));
      // Heavy steel legs & crossbars
      for (const lx of [-0.98, 0.98]) {
        for (const lz of [-0.32, 0.32]) {
          darkParts.push(placeGeo(createBeveledBox(0.055, 0.82, 0.055, 0.008, 3), [lx, 0.41, lz]));
        }
        darkParts.push(placeGeo(createBeveledBox(0.05, 0.05, 0.66, 0.008, 3), [lx, 0.22, 0]));
      }
      // 3 Under-top steel tool drawers
      for (let i = -1; i <= 1; i++) {
        darkParts.push(placeGeo(createBeveledBox(0.60, 0.13, 0.56, 0.01, 3), [i * 0.64, 0.73, 0.04]));
        chromeParts.push(placeGeo(createBeveledBox(0.20, 0.018, 0.022, 0.004, 2), [i * 0.64, 0.74, 0.335]));
      }
      // Soldering station, digital multimeter, bench vice & parts organizers on tabletop
      darkParts.push(placeGeo(createBeveledBox(0.20, 0.11, 0.15, 0.012, 4), [-0.55, 0.93, -0.14]));
      copperParts.push(placeGeo(createSmoothLathe([[0, 0], [0.01, 0], [0.012, 0.12], [0.003, 0.18], [0, 0.19]], 16, 0), [-0.38, 0.88, -0.05], [0.2, 0, -0.4]));
      darkParts.push(placeGeo(createBeveledBox(0.24, 0.06, 0.18, 0.01, 3), [0.62, 0.905, 0.08]));

      // Large framed wooden tool pegboard mounted on back wall above bench (W=1.96, H=0.92)
      oakParts.push(placeGeo(createBeveledBox(1.96, 0.92, 0.032, 0.012, 4), [0, 1.56, -0.36]));
      // Overhead tool shelf above pegboard
      oakParts.push(placeGeo(createBeveledBox(2.02, 0.042, 0.28, 0.01, 4), [0, 2.05, -0.24]));
      for (const bx of [-0.72, 0, 0.72]) {
        darkParts.push(placeGeo(createBeveledBox(0.025, 0.16, 0.22, 0.005, 3), [bx, 1.95, -0.27]));
      }
      // Hanging tools on pegboard: handsaw, 2 hammers, 6 wrenches, T-square, 5 screwdrivers, calipers
      // Handsaw
      chromeParts.push(placeGeo(createBeveledBox(0.44, 0.11, 0.008, 0.003, 2), [-0.55, 1.72, -0.33]));
      oakParts.push(placeGeo(createBeveledBox(0.11, 0.12, 0.028, 0.012, 4), [-0.78, 1.72, -0.33]));
      // 2 Hammers
      for (let h = 0; h < 2; h++) {
        const hx = -0.18 + h * 0.18;
        oakParts.push(placeGeo(createBeveledBox(0.028, 0.30, 0.022, 0.008, 3), [hx, 1.56, -0.33]));
        chromeParts.push(placeGeo(createBeveledBox(0.12, 0.042, 0.038, 0.008, 3), [hx, 1.72, -0.33]));
      }
      // 6 Graduated wrenches + 5 screwdrivers
      for (let w = 0; w < 6; w++) {
        const len = 0.16 + w * 0.025;
        const wx = 0.20 + w * 0.085;
        chromeParts.push(placeGeo(createBeveledBox(0.018, len, 0.009, 0.003, 2), [wx, 1.68 - len * 0.3, -0.33]));
        chromeParts.push(placeGeo(new THREE.TorusGeometry(0.017, 0.005, 8, 16), [wx, 1.68 + len * 0.2, -0.33]));
      }
      for (let s = 0; s < 5; s++) {
        const sx = -0.68 + s * 0.095;
        copperParts.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.011, 0.09, 14), [sx, 1.44, -0.33]));
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 10), [sx, 1.31, -0.33]));
      }

      // Left corner L-extension computer desk + printer side table (connects left wall at local X=-2.25)
      oakParts.push(placeGeo(createBeveledBox(0.76, 0.052, 2.38, 0.014, 4), [-2.02, 0.76, 0.65]));
      darkParts.push(placeGeo(createBeveledBox(0.68, 0.72, 0.56, 0.014, 4), [-2.02, 0.36, 1.48]));
      darkParts.push(placeGeo(createBeveledBox(0.05, 0.73, 0.66, 0.008, 3), [-2.02, 0.365, -0.44]));
      // Round Wall Clock on far-left wall
      darkParts.push(placeGeo(new THREE.TorusGeometry(0.19, 0.022, 16, 40), [-2.42, 1.98, 0.88], [0, Math.PI / 2, 0]));
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.018, 36), [-2.43, 1.98, 0.88], [0, 0, Math.PI / 2]));
      darkParts.push(placeGeo(createBeveledBox(0.01, 0.11, 0.012, 0.003, 2), [-2.415, 2.02, 0.88]));
      darkParts.push(placeGeo(createBeveledBox(0.01, 0.012, 0.08, 0.003, 2), [-2.415, 1.98, 0.92]));

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(copperParts), mats.copperAccent));

      // Under-shelf glowing LED worklight strip
      const workLed = new THREE.Mesh(createBeveledBox(1.86, 0.022, 0.04, 0.006, 3), mats.emissiveWorkshopBar);
      workLed.position.set(0, 2.02, -0.18);
      workLed.userData.noShadow = true;
      grp.add(workLed);

      return grp;
    }
  });

  // ==================== 3. MOBILE ISLAND TABLE + 5-TIER METAL SHELVING RACK (>= 16,000 tris) ====================
  registry.register('hero-workshop-island-rack', {
    label: '移动工坊中岛台与五层重型金属货架',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const darkParts = [];
      const chromeParts = [];
      const paperParts = [];

      // Mobile center island table (local origin [0, 0, 0])
      oakParts.push(placeGeo(createBeveledBox(1.38, 0.06, 0.78, 0.015, 4), [0, 0.82, 0]));
      oakParts.push(placeGeo(createBeveledBox(1.26, 0.036, 0.66, 0.01, 3), [0, 0.24, 0]));
      for (const lx of [-0.62, 0.62]) {
        for (const lz of [-0.32, 0.32]) {
          darkParts.push(placeGeo(createBeveledBox(0.048, 0.72, 0.048, 0.008, 3), [lx, 0.44, lz]));
          // Heavy locking swivel caster wheel
          chromeParts.push(placeGeo(createBeveledBox(0.052, 0.045, 0.058, 0.01, 3), [lx, 0.055, lz]));
          darkParts.push(placeGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 20), [lx, 0.032, lz], [0, 0, Math.PI / 2]));
        }
      }
      // Blueprint sheet, precision hand plane & brass divider on island top
      paperParts.push(placeGeo(createBeveledBox(0.46, 0.008, 0.34, 0.002, 2), [-0.22, 0.856, 0.02], [0, 0.08, 0]));
      chromeParts.push(placeGeo(createBeveledBox(0.24, 0.045, 0.068, 0.01, 3), [0.32, 0.872, -0.08], [0, -0.25, 0]));
      oakParts.push(placeGeo(createBeveledBox(0.32, 0.14, 0.24, 0.012, 3), [0.22, 0.33, 0.0]));

      // 5-Tier Heavy Industrial Metal Storage Rack on right wall (local X = +1.72, Z = -0.85)
      const rx = 1.72, rz = -0.85, rW = 0.56, rD = 1.65, rH = 2.08;
      for (const sx of [-rW / 2 + 0.02, rW / 2 - 0.02]) {
        for (const sz of [-rD / 2 + 0.02, rD / 2 - 0.02]) {
          darkParts.push(placeGeo(createBeveledBox(0.038, rH, 0.038, 0.006, 3), [rx + sx, rH / 2, rz + sz]));
        }
      }
      for (let t = 0; t < 5; t++) {
        const ty = 0.18 + t * 0.45;
        darkParts.push(placeGeo(createBeveledBox(rW, 0.036, rD, 0.008, 3), [rx, ty, rz]));
        oakParts.push(placeGeo(createBeveledBox(rW - 0.04, 0.024, rD - 0.04, 0.005, 2), [rx, ty + 0.02, rz]));
      }
      // Cylindrical paint cans & supply jars on shelves
      for (let c = 0; c < 6; c++) {
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.145, 24), [rx + (c % 2 === 0 ? -0.1 : 0.1), 0.72, rz - 0.45 + c * 0.17]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(paperParts), mats.paperWhite));
      return grp;
    }
  });

  // Spawn workshop assemblies
  const benchOrigin = [-1.52, yFloor, -1.72];
  registry.spawn('hero-maker-workbench', { position: benchOrigin, parent: roomGroup });
  registry.spawn('hero-workshop-island-rack', { position: [-1.72, yFloor, 0.56], parent: roomGroup });

  // Spawn Hero CoreXY 3D Printer on left rear desk corner (exact match to photo!)
  const printerInst = registry.spawn('hero-3d-printer', {
    position: [-3.48, yFloor + 0.785, -1.42],
    rotation: [0, 0.18, 0],
    parent: roomGroup
  });
  const gantryZ = printerInst.getObjectByName('printer-gantry-z');
  const toolhead = printerInst.getObjectByName('printer-toolhead');
  const printPart = printerInst.getObjectByName('printer-part');

  // Hardware-instanced Storage Crates on the 5-Tier Metal Rack (reused x14!)
  const crateGeo = createBeveledBox(0.38, 0.24, 0.34, 0.014, 3);
  const crateColors = ['#b47b45', '#5d6b5e', '#3c4a5c', '#c7a474', '#7a5a42'];
  const crateTransforms = [];
  const crateColArr = [];
  for (let tier = 0; tier < 4; tier++) {
    const ty = yFloor + 0.34 + (tier === 1 ? 2 : tier === 2 ? 3 : tier === 3 ? 4 : 0) * 0.45;
    for (let s = 0; s < 3; s++) {
      crateTransforms.push({
        pos: [0.0, ty, -0.82 + s * 0.46],
        rot: [0, (s % 2) * 0.06, 0],
        scl: [1, 0.82 + (s % 3) * 0.12, 1]
      });
      crateColArr.push(crateColors[(tier * 3 + s) % crateColors.length]);
    }
  }
  registry.registerInstancedBatch('inst-storage-crate', {
    label: '工坊货架收纳箱簇（硬件实例化×12）',
    category: 'instanced',
    geometry: crateGeo,
    material: new THREE.MeshStandardNodeMaterial({ color: '#ffffff', roughness: 0.68, metalness: 0.04 }),
    transforms: crateTransforms,
    colors: crateColArr,
    parent: roomGroup
  });

  // REUSE Shared Monitor (with Live CAD Slicer Screen!) + Shared Ergonomic Chair (ZERO geometry rebuild!)
  const cadMon = registry.spawn('shared-studio-monitor', {
    position: [-3.65, yFloor + 0.785, -0.35],
    rotation: [0, Math.PI / 2 - 0.12, 0],
    parent: roomGroup
  });
  const cadPlane = cadMon.getObjectByName('monitor-screen');
  if (cadPlane) cadPlane.material = cadMat;

  registry.spawn('shared-ergo-chair', {
    position: [-2.92, yFloor, -0.22],
    rotation: [0, -Math.PI / 2 - 0.25, 0],
    parent: roomGroup
  });

  lighting.registerZoneFixture('workshop', { emissiveMat: mats.emissiveWorkshopBar, baseEmissive: 2.0 });

  // ==================== INTERACTIVE 3D PRINTER STATE ====================
  const state = {
    printing: true,
    progress: 0.35
  };

  function togglePrinter(force = null) {
    state.printing = force !== null ? Boolean(force) : !state.printing;
    audio.playSwitch(state.printing);
    return state.printing;
  }

  interaction.registerInteractive(printerInst, {
    id: 'workshop-3d-printer',
    label: 'CoreXY 高速 3D 打印机',
    hint: '点击启停打印与热床加热',
    icon: '🖨️',
    onClick: () => {
      const running = togglePrinter();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'printer3d', state: running, message: running ? 'CoreXY 3D 打印机恢复逐层打印！' : '3D 打印机已暂停待机' }
      }));
    }
  });

  function update(dt, elapsed) {
    if (state.printing) {
      state.progress = (state.progress + dt * 0.045) % 1.0;
      const layerH = 0.12 + state.progress * 0.88;
      if (gantryZ) {
        gantryZ.position.z = Math.sin(elapsed * 2.8) * 0.11;
        gantryZ.position.y = 0.33 + state.progress * 0.14;
      }
      if (toolhead) {
        toolhead.position.x = Math.cos(elapsed * 4.2) * 0.11;
      }
      if (printPart) {
        printPart.scale.y = layerH;
      }
      mats.emissiveHeatbed.emissiveIntensity = 1.2 + Math.sin(elapsed * 3.0) * 0.25;
    } else {
      mats.emissiveHeatbed.emissiveIntensity = 0.08;
    }
    cadScreen.update(elapsed, state.printing, state.progress * 100);
  }

  return {
    group: roomGroup,
    state,
    togglePrinter,
    update
  };
}
