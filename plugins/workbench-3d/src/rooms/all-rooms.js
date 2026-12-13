/**
 * Complete 11-Space & Living Characters Orchestrator (M1 + M2 Full Delivery)
 * Instantiates all 9 interior rooms + 2 rooftop terraces + 2 named cats + switchable developer avatar.
 */

import * as THREE from 'three/webgpu';
import { ARCH } from '../config/rooms.js';
import { buildVaultRoom } from '../assets/vault-safe.js';
import { buildGarageRoom } from '../assets/ev-garage.js';
import { buildAiDevRoom } from '../assets/ai-dev-room.js';
import { buildWorkshopRoom } from '../assets/workshop-room.js';
import { buildLivingRoom } from '../assets/living-room.js';
import { buildGymRoom } from '../assets/gym-room.js';
import { buildLibraryRoom } from '../assets/library-room.js';
import { buildGrowthRoom } from '../assets/growth-room.js';
import { buildStudioAndTerrace } from '../assets/studio-terrace.js';
import { buildCharactersAndPets } from '../assets/characters-pets.js';
import { buildInteriorDoors } from '../assets/doors.js';
import { buildGarden } from '../assets/garden.js';

export function buildAllRooms(root, mats, registry, sharedAssets, lighting, interaction, audio) {
  const container = new THREE.Group();
  container.name = 'all-11-rooms';
  root.add(container);

  // 8 Articulated Same-Floor Inter-Room Wooden Doors (1 shared high-poly prototype x8!)
  const doors = buildInteriorDoors(container, mats, registry, interaction, audio);

  // 1F (4 spaces)
  const garage = buildGarageRoom(container, mats, registry, lighting, interaction, audio);
  const workshop = buildWorkshopRoom(container, mats, registry, lighting, interaction, audio);
  const vault = buildVaultRoom(container, mats, registry, lighting, interaction, audio);
  const living = buildLivingRoom(container, mats, registry, lighting, interaction, audio);

  // 2F (3 spaces)
  const gym = buildGymRoom(container, mats, registry, interaction, audio);
  const library = buildLibraryRoom(container, mats, registry, sharedAssets, interaction, audio);
  const growth = buildGrowthRoom(container, mats, registry, interaction, audio);

  // 3F (2 attic rooms + 2 rooftop terraces)
  const studioTerrace = buildStudioAndTerrace(container, mats, registry, lighting, interaction, audio);
  const dev = buildAiDevRoom(container, mats, registry, sharedAssets, lighting, interaction, audio);

  // Living Characters & Pets (美短“七七” + 三花“糖糖” + 开发者主角)
  const characters = buildCharactersAndPets(container, mats, registry, interaction, audio);

  // Full 360° Courtyard Architectural Garden (Koi Pond, Waterfall, Hero Trees, Planters, Arch, Firepit, Lanterns)
  const garden = buildGarden(container, mats, registry, lighting, interaction, audio);

  // Reuse shared high-poly terracotta potted plants across both 3F terraces (ZERO geometry rebuild!)
  const terracePlants = [
    { pos: [-7.95, ARCH.y3 + 0.03, 1.58], rot: [0, 0.3, 0], scl: 0.92 },
    { pos: [-6.85, ARCH.y3 + 0.03, 1.66], rot: [0, 1.4, 0], scl: 1.24 },
    { pos: [-5.62, ARCH.y3 + 0.03, 1.48], rot: [0, 2.5, 0], scl: 0.85 },
    { pos: [-4.95, ARCH.y3 + 0.03, 1.72], rot: [0, 0.9, 0], scl: 1.04 },
    { pos: [ 5.06, ARCH.y3 + 0.03, 1.56], rot: [0, 0.6, 0], scl: 0.98 },
    { pos: [ 7.82, ARCH.y3 + 0.03, 1.38], rot: [0, 2.1, 0], scl: 1.30 }
  ];
  for (const p of terracePlants) {
    registry.spawn('shared-potted-plant', {
      position: p.pos,
      rotation: p.rot,
      scale: p.scl,
      parent: container
    });
  }

  return {
    doors,
    vault,
    garage,
    dev,
    workshop,
    living,
    gym,
    library,
    growth,
    studioTerrace,
    characters,
    garden,
    update(dt, elapsed, { liveStatsText = '', klineLabel = '', windStrength = 0.22 } = {}) {
      doors.update(dt);
      vault.update(dt, elapsed);
      garage.update(dt, elapsed);
      dev.update(dt, elapsed, liveStatsText);
      workshop.update(dt, elapsed);
      living.update(dt, elapsed);
      gym.update(dt, elapsed);
      library.update(dt, elapsed, klineLabel);
      growth.update(dt);
      studioTerrace.update(dt, elapsed);
      characters.update(dt, elapsed);
      garden.update(dt, elapsed, { windStrength });
    }
  };
}
