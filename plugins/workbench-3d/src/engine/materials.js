/**
 * TSL (Three Shading Language) Procedural Node PBR Material Library
 * Compiles natively to WGSL (WebGPU) and auto-falls back to GLSL (WebGL2).
 * Zero external textures required for plaster, oak, walnut, travertine, concrete, brushed metal, & clearcoat paint!
 */

import * as THREE from 'three/webgpu';
import {
  abs,
  clamp,
  color,
  cos,
  float,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  mx_worley_noise_float,
  normalWorld,
  positionWorld,
  sin,
  smoothstep,
  time,
  uniform,
  vec3
} from 'three/tsl';

/**
 * Creates a TSL procedural oak/walnut wood NodeMaterial with realistic anisotropic plank grain.
 */
function makeWoodMaterial({ baseHex, grainHex, roughnessBase = 0.52, scale = [1.4, 9.0, 1.4], metalness = 0.02 }) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness });
  const p = positionWorld.mul(vec3(scale[0], scale[1], scale[2]));
  const warp = mx_fractal_noise_float(p.mul(0.55), 3, 2.0, 0.5).mul(2.4);
  const grain = mx_noise_float(p.add(vec3(warp, 0.0, warp.mul(0.6)))).mul(0.5).add(0.5);
  const fine = mx_fractal_noise_float(positionWorld.mul(vec3(18.0, 2.5, 18.0)), 2, 2.0, 0.5).mul(0.5).add(0.5);
  const factor = smoothstep(float(0.22), float(0.84), grain.mul(0.75).add(fine.mul(0.25)));
  mat.colorNode = mix(color(baseHex), color(grainHex), factor);
  mat.roughnessNode = float(roughnessBase).add(factor.mul(0.14));
  return mat;
}

/**
 * Creates a TSL warm architectural stucco plaster NodeMaterial with micro-grain roughness.
 */
function makePlasterMaterial(baseHex, tintHex, { transparent = false, opacityUniform = null } = {}) {
  const mat = new THREE.MeshStandardNodeMaterial({
    metalness: 0.0,
    transparent,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide
  });
  const n1 = mx_fractal_noise_float(positionWorld.mul(1.8), 3, 2.1, 0.52).mul(0.5).add(0.5);
  const n2 = mx_noise_float(positionWorld.mul(16.0)).mul(0.5).add(0.5);
  mat.colorNode = mix(color(baseHex), color(tintHex), n1.mul(0.55).add(n2.mul(0.18)));
  mat.roughnessNode = float(0.82).add(n2.mul(0.12));
  if (opacityUniform) {
    mat.opacityNode = opacityUniform;
  }
  return mat;
}

/**
 * Applies GPU-driven wet specular sheen (rain/storm) & top-surface snow accumulation (normalWorld.y) to any exterior TSL color/roughness pair.
 */
function applyExteriorWeatherNodes(baseColNode, baseRoughNode, { weatherWetness, weatherSnow, snowScale = 1.0, wetDarken = 0.66, wetMinRough = 0.12 }) {
  const snowNoise = mx_fractal_noise_float(positionWorld.mul(1.9), 3, 2.0, 0.5).mul(0.5).add(0.5);
  const snowMask = smoothstep(float(0.42), float(0.76), normalWorld.y.add(snowNoise.mul(0.24))).mul(weatherSnow).mul(float(snowScale));
  const wetCol = mix(baseColNode, baseColNode.mul(float(wetDarken)), weatherWetness.mul(0.65));
  const finalCol = mix(wetCol, color('#eef4fb'), clamp(snowMask, float(0.0), float(0.92)));
  const wetRough = mix(baseRoughNode, float(wetMinRough), weatherWetness.mul(0.84));
  const finalRough = mix(wetRough, float(0.62), clamp(snowMask, float(0.0), float(0.9)));
  return { colorNode: finalCol, roughnessNode: finalRough };
}

/**
 * Creates a TSL travertine / limestone plinth material with warm mineral veining + weather wet/snow reaction.
 */
