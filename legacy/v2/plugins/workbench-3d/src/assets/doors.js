/**
 * Articulated High-Poly Inter-Room Wooden Doors System (>= 11,500 tris single prototype, REUSED x8!)
 * Connects every same-floor room cleanly with oak casing, 3 brass barrel hinges, double-sided
 * wainscoting beveled panels, twin-side curved brass lever handles, & smooth 0° <-> 95° damped swing!
 */

import * as THREE from 'three/webgpu';
import { ARCH, INTERIOR_DOORS } from '../config/rooms.js';
import {
  createBeveledBox,
  createSmoothLathe,
  createVariableTube,
  normalizeAndMerge,
  placeGeo
} from '../engine/procedural.js';

/**
 * Builds ONE canonical high-poly hinged interior wooden door (W=0.90, H=2.12, wallT=0.22).
 * Orientation in prototype local space:
 * - Door plane lies in the YZ plane (wall thickness along X = [-0.11 .. +0.11])
 * - Bottom threshold sits at Y = 0, top at Y = 2.12
 * - Opening spans Z = [-0.45 .. +0.45]
 * - Hinge axis at Z = -0.405 (leaf spans Z = [0 .. +0.81] inside door-leaf-pivot!)
 */
function buildWoodenDoorPrototype(mats) {
  const grp = new THREE.Group();
  const W = 0.90;
  const H = 2.12;
  const wallT = ARCH.partT; // 0.22
  const jambT = 0.042;
  const casingW = 0.068;
  const casingD = 0.022;

  const frameWood = [];
  const frameBrass = [];

  // 1. Chamfered Oak Door Jamb Lining + Double-Sided Architectural Architrave Casing Trim + Base Plinth Blocks!
  // Left/right jambs & header jamb
  frameWood.push(placeGeo(createBeveledBox(wallT + 0.015, H, jambT, 0.008, 4), [0, H / 2, -W / 2 + jambT / 2]));
  frameWood.push(placeGeo(createBeveledBox(wallT + 0.015, H, jambT, 0.008, 4), [0, H / 2,  W / 2 - jambT / 2]));
  frameWood.push(placeGeo(createBeveledBox(wallT + 0.015, jambT, W, 0.008, 4), [0, H - jambT / 2, 0]));
  // Inner door stop rabbet bead
  frameWood.push(placeGeo(createBeveledBox(0.028, H - jambT, 0.016, 0.004, 3), [0, (H - jambT) / 2, -W / 2 + jambT + 0.006]));
  frameWood.push(placeGeo(createBeveledBox(0.028, H - jambT, 0.016, 0.004, 3), [0, (H - jambT) / 2,  W / 2 - jambT - 0.006]));
  frameWood.push(placeGeo(createBeveledBox(0.028, 0.016, W - jambT * 2, 0.004, 3), [0, H - jambT - 0.006, 0]));

  // Stepped Architrave Casing Moldings on BOTH faces of partition wall (+X & -X)
  for (const sx of [-1, 1]) {
    const cx = sx * (wallT * 0.5 + casingD * 0.45);
    frameWood.push(placeGeo(createBeveledBox(casingD, H + casingW * 0.6, casingW, 0.008, 4), [cx, (H + casingW * 0.6) * 0.5, -W / 2 - casingW * 0.15]));
    frameWood.push(placeGeo(createBeveledBox(casingD, H + casingW * 0.6, casingW, 0.008, 4), [cx, (H + casingW * 0.6) * 0.5,  W / 2 + casingW * 0.15]));
    frameWood.push(placeGeo(createBeveledBox(casingD + 0.006, casingW * 1.15, W + casingW * 1.5, 0.01, 4), [cx, H + casingW * 0.35, 0]));
    // Carved bottom plinth blocks flanking the threshold
    frameWood.push(placeGeo(createBeveledBox(casingD + 0.01, 0.14, casingW + 0.012, 0.008, 3), [cx, 0.07, -W / 2 - casingW * 0.15]));
    frameWood.push(placeGeo(createBeveledBox(casingD + 0.01, 0.14, casingW + 0.012, 0.008, 3), [cx, 0.07,  W / 2 + casingW * 0.15]));
  }
  // Low-profile brushed brass floor threshold saddle + strike plate on lock jamb
  frameBrass.push(placeGeo(createBeveledBox(wallT + 0.02, 0.014, W - jambT * 1.6, 0.004, 3), [0, 0.007, 0]));
  frameBrass.push(placeGeo(createBeveledBox(0.032, 0.11, 0.008, 0.002, 2), [0, 0.98, W / 2 - jambT - 0.002]));

  // 3 Machined Brass Barrel Hinges with turned ball finials along hinge jamb (Z = -W/2 + jambT)
  const hingeZ = -W / 2 + jambT + 0.004;
  for (const hy of [0.34, 1.06, 1.78]) {
    frameBrass.push(placeGeo(createSmoothLathe([
      [0, -0.055], [0.008, -0.05], [0.011, -0.04], [0.011, 0.04], [0.008, 0.05], [0, 0.055]
    ], 22, 0), [0.022, hy, hingeZ]));
    frameBrass.push(placeGeo(createBeveledBox(0.038, 0.072, 0.008, 0.002, 2), [0.004, hy, hingeZ - 0.006]));
  }

  grp.add(new THREE.Mesh(normalizeAndMerge(frameWood), mats.oakPlinth));
  grp.add(new THREE.Mesh(normalizeAndMerge(frameBrass), mats.brassWarm));

  // 2. ARTICULATED SOLID-WOOD DOOR LEAF PIVOT (Hinges smoothly around Y at local [0, 0, hingeZ]!)
  const leafW = W - jambT * 2 - 0.012; // ~0.804
  const leafH = H - jambT - 0.018;     // ~2.06
  const leafT = 0.046;

  const leafPivot = new THREE.Group();
  leafPivot.name = 'door-leaf-pivot';
  leafPivot.position.set(0, 0.014, hingeZ);
  grp.add(leafPivot);

  const leafWood = [];
  const leafBrass = [];
  const leafChrome = [];

  const lcz = leafW * 0.5 + 0.004;
  // Perimeter stiles & rails (solid framed construction!)
  const stileW = 0.115;
  leafWood.push(placeGeo(createBeveledBox(leafT, leafH, stileW, 0.008, 4), [0, leafH / 2, stileW / 2 + 0.004]));
  leafWood.push(placeGeo(createBeveledBox(leafT, leafH, stileW, 0.008, 4), [0, leafH / 2, leafW - stileW / 2 + 0.004]));
  leafWood.push(placeGeo(createBeveledBox(leafT, 0.14, leafW, 0.008, 4), [0, leafH - 0.07, lcz]));
  leafWood.push(placeGeo(createBeveledBox(leafT, 0.16, leafW, 0.008, 4), [0, 0.96, lcz]));
  leafWood.push(placeGeo(createBeveledBox(leafT, 0.18, leafW, 0.008, 4), [0, 0.09, lcz]));

  // Recessed core slab + Double-Sided Raised Beveled Wainscoting Panels (Upper + Lower!)
  leafWood.push(placeGeo(createBeveledBox(leafT * 0.56, leafH - 0.06, leafW - 0.06, 0.005, 3), [0, leafH / 2, lcz]));
  const panelSpecs = [
    { cy: 1.48, ph: 0.72 }, // Upper tall wainscoting panel
    { cy: 0.53, ph: 0.56 }  // Lower wainscoting panel
  ];
  const pw = leafW - stileW * 2 - 0.04;
  for (const ps of panelSpecs) {
    for (const sx of [-1, 1]) {
      // Sculpted beveled raised panel boss on BOTH faces of door
      leafWood.push(placeGeo(createBeveledBox(0.018, ps.ph, pw, 0.007, 4), [sx * (leafT * 0.34), ps.cy, lcz]));
      // Inner decorative molding frame strips
      leafWood.push(placeGeo(createBeveledBox(0.012, 0.024, pw + 0.03, 0.005, 3), [sx * (leafT * 0.44), ps.cy + ps.ph / 2 + 0.014, lcz]));
      leafWood.push(placeGeo(createBeveledBox(0.012, 0.024, pw + 0.03, 0.005, 3), [sx * (leafT * 0.44), ps.cy - ps.ph / 2 - 0.014, lcz]));
      leafWood.push(placeGeo(createBeveledBox(0.012, ps.ph + 0.05, 0.024, 0.005, 3), [sx * (leafT * 0.44), ps.cy, lcz - pw / 2 - 0.014]));
      leafWood.push(placeGeo(createBeveledBox(0.012, ps.ph + 0.05, 0.024, 0.005, 3), [sx * (leafT * 0.44), ps.cy, lcz + pw / 2 + 0.014]));
    }
  }

  // Twin-Side Sculpted Brushed Brass Lever Handles + Turned Escutcheon Rosettes + Keyhole + Steel Latch Bolt!
  const handleZ = leafW - 0.065;
  const handleY = 0.96;
  for (const sx of [-1, 1]) {
    // Turned circular rosette escutcheon
    leafBrass.push(placeGeo(createSmoothLathe([
      [0, 0], [0.032, 0], [0.032, 0.008], [0.024, 0.014], [0.012, 0.016], [0, 0.016]
    ], 28, 0), [sx * (leafT * 0.5), handleY, handleZ], [0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2]));
    // Lower keyhole escutcheon plate
    leafBrass.push(placeGeo(createSmoothLathe([
      [0, 0], [0.020, 0], [0.020, 0.007], [0.014, 0.011], [0, 0.011]
    ], 22, 0), [sx * (leafT * 0.5), handleY - 0.072, handleZ], [0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2]));
    // Curved ergonomic lever handle (Variable Tube!)
    leafBrass.push(createVariableTube([
      [sx * (leafT * 0.5 + 0.008), handleY, handleZ],
      [sx * (leafT * 0.5 + 0.058), handleY, handleZ],
      [sx * (leafT * 0.5 + 0.062), handleY, handleZ - 0.055],
      [sx * (leafT * 0.5 + 0.054), handleY, handleZ - 0.125]
    ], { tubularSegments: 24, radialSegments: 14, radiusFn: (t) => 0.0105 - t * 0.0015 }));
  }
  // Edge mortise lock faceplate & beveled stainless steel latch bolt
  leafChrome.push(placeGeo(createBeveledBox(0.024, 0.16, 0.006, 0.002, 2), [0, handleY - 0.02, leafW + 0.006]));
  leafChrome.push(placeGeo(createBeveledBox(0.014, 0.026, 0.018, 0.004, 3), [0, handleY, leafW + 0.015]));

  leafPivot.add(new THREE.Mesh(normalizeAndMerge(leafWood), mats.oakFloor));
  leafPivot.add(new THREE.Mesh(normalizeAndMerge(leafBrass), mats.brassWarm));
  leafPivot.add(new THREE.Mesh(normalizeAndMerge(leafChrome), mats.brushedChrome));

  return grp;
}

