/**
 * Full 3-Floor Architectural Cutaway Dollhouse Shell, Layered Plinth,
 * Shingled Pitched Roof, Exterior 360-Degree Facades (with Toggleable Back Cutaway),
 * Dual Rooftop Terraces, Staircases, & Balustrades.
 */

import * as THREE from 'three/webgpu';
import { ARCH, INTERIOR_DOORS } from '../config/rooms.js';
import {
  createBeveledBox,
  createBeveledExtrude,
  createSmoothLathe,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';

/**
 * Helper to create a recessed architectural window assembly (outer frame, mullions, sill, glass).
 */
function buildWindowFrameGeos(w, h, depth = 0.28, cols = 2, rows = 2) {
  const frameT = 0.055;
  const woodParts = [];
  // Outer jambs + header + deep beveled sill
  woodParts.push(placeGeo(createBeveledBox(w, frameT, depth + 0.03, 0.01, 3), [0, h / 2 - frameT / 2, 0]));
  woodParts.push(placeGeo(createBeveledBox(w + 0.08, frameT * 1.15, depth + 0.08, 0.012, 3), [0, -h / 2 + frameT / 2, 0.01]));
  woodParts.push(placeGeo(createBeveledBox(frameT, h - frameT * 2, depth + 0.02, 0.01, 3), [-w / 2 + frameT / 2, 0, 0]));
  woodParts.push(placeGeo(createBeveledBox(frameT, h - frameT * 2, depth + 0.02, 0.01, 3), [w / 2 - frameT / 2, 0, 0]));
  // Inner mullions
  for (let c = 1; c < cols; c++) {
    const x = -w / 2 + (w * c) / cols;
    woodParts.push(placeGeo(createBeveledBox(0.036, h - frameT * 2, depth * 0.45, 0.008, 3), [x, 0, 0]));
  }
  for (let r = 1; r < rows; r++) {
    const y = -h / 2 + (h * r) / rows;
    woodParts.push(placeGeo(createBeveledBox(w - frameT * 2, 0.034, depth * 0.45, 0.008, 3), [0, y, 0]));
  }
  const glass = new THREE.BoxGeometry(w - frameT * 1.6, h - frameT * 1.6, 0.022);
  return { wood: normalizeAndMerge(woodParts), glass };
}

/**
 * Helper to create a plaster wall panel with a rectangular window opening punched cleanly via Shape + holes.
 */
function createWallWithOpenings(w, h, thickness, openings = []) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();

  for (const op of openings) {
    const hole = new THREE.Path();
    const x0 = op.cx - op.w / 2;
    const x1 = op.cx + op.w / 2;
    const y0 = op.cy - op.h / 2;
    const y1 = op.cy + op.h / 2;
    hole.moveTo(x0, y0);
    hole.lineTo(x1, y0);
    hole.lineTo(x1, y1);
    hole.lineTo(x0, y1);
    hole.closePath();
    shape.holes.push(hole);
  }

  return createBeveledExtrude(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 4,
    centerZ: true
  });
}