function makeTravertineMaterial(weatherUniforms) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.02 });
  const p = positionWorld.mul(vec3(0.65, 3.8, 0.65));
  const vein = mx_fractal_noise_float(p, 4, 2.0, 0.55).mul(0.5).add(0.5);
  const pore = mx_noise_float(positionWorld.mul(14.0)).mul(0.5).add(0.5);
  const m = smoothstep(float(0.32), float(0.78), vein);
  const baseCol = mix(color('#ddd0bc'), color('#c7b59a'), m.mul(0.7).add(pore.mul(0.15)));
  const baseRough = float(0.68).add(pore.mul(0.22));
  const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 0.88, wetDarken: 0.64, wetMinRough: 0.14 });
  mat.colorNode = w.colorNode;
  mat.roughnessNode = w.roughnessNode;
  return mat;
}

/**
 * Creates a TSL troweled concrete garage floor & driveway material with rain wet reflections.
 */
function makeConcreteMaterial(weatherUniforms) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.04 });
  const blotch = mx_fractal_noise_float(positionWorld.mul(0.95), 4, 2.1, 0.5).mul(0.5).add(0.5);
  const grain = mx_noise_float(positionWorld.mul(18.0)).mul(0.5).add(0.5);
  const baseCol = mix(color('#aba69f'), color('#8d8982'), blotch.mul(0.65).add(grain.mul(0.15)));
  const baseRough = float(0.56).add(blotch.mul(0.26));
  const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 0.72, wetDarken: 0.58, wetMinRough: 0.10 });
  mat.colorNode = w.colorNode;
  mat.roughnessNode = w.roughnessNode;
  return mat;
}

/**
 * Creates a TSL sculpted architectural garden lawn material with subtle turf mowing stripes, moss variation, wetness & snow blanket.
 */
function makeGardenLawnMaterial(weatherUniforms) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.0 });
  const macro = mx_fractal_noise_float(positionWorld.mul(0.38), 3, 2.0, 0.5).mul(0.5).add(0.5);
  const micro = mx_noise_float(positionWorld.mul(11.5)).mul(0.5).add(0.5);
  const stripe = sin(positionWorld.x.mul(2.1)).mul(0.5).add(0.5);
  const turfBase = mix(color('#4e773e'), color('#67914c'), macro.mul(0.65).add(stripe.mul(0.22)));
  const baseCol = mix(turfBase, color('#3b5d31'), micro.mul(0.26));
  const baseRough = float(0.84).add(micro.mul(0.10));
  const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 1.0, wetDarken: 0.72, wetMinRough: 0.34 });
  mat.colorNode = w.colorNode;
  mat.roughnessNode = w.roughnessNode;
  return mat;
}

/**
 * Creates a TSL weathered garden granite/basalt boulder material with lichen tint, wet gloss & snow cap.
 */
function makeGardenStoneMaterial(weatherUniforms, hexA = '#7e7b74', hexB = '#595752') {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.04 });
  const n1 = mx_fractal_noise_float(positionWorld.mul(2.4), 4, 2.1, 0.52).mul(0.5).add(0.5);
  const n2 = mx_noise_float(positionWorld.mul(16.0)).mul(0.5).add(0.5);
  const baseCol = mix(color(hexA), color(hexB), n1.mul(0.75).add(n2.mul(0.18)));
  const baseRough = float(0.72).add(n2.mul(0.18));
  const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 0.96, wetDarken: 0.56, wetMinRough: 0.12 });
  mat.colorNode = w.colorNode;
  mat.roughnessNode = w.roughnessNode;
  return mat;
}

/**
 * Creates a TSL organic tree bark material with vertical fissures & weather dampness/frost.
 */
function makeGardenBarkMaterial(weatherUniforms) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.02 });
  const p = positionWorld.mul(vec3(3.2, 0.9, 3.2));
  const ridge = mx_fractal_noise_float(p, 4, 2.2, 0.55).mul(0.5).add(0.5);
  const baseCol = mix(color('#4e3828'), color('#2d1f16'), smoothstep(float(0.25), float(0.78), ridge));
  const baseRough = float(0.82).add(ridge.mul(0.14));
  const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 0.78, wetDarken: 0.62, wetMinRough: 0.32 });
  mat.colorNode = w.colorNode;
  mat.roughnessNode = w.roughnessNode;
  return mat;
}

/**
 * Creates a TSL animated Koi Pond water material with Worley caustics, dual waves & live rain-ripple shimmer.
 */
