/**
 * 4-Mode Environment Lighting (Studio / Morning / Dusk / Night) + 9-Zone Room Lighting Bus
 */

import * as THREE from 'three/webgpu';
import { ROOMS } from '../config/rooms.js';

const ENV_PRESETS = {
  studio: {
    label: '影棚暖昼',
    bg: '#e7dfd2',
    fog: '#e7dfd2',
    cycloA: '#efe7da',
    cycloB: '#dfd4c3',
    envIntensity: 0.44,
    hemiSky: '#fff9ef',
    hemiGround: '#c6b49d',
    hemiIntensity: 0.72,
    sunColor: '#fff5e4',
    sunIntensity: 2.35,
    sunPos: [15.5, 19.0, 14.0],
    fillColor: '#dfe9f7',
    fillIntensity: 0.65,
    rimColor: '#ffe3bd',
    rimIntensity: 0.55,
    roomBoost: 1.0
  },
  morning: {
    label: '晨光',
    bg: '#e6ecf2',
    fog: '#e6ecf2',
    cycloA: '#f2f4f7',
    cycloB: '#d8e1ea',
    envIntensity: 0.52,
    hemiSky: '#f0f7ff',
    hemiGround: '#b9b4ac',
    hemiIntensity: 0.85,
    sunColor: '#fff8ec',
    sunIntensity: 2.65,
    sunPos: [-16.0, 15.5, 15.0],
    fillColor: '#d4e7ff',
    fillIntensity: 0.78,
    rimColor: '#e2ecff',
    rimIntensity: 0.48,
    roomBoost: 0.8
  },
  dusk: {
    label: '黄昏',
    bg: '#c7aa93',
    fog: '#c7aa93',
    cycloA: '#d6b89e',
    cycloB: '#9e7d69',
    envIntensity: 0.30,
    hemiSky: '#ffcaa0',
    hemiGround: '#594842',
    hemiIntensity: 0.48,
    sunColor: '#ff9d54',
    sunIntensity: 2.15,
    sunPos: [19.0, 9.5, 11.5],
    fillColor: '#7a8cb8',
    fillIntensity: 0.45,
    rimColor: '#ffbe82',
    rimIntensity: 0.75,
    roomBoost: 1.45
  },
  night: {
    label: '深夜',
    bg: '#171b24',
    fog: '#171b24',
    cycloA: '#1d2330',
    cycloB: '#0d1017',
    envIntensity: 0.09,
    hemiSky: '#3b4f7a',
    hemiGround: '#141210',
    hemiIntensity: 0.16,
    sunColor: '#7e9ee0',
    sunIntensity: 0.34,
    sunPos: [-12.0, 18.0, 12.0],
    fillColor: '#2d3f68',
    fillIntensity: 0.15,
    rimColor: '#5675b8',
    rimIntensity: 0.32,
    roomBoost: 1.32
  }
};