export function buildArchitecture(scene, mats, registry) {
  const root = new THREE.Group();
  root.name = 'architectural-dollhouse';
  scene.add(root);

  const depth = ARCH.zFront - ARCH.zBack; // 5.20
  const zMid = (ARCH.zFront + ARCH.zBack) * 0.5; // -0.20

  // ==================== 1. LAYERED OAK + TRAVERTINE PLINTH & DRIVEWAY ====================
  registry.register('arch-plinth', {
    label: '双层洞石与实木展示底座',
    category: 'architecture',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      // Main chamfered oak base slab + mitered perimeter plinth molding
      oakParts.push(placeGeo(createBeveledBox(ARCH.woodPlinth.w, ARCH.woodPlinth.h, ARCH.woodPlinth.d, 0.03, 5), [0, ARCH.woodPlinth.h / 2, ARCH.woodPlinth.z]));
      oakParts.push(placeGeo(createBeveledBox(ARCH.woodPlinth.w + 0.16, 0.075, ARCH.woodPlinth.d + 0.16, 0.022, 4), [0, 0.038, ARCH.woodPlinth.z]));
      // Subtle plinth reveal groove bar
      oakParts.push(placeGeo(createBeveledBox(ARCH.woodPlinth.w - 0.12, 0.035, ARCH.woodPlinth.d - 0.12, 0.012, 4), [0, ARCH.woodPlinth.h + 0.01, ARCH.woodPlinth.z]));
      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakPlinth));

      // Multi-block travertine limestone deck (segmented into realistic carved stone pavers)
      const stoneParts = [];
      const cols = 10;
      const rows = 3;
      const tileW = ARCH.stonePlinth.w / cols;
      const tileD = ARCH.stonePlinth.d / rows;
      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          const cx = -ARCH.stonePlinth.w / 2 + (ix + 0.5) * tileW;
          const cz = ARCH.stonePlinth.z - ARCH.stonePlinth.d / 2 + (iz + 0.5) * tileD;
          // Leave concrete driveway slot on front-left
          if (cx < -4.15 && cz > -2.65) continue;
          stoneParts.push(placeGeo(
            createBeveledBox(tileW - 0.022, ARCH.stonePlinth.h, tileD - 0.022, 0.022, 4),
            [cx, ARCH.woodPlinth.h + ARCH.stonePlinth.h / 2, cz]
          ));
        }
      }
      // Stone outer curb step
      stoneParts.push(placeGeo(createBeveledBox(ARCH.stonePlinth.w - 0.08, 0.14, ARCH.stonePlinth.d - 0.08, 0.02, 4), [0, ARCH.woodPlinth.h + 0.07, ARCH.stonePlinth.z]));
      grp.add(new THREE.Mesh(normalizeAndMerge(stoneParts), mats.travertine));

      // Concrete garage driveway apron extending forward cleanly like reference photo
      const driveW = 4.65;
      const driveD = 6.32;
      const driveGeo = placeGeo(
        createBeveledBox(driveW, ARCH.stonePlinth.h + 0.015, driveD, 0.018, 4),
        [-6.42, ARCH.woodPlinth.h + ARCH.stonePlinth.h / 2 + 0.005, 0.28]
      );
      grp.add(new THREE.Mesh(driveGeo, mats.concreteGarage));

      return grp;
    }
  });
  registry.spawn('arch-plinth', { parent: root });

  // ==================== 2. CORE CUTAWAY SHELL (SLABS, FLOORS, PARTITIONS, EXTERIOR WALLS) ====================
  const backWallMeshes = [];
  registry.register('arch-main-shell', {
    label: '三层剖面建筑主体与外立面',
    category: 'architecture',
    buildFn: () => {
      const grp = new THREE.Group();
      const plasterParts = [];
      const oakFloorParts = [];
      const concreteFloorParts = [];
      const windowWoodParts = [];
      const windowGlassParts = [];

      // --- 1F Floors ---
      // Workshop concrete floor
      concreteFloorParts.push(placeGeo(createBeveledBox(4.7, 0.06, depth - 0.18, 0.01, 3), [-1.84, ARCH.y1 + 0.01, zMid + 0.08]));
      // Vault & Living honey oak planks (segmented strips for realistic floorboard bevels)
      const plankCount = 12;
      const plankD = (depth - 0.25) / plankCount;
      for (let i = 0; i < plankCount; i++) {
        const pz = ARCH.zBack + 0.3 + (i + 0.5) * plankD;
        oakFloorParts.push(placeGeo(createBeveledBox(7.92, 0.045, plankD - 0.008, 0.006, 2), [4.54, ARCH.y1 + 0.018, pz]));
      }

      // --- Slab 1->2 (Y = 3.55..3.82) with stairwell cutout at Vault X=[0.70..1.58], Z=[-2.45..0.95] ---
      plasterParts.push(placeGeo(createBeveledBox(9.4, 0.27, depth, 0.018, 4), [-4.0, 3.685, zMid])); // Left + Workshop
      plasterParts.push(placeGeo(createBeveledBox(7.12, 0.27, depth, 0.018, 4), [5.14, 3.685, zMid])); // Right of stairwell
      plasterParts.push(placeGeo(createBeveledBox(0.92, 0.27, 1.48, 0.015, 3), [1.14, 3.685, 1.66])); // Front bridge of stairwell
      // 2F oak floor planks
      for (let i = 0; i < plankCount; i++) {
        const pz = ARCH.zBack + 0.3 + (i + 0.5) * plankD;
        oakFloorParts.push(placeGeo(createBeveledBox(9.1, 0.036, plankD - 0.008, 0.005, 2), [-3.9, ARCH.y2 + 0.01, pz]));
        oakFloorParts.push(placeGeo(createBeveledBox(6.85, 0.036, plankD - 0.008, 0.005, 2), [5.0, ARCH.y2 + 0.01, pz]));
      }

      // --- Slab 2->3 (Y = 6.72..6.99) with stairwell cutout at 2F Growth X=[2.32..3.22], Z=[-2.45..0.95] ---
      plasterParts.push(placeGeo(createBeveledBox(11.02, 0.27, depth, 0.018, 4), [-3.19, 6.855, zMid]));
      plasterParts.push(placeGeo(createBeveledBox(5.48, 0.27, depth, 0.018, 4), [5.96, 6.855, zMid]));
      plasterParts.push(placeGeo(createBeveledBox(0.94, 0.27, 1.48, 0.015, 3), [2.77, 6.855, 1.66]));
      // 3F oak decking across interior & terraces
      for (let i = 0; i < plankCount; i++) {
        const pz = ARCH.zBack + 0.3 + (i + 0.5) * plankD;
        oakFloorParts.push(placeGeo(createBeveledBox(10.8, 0.036, plankD - 0.008, 0.005, 2), [-3.18, ARCH.y3 + 0.01, pz]));
        oakFloorParts.push(placeGeo(createBeveledBox(5.32, 0.036, plankD - 0.008, 0.005, 2), [5.95, ARCH.y3 + 0.01, pz]));
      }

      // Helper: build an interior partition wall with a clean walk-through doorway opening punched at door.z
      const addPartitionWall = (x, yBottom, wallH, zBackEdge, zFrontEdge, doorId) => {
        const door = INTERIOR_DOORS.find((d) => d.id === doorId);
        if (!door) {
          plasterParts.push(placeGeo(createBeveledBox(ARCH.partT, wallH, zFrontEdge - zBackEdge, 0.016, 3), [x, yBottom + wallH * 0.5, (zBackEdge + zFrontEdge) * 0.5]));
          return;
        }
        const z0 = door.z - door.w * 0.5;
        const z1 = door.z + door.w * 0.5;
        // Back wall pier
        if (z0 - zBackEdge > 0.06) {
          const len = z0 - zBackEdge;
          plasterParts.push(placeGeo(createBeveledBox(ARCH.partT, wallH, len, 0.014, 3), [x, yBottom + wallH * 0.5, zBackEdge + len * 0.5]));
        }
        // Front wall pier
        if (zFrontEdge - z1 > 0.06) {
          const len = zFrontEdge - z1;
          plasterParts.push(placeGeo(createBeveledBox(ARCH.partT, wallH, len, 0.014, 3), [x, yBottom + wallH * 0.5, z1 + len * 0.5]));
        }
        // Header lintel above doorway
        const lintelH = yBottom + wallH - (door.y + door.h);
        if (lintelH > 0.05) {
          plasterParts.push(placeGeo(createBeveledBox(ARCH.partT, lintelH, door.w + 0.02, 0.012, 3), [x, door.y + door.h + lintelH * 0.5, door.z]));
        }
      };

      const zWallBack = ARCH.zBack + 0.02;
      const zWallFront = ARCH.zFront - 0.02;

      // --- 1F Partition Walls (with 3 walk-through doorways!) ---
      const h1 = ARCH.y1Ceil - ARCH.y1; // 2.90
      const cy1 = (ARCH.y1 + ARCH.y1Ceil) * 0.5;
      addPartitionWall(-4.24, ARCH.y1, h1, zWallBack, zWallFront, 'door-1f-garage-workshop');
      addPartitionWall( 0.56, ARCH.y1, h1, zWallBack, zWallFront, 'door-1f-workshop-vault');
      addPartitionWall( 4.46, ARCH.y1, h1, zWallBack, zWallFront, 'door-1f-vault-living');

      // --- 2F Partition Walls (with 2 walk-through doorways!) ---
      const h2 = ARCH.y2Ceil - ARCH.y2;
      const cy2 = (ARCH.y2 + ARCH.y2Ceil) * 0.5;
      addPartitionWall(-4.24, ARCH.y2, h2, zWallBack, zWallFront, 'door-2f-gym-library');
      addPartitionWall( 2.16, ARCH.y2, h2, zWallBack, zWallFront, 'door-2f-library-growth');

      // --- 3F Attic Side Walls + Center Pitched Gable Divider (with 3 walk-through doorways!) ---
      const h3Side = ARCH.atticEaveY - ARCH.y3; // 2.49
      addPartitionWall(-4.24, ARCH.y3, h3Side, zWallBack, zWallFront, 'door-3f-terrace-studio');
      addPartitionWall( 4.46, ARCH.y3, h3Side, zWallBack, zWallFront, 'door-3f-dev-terrace');
      // Center ridge wall (tall, reaches atticRidgeY = 11.28)
      const h3Center = ARCH.atticRidgeY - ARCH.y3 - 0.14;
      addPartitionWall(ARCH.f3AtticMidX, ARCH.y3, h3Center, zWallBack + 0.02, zWallFront - 0.02, 'door-3f-studio-dev');

      // --- Outer Left Wall (X = -8.56, 1F solid garage + 2F Gym with recessed window) ---
      plasterParts.push(placeGeo(createBeveledBox(ARCH.wallT, h1 + 0.15, depth, 0.02, 4), [-8.56, cy1, zMid]));
      const leftWall2F = createWallWithOpenings(depth, h2 + 0.15, ARCH.wallT, [{ cx: 0.15, cy: 0.12, w: 2.35, h: 1.48 }]);
      plasterParts.push(placeGeo(leftWall2F, [-8.56, cy2, zMid], [0, Math.PI / 2, 0]));
      const leftWin = buildWindowFrameGeos(2.35, 1.48, ARCH.wallT, 3, 2);
      windowWoodParts.push(placeGeo(leftWin.wood, [-8.56, cy2 + 0.12, zMid - 0.15], [0, Math.PI / 2, 0]));
      windowGlassParts.push(placeGeo(leftWin.glass, [-8.56, cy2 + 0.12, zMid - 0.15], [0, Math.PI / 2, 0]));

      // --- Outer Right Wall (X = +8.56, 1F Living large sunlit window + 2F Growth window) ---
      const rightWall1F = createWallWithOpenings(depth, h1 + 0.15, ARCH.wallT, [{ cx: -0.1, cy: 0.05, w: 2.55, h: 1.92 }]);
      plasterParts.push(placeGeo(rightWall1F, [8.56, cy1, zMid], [0, Math.PI / 2, 0]));
      const rightWin1 = buildWindowFrameGeos(2.55, 1.92, ARCH.wallT, 3, 2);
      windowWoodParts.push(placeGeo(rightWin1.wood, [8.56, cy1 + 0.05, zMid + 0.1], [0, Math.PI / 2, 0]));
      windowGlassParts.push(placeGeo(rightWin1.glass, [8.56, cy1 + 0.05, zMid + 0.1], [0, Math.PI / 2, 0]));

      const rightWall2F = createWallWithOpenings(depth, h2 + 0.15, ARCH.wallT, [{ cx: -0.15, cy: 0.12, w: 2.25, h: 1.52 }]);
      plasterParts.push(placeGeo(rightWall2F, [8.56, cy2, zMid], [0, Math.PI / 2, 0]));
      const rightWin2 = buildWindowFrameGeos(2.25, 1.52, ARCH.wallT, 3, 2);
      windowWoodParts.push(placeGeo(rightWin2.wood, [8.56, cy2 + 0.12, zMid + 0.15], [0, Math.PI / 2, 0]));
      windowGlassParts.push(placeGeo(rightWin2.glass, [8.56, cy2 + 0.12, zMid + 0.15], [0, Math.PI / 2, 0]));

      // --- Interior Baseboard Skirting Trims (adds crisp micro-architectural finish!) ---
      const baseSpecs = [
        { x: 2.51, y: ARCH.y1 + 0.06, z: ARCH.zBack + 0.30, w: 3.62 },
        { x: -6.38, y: ARCH.y1 + 0.06, z: ARCH.zBack + 0.30, w: 4.0 },
        { x: 2.26, y: ARCH.y3 + 0.06, z: ARCH.zBack + 0.30, w: 4.1 }
      ];
      for (const b of baseSpecs) {
        oakFloorParts.push(placeGeo(createBeveledBox(b.w, 0.11, 0.032, 0.008, 3), [b.x, b.y, b.z]));
      }

      // --- 360-Degree Exterior Back Wall (with recessed windows & toggleable Back Cutaway!) ---
      const backW = ARCH.xMax - ARCH.xMin; // 17.4
      const backLowerH = ARCH.y3 - ARCH.y1; // 6.34 (1F + 2F)
      const backLowerCy = (ARCH.y1 + ARCH.y3) * 0.5;
      const backOpenings = [
        // 1F Garage high clerestory transom window above cabinets (unobstructed)
        { cx: -6.38, cy: cy1 + 0.92 - backLowerCy, w: 2.35, h: 0.56 },
        // 2F Gym rear window (matches reference photo!)
        { cx: -6.38, cy: cy2 + 0.15 - backLowerCy, w: 2.2, h: 1.5 }
      ];
      const backLowerGeo = placeGeo(
        createWallWithOpenings(backW, backLowerH, ARCH.wallT, backOpenings),
        [0, backLowerCy, ARCH.zBack + ARCH.wallT * 0.5]
      );
      const backLowerMesh = new THREE.Mesh(backLowerGeo, mats.plasterBackWall);
      backLowerMesh.name = 'back-exterior-lower';
      grp.add(backLowerMesh);
      backWallMeshes.push(backLowerMesh);

      // Window frames for back openings
      for (const op of backOpenings) {
        const wf = buildWindowFrameGeos(op.w, op.h, ARCH.wallT + 0.02, 2, 2);
        windowWoodParts.push(placeGeo(wf.wood, [op.cx, backLowerCy + op.cy, ARCH.zBack + ARCH.wallT * 0.5]));
        windowGlassParts.push(placeGeo(wf.glass, [op.cx, backLowerCy + op.cy, ARCH.zBack + ARCH.wallT * 0.5]));
      }

      // Back Gable Attic Wall (pentagon matching pitched roof!)
      const gableShape = new THREE.Shape();
      gableShape.moveTo(ARCH.atticXMin, ARCH.y3);
      gableShape.lineTo(ARCH.atticXMax, ARCH.y3);
      gableShape.lineTo(ARCH.atticXMax, ARCH.atticEaveY);
      gableShape.lineTo(ARCH.atticCenterX, ARCH.atticRidgeY);
      gableShape.lineTo(ARCH.atticXMin, ARCH.atticEaveY);
      gableShape.closePath();
      const gableGeo = placeGeo(
        createBeveledExtrude(gableShape, { depth: ARCH.wallT, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, centerZ: true }),
        [0, 0, ARCH.zBack + ARCH.wallT * 0.5]
      );
      const backGableMesh = new THREE.Mesh(gableGeo, mats.plasterBackWall);
      backGableMesh.name = 'back-exterior-gable';
      grp.add(backGableMesh);
      backWallMeshes.push(backGableMesh);

      // Exterior architectural cornice bands on back wall for 360° polish
      const backTrimGeo = normalizeAndMerge([
        placeGeo(createBeveledBox(backW + 0.16, 0.16, 0.12, 0.02, 3), [0, 3.685, ARCH.zBack - 0.04]),
        placeGeo(createBeveledBox(backW + 0.16, 0.18, 0.14, 0.02, 3), [0, 6.855, ARCH.zBack - 0.05])
      ]);
      const backTrimMesh = new THREE.Mesh(backTrimGeo, mats.plasterBackWall);
      grp.add(backTrimMesh);
      backWallMeshes.push(backTrimMesh);

      grp.add(new THREE.Mesh(normalizeAndMerge(plasterParts), mats.plasterWarm));
      grp.add(new THREE.Mesh(normalizeAndMerge(oakFloorParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(concreteFloorParts), mats.concreteGarage));
      grp.add(new THREE.Mesh(normalizeAndMerge(windowWoodParts), mats.oakRafter));
      const glassMesh = new THREE.Mesh(normalizeAndMerge(windowGlassParts), mats.archGlass);
      glassMesh.userData.noShadow = true;
      grp.add(glassMesh);

      return grp;
    }
  });
  registry.spawn('arch-main-shell', { parent: root });

  // ==================== 3. PITCHED GABLE ROOF WITH INSTANCED SHINGLES & EXPOSED TIMBER RAFTERS ====================
  const roofOverhangX = 0.58;
  const roofOverhangZ = 0.44;
  const halfSpan = (ARCH.atticXMax - ARCH.atticXMin) * 0.5 + roofOverhangX; // ~5.04
  const rise = ARCH.atticRidgeY - ARCH.atticEaveY; // 1.80
  const slopeAngle = Math.atan2(rise, (ARCH.atticXMax - ARCH.atticXMin) * 0.5); // ~0.384 rad
  const slopeLen = halfSpan / Math.cos(slopeAngle);
  const roofDepth = depth + roofOverhangZ * 2; // 6.08

  registry.register('arch-roof-structure', {
    label: '人字坡屋顶桁架与封檐',
    category: 'architecture',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];
      const fasciaParts = [];

      // Sloped timber roof sheathing decks (left + right)
      for (const side of [-1, 1]) {
        const cx = ARCH.atticCenterX + side * (halfSpan * 0.5 - 0.02);
        const cy = ARCH.atticRidgeY - (halfSpan * 0.5) * Math.tan(slopeAngle) + 0.07;
        const rotZ = -side * slopeAngle;
        woodParts.push(placeGeo(createBeveledBox(slopeLen, 0.14, roofDepth, 0.015, 3), [cx, cy, zMid], [0, 0, rotZ]));
        // Front & back gable bargeboards (clean architectural dark fascia trim!)
        fasciaParts.push(placeGeo(createBeveledBox(slopeLen + 0.12, 0.19, 0.11, 0.016, 4), [cx, cy + 0.04, ARCH.zFront + roofOverhangZ], [0, 0, rotZ]));
        fasciaParts.push(placeGeo(createBeveledBox(slopeLen + 0.12, 0.19, 0.11, 0.016, 4), [cx, cy + 0.04, ARCH.zBack - roofOverhangZ], [0, 0, rotZ]));
      }
      // Heavy ridge beam & ridge cap molding
      woodParts.push(placeGeo(createBeveledBox(0.24, 0.28, roofDepth - 0.1, 0.02, 4), [ARCH.atticCenterX, ARCH.atticRidgeY - 0.06, zMid]));
      fasciaParts.push(placeGeo(createBeveledBox(0.32, 0.14, roofDepth + 0.16, 0.035, 5), [ARCH.atticCenterX, ARCH.atticRidgeY + 0.21, zMid]));
      // Top finial cap like reference photo
      fasciaParts.push(placeGeo(createSmoothLathe([[0, 0], [0.16, 0], [0.14, 0.09], [0.06, 0.16], [0, 0.20]], 32, 16), [ARCH.atticCenterX, ARCH.atticRidgeY + 0.26, ARCH.zFront + roofOverhangZ - 0.05]));

      // Exposed interior chamfered rafters (10 per slope = 20 rafters)
      for (const side of [-1, 1]) {
        const rotZ = -side * slopeAngle;
        const rLen = slopeLen - 0.45;
        const cx = ARCH.atticCenterX + side * (halfSpan * 0.46);
        const cy = ARCH.atticRidgeY - (halfSpan * 0.46) * Math.tan(slopeAngle) - 0.07;
        for (let i = 0; i < 9; i++) {
          const rz = ARCH.zBack + 0.45 + (i / 8) * (depth - 0.85);
          woodParts.push(placeGeo(createBeveledBox(rLen, 0.11, 0.09, 0.014, 3), [cx, cy, rz], [0, 0, rotZ]));
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.oakRafter));
      grp.add(new THREE.Mesh(normalizeAndMerge(fasciaParts), mats.roofSlate));
      return grp;
    }
  });
  registry.spawn('arch-roof-structure', { parent: root });

  // Hardware-instanced individual beveled slate roof tiles (~264 tiles sharing 1 prototype!)
  const shingleGeo = createBeveledBox(0.46, 0.048, 0.48, 0.012, 3);
  const shingleTransforms = [];
  const rowsPerSlope = 11;
  const colsAlongZ = 12;
  for (const side of [-1, 1]) {
    const rotZ = -side * slopeAngle;
    for (let r = 0; r < rowsPerSlope; r++) {
      const dist = 0.26 + (r / (rowsPerSlope - 1)) * (slopeLen - 0.42);
      const tx = ARCH.atticCenterX + side * dist * Math.cos(slopeAngle);
      const ty = ARCH.atticRidgeY - dist * Math.sin(slopeAngle) + 0.165;
      const stagger = (r % 2) * 0.14;
      for (let c = 0; c < colsAlongZ; c++) {
        const tz = ARCH.zBack - roofOverhangZ + 0.34 + (c / (colsAlongZ - 1)) * (roofDepth - 0.68) + (c < colsAlongZ - 1 ? stagger * 0.4 : 0);
        shingleTransforms.push({
          pos: [tx, ty, tz],
          rot: [0, 0, rotZ - side * 0.035],
          scl: [1, 1, 1]
        });
      }
    }
  }
  registry.registerInstancedBatch('inst-roof-shingle', {
    label: '坡屋顶倒角黑瓦片（硬件实例化）',
    category: 'instanced',
    geometry: shingleGeo,
    material: mats.roofSlate,
    transforms: shingleTransforms,
    parent: root
  });

  // ==================== 4. 3F LEFT TERRACE RAILING + 3F RIGHT PERGOLA & GLASS BALUSTRADE ====================
  registry.register('arch-terraces', {
    label: '三层双露台凉亭与护栏系统',
    category: 'architecture',
    buildFn: () => {
      const grp = new THREE.Group();
      const woodParts = [];
      const glassParts = [];

      // --- Left Terrace Slatted Wood Railing (X = -8.62 .. -4.38, Z = 2.30 & X = -8.62) ---
      const railY = ARCH.y3;
      const railH = 0.86;
      // Vertical posts along front + left side
      for (let i = 0; i <= 5; i++) {
        const px = -8.60 + (i / 5) * 4.22;
        woodParts.push(placeGeo(createBeveledBox(0.085, railH, 0.085, 0.015, 3), [px, railY + railH / 2, 2.28]));
      }
      for (let i = 1; i <= 4; i++) {
        const pz = 2.28 - (i / 4) * 4.85;
        woodParts.push(placeGeo(createBeveledBox(0.085, railH, 0.085, 0.015, 3), [-8.60, railY + railH / 2, pz]));
      }
      // Top cap handrail + 5 horizontal slats
      woodParts.push(placeGeo(createBeveledBox(4.36, 0.065, 0.12, 0.016, 4), [-6.48, railY + railH + 0.02, 2.28]));
      woodParts.push(placeGeo(createBeveledBox(0.12, 0.065, 5.05, 0.016, 4), [-8.60, railY + railH + 0.02, -0.18]));
      for (let s = 0; s < 5; s++) {
        const sy = railY + 0.14 + s * 0.145;
        woodParts.push(placeGeo(createBeveledBox(4.24, 0.042, 0.028, 0.008, 3), [-6.48, sy, 2.28]));
        woodParts.push(placeGeo(createBeveledBox(0.028, 0.042, 4.92, 0.008, 3), [-8.60, sy, -0.18]));
      }

      // --- Right Pergola Terrace (X = 4.82 .. 8.62, cleanly clears pitched roof eave overhang!) ---
      const pergTop = ARCH.atticEaveY - 0.08;
      const pergH = pergTop - railY;
      const pCols = [
        [8.55, 2.26], [8.55, -2.55], [4.94, 2.26], [4.94, -2.55], [8.55, -0.15]
      ];
      for (const [px, pz] of pCols) {
        woodParts.push(placeGeo(createBeveledBox(0.13, pergH, 0.13, 0.018, 4), [px, railY + pergH / 2, pz]));
      }
      // Perimeter pergola fascia beams
      woodParts.push(placeGeo(createBeveledBox(3.76, 0.16, 0.14, 0.018, 4), [6.74, pergTop, 2.26]));
      woodParts.push(placeGeo(createBeveledBox(3.76, 0.16, 0.14, 0.018, 4), [6.74, pergTop, -2.55]));
      woodParts.push(placeGeo(createBeveledBox(0.14, 0.16, 5.02, 0.018, 4), [8.55, pergTop, -0.15]));
      woodParts.push(placeGeo(createBeveledBox(0.14, 0.16, 5.02, 0.018, 4), [4.94, pergTop, -0.15]));
      // Overhead timber pergola louver rafters (14 slats)
      for (let i = 0; i < 14; i++) {
        const lx = 5.10 + (i / 13) * 3.30;
        woodParts.push(placeGeo(createBeveledBox(0.068, 0.13, 4.78, 0.012, 3), [lx, pergTop + 0.03, -0.15]));
      }
      // Front & right glass balustrade with oak handrail
      woodParts.push(placeGeo(createBeveledBox(4.06, 0.06, 0.09, 0.016, 4), [6.58, railY + 0.88, 2.26]));
      woodParts.push(placeGeo(createBeveledBox(0.09, 0.06, 4.85, 0.016, 4), [8.55, railY + 0.88, -0.15]));
      glassParts.push(placeGeo(new THREE.BoxGeometry(3.86, 0.78, 0.024), [6.58, railY + 0.45, 2.26]));
      glassParts.push(placeGeo(new THREE.BoxGeometry(0.024, 0.78, 4.65), [8.55, railY + 0.45, -0.15]));

      grp.add(new THREE.Mesh(normalizeAndMerge(woodParts), mats.oakPlinth));
      const gMesh = new THREE.Mesh(normalizeAndMerge(glassParts), mats.archGlass);
      gMesh.userData.noShadow = true;
      grp.add(gMesh);
      return grp;
    }
  });
  registry.spawn('arch-terraces', { parent: root });

  // ==================== 5. STAIRCASES (1F->2F, 2F->3F) & BALUSTRADES (SHARED INSTANCED TREADS & SPINDLES) ====================
  const stairTreadGeo = createBeveledBox(0.84, 0.055, 0.25, 0.012, 3);
  const treadTransforms = [];

  const addFlight = (xCenter, yBottom, yTop, zStart, zEnd, steps = 14) => {
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      treadTransforms.push({
        pos: [xCenter, yBottom + t * (yTop - yBottom), zStart + t * (zEnd - zStart)],
        rot: [0, 0, 0],
        scl: [1, 1, 1]
      });
    }
  };
  // 1F Vault -> 2F Library staircase
  addFlight(1.14, ARCH.y1 + 0.06, ARCH.y2 - 0.04, 1.05, -2.35, 14);
  // 2F Growth -> 3F Dev staircase
  addFlight(2.77, ARCH.y2 + 0.06, ARCH.y3 - 0.04, 1.05, -2.35, 14);

  registry.registerInstancedBatch('inst-stair-tread', {
    label: '实木倒角楼梯踏板（硬件实例化）',
    category: 'instanced',
    geometry: stairTreadGeo,
    material: mats.oakFloor,
    transforms: treadTransforms,
    parent: root
  });

  // Turned wooden spindles (InstancedMesh across 2F Library rail + 3F AI Dev front rail + stair rails!)
  const spindleGeo = createSmoothLathe([
    [0, 0], [0.022, 0], [0.022, 0.08], [0.015, 0.14], [0.023, 0.22],
    [0.014, 0.32], [0.014, 0.58], [0.022, 0.66], [0.015, 0.72], [0.022, 0.78], [0, 0.78]
  ], 18, 0);
  const spindleTransforms = [];
  // 2F Library stairwell balustrade (trimmed to clear the 2F Library <-> Growth doorway cleanly!)
  for (let i = 0; i < 8; i++) {
    spindleTransforms.push({ pos: [0.68 + (i / 7) * 0.96, ARCH.y2 + 0.04, 1.65] });
  }
  for (let i = 0; i < 6; i++) {
    spindleTransforms.push({ pos: [0.68, ARCH.y2 + 0.04, 1.65 - (i / 5) * 1.1] });
  }
  // 3F AI Dev signature front wooden balustrade (compact height so monitors/desk stay unobstructed!)
  for (let i = 0; i < 16; i++) {
    spindleTransforms.push({ pos: [0.88 + (i / 15) * 2.08, ARCH.y3 + 0.04, 2.06], scl: [1, 0.72, 1] });
  }
  registry.registerInstancedBatch('inst-baluster-spindle', {
    label: '车削实木栏杆立柱（硬件实例化）',
    category: 'instanced',
    geometry: spindleGeo,
    material: mats.oakPlinth,
    transforms: spindleTransforms,
    parent: root
  });

  // Staircase stringers + balustrade rails + newel posts
  registry.register('arch-stair-rails', {
    label: '楼梯侧梁与护栏扶手框架',
    category: 'architecture',
    buildFn: () => {
      const grp = new THREE.Group();
      const parts = [];
      const addStringers = (xCenter, y0, y1, z0, z1) => {
        const dy = y1 - y0;
        const dz = z1 - z0;
        const len = Math.hypot(dy, dz);
        const pitch = Math.atan2(dy, -dz);
        const cy = (y0 + y1) * 0.5;
        const cz = (z0 + z1) * 0.5;
        for (const dx of [-0.43, 0.43]) {
          parts.push(placeGeo(createBeveledBox(0.06, 0.20, len, 0.012, 3), [xCenter + dx, cy - 0.05, cz], [pitch, 0, 0]));
        }
        // Sloped handrail on open side
        parts.push(placeGeo(createBeveledBox(0.075, 0.06, len, 0.015, 4), [xCenter + 0.43, cy + 0.72, cz], [pitch, 0, 0]));
        parts.push(placeGeo(createBeveledBox(0.095, 0.94, 0.095, 0.016, 4), [xCenter + 0.43, y0 + 0.47, z0 + 0.08]));
      };
      addStringers(1.14, ARCH.y1, ARCH.y2, 1.05, -2.35);
      addStringers(2.77, ARCH.y2, ARCH.y3, 1.05, -2.35);

      // 2F Library balustrade top/bottom rails & newels (leaves clean walkway to 2F Library <-> Growth door)
      parts.push(placeGeo(createBeveledBox(1.06, 0.065, 0.09, 0.016, 4), [1.18, ARCH.y2 + 0.85, 1.65]));
      parts.push(placeGeo(createBeveledBox(1.02, 0.05, 0.075, 0.012, 3), [1.18, ARCH.y2 + 0.05, 1.65]));
      parts.push(placeGeo(createBeveledBox(0.09, 0.065, 1.20, 0.016, 4), [0.68, ARCH.y2 + 0.85, 1.08]));
      parts.push(placeGeo(createBeveledBox(0.11, 0.94, 0.11, 0.018, 4), [0.68, ARCH.y2 + 0.47, 1.65]));
      parts.push(placeGeo(createBeveledBox(0.11, 0.94, 0.11, 0.018, 4), [1.68, ARCH.y2 + 0.47, 1.65]));

      // 3F AI Dev front balustrade top/bottom rails & newels (low gallery rail matching reference photo)
      parts.push(placeGeo(createBeveledBox(2.22, 0.062, 0.09, 0.016, 4), [1.92, ARCH.y3 + 0.62, 2.06]));
      parts.push(placeGeo(createBeveledBox(2.18, 0.05, 0.075, 0.012, 3), [1.92, ARCH.y3 + 0.05, 2.06]));
      parts.push(placeGeo(createBeveledBox(0.105, 0.68, 0.105, 0.018, 4), [0.84, ARCH.y3 + 0.34, 2.06]));
      parts.push(placeGeo(createBeveledBox(0.105, 0.68, 0.105, 0.018, 4), [3.00, ARCH.y3 + 0.34, 2.06]));

      grp.add(new THREE.Mesh(normalizeAndMerge(parts), mats.oakPlinth));
      return grp;
    }
  });
  registry.spawn('arch-stair-rails', { parent: root });

  return {
    root,
    setBackCutaway(transparent) {
      mats.uniforms.backCutawayOpacity.value = transparent ? 0.18 : 1.0;
      mats.plasterBackWall.transparent = Boolean(transparent);
      mats.plasterBackWall.depthWrite = !transparent;
      mats.plasterBackWall.side = transparent ? THREE.DoubleSide : THREE.FrontSide;
      mats.plasterBackWall.needsUpdate = true;
      for (const m of backWallMeshes) {
        m.castShadow = !transparent;
      }
    }
  };
}
