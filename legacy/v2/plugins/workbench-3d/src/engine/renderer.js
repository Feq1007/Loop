/**
 * Three.js r187 WebGPU Renderer (auto WebGL2 fallback) + TSL RenderPipeline (Bloom + AgX) + Studio Cyclorama
 */

import * as THREE from 'three/webgpu';
import { pass, mx_fractal_noise_float, positionWorld, mix, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OVERVIEW_CAMERA } from '../config/rooms.js';

export async function createEngine(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e6ddd0');
  scene.fog = new THREE.Fog('#e6ddd0', 36, 78);

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.12, 160);
  camera.position.set(...OVERVIEW_CAMERA.position);

  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  await renderer.init();
  container.appendChild(renderer.domElement);

  const isWebGPU = Boolean(renderer.backend?.isWebGPUBackend);

  // Studio PMREM Environment for crisp PBR reflections (car clearcoat, chrome vault wheel, gold ₿, glass)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.42;
  envScene.dispose();
  pmrem.dispose();

  // Seamless 360-degree Studio Cyclorama Bowl (matches warm cream photographic studio in reference image)
  const cycloProfile = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    if (t < 0.55) {
      const r = (t / 0.55) * 26;
      cycloProfile.push(new THREE.Vector2(r, 0));
    } else {
      const u = (t - 0.55) / 0.45;
      const ang = u * Math.PI * 0.5;
      const r = 26 + Math.sin(ang) * 24;
      const y = (1 - Math.cos(ang)) * 28;
      cycloProfile.push(new THREE.Vector2(r, y));
    }
  }
  const cycloGeo = new THREE.LatheGeometry(cycloProfile, 72);
  const cycloColorA = uniform(new THREE.Color('#ece4d7'));
  const cycloColorB = uniform(new THREE.Color('#dfd4c3'));
  const cycloMat = new THREE.MeshStandardNodeMaterial({
    metalness: 0.0,
    roughness: 0.94,
    side: THREE.BackSide
  });
  const studioGrain = mx_fractal_noise_float(positionWorld.mul(0.28), 3, 2.0, 0.5).mul(0.5).add(0.5);
  cycloMat.colorNode = mix(cycloColorA, cycloColorB, studioGrain.mul(0.55));
  const studioCyclo = new THREE.Mesh(cycloGeo, cycloMat);
  studioCyclo.position.y = -0.01;
  studioCyclo.receiveShadow = true;
  studioCyclo.name = 'studio-cyclorama';
  scene.add(studioCyclo);

  // TSL RenderPipeline with selective Bloom (emissive > 1.0 glows softly without washing out plaster)
  let renderPipeline = null;
  let bloomPass = null;
  let pipelineFailed = false;
  try {
    renderPipeline = new THREE.RenderPipeline(renderer);
    const scenePass = pass(scene, camera);
    const scenePassColor = scenePass.getTextureNode('output');
    bloomPass = bloom(scenePassColor, 0.24, 0.36, 1.04);
    renderPipeline.outputNode = scenePassColor.add(bloomPass);
  } catch (err) {
    console.warn('[WB3D] RenderPipeline fallback to direct render:', err);
    pipelineFailed = true;
  }

  function renderFrame() {
    if (renderPipeline && !pipelineFailed) {
      try {
        renderPipeline.render();
        return;
      } catch (err) {
        console.warn('[WB3D] RenderPipeline runtime fallback:', err);
        pipelineFailed = true;
      }
    }
    renderer.render(scene, camera);
  }

  function setBloomStrength(val) {
    if (bloomPass && bloomPass.strength) bloomPass.strength.value = val;
  }

  function setExposure(val) {
    renderer.toneMappingExposure = val;
  }

  function setStudioTint(bgHex, fogHex, cycloTintA, cycloTintB, fogNear = 36, fogFar = 84) {
    scene.background.set(bgHex);
    scene.fog.color.set(fogHex);
    scene.fog.near = fogNear;
    scene.fog.far = fogFar;
    cycloColorA.value.set(cycloTintA);
    cycloColorB.value.set(cycloTintB);
  }

  function onResize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);

  return {
    scene,
    camera,
    renderer,
    isWebGPU,
    backendLabel: isWebGPU ? 'WebGPU' : 'WebGL2',
    studioCyclo,
    renderFrame,
    setBloomStrength,
    setExposure,
    setStudioTint,
    dispose() {
      window.removeEventListener('resize', onResize);
      envTex.dispose();
      renderer.dispose();
    }
  };
}