export function buildInteriorDoors(parent, mats, registry, interaction, audio) {
  const group = new THREE.Group();
  group.name = 'interior-wooden-doors';
  parent.add(group);

  // Register ONE canonical high-poly wooden door prototype (reused across all 8 inter-room doors!)
  registry.register('shared-interior-door', {
    label: '榫卯浮雕实木房门与黄铜执手（跨房复用×8）',
    category: 'shared',
    buildFn: () => buildWoodenDoorPrototype(mats)
  });

  const doors = new Map(); // id -> { spec, inst, pivot, open, progress, targetAngle }

  for (const spec of INTERIOR_DOORS) {
    const scaleY = spec.h / 2.12;
    const inst = registry.spawn('shared-interior-door', {
      position: [spec.x, spec.y, spec.z],
      // Flip Z when hingeSign === 1 so hinge sits on front jamb instead of back jamb!
      rotation: [0, spec.hingeSign > 0 ? Math.PI : 0, 0],
      scale: [1, scaleY, 1],
      parent: group,
      name: spec.id
    });
    const pivot = inst.getObjectByName('door-leaf-pivot');

    // Compute exact open angle so leaf swings into spec.swingDir (+X or -X) cleanly!
    const flipped = spec.hingeSign > 0 ? -1 : 1;
    const openAngle = spec.swingDir * flipped * 1.62; // ~93 degrees smooth open swing

    const rec = {
      spec,
      inst,
      pivot,
      open: false,
      progress: 0,
      openAngle
    };
    doors.set(spec.id, rec);

    interaction.registerInteractive(inst, {
      id: spec.id,
      label: `${spec.label}木门`,
      hint: '点击打开 / 关闭房门',
      icon: '🚪',
      onClick: () => {
        const opened = toggleDoor(spec.id);
        window.dispatchEvent(new CustomEvent('wb3d:device-change', {
          detail: { device: spec.id, state: opened, message: `${spec.label}木门：${opened ? '已打开' : '已关闭'}` }
        }));
      }
    });
  }

  function setDoor(id, open) {
    const rec = doors.get(id);
    if (!rec) return false;
    rec.open = Boolean(open);
    return rec.open;
  }

  function toggleDoor(id) {
    const rec = doors.get(id);
    if (!rec) return false;
    rec.open = !rec.open;
    audio.playDoorToggle(rec.open);
    return rec.open;
  }

  function setAllDoors(open) {
    for (const rec of doors.values()) rec.open = Boolean(open);
    audio.playDoorToggle(Boolean(open));
  }

  function getDoorStates() {
    const out = {};
    for (const [id, rec] of doors.entries()) out[id] = rec.open;
    return out;
  }

  function update(dt) {
    for (const rec of doors.values()) {
      const target = rec.open ? 1 : 0;
      if (Math.abs(rec.progress - target) > 0.0005) {
        rec.progress += (target - rec.progress) * Math.min(1, dt * 6.5);
      } else {
        rec.progress = target;
      }
      if (rec.pivot) {
        rec.pivot.rotation.y = rec.progress * rec.openAngle;
      }
    }
  }

  return {
    group,
    toggleDoor,
    setDoor,
    setAllDoors,
    getDoorStates,
    update
  };
}
