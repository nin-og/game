import * as THREE from 'three';
import { buildVehicle } from '../assets';
import { CustomizationState } from './VehicleCustomization';
import { VehicleSpec } from './VehicleData';

export interface PresentedCar {
  group: THREE.Group;
  setPose: (spinAngle: number, braking: boolean) => void;
  applyCustomization: (c: CustomizationState) => void;
}

/** Uses the game's actual detailed hero car builders (Raven GT, Blizzard RS, Polar X, Volt V12) so every showroom car matches hero quality. */
export function buildPresentedCar(spec: VehicleSpec, custom: CustomizationState): PresentedCar {
  const group = buildVehicle(spec.raceCarId, custom.color || spec.defaultColor);
  const rawPose = group.userData['setPose'] as ((s: number, sp: number, b: boolean, r: boolean, bo?: boolean) => void) | undefined;

  // Apply subtle real-time finish overrides cleanly without replacing hero geometry
  const applyCustomization = (c: CustomizationState) => {
    group.traverse(o => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshPhysicalMaterial) {
        if (c.finish === 'matte') {
          o.material.metalness = 0.08; o.material.roughness = 0.72; o.material.clearcoat = 0.0;
        } else if (c.finish === 'gloss') {
          o.material.metalness = 0.22; o.material.roughness = 0.14; o.material.clearcoat = 1.0;
        } else if (c.finish === 'pearl') {
          o.material.metalness = 0.56; o.material.roughness = 0.16; o.material.clearcoat = 1.0; o.material.iridescence = 0.9;
        } else {
          o.material.metalness = 0.72; o.material.roughness = 0.18; o.material.clearcoat = 1.0;
        }
        o.material.needsUpdate = true;
      }
    });
  };
  applyCustomization(custom);

  return {
    group,
    setPose(spinAngle: number, braking: boolean) {
      if (rawPose) rawPose(0, spinAngle, braking, false, false);
    },
    applyCustomization,
  };
}