function makeGardenWaterMaterial(weatherUniforms) {
  const mat = new THREE.MeshPhysicalNodeMaterial({
    metalness: 0.06,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.333,
    reflectivity: 0.92,
    transparent: true,
    opacity: 0.80,
    side: THREE.DoubleSide
  });
  const t = time.mul(0.55);
  const w1 = mx_worley_noise_float(positionWorld.mul(2.1).add(vec3(t, float(0.0), t.mul(0.7))));
  const w2 = mx_worley_noise_float(positionWorld.mul(3.4).add(vec3(t.negate().mul(0.8), float(0.0), t.mul(1.1))));
  const wave = sin(positionWorld.x.mul(5.5).add(time.mul(2.2))).mul(cos(positionWorld.z.mul(5.5).sub(time.mul(1.8)))).mul(0.5).add(0.5);
  const rainRing = abs(sin(positionWorld.x.mul(11.0).add(time.mul(6.5))).mul(sin(positionWorld.z.mul(11.0).sub(time.mul(5.8)))));
  const caustic = clamp(w1.mul(0.55).add(w2.mul(0.45)).add(wave.mul(0.18)), float(0.0), float(1.0));
  const deepCol = mix(color('#154a54'), color('#2c7d84'), caustic.mul(0.75));
  const foamBoost = rainRing.mul(weatherUniforms.weatherRainRipple).mul(0.32);
  mat.colorNode = mix(deepCol, color('#c7eef0'), clamp(foamBoost.add(caustic.mul(0.14)), float(0.0), float(0.65)));
  mat.roughnessNode = float(0.05).add(weatherUniforms.weatherRainRipple.mul(0.12));
  return mat;
}

/**
 * Creates a TSL weather-reactive foliage material (richer green when wet, frost-capped in snow, optional sakura blush).
 */
function makeWeatherFoliageMaterial(weatherUniforms, hexA, hexB, sakuraHex = null) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.02, side: THREE.DoubleSide });
  const n = mx_fractal_noise_float(positionWorld.mul(2.2), 3, 2.0, 0.5).mul(0.5).add(0.5);
  let baseCol = mix(color(hexA), color(hexB), n);
  if (sakuraHex) {
    baseCol = mix(baseCol, color(sakuraHex), weatherUniforms.weatherSakuraTint.mul(0.82));
  }
  const baseRough = float(0.58).add(n.mul(0.16));
  const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 0.92, wetDarken: 0.74, wetMinRough: 0.20 });
  mat.colorNode = w.colorNode;
  mat.roughnessNode = w.roughnessNode;
  return mat;
}

/**
 * Creates a TSL forged matte gunmetal vault steel material.
 */
function makeVaultSteelMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0.84 });
  const micro = mx_fractal_noise_float(positionWorld.mul(14.0), 3, 2.0, 0.5).mul(0.5).add(0.5);
  mat.colorNode = mix(color('#2d3138'), color('#3d434c'), micro.mul(0.45));
  mat.roughnessNode = float(0.30).add(micro.mul(0.16));
  return mat;
}

/**
 * Creates a TSL Automotive Metallic Bronze Clearcoat Paint (Xiaomi SU7-inspired).
 */
function makeCarBronzeMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial({
    metalness: 0.76,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    ior: 1.52,
    reflectivity: 0.9
  });
  const flake = mx_noise_float(positionWorld.mul(95.0)).mul(0.5).add(0.5);
  const depth = mx_fractal_noise_float(positionWorld.mul(2.5), 2, 2.0, 0.5).mul(0.5).add(0.5);
  mat.colorNode = mix(color('#4e3828'), color('#7b573e'), flake.mul(0.32).add(depth.mul(0.18)));
  mat.roughnessNode = float(0.19).add(flake.mul(0.06));
  return mat;
}

/**
 * Creates a dynamic CanvasTexture for 3F Coding & AI Agent Screens.
 */
