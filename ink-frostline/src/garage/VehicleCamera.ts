import * as THREE from 'three';

export type CameraPreset = 'hero' | 'rear' | 'side' | 'top' | 'wheel' | 'detail';

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  hero:   { pos: [5.4, 2.05, 5.2],   look: [0.0, 0.72, 0.0], fov: 38 },
  rear:   { pos: [-5.6, 2.05, -4.9], look: [0.0, 0.74, 0.0], fov: 38 },
  side:   { pos: [0.0, 1.52, 7.6],   look: [0.0, 0.76, 0.0], fov: 34 },
  top:    { pos: [0.4, 7.6, 2.4],    look: [0.0, 0.55, 0.0], fov: 40 },
  wheel:  { pos: [2.5, 0.72, 2.75],  look: [1.35, 0.62, 0.9], fov: 34 },
  detail: { pos: [3.6, 1.15, 2.55],  look: [1.3, 0.72, 0.0], fov: 32 },
};

export class VehicleCamera {
  readonly camera: THREE.PerspectiveCamera;
  private curPos = new THREE.Vector3(...PRESETS.hero.pos);
  private targetPos = new THREE.Vector3(...PRESETS.hero.pos);
  private curLook = new THREE.Vector3(...PRESETS.hero.look);
  private targetLook = new THREE.Vector3(...PRESETS.hero.look);
  private targetFov = PRESETS.hero.fov;
  private zoomScale = 1;
  private targetZoom = 1;
  public autoRotate = true;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(PRESETS.hero.fov, innerWidth / innerHeight, 0.15, 110);
    this.camera.position.copy(this.curPos);
    this.camera.lookAt(this.curLook);
  }

  setPreset(name: CameraPreset) {
    const p = PRESETS[name];
    this.targetPos.set(...p.pos);
    this.targetLook.set(...p.look);
    this.targetFov = p.fov;
    this.targetZoom = 1;
  }

  zoom(delta: number) {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + delta * 0.0012, 0.65, 1.45);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    const k = Math.min(1, dt * 6.5);
    this.zoomScale += (this.targetZoom - this.zoomScale) * k;
    const goal = this.targetLook.clone().addScaledVector(
      this.targetPos.clone().sub(this.targetLook),
      this.zoomScale
    );
    this.curPos.lerp(goal, k);
    this.curLook.lerp(this.targetLook, k);
    this.camera.position.copy(this.curPos);
    this.camera.lookAt(this.curLook);
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov += (this.targetFov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
  }
}
