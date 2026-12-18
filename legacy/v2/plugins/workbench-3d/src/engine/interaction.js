/**
 * 360-Degree OrbitControls, Smooth Damped Camera Fly-To, & Interactive Raycasting Manager
 */

import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OVERVIEW_CAMERA } from '../config/rooms.js';

export function createInteractionController(engine, domRoot) {
  const { camera, renderer } = engine;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.minDistance = 2.8;
  controls.maxDistance = 54;
  controls.maxPolarAngle = Math.PI * 0.495; // Keep camera above studio floor
  controls.minPolarAngle = 0.08;
  controls.target.set(...OVERVIEW_CAMERA.target);
  controls.update();

  // Smooth fly-to animation state
  let flyState = null;

  function flyTo(position, target, duration = 0.95) {
    flyState = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...position),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...target),
      elapsed: 0,
      duration
    };
  }

  function resetOverview() {
    flyTo(OVERVIEW_CAMERA.position, OVERVIEW_CAMERA.target, 0.95);
  }

  // Cancel active fly-to if user starts manually orbiting
  controls.addEventListener('start', () => {
    flyState = null;
  });

  // Interactive target registry
  const interactables = []; // { object, id, label, hint, icon, onClick }
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const hoverTip = document.getElementById('hover-tip');
  const hoverTipIcon = document.getElementById('hover-tip-icon');
  const hoverTipText = document.getElementById('hover-tip-text');
  const hoverTipHint = document.getElementById('hover-tip-hint');

  let downPos = { x: 0, y: 0 };
  let hoveredEntry = null;

  function registerInteractive(object, { id, label, hint = '点击交互', icon = '✦', onClick }) {
    object.userData.interactiveId = id;
    interactables.push({ object, id, label, hint, icon, onClick });
  }

  function findInteractiveOwner(hitObj) {
    let cur = hitObj;
    while (cur) {
      if (cur.userData?.interactiveId) {
        return interactables.find((e) => e.id === cur.userData.interactiveId) || null;
      }
      cur = cur.parent;
    }
    return null;
  }

  function updatePointer(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function performRaycast() {
    if (!interactables.length) return null;
    raycaster.setFromCamera(pointer, camera);
    const roots = interactables.map((e) => e.object);
    const hits = raycaster.intersectObjects(roots, true);
    if (!hits.length) return null;
    for (const h of hits) {
      if (!h.object.visible) continue;
      const entry = findInteractiveOwner(h.object);
      if (entry) return entry;
    }
    return null;
  }

  renderer.domElement.addEventListener('pointerdown', (ev) => {
    downPos = { x: ev.clientX, y: ev.clientY };
  });

  renderer.domElement.addEventListener('pointermove', (ev) => {
    updatePointer(ev);
    const hit = performRaycast();
    hoveredEntry = hit;
    if (hit) {
      domRoot.classList.add('pointer-hover');
      if (hoverTip) {
        hoverTip.hidden = false;
        hoverTip.style.left = `${ev.clientX}px`;
        hoverTip.style.top = `${ev.clientY}px`;
        if (hoverTipIcon) hoverTipIcon.textContent = hit.icon || '✦';
        if (hoverTipText) hoverTipText.textContent = hit.label;
        if (hoverTipHint) hoverTipHint.textContent = hit.hint || '点击交互';
      }
    } else {
      domRoot.classList.remove('pointer-hover');
      if (hoverTip) hoverTip.hidden = true;
    }
  });

  renderer.domElement.addEventListener('pointerleave', () => {
    hoveredEntry = null;
    domRoot.classList.remove('pointer-hover');
    if (hoverTip) hoverTip.hidden = true;
  });

  renderer.domElement.addEventListener('pointerup', (ev) => {
    const dist = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
    if (dist > 6) return; // User was orbiting/panning, not clicking
    updatePointer(ev);
    const hit = performRaycast();
    if (hit && typeof hit.onClick === 'function') {
      hit.onClick(hit);
    }
  });

  function update(dt) {
    if (flyState) {
      flyState.elapsed += dt;
      const raw = Math.min(1, flyState.elapsed / flyState.duration);
      // Cubic easeInOut
      const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      camera.position.lerpVectors(flyState.startPos, flyState.endPos, t);
      controls.target.lerpVectors(flyState.startTarget, flyState.endTarget, t);
      if (raw >= 1) flyState = null;
    }
    controls.update();
  }

  return {
    controls,
    flyTo,
    resetOverview,
    registerInteractive,
    update,
    getHovered: () => hoveredEntry
  };
}