export function createLightingSystem(engine, mats) {
  const { scene } = engine;
  const group = new THREE.Group();
  group.name = 'lighting-rig';
  scene.add(group);

  const hemi = new THREE.HemisphereLight('#fff9ef', '#c6b49d', 0.72);
  group.add(hemi);

  const sun = new THREE.DirectionalLight('#fff5e4', 2.35);
  sun.position.set(15.5, 19.0, 14.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 72;
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;
  group.add(sun);

  const fill = new THREE.DirectionalLight('#dfe9f7', 0.65);
  fill.position.set(-14, 10, 12);
  group.add(fill);

  const rim = new THREE.DirectionalLight('#ffe3bd', 0.55);
  rim.position.set(0, 14, -18);
  group.add(rim);

  // Dedicated lightning sky-flash directional strobe (zero cost when 0)
  const flashLight = new THREE.DirectionalLight('#dceeff', 0.0);
  flashLight.position.set(-8, 24, 10);
  group.add(flashLight);

  // Per-room + garden lighting registry
  const roomZones = new Map();
  let currentMode = 'studio';
  let weatherMod = {
    tintHex: '#ffffff',
    tintBlend: 0,
    fogNear: 36,
    fogFar: 84,
    sunMult: 1.0,
    hemiMult: 1.0,
    envMult: 1.0,
    roomBoostAdd: 0.0,
    flash: 0.0
  };
  const _tmpBg = new THREE.Color();
  const _tmpFog = new THREE.Color();
  const _tmpCA = new THREE.Color();
  const _tmpCB = new THREE.Color();
  const _tmpTint = new THREE.Color();
  const _tmpFlash = new THREE.Color('#e6f2ff');

  const zoneConfigs = [
    { id: 'vault', pos: [2.5, 3.25, -0.3], color: '#ffd99e', baseIntensity: 4.8, distance: 6.2 },
    { id: 'garage', pos: [-6.35, 3.22, -0.35], color: '#fff0d4', baseIntensity: 5.2, distance: 6.8 },
    { id: 'dev', pos: [2.25, 9.65, -0.25], color: '#e6f0ff', baseIntensity: 5.2, distance: 6.6 },
    { id: 'workshop', pos: [-1.85, 3.25, -0.3], color: '#ffe5bd', baseIntensity: 3.8, distance: 6.2 },
    { id: 'living', pos: [6.45, 3.22, -0.25], color: '#ffd8a2', baseIntensity: 4.0, distance: 6.0 },
    { id: 'gym', pos: [-6.35, 6.4, -0.3], color: '#fff3de', baseIntensity: 3.6, distance: 6.0 },
    { id: 'library', pos: [-1.05, 6.4, -0.3], color: '#ffd69b', baseIntensity: 4.4, distance: 7.4 },
    { id: 'growth', pos: [5.35, 6.4, -0.3], color: '#ffebd0', baseIntensity: 4.2, distance: 7.4 },
    { id: 'studio', pos: [-2.1, 9.65, -0.25], color: '#ffdba8', baseIntensity: 4.2, distance: 6.5 },
    { id: 'garden', pos: [13.4, 2.6, 1.4], color: '#ffc978', baseIntensity: 3.8, distance: 12.0 }
  ];

  for (const cfg of zoneConfigs) {
    const pt = new THREE.PointLight(cfg.color, cfg.baseIntensity, cfg.distance, 1.85);
    pt.position.set(...cfg.pos);
    group.add(pt);
    roomZones.set(cfg.id, {
      id: cfg.id,
      lights: [pt],
      emissives: [],
      baseIntensities: [cfg.baseIntensity],
      on: true
    });
  }

  function registerZoneFixture(zoneId, { light = null, baseIntensity = 2.0, emissiveMat = null, baseEmissive = 2.0 } = {}) {
    const zone = roomZones.get(zoneId);
    if (!zone) return;
    if (light) {
      zone.lights.push(light);
      zone.baseIntensities.push(baseIntensity);
    }
    if (emissiveMat) {
      zone.emissives.push({ mat: emissiveMat, base: baseEmissive });
    }
    syncZone(zoneId);
  }

  function syncZone(zoneId) {
    const zone = roomZones.get(zoneId);
    if (!zone) return;
    const preset = ENV_PRESETS[currentMode] || ENV_PRESETS.studio;
    const boost = preset.roomBoost + (weatherMod.roomBoostAdd || 0);
    const factor = zone.on ? boost : 0;
    for (let i = 0; i < zone.lights.length; i++) {
      zone.lights[i].intensity = zone.baseIntensities[i] * factor;
    }
    for (const em of zone.emissives) {
      em.mat.emissiveIntensity = zone.on ? em.base * Math.min(1.65, 0.8 + boost * 0.25) : 0.04;
    }
  }

  function setRoomLight(zoneId, on) {
    const zone = roomZones.get(zoneId);
    if (!zone) return false;
    zone.on = Boolean(on);
    syncZone(zoneId);
    return zone.on;
  }

  function toggleRoomLight(zoneId) {
    const zone = roomZones.get(zoneId);
    if (!zone) return false;
    return setRoomLight(zoneId, !zone.on);
  }

  function setAllRoomLights(on) {
    for (const id of roomZones.keys()) setRoomLight(id, on);
  }

  function getRoomLightStates() {
    const out = {};
    for (const [id, z] of roomZones.entries()) out[id] = z.on;
    return out;
  }

  function applyEffectiveAtmosphere() {
    const preset = ENV_PRESETS[currentMode] || ENV_PRESETS.studio;
    const blend = Math.max(0, Math.min(1, weatherMod.tintBlend || 0));
    const flash = Math.max(0, Math.min(1, weatherMod.flash || 0));

    _tmpTint.set(weatherMod.tintHex || '#ffffff');
    _tmpBg.set(preset.bg).lerp(_tmpTint, blend).lerp(_tmpFlash, flash * 0.65);
    _tmpFog.set(preset.fog).lerp(_tmpTint, blend).lerp(_tmpFlash, flash * 0.65);
    _tmpCA.set(preset.cycloA).lerp(_tmpTint, blend * 0.92).lerp(_tmpFlash, flash * 0.6);
    _tmpCB.set(preset.cycloB).lerp(_tmpTint, blend * 0.92).lerp(_tmpFlash, flash * 0.5);

    engine.setStudioTint(
      _tmpBg,
      _tmpFog,
      _tmpCA,
      _tmpCB,
      weatherMod.fogNear ?? 36,
      weatherMod.fogFar ?? 84
    );

    scene.environmentIntensity = preset.envIntensity * (weatherMod.envMult ?? 1.0) + flash * 0.35;
    hemi.color.set(preset.hemiSky).lerp(_tmpTint, blend * 0.55);
    hemi.groundColor.set(preset.hemiGround);
    hemi.intensity = preset.hemiIntensity * (weatherMod.hemiMult ?? 1.0) + flash * 0.55;
    sun.color.set(preset.sunColor).lerp(_tmpTint, blend * 0.45);
    sun.intensity = preset.sunIntensity * (weatherMod.sunMult ?? 1.0);
    sun.position.set(...preset.sunPos);
    fill.color.set(preset.fillColor);
    fill.intensity = preset.fillIntensity * (0.75 + 0.25 * (weatherMod.hemiMult ?? 1.0));
    rim.color.set(preset.rimColor);
    rim.intensity = preset.rimIntensity * (weatherMod.sunMult ?? 1.0);
    flashLight.intensity = flash * 5.2;

    for (const id of roomZones.keys()) syncZone(id);
  }

  function setEnvironmentMode(mode) {
    if (!ENV_PRESETS[mode]) return;
    currentMode = mode;
    applyEffectiveAtmosphere();
  }

  function setWeatherModifier(mod = {}) {
    weatherMod = { ...weatherMod, ...mod };
    applyEffectiveAtmosphere();
  }

  setEnvironmentMode('studio');

  return {
    getMode: () => currentMode,
    setEnvironmentMode,
    setWeatherModifier,
    setRoomLight,
    toggleRoomLight,
    setAllRoomLights,
    getRoomLightStates,
    registerZoneFixture,
    sun
  };
}
