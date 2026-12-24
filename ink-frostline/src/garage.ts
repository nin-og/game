// FROSTLINE Premium Cinematic 3D Automotive Showroom Facade
// Wires all modular architecture, landscape, organic pine forest, snowfall, lighting & camera systems
import * as THREE from 'three';
import { createMaterialLibrary } from './garage/MaterialLibrary';
import { buildGarageArchitecture } from './garage/GarageArchitecture';
import { buildShowroomPlatform } from './garage/ShowroomPlatform';
import { buildWinterLandscape } from './garage/WinterLandscape';
import { buildPineForest } from './garage/PineForest';
import { createSnowfallSystem } from './garage/SnowfallSystem';
import { setupGarageLighting } from './garage/GarageLighting';
import { populateGarageEnvironment } from './garage/GarageEnvironment';
import { CinematicCamera, CameraPreset } from './garage/CinematicCamera';
import { buildPresentedCar, PresentedCar } from './garage/VehiclePresentation';
import { SHOWROOM_VEHICLES, VehicleSpec } from './garage/VehicleData';
import { CustomizationState, defaultCustomization } from './garage/VehicleCustomization';

export type { CameraPreset, VehicleSpec, CustomizationState };
export { SHOWROOM_VEHICLES };

export interface GarageView {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  setCar: (carIdx: number, color: string) => THREE.Group;
  getCar: () => THREE.Group | null;
  update: (dt: number) => void;
  resize: () => void;
  rotateBy: (deltaYaw: number) => void;
  selectShowroomCar: (showroomId: number) => VehicleSpec;
  applyCustomization: (c: CustomizationState) => void;
  getCustomization: () => CustomizationState;
  setCameraPreset: (preset: CameraPreset) => void;
  zoom: (delta: number) => void;
  setAutoRotate: (on: boolean) => void;
  setLights: (headlightsOn: boolean, brakesOn: boolean) => void;
  setWheelSpin: (on: boolean) => void;
}

export function createGarage(renderer: THREE.WebGLRenderer): GarageView {
  const scene = new THREE.Scene();
  const mats = createMaterialLibrary();
  const lights = setupGarageLighting(scene, renderer);
  buildGarageArchitecture(scene, mats);
  const platform = buildShowroomPlatform(scene, mats);
  buildWinterLandscape(scene, mats);
  const forest = buildPineForest(scene);
  const snowfall = createSnowfallSystem(scene);
  populateGarageEnvironment(scene, mats);
  const camCtrl = new CinematicCamera();

  let currentId = -1;
  let presented: PresentedCar | null = null;
  const carCache = new Map<number, { pc: PresentedCar; custom: CustomizationState }>();
  let customState: CustomizationState = defaultCustomization(SHOWROOM_VEHICLES[0]!.defaultColor);
  let brakesOn = false;
  let wheelSpin = false;
  let spinAngle = 0;
  let dragPause = 0;
  let rotVel = 0;
  let elapsed = 0;
  let lightFade = 1;

  function applyRingColor(hex: string, on: boolean) {
    platform.ringMat.color.set(hex);
    platform.ringMat.emissive.set(hex);
    platform.underglowLight.color.set(hex);
    platform.underglowLight.intensity = on ? 2.8 : 0;
  }

  function loadVehicle(showroomId: number, override?: CustomizationState, forceRebuild = false): VehicleSpec {
    const spec = SHOWROOM_VEHICLES[showroomId % SHOWROOM_VEHICLES.length]!;
    if (presented) {
      presented.group.visible = false;
      presented = null;
    }
    const cached = carCache.get(spec.id);
    if (!forceRebuild && cached && !override) {
      presented = cached.pc;
      customState = { ...cached.custom };
      presented.group.visible = true;
    } else {
      if (override && cached) {
        platform.turntable.remove(cached.pc.group);
      }
      customState = override ? { ...override } : defaultCustomization(spec.defaultColor);
      presented = buildPresentedCar(spec, customState);
      presented.group.position.set(0, 0.25, 0);
      presented.group.rotation.y = 0.28;
      platform.turntable.add(presented.group);
      if (!override) carCache.set(spec.id, { pc: presented, custom: { ...customState } });
    }
    applyRingColor(customState.underglowColor, customState.underglowOn);
    currentId = spec.id;
    lightFade = 0.35; // smooth lighting ramp-up reveal on every vehicle change
    return spec;
  }

  return {
    scene,
    camera: camCtrl.camera,
    setCar(carIdx: number, color: string) {
      const targetId = Math.max(0, Math.min(SHOWROOM_VEHICLES.length - 1, carIdx));
      if (currentId === targetId && presented) return presented.group;
      loadVehicle(targetId, undefined, false);
      if (color) applyRingColor(color, true);
      return presented!.group;
    },
    getCar() {
      return presented?.group ?? null;
    },
    update(dt: number) {
      elapsed += dt;
      if (lightFade < 1) {
        lightFade = Math.min(1, lightFade + dt * 1.8);
        lights.setPresentationDim(lightFade);
      }
      if (Math.abs(rotVel) > 0.0001) {
        platform.turntable.rotation.y += rotVel;
        rotVel *= Math.exp(-dt * 5.2); // smooth inertia damping after user spins the turntable
      }
      if (dragPause > 0) dragPause -= dt;
      else if (camCtrl.autoRotate) platform.turntable.rotation.y += dt * 0.22;
      if (wheelSpin && presented) {
        spinAngle += dt * 5.0;
        presented.setPose(spinAngle, brakesOn);
      }
      snowfall.update(dt, elapsed);
      forest.update(elapsed);
      camCtrl.update(dt);
    },
    resize() {
      camCtrl.resize();
    },
    rotateBy(deltaYaw: number) {
      platform.turntable.rotation.y += deltaYaw;
      rotVel = deltaYaw * 0.65;
      dragPause = 3.2;
    },
    selectShowroomCar(showroomId: number) {
      return loadVehicle(showroomId);
    },
    applyCustomization(c: CustomizationState) {
      const colorChanged = c.color !== customState.color;
      customState = { ...c };
      if (colorChanged && currentId >= 0) {
        loadVehicle(currentId, customState);
      } else {
        presented?.applyCustomization(customState);
      }
      platform.ringMat.color.set(c.underglowColor);
      platform.ringMat.emissive.set(c.underglowColor);
      platform.underglowLight.color.set(c.underglowColor);
      platform.underglowLight.intensity = c.underglowOn ? 2.8 : 0;
    },
    getCustomization() {
      return { ...customState };
    },
    setCameraPreset(preset: CameraPreset) {
      camCtrl.setPreset(preset);
    },
    zoom(delta: number) {
      camCtrl.zoom(delta);
    },
    setAutoRotate(on: boolean) {
      camCtrl.autoRotate = on;
    },
    setLights(_hOn: boolean, bOn: boolean) {
      brakesOn = bOn;
      presented?.setPose(spinAngle, brakesOn);
    },
    setWheelSpin(on: boolean) {
      wheelSpin = on;
    },
  };
}