export function createLiveCodeScreen(variant = 'ide') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const codeLines = variant === 'ide'
    ? [
        'import { WebGPURenderer } from "three/webgpu";',
        'import { pass, bloom, mx_fractal_noise } from "three/tsl";',
        'export class WorkPlatformAgent extends BaseAgent {',
        '  async orchestrate(task: TaskSpec) {',
        '    const plan = await this.planner.decompose(task);',
        '    const results = await Promise.all(plan.run());',
        '    return this.verifier.assertTriangles(results, 10000);',
        '  }',
        '}',
        '// status: WebGPU active · 60fps · reuse 84.2%',
        'const vault = registry.get("vault-safe-hero");',
        'vault.unlock({ pin: "2027", torque: 1.0 });'
      ]
    : [
        '[AI-AGENT] Cluster #01 online · GPU 42% · 38°C',
        '[JOB-BUS]  video-studio/pipeline -> idle',
        '[WEBGPU]   InstancedMesh batch ratio: 14.6x',
        '[VAULT]    Ledger encrypted · AES-256-GCM',
        '[SYNC]     /api/bootstrap -> 1.2ms cached',
        '[AGENT]    FeqNatsume · WorkPlatform v2.4',
        '> running semantic_index_refresh() ... OK',
        '> listening on localhost:3890 [dual-stack]'
      ];

  let lastDraw = -1;
  const update = (time, statsText = '') => {
    if (time - lastDraw < 0.25) return;
    lastDraw = time;
    ctx.fillStyle = '#0d131a';
    ctx.fillRect(0, 0, 512, 320);

    // Top IDE tab bar
    ctx.fillStyle = '#161f2b';
    ctx.fillRect(0, 0, 512, 28);
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(16, 14, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(30, 14, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10b981'; ctx.beginPath(); ctx.arc(44, 14, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px Consolas, monospace';
    ctx.fillText(variant === 'ide' ? 'workbench-agent.ts — WorkPlatform' : 'cluster-monitor.sh — AI Node', 62, 18);

    // Left sidebar
    ctx.fillStyle = '#111923';
    ctx.fillRect(0, 28, 72, 292);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i === 2 ? '#38bdf8' : '#334155';
      ctx.fillRect(12, 44 + i * 24, 44 - (i % 3) * 8, 7);
    }

    // Scrolling code / terminal lines
    const scroll = Math.floor(time * 1.4) % codeLines.length;
    ctx.font = '13px Consolas, monospace';
    for (let i = 0; i < 11; i++) {
      const line = codeLines[(i + scroll) % codeLines.length];
      const y = 54 + i * 22;
      ctx.fillStyle = '#475569';
      ctx.fillText(String(i + 1).padStart(2, '0'), 82, y);
      if (line.startsWith('import') || line.startsWith('export')) ctx.fillStyle = '#c084fc';
      else if (line.startsWith('//') || line.startsWith('>')) ctx.fillStyle = '#34d399';
      else if (line.startsWith('[')) ctx.fillStyle = '#38bdf8';
      else ctx.fillStyle = '#e2e8f0';
      ctx.fillText(line.slice(0, 48), 108, y);
    }

    // Bottom status bar + pulsing bar chart
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 294, 512, 26);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText(statsText || 'WebGPU TSL · AI Agent Active · 60 FPS', 14, 311);
    for (let b = 0; b < 10; b++) {
      const h = 6 + Math.abs(Math.sin(time * 2.5 + b * 0.7)) * 12;
      ctx.fillStyle = b > 7 ? '#f59e0b' : '#22d3ee';
      ctx.fillRect(390 + b * 10, 314 - h, 6, h);
    }
    tex.needsUpdate = true;
  };

  update(0);
  return { texture: tex, update };
}

/**
 * Creates a dynamic CanvasTexture for the AI Companion Robot OLED face visor.
 */
export function createRobotFaceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  let lastDraw = -1;
  const update = (time, mood = 'calm') => {
    if (time - lastDraw < 0.08) return;
    lastDraw = time;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, 256, 128);

    // Subtle scanline
    ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
    for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 256, 1);

    const blinkCycle = time % 4.2;
    const isBlink = blinkCycle > 4.02;
    const glowColor = mood === 'happy' ? '#34d399' : mood === 'busy' ? '#f59e0b' : '#38bdf8';

    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;
    ctx.fillStyle = glowColor;
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';

    const drawEye = (cx) => {
      if (isBlink) {
        ctx.beginPath();
        ctx.moveTo(cx - 24, 62);
        ctx.lineTo(cx + 24, 62);
        ctx.stroke();
      } else if (mood === 'happy') {
        ctx.beginPath();
        ctx.arc(cx, 68, 22, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(cx - 20, 42, 40, 38, 14);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(cx - 7, 54, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = glowColor;
        ctx.shadowBlur = 18;
      }
    };
    drawEye(82);
    drawEye(174);

    // Subtle smile arc
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 84, 16, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    tex.needsUpdate = true;
  };

  update(0, 'calm');
  return { texture: tex, update };
}

