/**
 * Dynamic WebGPU Weather & Atmosphere System
 * 5 Curated Presets: Clear / Sakura / Rain / Thunderstorm / Snow
 * Features:
 *  - High-poly sculpted Cumulus Cloud prototype (>=10k tris, reused x7 overhead)
 *  - Hardware-instanced angled rain streaks, splash ripples, 6-point crystalline snowflakes, & curved sakura petals
 *  - Interior cutaway rain/snow exclusion volume (keeps indoor rooms dry!)
 *  - Smooth GPU TSL uniform transitions (wet reflections, normalWorld.y snow accumulation, pond rain ripples, sakura canopy blush)
 *  - 3D branching lightning bolt + double-stroke sky flash + procedural WebAudio thunder & ambience
 */

import * as THREE from 'three/webgpu';
import {
  createSmoothLathe,
  createVariableTube,
  normalizeAndMerge,
  placeGeo
} from './procedural.js';

export const WEATHER_PRESETS = {
  clear: {
    id: 'clear',
    label: '晴朗微风',
    short: '晴朗',
    icon: '☀️',
    wind: 0.22,
    wetness: 0.0,
    snow: 0.0,
    rainRipple: 0.0,
    sakuraTint: 0.24,
    cloudColor: '#fffdf8',
    cloudOpacity: 0.78,
    cloudScale: 1.0,
    lightingMod: {
      tintHex: '#ffffff',
      tintBlend: 0.0,
      fogNear: 38,
      fogFar: 90,
      sunMult: 1.0,
      hemiMult: 1.0,
      envMult: 1.0,
      roomBoostAdd: 0.0
    }
  },
  sakura: {
    id: 'sakura',
    label: '落樱纷飞',
    short: '落樱',
    icon: '🌸',
    wind: 0.36,
    wetness: 0.0,
    snow: 0.0,
    rainRipple: 0.0,
    sakuraTint: 0.92,
    cloudColor: '#fff0f5',
    cloudOpacity: 0.80,
    cloudScale: 1.04,
    lightingMod: {
      tintHex: '#fce4ec',
      tintBlend: 0.16,
      fogNear: 36,
      fogFar: 86,
      sunMult: 0.96,
      hemiMult: 1.04,
      envMult: 1.0,
      roomBoostAdd: 0.05
    }
  },
  rain: {
    id: 'rain',
    label: '细雨绵绵',
    short: '细雨',
    icon: '🌧️',
    wind: 0.44,
    wetness: 0.86,
    snow: 0.0,
    rainRipple: 0.78,
    sakuraTint: 0.10,
    cloudColor: '#98a6b8',
    cloudOpacity: 0.92,
    cloudScale: 1.18,
    lightingMod: {
      tintHex: '#7d8fa3',
      tintBlend: 0.44,
      fogNear: 28,
      fogFar: 74,
      sunMult: 0.48,
      hemiMult: 0.78,
      envMult: 0.78,
      roomBoostAdd: 0.28
    }
  },
  storm: {
    id: 'storm',
    label: '电闪雷鸣',
    short: '雷雨',
    icon: '⛈️',
    wind: 0.88,
    wetness: 1.0,
    snow: 0.0,
    rainRipple: 1.0,
    sakuraTint: 0.05,
    cloudColor: '#485468',
    cloudOpacity: 0.96,
    cloudScale: 1.32,
    lightingMod: {
      tintHex: '#334155',
      tintBlend: 0.64,
      fogNear: 24,
      fogFar: 66,
      sunMult: 0.22,
      hemiMult: 0.52,
      envMult: 0.58,
      roomBoostAdd: 0.52
    }
  },
  snow: {
    id: 'snow',
    label: '静谧飘雪',
    short: '飘雪',
    icon: '❄️',
    wind: 0.32,
    wetness: 0.15,
    snow: 0.94,
    rainRipple: 0.0,
    sakuraTint: 0.0,
    cloudColor: '#e6effa',
    cloudOpacity: 0.90,
    cloudScale: 1.16,
    lightingMod: {
      tintHex: '#cfe0f5',
      tintBlend: 0.36,
      fogNear: 30,
      fogFar: 78,
      sunMult: 0.68,
      hemiMult: 0.95,
      envMult: 0.86,
      roomBoostAdd: 0.24
    }
  }
};

