/**
 * M2 Rooms:
 * 1) 3F Video & Game Creation Studio (X = [-4.13, -0.05], Y = 6.99)
 *    - Sloped Ceiling Track Spotlights + Wall-Mounted Game Controller + Ribbed Acoustic Foam Panels (Instanced!)
 *    - Dual Oak Workstations + 4 Instanced Studio Reference Speakers + 2 Reused Live Monitors (NLE + Game World!) + Reused Ergo Chair
 *    - Cinema Camera on Fluid-Head Tripod (clickable REC tally & pan!) + Sculpted Acoustic Folk Guitar
 * 2) 3F Right Astronomical Inspiration Terrace (X = [4.57, 8.70], Y = 6.99)
 *    - Refractor Astronomical Telescope on Equatorial Tripod (clickable sky slew!)
 *    - Studio Artist Easel (Lightbulb + Flowchart Sketch) + Outdoor Slatted Oak Lounge Armchair
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import {
  createBeveledBox,
  createBeveledExtrude,
  createSmoothLathe,
  createVariableTube,
  loopSubdivide,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';
import {
  createGameWorldScreen,
  createIdeaSketchTexture,
  createNleTimelineScreen
} from '../engine/screens.js';

function buildGuitarBodyShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.24);
  s.bezierCurveTo(0.18, -0.24, 0.21, -0.10, 0.145, -0.02);
  s.bezierCurveTo(0.11, 0.03, 0.11, 0.07, 0.14, 0.12);
  s.bezierCurveTo(0.165, 0.18, 0.12, 0.25, 0, 0.25);
  s.bezierCurveTo(-0.12, 0.25, -0.165, 0.18, -0.14, 0.12);
  s.bezierCurveTo(-0.11, 0.07, -0.11, 0.03, -0.145, -0.02);
  s.bezierCurveTo(-0.21, -0.10, -0.18, -0.24, 0, -0.24);
  return s;
}

export function buildStudioAndTerrace(parent, mats, registry, lighting, interaction, audio) {
  const group = new THREE.Group();
  group.name = 'rooms-studio-terrace';
  parent.add(group);

  const yFloor = ARCH.y3 + 0.03;

  // ==================== 1. 3F VIDEO/GAME STUDIO: DESKS, TRACK LIGHTS & WALL GAMEPAD (>= 18,500 tris) ====================
  registry.register('hero-studio-desks-lights', {
    label: '视频游戏室双工位、轨道射灯组与墙挂游戏手柄',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const darkParts = [];
      const chromeParts = [];
      const glowParts = [];

      // Left Editing Desk (faces left wall at local X = -1.60)
      oakParts.push(placeGeo(createBeveledBox(0.76, 0.052, 1.56, 0.014, 4), [-1.52, 0.74, 0.12]));
      for (const lz of [-0.62, 0.84]) {
        darkParts.push(placeGeo(createBeveledBox(0.68, 0.72, 0.045, 0.008, 3), [-1.52, 0.36, lz]));
      }
      // Audio interface + studio headphones on left desk
      darkParts.push(placeGeo(createBeveledBox(0.22, 0.055, 0.14, 0.008, 3), [-1.36, 0.795, 0.56]));
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 18), [-1.30, 0.80, 0.62], [0, 0, Math.PI / 2]));

      // Right Game/3D Desk (against back wall at local X = +0.42, Z = -1.78)
      oakParts.push(placeGeo(createBeveledBox(1.86, 0.052, 0.78, 0.014, 4), [0.42, 0.74, -1.78]));
      darkParts.push(placeGeo(createBeveledBox(0.46, 0.68, 0.62, 0.014, 4), [1.08, 0.34, -1.78]));
      for (let d = 0; d < 3; d++) {
        darkParts.push(placeGeo(createBeveledBox(0.40, 0.19, 0.022, 0.006, 3), [1.08, 0.14 + d * 0.21, -1.46]));
      }
      darkParts.push(placeGeo(createBeveledBox(0.048, 0.72, 0.66, 0.008, 3), [-0.42, 0.36, -1.78]));
      // Keyboard & mouse on right desk
      darkParts.push(placeGeo(createBeveledBox(0.38, 0.022, 0.14, 0.006, 3), [0.32, 0.78, -1.56]));
      darkParts.push(placeGeo(createBeveledBox(0.068, 0.032, 0.11, 0.016, 3), [0.64, 0.785, -1.56]));

      // Overhead Studio Track Lighting Rail + Ceiling Hanger Stems + 6 Articulated Spotlights!
      darkParts.push(placeGeo(createBeveledBox(2.45, 0.04, 0.05, 0.008, 3), [0.15, 2.72, -1.25], [0, 0, 0.36]));
      for (const hx of [-0.75, 0.15, 1.05]) {
        const hy = 2.72 + (hx - 0.15) * 0.37;
        darkParts.push(placeGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.72, 12), [hx, hy + 0.36, -1.25]));
      }
      darkParts.push(placeGeo(createBeveledBox(1.85, 0.036, 0.045, 0.008, 3), [0.35, 2.48, -1.85]));
      for (const hx of [-0.35, 1.05]) {
        darkParts.push(placeGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.85, 12), [hx, 2.90, -1.85]));
      }
      for (let i = 0; i < 6; i++) {
        const sx = -0.82 + i * 0.40;
        const sy = 2.38 + (i < 3 ? i * 0.14 : (i - 3) * 0.02);
        const sz = i < 3 ? -1.25 : -1.85;
        darkParts.push(placeGeo(new THREE.CylinderGeometry(0.045, 0.056, 0.14, 24), [sx, sy, sz], [0.42, 0, (i % 2 === 0 ? 0.2 : -0.2)]));
        glowParts.push(placeGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.012, 20), [sx, sy - 0.068, sz + 0.032], [0.42, 0, (i % 2 === 0 ? 0.2 : -0.2)]));
      }

      // Wall-Mounted Sculpted Gamepad Controller + Framed Print above right desk (matches photo!)
      const gx = 0.62, gy = 1.98, gz = -2.28;
      darkParts.push(placeGeo(createBeveledBox(0.28, 0.14, 0.055, 0.032, 5), [gx, gy, gz]));
      for (const s of [-1, 1]) {
        darkParts.push(createVariableTube([
          [gx + s * 0.10, gy - 0.02, gz], [gx + s * 0.15, gy - 0.11, gz + 0.01], [gx + s * 0.17, gy - 0.18, gz + 0.015]
        ], { tubularSegments: 16, radialSegments: 14, radiusFn: (t) => 0.042 - t * 0.008 }));
        // Twin thumbsticks
        chromeParts.push(placeGeo(createSmoothLathe([[0, 0], [0.012, 0], [0.012, 0.022], [0.024, 0.028], [0, 0.03]], 18, 0), [gx + s * 0.055, gy - 0.025, gz + 0.026], [Math.PI / 2, 0, 0]));
      }
      // 4 Action buttons + D-pad
      for (let b = 0; b < 4; b++) {
        const a = (b / 4) * Math.PI * 2;
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 14), [gx + 0.095 + Math.cos(a) * 0.028, gy + 0.025 + Math.sin(a) * 0.028, gz + 0.03], [Math.PI / 2, 0, 0]));
      }
      // Framed artwork beside gamepad
      oakParts.push(placeGeo(createBeveledBox(0.56, 0.42, 0.032, 0.008, 3), [-0.05, 1.98, -2.30]));

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      const gMesh = new THREE.Mesh(normalizeAndMerge(glowParts), mats.emissiveStudioSpot);
      gMesh.userData.noShadow = true;
      grp.add(gMesh);
      return grp;
    }
  });

  // ==================== 2. HERO CINEMA CAMERA ON FLUID-HEAD TRIPOD (>= 15,200 tris, CLICKABLE REC!) ====================
  registry.register('hero-cinema-camera', {
    label: '电影摄影机与液压云台三脚架（可切 REC）',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];

      // 3-Leg telescoping aluminum tripod + mid-level spreader + center column
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.45;
        const fx = Math.cos(a) * 0.40, fz = Math.sin(a) * 0.40;
        const tx = Math.cos(a) * 0.065, tz = Math.sin(a) * 0.065;
        // Twin upper leg tubes + lower telescoping tube + rubber foot
        darkParts.push(createVariableTube([[fx, 0.02, fz], [tx, 1.18, tz]], { tubularSegments: 18, radialSegments: 12, radiusFn: (t) => 0.011 + t * 0.005 }));
        chromeParts.push(createVariableTube([[fx * 0.52, 0.56, fz * 0.52], [0, 0.52, 0]], { tubularSegments: 10, radialSegments: 10, radius: 0.008 }));
        darkParts.push(placeGeo(new THREE.SphereGeometry(0.018, 14, 10), [fx, 0.018, fz]));
      }
      // Tripod apex spider + center column + fluid pan/tilt head
      darkParts.push(placeGeo(createSmoothLathe([[0, 1.14], [0.075, 1.15], [0.075, 1.24], [0.045, 1.26], [0, 1.26]], 32, 0), [0, 0, 0]));
      chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 20), [0, 1.28, 0]));

      // Articulated Camera Head Pivot (pans subtly when REC is active!)
      const headPivot = new THREE.Group();
      headPivot.name = 'camera-head-pivot';
      headPivot.position.set(0, 1.40, 0);
      grp.add(headPivot);

      const hDark = [];
      const hChrome = [];
      // Fluid head block + angled pan bar handle + quick-release plate
      hDark.push(placeGeo(createBeveledBox(0.11, 0.09, 0.14, 0.016, 4), [0, 0.02, 0]));
      hDark.push(createVariableTube([[0.06, 0.02, -0.02], [0.09, -0.04, -0.22], [0.09, -0.09, -0.34]], { tubularSegments: 18, radialSegments: 12, radius: 0.010 }));
      // Cinema camera body + top cage handle + shotgun mic + rear V-mount battery
      hDark.push(placeGeo(createBeveledBox(0.15, 0.16, 0.24, 0.018, 4), [0, 0.15, 0]));
      hDark.push(placeGeo(createBeveledBox(0.11, 0.13, 0.065, 0.012, 3), [0, 0.15, -0.15]));
      hDark.push(createVariableTube([[0, 0.23, -0.08], [0, 0.30, -0.06], [0, 0.30, 0.09], [0, 0.23, 0.09]], { tubularSegments: 22, radialSegments: 12, radius: 0.011 }));
      hDark.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 20), [0.065, 0.28, 0.08], [Math.PI / 2, 0, 0]));
      // Precision multi-ring cine prime lens + matte box hood!
      const lensGeo = createSmoothLathe([
        [0, 0], [0.056, 0], [0.058, 0.04], [0.064, 0.055], [0.064, 0.095],
        [0.058, 0.11], [0.062, 0.14], [0.055, 0.175], [0.044, 0.175], [0.044, 0.155], [0, 0.155]
      ], 44, 20);
      hDark.push(placeGeo(lensGeo, [0, 0.15, 0.12], [Math.PI / 2, 0, 0]));
      hChrome.push(placeGeo(new THREE.TorusGeometry(0.065, 0.005, 12, 36), [0, 0.15, 0.195]));
      // Matte box cinema hood
      hDark.push(placeGeo(createBeveledBox(0.19, 0.13, 0.065, 0.012, 4), [0, 0.15, 0.305]));
      // Side flip-out LCD monitor
      hDark.push(placeGeo(createBeveledBox(0.12, 0.08, 0.016, 0.005, 3), [-0.14, 0.15, -0.02], [0, 0.35, 0]));

      headPivot.add(new THREE.Mesh(normalizeAndMerge(hDark), mats.anodizedDark));
      headPivot.add(new THREE.Mesh(normalizeAndMerge(hChrome), mats.brushedChrome));
      // Glowing RED REC Tally Light!
      const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.014, 14, 12), mats.emissiveCarTaillight);
      recLed.position.set(0.065, 0.235, 0.115);
      recLed.name = 'camera-rec-led';
      recLed.userData.noShadow = true;
      headPivot.add(recLed);

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      return grp;
    }
  });

  // ==================== 3. HERO ACOUSTIC FOLK GUITAR ON FLOOR STAND (>= 14,800 tris) ====================
  registry.register('hero-acoustic-guitar', {
    label: '民谣原声木吉他与落地琴架',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const spruceParts = [];
      const mahoganyParts = [];
      const darkParts = [];
      const chromeParts = [];

      const bodyShape = buildGuitarBodyShape();
      // Main hollow-style hourglass body (mahogany sides/back + spruce top face)
      mahoganyParts.push(placeGeo(createBeveledExtrude(bodyShape, { depth: 0.105, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 4, curveSegments: 36, centerZ: true }), [0, 0.36, 0]));
      spruceParts.push(placeGeo(createBeveledExtrude(bodyShape, { depth: 0.012, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 3, curveSegments: 36, centerZ: true }), [0, 0.36, 0.056]));
      // Soundhole dark recess + ornate rosette ring + rosewood bridge + pickguard
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.014, 36), [0, 0.42, 0.059], [Math.PI / 2, 0, 0]));
      chromeParts.push(placeGeo(new THREE.TorusGeometry(0.058, 0.005, 10, 36), [0, 0.42, 0.065]));
      darkParts.push(placeGeo(createBeveledBox(0.145, 0.032, 0.016, 0.005, 3), [0, 0.25, 0.068]));
      // Mahogany neck + rosewood fretboard + 16 nickel frets + slotted headstock + 6 chrome tuning pegs
      mahoganyParts.push(placeGeo(createBeveledBox(0.052, 0.46, 0.026, 0.01, 4), [0, 0.81, 0.028]));
      darkParts.push(placeGeo(createBeveledBox(0.050, 0.48, 0.010, 0.003, 3), [0, 0.78, 0.044]));
      for (let f = 0; f < 16; f++) {
        chromeParts.push(placeGeo(createBeveledBox(0.051, 0.003, 0.005, 0.001, 2), [0, 0.56 + f * 0.027, 0.051]));
      }
      // Headstock tilted back slightly + 6 tuning posts & buttons
      mahoganyParts.push(placeGeo(createBeveledBox(0.072, 0.145, 0.018, 0.006, 4), [0, 1.09, 0.012], [-0.20, 0, 0]));
      for (let p = 0; p < 3; p++) {
        for (const s of [-1, 1]) {
          chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.026, 12), [s * 0.022, 1.05 + p * 0.036, 0.028], [Math.PI / 2, 0, 0]));
          chromeParts.push(placeGeo(createBeveledBox(0.022, 0.014, 0.01, 0.003, 2), [s * 0.048, 1.05 + p * 0.036, 0.015]));
        }
      }
      // 6 Taut steel guitar strings from bridge to nut!
      for (let st = 0; st < 6; st++) {
        const sx = -0.020 + (st / 5) * 0.040;
        chromeParts.push(placeGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 0.78, 6), [sx, 0.64, 0.064]));
      }
      // Minimal A-frame black floor guitar stand
      darkParts.push(createVariableTube([[-0.18, 0, -0.14], [0, 0.42, -0.10], [0.18, 0, -0.14]], { tubularSegments: 24, radialSegments: 10, radius: 0.011 }));
      darkParts.push(createVariableTube([[-0.18, 0, 0.10], [-0.15, 0.05, -0.10]], { tubularSegments: 10, radialSegments: 8, radius: 0.010 }));
      darkParts.push(createVariableTube([[ 0.18, 0, 0.10], [ 0.15, 0.05, -0.10]], { tubularSegments: 10, radialSegments: 8, radius: 0.010 }));

      grp.add(new THREE.Mesh(normalizeAndMerge(spruceParts), mats.spruceWood));
      grp.add(new THREE.Mesh(normalizeAndMerge(mahoganyParts), mats.mahoganyWood));
      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      return grp;
    }
  });

  // ==================== 4. 3F RIGHT TERRACE: EQUATORIAL TELESCOPE + IDEA EASEL + LOUNGE CHAIR ====================
  const ideaSketchTex = createIdeaSketchTexture();
  const ideaSketchMat = new THREE.MeshStandardNodeMaterial({ map: ideaSketchTex, roughness: 0.72 });

  registry.register('hero-telescope', {
    label: '赤道仪折射天文望远镜（可切观星仰角）',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const darkParts = [];
      const chromeParts = [];

      // 3-Leg sturdy astronomical tripod + accessory eyepiece tray
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.3;
        const fx = Math.cos(a) * 0.46, fz = Math.sin(a) * 0.46;
        darkParts.push(createVariableTube([[fx, 0.02, fz], [Math.cos(a) * 0.075, 1.08, Math.sin(a) * 0.075]], { tubularSegments: 18, radialSegments: 12, radiusFn: (t) => 0.014 + t * 0.005 }));
        chromeParts.push(createVariableTube([[fx * 0.54, 0.48, fz * 0.54], [0, 0.48, 0]], { tubularSegments: 10, radialSegments: 10, radius: 0.008 }));
      }
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.018, 24), [0, 0.48, 0]));
      darkParts.push(placeGeo(createSmoothLathe([[0, 1.04], [0.085, 1.06], [0.085, 1.18], [0.06, 1.24], [0, 1.24]], 32, 0), [0, 0, 0]));
      // Equatorial counterweight shaft, dual counterweights, leg lock clamps & dual slow-motion flexible control cables!
      chromeParts.push(createVariableTube([[0, 1.18, 0], [0.18, 0.92, -0.12]], { tubularSegments: 16, radialSegments: 12, radius: 0.010 }));
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.058, 0.058, 0.055, 32), [0.13, 0.99, -0.09], [0.4, 0, 0.55]));
      darkParts.push(placeGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 28), [0.17, 0.93, -0.115], [0.4, 0, 0.55]));
      // Dual curved slow-motion RA & Dec tracking cables with knurled adjustment knobs
      chromeParts.push(createVariableTube([[0.05, 1.16, -0.02], [0.18, 1.10, -0.14], [0.24, 0.98, -0.22]], { tubularSegments: 24, radialSegments: 10, radius: 0.006 }));
      chromeParts.push(createVariableTube([[-0.05, 1.19, -0.02], [-0.18, 1.13, -0.12], [-0.24, 1.02, -0.20]], { tubularSegments: 24, radialSegments: 10, radius: 0.006 }));
      darkParts.push(placeGeo(createSmoothLathe([[0, 0], [0.018, 0], [0.020, 0.04], [0, 0.04]], 24, 0), [0.24, 0.96, -0.23], [0.7, 0, -0.4]));
      darkParts.push(placeGeo(createSmoothLathe([[0, 0], [0.018, 0], [0.020, 0.04], [0, 0.04]], 24, 0), [-0.24, 1.00, -0.21], [0.7, 0, 0.4]));
      // Tripod mid-leg locking collars + 3 spare eyepieces resting in tray!
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.3;
        darkParts.push(placeGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 20), [Math.cos(a) * 0.28, 0.52, Math.sin(a) * 0.28], [0, -a, 0.32]));
        chromeParts.push(placeGeo(createSmoothLathe([[0, 0], [0.016, 0], [0.018, 0.05], [0.012, 0.065], [0, 0.065]], 20, 0), [Math.cos(a + 0.5) * 0.08, 0.49, Math.sin(a + 0.5) * 0.08]));
      }

      // Articulated Optical Tube Assembly Pivot (slews skyward on click!)
      const otaPivot = new THREE.Group();
      otaPivot.name = 'telescope-ota-pivot';
      otaPivot.position.set(0, 1.28, 0);
      otaPivot.rotation.set(-0.52, -0.35, 0);
      grp.add(otaPivot);

      const whiteTube = [];
      const otaDark = [];
      const otaBrass = [];
      // Main glossy white refractor tube + oversized dew shield
      const tubeGeo = createSmoothLathe([
        [0.036, -0.44], [0.052, -0.42], [0.062, -0.30], [0.066, 0.34],
        [0.078, 0.36], [0.078, 0.56], [0.072, 0.56], [0.072, 0.38], [0.056, 0.38]
      ], 48, 22);
      tubeGeo.rotateX(Math.PI / 2);
      whiteTube.push(tubeGeo);
      // Dual mounting rings + dovetail rail + parallel finder scope
      otaDark.push(placeGeo(new THREE.TorusGeometry(0.070, 0.012, 14, 36), [0, 0, -0.10]));
      otaDark.push(placeGeo(new THREE.TorusGeometry(0.070, 0.012, 14, 36), [0, 0,  0.14]));
      otaDark.push(placeGeo(createBeveledBox(0.06, 0.028, 0.34, 0.006, 3), [0, -0.078, 0.02]));
      // Parallel finder scope + bracket stalks
      otaDark.push(placeGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 24), [0.065, 0.095, -0.14], [Math.PI / 2, 0, 0]));
      otaDark.push(placeGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 12), [0.045, 0.068, -0.18], [0, 0, -0.5]));
      otaDark.push(placeGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 12), [0.045, 0.068, -0.08], [0, 0, -0.5]));
      // Brass focuser wheels + 90-degree star diagonal + eyepiece barrel
      otaBrass.push(placeGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 28), [0, -0.02, -0.41], [0, 0, Math.PI / 2]));
      otaDark.push(placeGeo(createBeveledBox(0.048, 0.058, 0.062, 0.01, 3), [0, 0, -0.49]));
      otaBrass.push(placeGeo(createSmoothLathe([[0, 0], [0.022, 0], [0.024, 0.06], [0.018, 0.08], [0, 0.08]], 24, 0), [0, 0.03, -0.49]));

      otaPivot.add(new THREE.Mesh(normalizeAndMerge(whiteTube), mats.robotWhite));
      otaPivot.add(new THREE.Mesh(normalizeAndMerge(otaDark), mats.anodizedDark));
      otaPivot.add(new THREE.Mesh(normalizeAndMerge(otaBrass), mats.brassWarm));

      // Coated objective glass lens inside dew shield
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.066, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.35), mats.rackGlass);
      lens.rotation.x = Math.PI / 2;
      lens.position.z = 0.36;
      lens.userData.noShadow = true;
      otaPivot.add(lens);

      grp.add(new THREE.Mesh(normalizeAndMerge(darkParts), mats.anodizedDark));
      grp.add(new THREE.Mesh(normalizeAndMerge(chromeParts), mats.brushedChrome));
      return grp;
    }
  });

  registry.register('hero-terrace-easel-chair', {
    label: '天台灵感画架（灯泡流程图）与实木休闲椅',
    category: 'hero',
    buildFn: () => {
      const grp = new THREE.Group();
      const oakParts = [];
      const creamParts = [];

      // Studio A-frame wooden easel (local origin [0, 0, 0])
      oakParts.push(createVariableTube([[-0.34, 0, 0.22], [-0.04, 1.88, -0.10]], { tubularSegments: 16, radialSegments: 12, radius: 0.022 }));
      oakParts.push(createVariableTube([[ 0.34, 0, 0.22], [ 0.04, 1.88, -0.10]], { tubularSegments: 16, radialSegments: 12, radius: 0.022 }));
      oakParts.push(createVariableTube([[0, 0, -0.62], [0, 1.84, -0.12]], { tubularSegments: 16, radialSegments: 12, radius: 0.020 }));
      oakParts.push(placeGeo(createBeveledBox(0.84, 0.045, 0.085, 0.01, 4), [0, 0.84, 0.08]));
      oakParts.push(placeGeo(createBeveledBox(0.14, 0.05, 0.07, 0.008, 3), [0, 1.72, -0.05]));
      // Canvas wooden stretcher frame
      oakParts.push(placeGeo(createBeveledBox(0.76, 0.94, 0.036, 0.008, 4), [0, 1.32, 0.02], [-0.16, 0, 0]));

      // Outdoor Slatted Oak Lounge Armchair (local X = +1.35, Z = +0.42, facing left toward easel & telescope!)
      const cx = 1.35, cz = 0.42;
      // Angled mid-century oak armrests & leg side frames
      for (const sz of [-0.36, 0.36]) {
        oakParts.push(createVariableTube([[cx - 0.34, 0, cz + sz], [cx - 0.30, 0.56, cz + sz]], { tubularSegments: 12, radialSegments: 12, radius: 0.024 }));
        oakParts.push(createVariableTube([[cx + 0.34, 0, cz + sz], [cx + 0.24, 0.52, cz + sz]], { tubularSegments: 12, radialSegments: 12, radius: 0.024 }));
        oakParts.push(placeGeo(createBeveledBox(0.78, 0.045, 0.068, 0.014, 4), [cx - 0.03, 0.55, cz + sz], [0, 0, 0.06]));
        oakParts.push(placeGeo(createBeveledBox(0.66, 0.042, 0.042, 0.01, 3), [cx, 0.26, cz + sz]));
      }
      // Loop-subdivided plush outdoor cream seat & backrest cushions
      const sRaw = createBeveledBox(0.66, 0.16, 0.66, 0.055, 3);
      const sSm = loopSubdivide(sRaw, 1, 0.82); sRaw.dispose();
      creamParts.push(placeGeo(sSm, [cx - 0.02, 0.36, cz], [0, 0, 0.08]));
      const bRaw = createBeveledBox(0.16, 0.56, 0.66, 0.055, 3);
      const bSm = loopSubdivide(bRaw, 1, 0.82); bRaw.dispose();
      creamParts.push(placeGeo(bSm, [cx + 0.24, 0.66, cz], [0, 0, -0.24]));

      grp.add(new THREE.Mesh(normalizeAndMerge(oakParts), mats.oakFloor));
      grp.add(new THREE.Mesh(normalizeAndMerge(creamParts), mats.fabricCream));

      const sketchPane = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.88), ideaSketchMat);
      sketchPane.position.set(0, 1.32, 0.042);
      sketchPane.rotation.x = -0.16;
      sketchPane.userData.noShadow = true;
      grp.add(sketchPane);

      return grp;
    }
  });

  // ==================== SPAWN 3F VIDEO STUDIO & 3F RIGHT TERRACE ====================
  const studioCenter = [-2.12, yFloor, 0.0];
  registry.spawn('hero-studio-desks-lights', { position: studioCenter, parent: group });

  const cameraInst = registry.spawn('hero-cinema-camera', {
    position: [-2.10, yFloor, 0.42],
    rotation: [0, 0.55, 0],
    parent: group
  });
  const camHead = cameraInst.getObjectByName('camera-head-pivot');
  const recLed = cameraInst.getObjectByName('camera-rec-led');

  registry.spawn('hero-acoustic-guitar', {
    position: [-0.40, yFloor, -0.28],
    rotation: [0, -0.58, -0.06],
    parent: group
  });

  // Hardware-Instanced Charcoal Ribbed Acoustic Foam Panels (x5 panels sharing 1 sculpted ribbed geometry!)
  const foamParts = [placeGeo(createBeveledBox(0.56, 0.56, 0.026, 0.005, 2), [0, 0, 0])];
  for (let r = 0; r < 6; r++) {
    foamParts.push(placeGeo(createBeveledBox(0.54, 0.052, 0.032, 0.008, 2), [0, -0.22 + r * 0.088, 0.02]));
  }
  const foamGeo = normalizeAndMerge(foamParts);
  registry.registerInstancedBatch('inst-acoustic-foam', {
    label: '楔形吸音棉声学板（硬件实例化×5）',
    category: 'instanced',
    geometry: foamGeo,
    material: mats.acousticFoam,
    transforms: [
      { pos: [-4.08, yFloor + 1.56, -0.25], rot: [0, Math.PI / 2, 0] },
      { pos: [-4.08, yFloor + 1.56,  0.52], rot: [0, Math.PI / 2, 0] },
      { pos: [-3.12, yFloor + 1.65, ARCH.zBack + 0.34], rot: [0, 0, 0] },
      { pos: [-1.06, yFloor + 1.65, ARCH.zBack + 0.34], rot: [0, 0, 0] },
      { pos: [-0.42, yFloor + 1.65, ARCH.zBack + 0.34], rot: [0, 0, 0] }
    ],
    parent: group
  });

  // 4 Hardware-Instanced Studio Reference Speakers (wood + amber Kevlar cone woofers!)
  const spkParts = [
    placeGeo(createBeveledBox(0.18, 0.28, 0.20, 0.012, 3), [0, 0.14, 0]),
    placeGeo(new THREE.TorusGeometry(0.056, 0.01, 10, 24), [0, 0.10, 0.102]),
    placeGeo(new THREE.TorusGeometry(0.024, 0.006, 8, 20), [0, 0.215, 0.102])
  ];
  const speakerGeo = normalizeAndMerge(spkParts);
  registry.registerInstancedBatch('inst-studio-speakers', {
    label: '近场监听音箱（硬件实例化×4）',
    category: 'instanced',
    geometry: speakerGeo,
    material: mats.anodizedDark,
    transforms: [
      { pos: [-3.65, yFloor + 0.77, -0.36], rot: [0, Math.PI / 2 - 0.15, 0] },
      { pos: [-3.65, yFloor + 0.77,  0.56], rot: [0, Math.PI / 2 + 0.15, 0] },
      { pos: [-2.22, yFloor + 0.77, -1.86], rot: [0, 0.18, 0] },
      { pos: [-1.18, yFloor + 0.77, -1.86], rot: [0, -0.18, 0] }
    ],
    parent: group
  });

  // REUSE 2 Shared Studio Monitors with Live NLE Video Editing + 3D Game World Screens + Reused Ergo Chair!
  const nleScreen = createNleTimelineScreen();
  const gameScreen = createGameWorldScreen();
  const nleMat = new THREE.MeshStandardNodeMaterial({ map: nleScreen.texture, emissiveMap: nleScreen.texture, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.92, roughness: 0.12 });
  const gameMat = new THREE.MeshStandardNodeMaterial({ map: gameScreen.texture, emissiveMap: gameScreen.texture, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.92, roughness: 0.12 });

  const monEdit = registry.spawn('shared-studio-monitor', {
    position: [-3.72, yFloor + 0.77, 0.10],
    rotation: [0, Math.PI / 2, 0],
    parent: group
  });
  const mE = monEdit.getObjectByName('monitor-screen');
  if (mE) mE.material = nleMat;

  const monGame = registry.spawn('shared-studio-monitor', {
    position: [-1.70, yFloor + 0.77, -1.94],
    rotation: [0, 0, 0],
    parent: group
  });
  const mG = monGame.getObjectByName('monitor-screen');
  if (mG) mG.material = gameMat;

  registry.spawn('shared-ergo-chair', {
    position: [-2.88, yFloor, 0.14],
    rotation: [0, -Math.PI / 2 - 0.2, 0],
    parent: group
  });

  // Spawn 3F Right Astronomical Inspiration Terrace heroes!
  const telescopeInst = registry.spawn('hero-telescope', {
    position: [5.58, yFloor, 0.18],
    rotation: [0, 0.42, 0],
    parent: group
  });
  const otaPivot = telescopeInst.getObjectByName('telescope-ota-pivot');

  registry.spawn('hero-terrace-easel-chair', {
    position: [6.48, yFloor, -0.45],
    rotation: [0, -0.12, 0],
    parent: group
  });

  lighting.registerZoneFixture('studio', { emissiveMat: mats.emissiveStudioSpot, baseEmissive: 2.2 });

  // Interactive Cinema Camera REC & Telescope Slew State
  const state = {
    cameraRec: true,
    telescopeZenith: false
  };

  function toggleCameraRec(force = null) {
    state.cameraRec = force !== null ? Boolean(force) : !state.cameraRec;
    audio.playSwitch(state.cameraRec);
    return state.cameraRec;
  }

  function toggleTelescopeAngle(force = null) {
    state.telescopeZenith = force !== null ? Boolean(force) : !state.telescopeZenith;
    audio.playSwitch(state.telescopeZenith);
    return state.telescopeZenith;
  }

  interaction.registerInteractive(cameraInst, {
    id: 'studio-cinema-camera',
    label: '电影级云台摄影机',
    hint: '点击切换 REC 录制状态与平滑摇镜',
    icon: '🎥',
    onClick: () => {
      const rec = toggleCameraRec();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'cinemaCam', state: rec, message: rec ? '电影摄影机开始 REC 录制并平滑摇镜' : '电影摄影机已暂停录制' }
      }));
    }
  });

  interaction.registerInteractive(telescopeInst, {
    id: 'terrace-telescope',
    label: '赤道仪天文望远镜',
    hint: '点击切换 深空观星仰角 / 城市地平视角',
    icon: '🔭',
    onClick: () => {
      const z = toggleTelescopeAngle();
      window.dispatchEvent(new CustomEvent('wb3d:device-change', {
        detail: { device: 'telescope', state: z, message: z ? '望远镜已俯仰对准深空星云仰角' : '望远镜已切回水平远眺视角' }
      }));
    }
  });

  function update(dt, elapsed) {
    nleScreen.update(elapsed);
    gameScreen.update(elapsed);

    if (camHead) {
      const targetPan = state.cameraRec ? Math.sin(elapsed * 0.55) * 0.28 : 0;
      camHead.rotation.y += (targetPan - camHead.rotation.y) * Math.min(1, dt * 4);
    }
    if (recLed) {
      recLed.visible = state.cameraRec ? (Math.sin(elapsed * 5.0) > -0.25) : false;
    }
    if (otaPivot) {
      const targetPitch = state.telescopeZenith ? -0.96 : -0.38;
      const targetYaw = state.telescopeZenith ? 0.35 : -0.35;
      otaPivot.rotation.x += (targetPitch - otaPivot.rotation.x) * Math.min(1, dt * 3.5);
      otaPivot.rotation.y += (targetYaw - otaPivot.rotation.y) * Math.min(1, dt * 3.5);
    }
  }

  return { group, state, toggleCameraRec, toggleTelescopeAngle, update };
}