/**
 * Builds and returns the complete shared PBR material library.
 */
export function createMaterialLibrary() {
  const backCutawayOpacity = uniform(1.0);
  const weatherWetness = uniform(0.0);
  const weatherSnow = uniform(0.0);
  const weatherWind = uniform(0.22);
  const weatherRainRipple = uniform(0.0);
  const weatherSakuraTint = uniform(0.25);

  const weatherUniforms = {
    weatherWetness,
    weatherSnow,
    weatherWind,
    weatherRainRipple,
    weatherSakuraTint
  };

  const mats = {
    uniforms: {
      backCutawayOpacity,
      weatherWetness,
      weatherSnow,
      weatherWind,
      weatherRainRipple,
      weatherSakuraTint
    },

    // Architectural TSL Node Materials
    plasterWarm: makePlasterMaterial('#ebe3d5', '#dcd0bc'),
    plasterInterior: makePlasterMaterial('#e5dac8', '#d7c8b1'),
    plasterBackWall: makePlasterMaterial('#e5dac8', '#d6c7b0', {
      transparent: false,
      opacityUniform: backCutawayOpacity
    }),
    oakPlinth: makeWoodMaterial({ baseHex: '#b98350', grainHex: '#8d5b32', roughnessBase: 0.48, scale: [0.6, 4.5, 4.5] }),
    oakFloor: makeWoodMaterial({ baseHex: '#c4905c', grainHex: '#9d6a3c', roughnessBase: 0.46, scale: [0.8, 1.5, 6.0] }),
    oakRafter: makeWoodMaterial({ baseHex: '#6c492d', grainHex: '#4b311d', roughnessBase: 0.62, scale: [1.5, 5.0, 1.5] }),
    walnutDark: makeWoodMaterial({ baseHex: '#5b3822', grainHex: '#3b2213', roughnessBase: 0.36, scale: [1.2, 6.5, 1.2] }),
    travertine: makeTravertineMaterial(weatherUniforms),
    concreteGarage: makeConcreteMaterial(weatherUniforms),
    roofSlate: (() => {
      const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.08 });
      const n = mx_fractal_noise_float(positionWorld.mul(6.5), 3, 2.0, 0.5).mul(0.5).add(0.5);
      const baseCol = mix(color('#323438'), color('#45474c'), n);
      const baseRough = float(0.76).add(n.mul(0.14));
      const w = applyExteriorWeatherNodes(baseCol, baseRough, { ...weatherUniforms, snowScale: 1.0, wetDarken: 0.56, wetMinRough: 0.14 });
      m.colorNode = w.colorNode;
      m.roughnessNode = w.roughnessNode;
      return m;
    })(),

    // Courtyard Garden & Weather TSL Node Materials
    gardenLawn: makeGardenLawnMaterial(weatherUniforms),
    gardenSoil: new THREE.MeshStandardNodeMaterial({ color: '#3b2a1e', metalness: 0.0, roughness: 0.94 }),
    gardenStone: makeGardenStoneMaterial(weatherUniforms, '#86837b', '#5d5a54'),
    gardenStoneDark: makeGardenStoneMaterial(weatherUniforms, '#585a5e', '#383a3e'),
    gardenPebble: makeGardenStoneMaterial(weatherUniforms, '#989184', '#666057'),
    gardenBark: makeGardenBarkMaterial(weatherUniforms),
    gardenTeak: makeWoodMaterial({ baseHex: '#9e6a3d', grainHex: '#734824', roughnessBase: 0.52, scale: [1.2, 5.5, 1.2] }),
    gardenCedar: makeWoodMaterial({ baseHex: '#ae7444', grainHex: '#84522a', roughnessBase: 0.56, scale: [1.0, 6.0, 1.0] }),
    gardenIron: new THREE.MeshStandardNodeMaterial({ color: '#282c30', metalness: 0.78, roughness: 0.38 }),
    gardenCeramic: new THREE.MeshPhysicalNodeMaterial({ color: '#efe9df', metalness: 0.04, roughness: 0.22, clearcoat: 0.8 }),
    gardenFoliage: makeWeatherFoliageMaterial(weatherUniforms, '#3e6d39', '#5a8e47'),
    gardenHeroCanopy: makeWeatherFoliageMaterial(weatherUniforms, '#558742', '#7ba857', '#f5b8c8'),
    gardenCypress: makeWeatherFoliageMaterial(weatherUniforms, '#294e34', '#3d6d48'),
    gardenLotusPad: makeWeatherFoliageMaterial(weatherUniforms, '#3b7345', '#508f53'),
    gardenLotusBloom: new THREE.MeshStandardNodeMaterial({ color: '#f59ab4', metalness: 0.02, roughness: 0.45, side: THREE.DoubleSide }),
    gardenFlowerInst: new THREE.MeshStandardNodeMaterial({ color: '#ffffff', metalness: 0.02, roughness: 0.56, side: THREE.DoubleSide }),
    gardenGrassInst: makeWeatherFoliageMaterial(weatherUniforms, '#4c7a3b', '#76a452'),
    gardenWater: makeGardenWaterMaterial(weatherUniforms),
    gardenWaterfall: new THREE.MeshPhysicalNodeMaterial({
      color: '#d8f4f8',
      metalness: 0.02,
      roughness: 0.12,
      transparent: true,
      opacity: 0.68,
      emissive: new THREE.Color('#8ad8e6'),
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide
    }),
    gardenLanternGlow: new THREE.MeshStandardNodeMaterial({
      color: '#fff6de',
      emissive: new THREE.Color('#ffbe62'),
      emissiveIntensity: 2.35,
      roughness: 0.22
    }),
    gardenFireGlow: new THREE.MeshStandardNodeMaterial({
      color: '#ff9638',
      emissive: new THREE.Color('#ff5e14'),
      emissiveIntensity: 3.1,
      roughness: 0.3,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide
    }),
    gardenEmberGlow: new THREE.MeshStandardNodeMaterial({
      color: '#6b1d0c',
      emissive: new THREE.Color('#ff4a12'),
      emissiveIntensity: 1.9,
      roughness: 0.72
    }),
    weatherCloudMat: new THREE.MeshStandardNodeMaterial({
      color: '#f9f6f0',
      metalness: 0.0,
      roughness: 0.94,
      transparent: true,
      opacity: 0.88
    }),
    weatherRainMat: new THREE.MeshBasicMaterial({
      color: '#d4e9ff',
      transparent: true,
      opacity: 0.40,
      depthWrite: false
    }),
    weatherSplashMat: new THREE.MeshBasicMaterial({
      color: '#e6f5ff',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide
    }),
    weatherSnowMat: new THREE.MeshStandardNodeMaterial({
      color: '#ffffff',
      emissive: new THREE.Color('#dbeeff'),
      emissiveIntensity: 0.35,
      roughness: 0.42
    }),
    weatherPetalMat: new THREE.MeshStandardNodeMaterial({
      color: '#ffd1df',
      emissive: new THREE.Color('#ffa8c2'),
      emissiveIntensity: 0.14,
      roughness: 0.55,
      side: THREE.DoubleSide
    }),
    weatherLightningMat: new THREE.MeshBasicMaterial({
      color: '#f0f8ff',
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    }),

    // Metals & Hard Surfaces
    vaultSteel: makeVaultSteelMaterial(),
    vaultSteelDark: new THREE.MeshStandardNodeMaterial({ color: '#1f2328', metalness: 0.86, roughness: 0.34 }),
    vaultInteriorCarpet: new THREE.MeshStandardNodeMaterial({ color: '#272320', metalness: 0.0, roughness: 0.92 }),
    brushedChrome: new THREE.MeshStandardNodeMaterial({ color: '#dde3ea', metalness: 0.94, roughness: 0.16 }),
    anodizedDark: new THREE.MeshStandardNodeMaterial({ color: '#24272c', metalness: 0.72, roughness: 0.32 }),
    brassWarm: new THREE.MeshStandardNodeMaterial({ color: '#d1a453', metalness: 0.9, roughness: 0.24 }),
    goldBullion: new THREE.MeshStandardNodeMaterial({ color: '#f2c14e', metalness: 0.96, roughness: 0.15 }),
    goldBitcoinEmissive: new THREE.MeshStandardNodeMaterial({
      color: '#f0bc47',
      metalness: 0.92,
      roughness: 0.18,
      emissive: new THREE.Color('#ffaa28'),
      emissiveIntensity: 0.48
    }),

    // Garage EV & Equipment
    carBronze: makeCarBronzeMaterial(),
    carTrimBlack: new THREE.MeshPhysicalNodeMaterial({
      color: '#15171a',
      metalness: 0.25,
      roughness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12
    }),
    carGlass: new THREE.MeshPhysicalNodeMaterial({
      color: '#111923',
      metalness: 0.32,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      reflectivity: 0.95
    }),
    rubberTire: new THREE.MeshStandardNodeMaterial({ color: '#1c1d20', metalness: 0.02, roughness: 0.86 }),
    brakeCaliper: new THREE.MeshPhysicalNodeMaterial({
      color: '#c9412b',
      metalness: 0.45,
      roughness: 0.22,
      clearcoat: 0.9
    }),
    cabinetGrey: new THREE.MeshStandardNodeMaterial({ color: '#6b6d70', metalness: 0.28, roughness: 0.48 }),
    steelCounter: new THREE.MeshStandardNodeMaterial({ color: '#bfc4c9', metalness: 0.82, roughness: 0.28 }),
    chargerWhite: new THREE.MeshPhysicalNodeMaterial({
      color: '#f2f0ec',
      metalness: 0.05,
      roughness: 0.2,
      clearcoat: 0.85
    }),
    bikeCarbon: new THREE.MeshPhysicalNodeMaterial({
      color: '#2c3138',
      metalness: 0.45,
      roughness: 0.26,
      clearcoat: 0.7
    }),

    // AI Dev Room & Shared Props
    robotWhite: new THREE.MeshPhysicalNodeMaterial({
      color: '#f3f5f8',
      metalness: 0.1,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08
    }),
    robotJoint: new THREE.MeshStandardNodeMaterial({ color: '#2b313a', metalness: 0.68, roughness: 0.34 }),
    leatherBrown: new THREE.MeshStandardNodeMaterial({ color: '#6c4328', metalness: 0.04, roughness: 0.54 }),
    meshFabricDark: new THREE.MeshStandardNodeMaterial({ color: '#2b2d31', metalness: 0.05, roughness: 0.78 }),
    paperWhite: new THREE.MeshStandardNodeMaterial({ color: '#f3eee6', metalness: 0.0, roughness: 0.85 }),
    terracotta: new THREE.MeshStandardNodeMaterial({ color: '#b76e4a', metalness: 0.02, roughness: 0.76 }),
    foliageGreen: new THREE.MeshStandardNodeMaterial({ color: '#456f42', metalness: 0.02, roughness: 0.62, side: THREE.DoubleSide }),
    // M2 Fabrics, Acoustics, Instrument Woods & Character Materials
    fabricCream: new THREE.MeshStandardNodeMaterial({ color: '#ece3d3', metalness: 0.0, roughness: 0.88 }),
    fabricBeige: new THREE.MeshStandardNodeMaterial({ color: '#d7cab6', metalness: 0.0, roughness: 0.90 }),
    fabricCurtain: new THREE.MeshStandardNodeMaterial({ color: '#f4eee3', metalness: 0.0, roughness: 0.85, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
    fabricPurple: new THREE.MeshStandardNodeMaterial({ color: '#6b4c8a', metalness: 0.02, roughness: 0.76 }),
    rugWoven: new THREE.MeshStandardNodeMaterial({ color: '#e2d7c5', metalness: 0.0, roughness: 0.95 }),
    rubberGymMat: new THREE.MeshStandardNodeMaterial({ color: '#24262b', metalness: 0.03, roughness: 0.84 }),
    acousticFoam: new THREE.MeshStandardNodeMaterial({ color: '#2b2d30', metalness: 0.0, roughness: 0.96 }),
    spruceWood: makeWoodMaterial({ baseHex: '#ddb277', grainHex: '#bc884b', roughnessBase: 0.34, scale: [1.5, 8.0, 1.5] }),
    mahoganyWood: makeWoodMaterial({ baseHex: '#7d3a22', grainHex: '#522212', roughnessBase: 0.32, scale: [1.5, 7.0, 1.5] }),
    copperAccent: new THREE.MeshStandardNodeMaterial({ color: '#c87747', metalness: 0.88, roughness: 0.24 }),
    mirrorGlass: new THREE.MeshStandardNodeMaterial({ color: '#dce6ee', metalness: 0.96, roughness: 0.05 }),
    ribbonRed: new THREE.MeshStandardNodeMaterial({ color: '#b92b27', metalness: 0.05, roughness: 0.72 }),
    ribbonBlue: new THREE.MeshStandardNodeMaterial({ color: '#27528c', metalness: 0.05, roughness: 0.72 }),
    hoodieNavy: new THREE.MeshStandardNodeMaterial({ color: '#2b3a4f', metalness: 0.02, roughness: 0.82 }),
    pantsCharcoal: new THREE.MeshStandardNodeMaterial({ color: '#34363c', metalness: 0.02, roughness: 0.85 }),
    skinWarm: new THREE.MeshStandardNodeMaterial({ color: '#e8bfa0', metalness: 0.0, roughness: 0.62 }),
    hairDark: new THREE.MeshStandardNodeMaterial({ color: '#231f1d', metalness: 0.05, roughness: 0.58 }),
    emissiveHeatbed: new THREE.MeshStandardNodeMaterial({
      color: '#ff9642',
      emissive: new THREE.Color('#ff6a1a'),
      emissiveIntensity: 1.4,
      roughness: 0.3
    }),
    emissiveStudioSpot: new THREE.MeshStandardNodeMaterial({
      color: '#fff6e3',
      emissive: new THREE.Color('#ffda9e'),
      emissiveIntensity: 2.2,
      roughness: 0.2
    }),
    emissiveLivingPendant: new THREE.MeshStandardNodeMaterial({
      color: '#fff4dd',
      emissive: new THREE.Color('#ffd08a'),
      emissiveIntensity: 2.1,
      roughness: 0.25
    }),
    emissiveWorkshopBar: new THREE.MeshStandardNodeMaterial({
      color: '#fff8ea',
      emissive: new THREE.Color('#ffe4b5'),
      emissiveIntensity: 2.0,
      roughness: 0.2
    }),
    archGlass: new THREE.MeshPhysicalNodeMaterial({
      color: '#dbe8f0',
      metalness: 0.05,
      roughness: 0.06,
      transparent: true,
      opacity: 0.32,
      clearcoat: 1.0
    }),
    rackGlass: new THREE.MeshPhysicalNodeMaterial({
      color: '#111a26',
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1.0
    }),

    // Controllable Emissive Materials
    emissiveWarmLamp: new THREE.MeshStandardNodeMaterial({
      color: '#fff5df',
      emissive: new THREE.Color('#ffd392'),
      emissiveIntensity: 1.85,
      roughness: 0.2
    }),
    emissiveDevBar: new THREE.MeshStandardNodeMaterial({
      color: '#f5f8ff',
      emissive: new THREE.Color('#dbeafe'),
      emissiveIntensity: 2.1,
      roughness: 0.15
    }),
    emissiveCarHeadlight: new THREE.MeshStandardNodeMaterial({
      color: '#ffffff',
      emissive: new THREE.Color('#fff5e0'),
      emissiveIntensity: 3.4,
      roughness: 0.1
    }),
    emissiveCarTaillight: new THREE.MeshStandardNodeMaterial({
      color: '#ff2b2b',
      emissive: new THREE.Color('#ff1f1f'),
      emissiveIntensity: 2.6,
      roughness: 0.15
    }),
    emissiveCyan: new THREE.MeshStandardNodeMaterial({
      color: '#38bdf8',
      emissive: new THREE.Color('#22d3ee'),
      emissiveIntensity: 2.4,
      roughness: 0.15
    }),
    emissiveEmerald: new THREE.MeshStandardNodeMaterial({
      color: '#34d399',
      emissive: new THREE.Color('#10b981'),
      emissiveIntensity: 2.2,
      roughness: 0.15
    }),
    emissiveVaultInterior: new THREE.MeshStandardNodeMaterial({
      color: '#fff6dd',
      emissive: new THREE.Color('#ffcf75'),
      emissiveIntensity: 0.0,
      roughness: 0.2
    }),

    // Debug Override Materials (Topology Inspector)
    debugClay: new THREE.MeshStandardNodeMaterial({ color: '#ddd5c9', metalness: 0.0, roughness: 0.82 }),
    debugWireframe: new THREE.MeshBasicMaterial({ color: '#1e293b', wireframe: true })
  };

  return mats;
}