export const WEATHER_ORDER = ['clear', 'sakura', 'rain', 'storm', 'snow'];

function makeRng(seed = 88421) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Keeps falling rain/snow particles cleanly outside the sheltered interior cutaway rooms!
 */
function isInsideHouseShelter(x, y, z) {
  if (y > 9.95) return false;
  // 1F & 2F sheltered interior footprint
  if (y < 7.05 && x > -8.75 && x < 8.75 && z > -2.95 && z < 2.48) return true;
  // 3F pitched attic core (Video Studio + AI Dev)
  if (y >= 7.05 && x > -4.65 && x < 4.85 && z > -3.05 && z < 2.65) return true;
  return false;
}

export function createWeatherSystem(scene, mats, registry, lighting, audio) {
  const weatherRoot = new THREE.Group();
  weatherRoot.name = 'weather-atmosphere-system';
  scene.add(weatherRoot);

  const rng = makeRng(20261299);

  const state = {
    mode: 'clear',
    windStrength: WEATHER_PRESETS.clear.wind,
    windOverride: null,
    cloudsVisible: true,
    autoCycle: false
  };

  // Smoothly damped live values so transitions feel atmospheric & never pop
  const live = {
    wetness: 0.0,
    snow: 0.0,
    rainRipple: 0.0,
    sakuraTint: 0.24,
    sunMult: 1.0,
    hemiMult: 1.0,
    envMult: 1.0,
    tintBlend: 0.0,
    roomBoostAdd: 0.0,
    fogNear: 38,
    fogFar: 90,
    tintColor: new THREE.Color('#ffffff'),
    cloudColor: new THREE.Color('#fffdf8'),
    cloudOpacity: 0.78,
    cloudScale: 1.0,
    flash: 0.0
  };

  // ==================== 1. HIGH-POLY SCULPTED CUMULUS CLOUDS (REUSED ×7, >=10,000 TRIS) ====================
  registry.register('weather-cloud', {
    label: '高模雕塑感积云簇（复用原型）',
    category: 'weather',
    buildFn: () => {
      const grp = new THREE.Group();
      const puffs = [
        [ 0.00,  0.22,  0.00, 1.38, 0.88, 1.05],
        [-1.18,  0.02,  0.14, 1.02, 0.68, 0.88],
        [ 1.24,  0.04, -0.10, 1.06, 0.70, 0.90],
        [-0.58,  0.56, -0.18, 0.92, 0.74, 0.82],
        [ 0.62,  0.52,  0.16, 0.96, 0.72, 0.84],
        [-1.92, -0.16, -0.05, 0.72, 0.48, 0.68],
        [ 1.98, -0.14,  0.12, 0.74, 0.50, 0.68],
        [ 0.05,  0.76,  0.04, 0.78, 0.64, 0.74],
        [-0.95, -0.14,  0.54, 0.68, 0.46, 0.62],
        [ 0.92, -0.12, -0.52, 0.68, 0.46, 0.62]
      ];
      const parts = [];
      puffs.forEach(([x, y, z, rx, ry, rz], idx) => {
        const g = new THREE.IcosahedronGeometry(1.0, 7); // 20*(7+1)^2 = 1,280 tris per puff × 10 = 12,800 real smooth tris!
        const pos = g.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const pz = pos.getZ(i);
          const ripple = 1.0 + Math.sin(px * 4.2 + idx) * Math.cos(py * 3.8 - idx) * Math.sin(pz * 4.0) * 0.12;
          // Gently flatten underside for classic cumulus buoyancy
          const flatY = py < -0.15 ? py * 0.58 - 0.06 : py;
          pos.setXYZ(i, px * rx * ripple, flatY * ry * ripple, pz * rz * ripple);
        }
        g.computeVertexNormals();
        parts.push(placeGeo(g, [x, y, z]));
      });
      const mesh = new THREE.Mesh(normalizeAndMerge(parts), mats.weatherCloudMat);
      mesh.userData.noShadow = true;
      grp.add(mesh);
      return grp;
    }
  });

  const cloudsGroup = new THREE.Group();
  cloudsGroup.name = 'weather-clouds-layer';
  weatherRoot.add(cloudsGroup);

  const cloudSeeds = [
    { x: -16.5, y: 15.6, z: -9.5, scl: 1.25, speed: 0.36, rotY: 0.2 },
    { x:  -6.2, y: 16.8, z: -12.8, scl: 1.48, speed: 0.28, rotY: 1.1 },
    { x:   5.8, y: 15.8, z: -10.4, scl: 1.32, speed: 0.33, rotY: 2.4 },
    { x:  16.8, y: 16.2, z: -7.6, scl: 1.18, speed: 0.40, rotY: 0.7 },
    { x: -13.0, y: 14.9, z:  2.2, scl: 0.94, speed: 0.46, rotY: 3.1 },
    { x:  13.8, y: 15.1, z:  3.4, scl: 1.02, speed: 0.42, rotY: 4.5 },
    { x:   0.5, y: 17.5, z: -4.2, scl: 1.15, speed: 0.31, rotY: 1.8 }
  ];
  const cloudInstances = cloudSeeds.map((c) => {
    const inst = registry.spawn('weather-cloud', {
      position: [c.x, c.y, c.z],
      rotation: [0, c.rotY, 0],
      scale: c.scl,
      parent: cloudsGroup
    });
    inst.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return { inst, ...c };
  });

  // ==================== 2. HARDWARE-INSTANCED RAIN STREAKS (1,100) ====================
  const RAIN_COUNT = 1100;
  const rainGeo = new THREE.CylinderGeometry(0.004, 0.011, 0.68, 5, 1, false);
  const rainData = [];
  const rainInitTransforms = [];
  for (let i = 0; i < RAIN_COUNT; i++) {
    const x = -18.5 + rng() * 38.0;
    const y = 0.6 + rng() * 16.5;
    const z = -10.8 + rng() * 20.4;
    rainData.push({ x, y, z, speed: 15.5 + rng() * 6.5, len: 0.75 + rng() * 0.65 });
    rainInitTransforms.push({ pos: [x, y, z], scl: [1, 1, 1] });
  }
  const rainMesh = registry.registerInstancedBatch('inst-weather-rain', {
    label: '动态雨丝粒子（硬件实例化）',
    category: 'instanced',
    geometry: rainGeo,
    material: mats.weatherRainMat,
    transforms: rainInitTransforms,
    parent: weatherRoot,
    castShadow: false,
    receiveShadow: false
  });
  rainMesh.visible = false;

  // ==================== 3. HARDWARE-INSTANCED RAIN SPLASH RINGS (90) ====================
  const SPLASH_COUNT = 90;
  const splashGeo = new THREE.RingGeometry(0.05, 0.085, 16);
  splashGeo.rotateX(-Math.PI / 2);
  const splashData = [];
  const splashInit = [];
  for (let i = 0; i < SPLASH_COUNT; i++) {
    let sx = -15.5 + rng() * 32.0;
    let sz = -8.6 + rng() * 15.6;
    let sy = 0.30;
    // Place some splashes on open 3F terraces and pond surface too!
    if (i < 16) {
      sx = 13.5 + (rng() - 0.5) * 3.6;
      sz = 1.45 + (rng() - 0.5) * 3.1;
      sy = 0.325;
    } else if (i < 26) {
      sx = i % 2 === 0 ? (-8.2 + rng() * 3.4) : (5.0 + rng() * 3.2);
      sz = -2.2 + rng() * 4.0;
      sy = 7.03;
    } else if (sx > -9.2 && sx < 9.2 && sz > -3.1 && sz < 2.8) {
      sz = sz > 0 ? (4.4 + rng() * 2.8) : (-4.2 - rng() * 3.8);
    }
    splashData.push({ x: sx, y: sy, z: sz, phase: rng(), speed: 1.4 + rng() * 1.1 });
    splashInit.push({ pos: [sx, sy, sz], scl: 0.01 });
  }
  const splashMesh = registry.registerInstancedBatch('inst-rain-splash', {
    label: '雨滴涟漪水花（硬件实例化）',
    category: 'instanced',
    geometry: splashGeo,
    material: mats.weatherSplashMat,
    transforms: splashInit,
    parent: weatherRoot,
    castShadow: false,
    receiveShadow: false
  });
  splashMesh.visible = false;

  // ==================== 4. HARDWARE-INSTANCED 6-POINT CRYSTALLINE SNOWFLAKES (760) ====================
  const SNOW_COUNT = 760;
  const flakeParts = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    flakeParts.push(placeGeo(new THREE.OctahedronGeometry(0.042, 0), [0, 0, 0], [0, a, 0], [2.2, 0.38, 0.42]));
  }
  const snowGeo = normalizeAndMerge(flakeParts);
  const snowData = [];
  const snowInit = [];
  for (let i = 0; i < SNOW_COUNT; i++) {
    const x = -18.0 + rng() * 37.0;
    const y = 0.5 + rng() * 16.5;
    const z = -10.4 + rng() * 19.6;
    const scl = 0.55 + rng() * 0.95;
    snowData.push({
      x, y, z, scl,
      vy: 1.15 + rng() * 1.05,
      phase: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 2.4
    });
    snowInit.push({ pos: [x, y, z], scl });
  }
  const snowMesh = registry.registerInstancedBatch('inst-weather-snow', {
    label: '六角晶雪花（硬件实例化）',
    category: 'instanced',
    geometry: snowGeo,
    material: mats.weatherSnowMat,
    transforms: snowInit,
    parent: weatherRoot,
    castShadow: false,
    receiveShadow: false
  });
  snowMesh.visible = false;

  // ==================== 5. HARDWARE-INSTANCED CURVED SAKURA PETALS (420) ====================
  const PETAL_COUNT = 420;
  const petalGeo = createSmoothLathe([
    [0.002, 0], [0.032, 0.022], [0.044, 0.055], [0.028, 0.092], [0.002, 0.105]
  ], 10, 4);
  petalGeo.scale(1.0, 1.0, 0.22);

  const petalData = [];
  const petalInit = [];
  const petalColors = ['#ffc7d9', '#ffdce8', '#ffb3cb', '#fff0f5', '#f9a8c4'];
  const petalInstColors = [];
  for (let i = 0; i < PETAL_COUNT; i++) {
    const x = -17.0 + rng() * 35.0;
    const y = 0.5 + rng() * 13.5;
    const z = -9.5 + rng() * 18.0;
    const scl = 0.72 + rng() * 0.75;
    petalData.push({
      x, y, z, scl,
      vy: 0.72 + rng() * 0.65,
      phase: rng() * Math.PI * 2,
      rx: rng() * 6.28,
      ry: rng() * 6.28,
      rz: rng() * 6.28
    });
    petalInit.push({ pos: [x, y, z], scl });
    petalInstColors.push(petalColors[i % petalColors.length]);
  }
  const petalMesh = registry.registerInstancedBatch('inst-weather-petal', {
    label: '漫天飘落樱花瓣（硬件实例化）',
    category: 'instanced',
    geometry: petalGeo,
    material: mats.weatherPetalMat,
    transforms: petalInit,
    colors: petalInstColors,
    parent: weatherRoot,
    castShadow: false,
    receiveShadow: false
  });
  petalMesh.visible = false;

  // ==================== 6. 3D BRANCHING LIGHTNING BOLT & THUNDER ENGINE ====================
  const boltParts = [];
  const mainBoltPts = [
    [0, 0, 0], [-0.45, -1.6, 0.2], [0.35, -3.1, -0.15], [-0.55, -4.8, 0.3],
    [0.28, -6.5, 0.05], [-0.35, -8.3, -0.2], [0.12, -10.2, 0.1]
  ];
  boltParts.push(createVariableTube(mainBoltPts, { tubularSegments: 24, radialSegments: 6, radiusFn: (t) => 0.085 * (1 - t * 0.55) }));
  boltParts.push(createVariableTube([
    [-0.45, -1.6, 0.2], [-1.35, -2.9, 0.55], [-2.05, -4.5, 0.35]
  ], { tubularSegments: 12, radialSegments: 5, radiusFn: (t) => 0.048 * (1 - t * 0.7) }));
  boltParts.push(createVariableTube([
    [0.35, -3.1, -0.15], [1.45, -4.6, -0.45], [2.10, -6.1, -0.25]
  ], { tubularSegments: 12, radialSegments: 5, radiusFn: (t) => 0.045 * (1 - t * 0.7) }));
  const boltMesh = new THREE.Mesh(normalizeAndMerge(boltParts), mats.weatherLightningMat);
  boltMesh.visible = false;
  boltMesh.position.set(-7.5, 17.5, -11.5);
  weatherRoot.add(boltMesh);

  let lightningTimer = 4.2;
  let lightningPulse = 0.0;
  let autoCycleTimer = 16.0;

  function triggerLightning() {
    lightningPulse = 1.0;
    boltMesh.position.set(-14 + Math.random() * 28, 17.8, -13.5 + Math.random() * 4.5);
    boltMesh.rotation.y = (Math.random() - 0.5) * 1.4;
    boltMesh.visible = true;
    setTimeout(() => audio.playThunder(), 260);
  }

  function setWeather(mode, { fromUser = true } = {}) {
    if (!WEATHER_PRESETS[mode]) return state.mode;
    state.mode = mode;
    const preset = WEATHER_PRESETS[mode];
    if (state.windOverride === null) {
      state.windStrength = preset.wind;
    }
    rainMesh.visible = mode === 'rain' || mode === 'storm';
    splashMesh.visible = mode === 'rain' || mode === 'storm';
    snowMesh.visible = mode === 'snow';
    petalMesh.visible = mode === 'sakura';
    if (mode === 'storm') {
      lightningTimer = 1.8;
    } else {
      boltMesh.visible = false;
      lightningPulse = 0;
    }
    if (fromUser) {
      audio.setWeatherAmbience(mode);
    }
    return state.mode;
  }

  function cycleWeather() {
    const idx = WEATHER_ORDER.indexOf(state.mode);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    return setWeather(next, { fromUser: true });
  }

  function setWindStrength(val) {
    state.windOverride = Math.max(0, Math.min(1, Number(val)));
    state.windStrength = state.windOverride;
  }

  function setCloudsVisible(vis) {
    state.cloudsVisible = Boolean(vis);
    cloudsGroup.visible = state.cloudsVisible;
  }

  function setAutoCycle(on) {
    state.autoCycle = Boolean(on);
    autoCycleTimer = 16.0;
  }

  // ==================== LIVE 60FPS ANIMATION LOOP ====================
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _targetTint = new THREE.Color();
  const _targetCloudCol = new THREE.Color();

  function update(dt, elapsed) {
    const preset = WEATHER_PRESETS[state.mode] || WEATHER_PRESETS.clear;
    const rate = Math.min(1, dt * 1.45);

    // Optional hands-free weather showcase rotation
    if (state.autoCycle) {
      autoCycleTimer -= dt;
      if (autoCycleTimer <= 0) {
        autoCycleTimer = 16.0;
        cycleWeather();
        window.dispatchEvent(new CustomEvent('wb3d:weather-change', { detail: { mode: state.mode } }));
      }
    }

    // 1. Smoothly blend GPU TSL Weather Uniforms & Atmosphere Lighting
    const meltRate = Math.min(1, dt * 3.6);
    const snowRate = preset.snow > live.snow ? Math.min(1, dt * 2.3) : meltRate;
    live.wetness += (preset.wetness - live.wetness) * (preset.wetness > live.wetness ? rate : meltRate);
    live.snow += (preset.snow - live.snow) * snowRate;
    live.rainRipple += (preset.rainRipple - live.rainRipple) * (preset.rainRipple > live.rainRipple ? rate : meltRate);
    live.sakuraTint += (preset.sakuraTint - live.sakuraTint) * Math.min(1, dt * 2.4);
    if (preset.snow === 0 && live.snow < 0.012) live.snow = 0;
    if (preset.wetness === 0 && live.wetness < 0.012) live.wetness = 0;
    if (preset.rainRipple === 0 && live.rainRipple < 0.012) live.rainRipple = 0;

    mats.uniforms.weatherWetness.value = live.wetness;
    mats.uniforms.weatherSnow.value = live.snow;
    mats.uniforms.weatherRainRipple.value = live.rainRipple;
    mats.uniforms.weatherSakuraTint.value = live.sakuraTint;
    mats.uniforms.weatherWind.value = state.windStrength;

    // Lightning double-stroke flash decay
    if (state.mode === 'storm') {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        triggerLightning();
        lightningTimer = 4.5 + Math.random() * 5.2;
      }
    }
    if (lightningPulse > 0.001) {
      lightningPulse = Math.max(0, lightningPulse - dt * 2.4);
      // Double-peak realistic flicker envelope
      const flicker = lightningPulse > 0.65
        ? 1.0
        : (lightningPulse > 0.48 ? 0.25 : (lightningPulse > 0.30 ? 0.85 : lightningPulse * 2.2));
      live.flash = Math.min(1, flicker);
      mats.weatherLightningMat.opacity = Math.min(1, flicker * 1.15);
      boltMesh.visible = flicker > 0.12;
    } else {
      live.flash = 0;
      boltMesh.visible = false;
    }

    // Smoothly interpolate lighting weather modifiers
    const lm = preset.lightingMod;
    _targetTint.set(lm.tintHex);
    live.tintColor.lerp(_targetTint, rate);
    live.tintBlend += (lm.tintBlend - live.tintBlend) * rate;
    live.sunMult += (lm.sunMult - live.sunMult) * rate;
    live.hemiMult += (lm.hemiMult - live.hemiMult) * rate;
    live.envMult += (lm.envMult - live.envMult) * rate;
    live.roomBoostAdd += (lm.roomBoostAdd - live.roomBoostAdd) * rate;
    live.fogNear += (lm.fogNear - live.fogNear) * rate;
    live.fogFar += (lm.fogFar - live.fogFar) * rate;

    lighting.setWeatherModifier({
      tintHex: `#${live.tintColor.getHexString()}`,
      tintBlend: live.tintBlend,
      fogNear: live.fogNear,
      fogFar: live.fogFar,
      sunMult: live.sunMult,
      hemiMult: live.hemiMult,
      envMult: live.envMult,
      roomBoostAdd: live.roomBoostAdd,
      flash: live.flash
    });

    // 2. Animate Sculpted High-Poly Cumulus Clouds
    _targetCloudCol.set(preset.cloudColor);
    live.cloudColor.lerp(_targetCloudCol, rate);
    live.cloudOpacity += (preset.cloudOpacity - live.cloudOpacity) * rate;
    live.cloudScale += (preset.cloudScale - live.cloudScale) * rate;
    mats.weatherCloudMat.color.copy(live.cloudColor);
    mats.weatherCloudMat.opacity = live.cloudOpacity;

    if (state.cloudsVisible) {
      const windSpeed = 0.5 + state.windStrength * 2.6;
      for (const c of cloudInstances) {
        c.x += c.speed * windSpeed * dt;
        if (c.x > 25) c.x = -25;
        c.inst.position.set(c.x, c.y + Math.sin(elapsed * 0.45 + c.rotY) * 0.24, c.z);
        c.inst.scale.setScalar(c.scl * live.cloudScale);
      }
    }

    const windX = state.windStrength * 4.2;

    // 3. Rain Streaks & Splash Ripples
    if (rainMesh.visible) {
      const activeCount = state.mode === 'storm' ? RAIN_COUNT : 720;
      const slantZ = -Math.atan2(windX * 0.48, 16.0);
      _e.set(0.08, 0, slantZ);
      _q.setFromEuler(_e);
      for (let i = 0; i < RAIN_COUNT; i++) {
        if (i >= activeCount) {
          _s.setScalar(0);
          _m.compose(_p.set(0, -10, 0), _q, _s);
          rainMesh.setMatrixAt(i, _m);
          continue;
        }
        const d = rainData[i];
        d.y -= d.speed * dt;
        d.x += windX * 0.42 * dt;
        if (d.y < 0.25) {
          d.y = 15.8 + (i % 5) * 0.5;
          d.x = -18.5 + ((i * 73.1 + elapsed * 13) % 38.0);
        }
        if (d.x > 19.5) d.x -= 38.0;
        const hiddenInRoom = isInsideHouseShelter(d.x, d.y, d.z);
        _p.set(d.x, d.y, d.z);
        _s.set(hiddenInRoom ? 0 : 1, hiddenInRoom ? 0 : d.len, hiddenInRoom ? 0 : 1);
        _m.compose(_p, _q, _s);
        rainMesh.setMatrixAt(i, _m);
      }
      rainMesh.instanceMatrix.needsUpdate = true;

      // Splash ripples on ground, pond & terraces
      _q.identity();
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const sp = splashData[i];
        const cyc = (elapsed * sp.speed + sp.phase) % 1.0;
        const sc = 0.35 + cyc * 2.2;
        _p.set(sp.x, sp.y, sp.z);
        _s.set(sc, 1, sc);
        _m.compose(_p, _q, _s);
        splashMesh.setMatrixAt(i, _m);
      }
      splashMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Faceted 6-Point Snowflakes
    if (snowMesh.visible) {
      for (let i = 0; i < SNOW_COUNT; i++) {
        const d = snowData[i];
        d.y -= d.vy * dt;
        d.x += (windX * 0.34 + Math.sin(elapsed * 1.4 + d.phase) * 0.45) * dt;
        d.z += Math.cos(elapsed * 1.1 + d.phase * 1.3) * 0.28 * dt;
        if (d.y < 0.25) {
          d.y = 16.0 + (i % 4) * 0.6;
          d.x = -18.0 + ((i * 59.7 + elapsed * 7) % 37.0);
        }
        if (d.x > 19.0) d.x -= 37.0;
        const hidden = isInsideHouseShelter(d.x, d.y, d.z);
        _p.set(d.x, d.y, d.z);
        _e.set(elapsed * d.spin, elapsed * d.spin * 0.7, d.phase);
        _q.setFromEuler(_e);
        _s.setScalar(hidden ? 0 : d.scl);
        _m.compose(_p, _q, _s);
        snowMesh.setMatrixAt(i, _m);
      }
      snowMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Tumbling Curved Sakura Petals
    if (petalMesh.visible) {
      for (let i = 0; i < PETAL_COUNT; i++) {
        const d = petalData[i];
        d.y -= d.vy * dt;
        d.x += (windX * 0.46 + Math.sin(elapsed * 1.9 + d.phase) * 0.65) * dt;
        d.z += Math.cos(elapsed * 1.5 + d.phase) * 0.45 * dt;
        if (d.y < 0.25) {
          d.y = 9.5 + (i % 7) * 0.85;
          d.x = -17.0 + ((i * 41.3 + elapsed * 9) % 35.0);
        }
        if (d.x > 18.0) d.x -= 35.0;
        const hidden = isInsideHouseShelter(d.x, d.y, d.z);
        _p.set(d.x, d.y, d.z);
        _e.set(
          d.rx + elapsed * 1.6,
          d.ry + elapsed * 1.1 + Math.sin(elapsed * 2.2 + d.phase),
          d.rz + Math.cos(elapsed * 1.8 + d.phase)
        );
        _q.setFromEuler(_e);
        _s.setScalar(hidden ? 0 : d.scl);
        _m.compose(_p, _q, _s);
        petalMesh.setMatrixAt(i, _m);
      }
      petalMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    root: weatherRoot,
    state,
    setWeather,
    cycleWeather,
    setWindStrength,
    setCloudsVisible,
    setAutoCycle,
    triggerLightning,
    update
  };
}
