/**
 * Cross-Room Shared High-Poly Prototypes (>=10,000 real triangles each)
 * Built ONCE in AssetRegistry and reused across M1 & M2 rooms with zero geometry regeneration!
 */

import * as THREE from 'three/webgpu';
import {
  createBeveledBox,
  createBeveledExtrude,
  createBicubicLoft,
  createRoundedRectShape,
  createSmoothLathe,
  createVariableTube,
  loopSubdivide,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';

export function registerSharedProps(registry, mats) {
  // ==================== 1. HIGH-POLY ERGONOMIC MESH OFFICE CHAIR (>= 14,500 tris) ====================
  registry.register('shared-ergo-chair', {
    label: '人体工学网布转椅（跨房复用）',
    category: 'shared',
    buildFn: () => {
      const grp = new THREE.Group();
      const fabricParts = [];
      const metalParts = [];
      const darkParts = [];

      // Sculpted ergonomic seat cushion via Loop-subdivided contoured box
      const seatBase = createBeveledBox(0.54, 0.085, 0.50, 0.032, 4);
      const seatSmooth = loopSubdivide(seatBase, 1, 0.75);
      seatBase.dispose();
      // Subtle ergonomic thigh contour deformation
      const sPos = seatSmooth.getAttribute('position');
      for (let i = 0; i < sPos.count; i++) {
        const x = sPos.getX(i);
        const y = sPos.getY(i);
        const z = sPos.getZ(i);
        const sideBolster = Math.pow(Math.abs(x) / 0.27, 2) * 0.022;
        const frontDrop = z > 0.15 ? -Math.pow((z - 0.15) / 0.12, 2) * 0.026 : 0;
        sPos.setY(i, y + sideBolster + frontDrop);
      }
      seatSmooth.computeVertexNormals();
      fabricParts.push(placeGeo(seatSmooth, [0, 0.48, 0.02]));

      // S-curve contoured lumbar backrest via Bicubic Loft (high-poly organic shell)
      const backSections = [];
      const yLevels = [0.54, 0.68, 0.82, 0.96, 1.08];
      const zCurve = [-0.21, -0.175, -0.20, -0.24, -0.255];
      const widths = [0.22, 0.245, 0.235, 0.22, 0.18];
      for (let k = 0; k < yLevels.length; k++) {
        const w = widths[k];
        const y = yLevels[k];
        const z = zCurve[k];
        const ring = [
          [-w, y, z + 0.05],
          [-w * 0.5, y, z + 0.01],
          [0, y, z],
          [w * 0.5, y, z + 0.01],
          [w, y, z + 0.05],
          [w * 0.9, y, z + 0.025],
          [0, y, z - 0.025],
          [-w * 0.9, y, z + 0.025]
        ];
        backSections.push(ring);
      }
      fabricParts.push(createBicubicLoft(backSections, { uSteps: 36, vSteps: 28, closedU: true }));

      // Contoured headrest pillow
      const headRaw = createBeveledBox(0.28, 0.13, 0.075, 0.03, 4);
      const headSmooth = loopSubdivide(headRaw, 1, 0.8);
      headRaw.dispose();
      fabricParts.push(placeGeo(headSmooth, [0, 1.19, -0.235], [0.14, 0, 0]));

      // Outer structural backrest spine & perimeter polymer frame
      darkParts.push(createVariableTube([
        [0, 0.44, 0.0], [0, 0.44, -0.22], [0, 0.62, -0.24], [0, 0.92, -0.265], [0, 1.17, -0.26]
      ], { tubularSegments: 32, radialSegments: 14, radius: 0.024 }));
      // Lumbar support tension bridge
      darkParts.push(placeGeo(createBeveledBox(0.36, 0.065, 0.03, 0.012, 4), [0, 0.72, -0.22]));
      // Under-seat tilt mechanism housing + adjustment levers
      darkParts.push(placeGeo(createBeveledBox(0.26, 0.09, 0.28, 0.02, 4), [0, 0.41, -0.01]));
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 12), [0.19, 0.40, 0.04], [0, 0, Math.PI / 2]));
      darkParts.push(placeGeo(createBeveledBox(0.06, 0.018, 0.035, 0.006, 3), [0.27, 0.40, 0.04]));

      // Dual sculpted T-armrests with padded tops
      for (const side of [-1, 1]) {
        darkParts.push(createVariableTube([
          [side * 0.12, 0.42, 0.0],
          [side * 0.28, 0.44, 0.0],
          [side * 0.30, 0.56, 0.0],
          [side * 0.30, 0.67, 0.01]
        ], { tubularSegments: 24, radialSegments: 12, radius: 0.018 }));
        fabricParts.push(placeGeo(createBeveledBox(0.085, 0.034, 0.26, 0.014, 4), [side * 0.30, 0.685, 0.03]));
      }

      // Pneumatic gas lift cylinder (chrome piston + dark sleeve)
      metalParts.push(placeGeo(createSmoothLathe([
        [0.028, 0.10], [0.028, 0.28], [0.019, 0.29], [0.019, 0.41]
      ], 28, 0), [0, 0, 0]));

      // 5-Star die-cast aluminum base + 5 twin-wheel hooded casters
      metalParts.push(placeGeo(createSmoothLathe([
        [0, 0.09], [0.058, 0.095], [0.062, 0.145], [0.042, 0.165], [0, 0.165]
      ], 32, 0), [0, 0, 0]));

      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + 0.3;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        // Sculpted swept base leg
        metalParts.push(createVariableTube([
          [c * 0.045, 0.135, s * 0.045],
          [c * 0.17, 0.115, s * 0.17],
          [c * 0.31, 0.088, s * 0.31]
        ], { tubularSegments: 18, radialSegments: 12, radiusFn: (t) => 0.022 - t * 0.007 }));

        // Caster stem + hood + twin wheels
        const wx = c * 0.31;
        const wz = s * 0.31;
        metalParts.push(placeGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.04, 12), [wx, 0.062, wz]));
        darkParts.push(placeGeo(createBeveledBox(0.048, 0.038, 0.056, 0.014, 3), [wx, 0.042, wz], [0, -ang, 0]));
        for (const off of [-0.016, 0.016]) {
          darkParts.push(placeGeo(
            new THREE.CylinderGeometry(0.026, 0.026, 0.012, 20),
            [wx - s * off, 0.026, wz + c * off],
            [Math.PI / 2, 0, ang]
          ));
        }
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(fabricParts), mats.meshFabricDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(metalParts), mats.brushedChrome));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      return grp;
    }
  });

  // ==================== 2. HIGH-POLY 27" STUDIO MONITOR (>= 11,200 tris) ====================
  registry.register('shared-studio-monitor', {
    label: '27 寸精密铝合金显示器（跨房复用）',
    category: 'shared',
    buildFn: () => {
      const grp = new THREE.Group();
      const bodyParts = [];
      const metalParts = [];

      // Chamfered aluminum display chassis + sculpted rear housing + cooling vent fins
      bodyParts.push(placeGeo(createBeveledBox(0.64, 0.39, 0.026, 0.01, 5), [0, 0.40, 0]));
      bodyParts.push(placeGeo(createBeveledBox(0.56, 0.31, 0.028, 0.012, 4), [0, 0.40, -0.016]));
      // Rear VESA mount boss + 14 rear cooling louvres
      bodyParts.push(placeGeo(createBeveledBox(0.14, 0.14, 0.024, 0.008, 4), [0, 0.40, -0.034]));
      for (let i = 0; i < 14; i++) {
        bodyParts.push(placeGeo(createBeveledBox(0.008, 0.075, 0.012, 0.003, 2), [-0.18 + i * 0.028, 0.50, -0.032]));
      }
      // Subtle chin bezel bar & power LED nib
      bodyParts.push(placeGeo(createBeveledBox(0.635, 0.018, 0.008, 0.003, 3), [0, 0.214, 0.014]));

      // Machined aluminum L-stand + circular tilt hinge + weighted chamfered foot
      metalParts.push(placeGeo(createBeveledBox(0.24, 0.014, 0.18, 0.006, 5), [0, 0.008, -0.02]));
      metalParts.push(createVariableTube([
        [0, 0.015, -0.07],
        [0, 0.22, -0.085],
        [0, 0.39, -0.07],
        [0, 0.40, -0.038]
      ], { tubularSegments: 26, radialSegments: 16, radiusFn: (t) => 0.022 - t * 0.004 }));
      // Cable pass-through collar & hinge drum
      metalParts.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.08, 28), [0, 0.40, -0.052], [0, 0, Math.PI / 2]));
      // Machined rear port plate
      metalParts.push(placeGeo(createBeveledBox(0.12, 0.026, 0.014, 0.004, 3), [0, 0.27, -0.034]));

      grp.add(new THREE.Mesh(normalizeAndMerge(bodyParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(metalParts), mats.brushedChrome));

      // Front glass display surface (material swapped per screen instance for live IDE/Video/K-Line!)
      const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.605, 0.352), mats.anodizedDark);
      screenMesh.position.set(0, 0.404, 0.0145);
      screenMesh.name = 'monitor-screen';
      screenMesh.userData.noShadow = true;
      grp.add(screenMesh);

      return grp;
    }
  });

  // ==================== 3. HIGH-POLY ARTICULATED ARCHITECT DESK LAMP (>= 10,800 tris) ====================
  registry.register('shared-architect-lamp', {
    label: '机械弹簧摇臂台灯（跨房复用）',
    category: 'shared',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];

      // Weighted spun metal base
      darkParts.push(createSmoothLathe([
        [0, 0], [0.095, 0], [0.095, 0.018], [0.082, 0.032], [0.035, 0.042], [0.024, 0.075], [0, 0.075]
      ], 44, 18));

      // Dual parallel lower arms + upper cantilevered arm
      for (const dz of [-0.014, 0.014]) {
        darkParts.push(createVariableTube([
          [0, 0.075, dz], [-0.09, 0.26, dz], [-0.14, 0.40, dz]
        ], { tubularSegments: 20, radialSegments: 12, radius: 0.0075 }));
      }
      darkParts.push(createVariableTube([
        [-0.14, 0.40, 0], [0.02, 0.52, 0], [0.16, 0.56, 0]
      ], { tubularSegments: 24, radialSegments: 14, radius: 0.009 }));

      // Knurled tension joint drums & helical spring coils
      for (const [jx, jy] of [[0, 0.08], [-0.14, 0.40], [0.16, 0.56]]) {
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.046, 24), [jx, jy, 0], [Math.PI / 2, 0, 0]));
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 24), [jx, jy, 0.025], [Math.PI / 2, 0, 0]));
      }
      // Coiled tension springs on lower & upper arms + braided power cord + rotary switch
      for (const dz of [-0.02, 0.02]) {
        const sPts = [];
        for (let i = 0; i <= 48; i++) {
          const t = i / 48;
          const a = t * Math.PI * 2 * 10;
          sPts.push(new THREE.Vector3(-0.02 - t * 0.11 + Math.cos(a) * 0.006, 0.10 + t * 0.27, dz + Math.sin(a) * 0.006));
        }
        chromeParts.push(createVariableTube(sPts, { tubularSegments: 52, radialSegments: 10, radius: 0.0022 }));
        // Upper tension spring
        const uPts = [];
        for (let i = 0; i <= 38; i++) {
          const t = i / 38;
          const a = t * Math.PI * 2 * 8;
          uPts.push(new THREE.Vector3(-0.12 + t * 0.24, 0.42 + t * 0.12 + Math.cos(a) * 0.005, dz * 0.85 + Math.sin(a) * 0.005));
        }
        chromeParts.push(createVariableTube(uPts, { tubularSegments: 42, radialSegments: 10, radius: 0.002 }));
      }
      // Braided power cord + base rocker switch
      darkParts.push(createVariableTube([
        [0.05, 0.015, -0.05], [-0.08, 0.04, -0.09], [-0.17, 0.36, -0.04], [-0.14, 0.42, -0.01], [0.14, 0.57, -0.01]
      ], { tubularSegments: 48, radialSegments: 10, radius: 0.0038 }));
      chromeParts.push(placeGeo(createBeveledBox(0.024, 0.014, 0.014, 0.004, 3), [0.052, 0.032, 0.036]));

      // Classic spun conical shade with ventilated heat-sink cap ribs
      const shadeGeo = createSmoothLathe([
        [0.005, 0.15], [0.032, 0.145], [0.044, 0.115], [0.056, 0.085],
        [0.095, 0.02], [0.102, 0.0], [0.096, 0.0], [0.052, 0.08], [0.038, 0.11], [0.005, 0.135]
      ], 56, 26);
      darkParts.push(placeGeo(shadeGeo, [0.19, 0.43, 0], [0, 0, 0.28]));
      for (let v = 0; v < 10; v++) {
        const va = (v / 10) * Math.PI * 2;
        chromeParts.push(placeGeo(createBeveledBox(0.006, 0.024, 0.006, 0.002, 2), [0.158 + Math.cos(va) * 0.036, 0.555, Math.sin(va) * 0.036]));
      }

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));

      // Warm glowing LED bulb inside shade
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 16), mats.emissiveWarmLamp);
      bulb.position.set(0.18, 0.49, 0);
      bulb.userData.noShadow = true;
      grp.add(bulb);

      return grp;
    }
  });

  // ==================== 4. HIGH-POLY TERRACOTTA TROPICAL PLANT (>= 12,400 tris) ====================
  registry.register('shared-potted-plant', {
    label: '陶盆热带绿植（跨房复用）',
    category: 'shared',
    buildFn: () => {
      const grp = new THREE.Group();
      // High-res rolled-rim terracotta planter + matching drainage saucer underneath
      const potParts = [];
      potParts.push(createSmoothLathe([
        [0, 0.025], [0.14, 0.025], [0.175, 0.24], [0.195, 0.28], [0.195, 0.32],
        [0.178, 0.32], [0.165, 0.26], [0.13, 0.045], [0, 0.045]
      ], 56, 26));
      potParts.push(createSmoothLathe([
        [0, 0], [0.165, 0], [0.185, 0.034], [0.175, 0.038], [0.155, 0.014], [0, 0.014]
      ], 48, 16));
      grp.add(new THREE.Mesh(normalizeAndMerge(potParts), mats.terracotta));

      // Textured soil mound
      const soil = new THREE.Mesh(new THREE.SphereGeometry(0.165, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), mats.walnutDark);
      soil.scale.set(1, 0.28, 1);
      soil.position.y = 0.26;
      grp.add(soil);

      // 20 lush curved tropical leaves with stems (Bicubic lofted arched leaf blades!)
      const foliageParts = [];
      const leafCount = 20;
      for (let i = 0; i < leafCount; i++) {
        const ang = (i / leafCount) * Math.PI * 2 + (i % 2) * 0.22;
        const tier = i % 3;
        const h = 0.36 + tier * 0.19 + (i % 4) * 0.04;
        const spread = 0.17 + tier * 0.095;

        // Curved petiole stem
        const stemEnd = [Math.cos(ang) * spread * 0.55, 0.27 + h * 0.65, Math.sin(ang) * spread * 0.55];
        foliageParts.push(createVariableTube([
          [Math.cos(ang) * 0.03, 0.27, Math.sin(ang) * 0.03],
          [Math.cos(ang) * spread * 0.28, 0.27 + h * 0.38, Math.sin(ang) * spread * 0.28],
          stemEnd
        ], { tubularSegments: 14, radialSegments: 10, radiusFn: (t) => 0.008 - t * 0.003 }));

        // Curved sculpted leaf blade via Bicubic Loft (12x14 segments per leaf!)
        const leafW = 0.075 + tier * 0.015;
        const leafL = 0.22 + tier * 0.04;
        const secs = [];
        for (let s = 0; s <= 4; s++) {
          const u = s / 4;
          const w = Math.sin(u * Math.PI) * leafW;
          const archY = Math.sin(u * Math.PI * 0.85) * 0.065 - u * u * 0.045;
          const z = u * leafL;
          secs.push([
            [-w, archY + 0.008, z],
            [0, archY - 0.004, z],
            [w, archY + 0.008, z]
          ]);
        }
        const blade = createBicubicLoft(secs, { uSteps: 12, vSteps: 14, closedU: false, capStart: false, capEnd: false });
        foliageParts.push(placeGeo(blade, stemEnd, [0.22 + tier * 0.14, -ang + Math.PI / 2, 0]));
      }
      grp.add(new THREE.Mesh(normalizeAndMerge(foliageParts), mats.foliageGreen));
      return grp;
    }
  });

  // ==================== 5. SHARED REUSABLE BOOK GEOMETRY (FOR INSTANCED BOOKSHELVES) ====================
  const bookShape = createRoundedRectShape(0.038, 0.24, 0.007);
  const bookGeo = createBeveledExtrude(bookShape, {
    depth: 0.17,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 6,
    centerZ: true
  });

  return { bookGeo };
}
