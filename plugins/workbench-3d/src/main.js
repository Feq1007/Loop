/**
 * 3D Workbench Diorama Main Orchestrator
 * Boots Three.js r187 WebGPU/TSL engine, builds full 3-floor cutaway architecture,
 * instantiates M1 high-poly benchmark rooms with zero-redundant-gen reuse,
 * runs live animation + telemetry loop.
 */

import * as THREE from 'three/webgpu';
import { createEngine } from './engine/renderer.js';
import { createMaterialLibrary } from './engine/materials.js';
import { AssetRegistry } from './engine/asset-registry.js';
import { createLightingSystem } from './engine/lighting.js';
import { FoleyAudio } from './engine/audio.js';
import { createInteractionController } from './engine/interaction.js';
import { createWeatherSystem } from './engine/weather.js';
import { buildArchitecture } from './building/architecture.js';
import { registerSharedProps } from './assets/shared-props.js';
import { buildAllRooms } from './rooms/all-rooms.js';
import { createHudController } from './ui/hud.js';

const setBoot = (pct, msg) => {
  const fill = document.getElementById('boot-bar-fill');
  const text = document.getElementById('boot-status');
  if (fill) fill.style.width = `${pct}%`;
  if (text) text.textContent = msg;
};

async function boot() {
  const params = new URLSearchParams(location.search);
  const isEmbedded = params.get('embedded') === '1';
  if (isEmbedded) document.body.classList.add('embedded');

  const rootEl = document.getElementById('canvas-root');

  try {
    setBoot(18, '初始化 Three.js r187 WebGPU / TSL 渲染管线...');
    const engine = await createEngine(rootEl);

    setBoot(36, '编译 TSL 节点 PBR 材质库（抹灰 / 橡木 / 洞石 / 汽车金属漆）...');
    const mats = createMaterialLibrary();
    const registry = new AssetRegistry();
    const lighting = createLightingSystem(engine, mats);
    const audio = new FoleyAudio();
    const interaction = createInteractionController(engine, rootEl);

    setBoot(56, '构建三层剖面建筑壳体、360° 外立面、黑瓦屋顶与贯通楼梯...');
    const architecture = buildArchitecture(engine.scene, mats, registry);

    setBoot(72, '生成 11 大室内外空间、四季庭院花园、猫咪与可交互机关...');
    const sharedAssets = registerSharedProps(registry, mats);
    const roomsCtrl = buildAllRooms(architecture.root, mats, registry, sharedAssets, lighting, interaction, audio);

    setBoot(84, '初始化 WebGPU 动态天气与四季大气系统（晴朗 / 落樱 / 细雨 / 雷雨 / 飘雪）...');
    const weather = createWeatherSystem(engine.scene, mats, registry, lighting, audio);

    setBoot(92, '装配智能中控抽屉、拓扑质检面板与 WorkPlatform 联动桥...');
    const hud = createHudController({
      engine,
      mats,
      registry,
      lighting,
      interaction,
      architecture,
      roomsCtrl,
      weather,
      audio,
      isEmbedded
    });

    // Expose debug/inspection handle for verification & external tooling
    window.__WB3D__ = {
      engine,
      registry,
      lighting,
      interaction,
      architecture,
      roomsCtrl,
      weather,
      hud,
      getAudit: () => registry.getAuditReport()
    };

    // Optional zero-404 manifest check for user-supplied .glb hot-swap overrides in assets/models/manifest.json
    fetch('/plugins/workbench-3d/assets/models/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then(async (manifest) => {
        if (!manifest || !manifest.slots) return;
        const entries = Object.entries(manifest.slots);
        if (!entries.length) return;
        const swapped = await Promise.all(entries.map(([protoId]) => registry.tryHotSwapGLB(protoId)));
        if (swapped.some(Boolean)) hud.renderInspector();
      })
      .catch(() => {});

    setBoot(100, `就绪 · ${engine.backendLabel} 渲染管线已启动`);
    setTimeout(() => {
      document.getElementById('boot-veil')?.classList.add('done');
    }, 220);

    // Main animation loop with lightweight FPS tracking
    const timer = new THREE.Timer();
    let fpsFrames = 0;
    let fpsAccum = 0;
    let currentFps = 60;

    function animate() {
      timer.update();
      const dt = Math.min(timer.getDelta(), 0.05);
      const elapsed = timer.getElapsed();

      interaction.update(dt);
      weather.update(dt, elapsed);
      roomsCtrl.update(dt, elapsed, {
        liveStatsText: hud.getLiveStatsBanner(),
        klineLabel: hud.getKlineHeaderLabel(),
        windStrength: weather.state.windStrength
      });
      engine.renderFrame();

      fpsFrames += 1;
      fpsAccum += dt;
      if (fpsAccum >= 1.0) {
        currentFps = Math.round(fpsFrames / fpsAccum);
        fpsFrames = 0;
        fpsAccum = 0;
        const insp = document.getElementById('inspector-drawer');
        if (insp && !insp.hidden) hud.renderInspector(currentFps);
      }
    }

    engine.renderer.setAnimationLoop(animate);
  } catch (err) {
    console.error('[WB3D] Boot failed:', err);
    setBoot(100, `初始化失败：${err.message || err}`);
  }
}

boot();
