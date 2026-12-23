import * as THREE from 'three';

export type CameraPreset = 'hero' | 'rear' | 'side' | 'top' | 'wheel' | 'detail';

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  hero:   { pos: [5.6, 1.95, 5.2],   look: [0.0, 0.72, 0.0], fov: 37 },
  rear:   { pos: [-4.6, 1.85, -4.1], look: [0.0, 0.72, 0.0], fov: 38 },
  side:   { pos: [0.0, 1.38, 6.95],  look: [0.0, 0.74, 0.0], fov: 33 },
  top:    { pos: [0.5, 7.6, 2.8],    look: [0.0, 0.50, 0.0], fov: 40 },
  wheel:  { pos: [2.45, 0.68, 2.65], look: [1.34, 0.62, 0.88], fov: 32 },
  detail: { pos: [3.8, 1.12, 2.45],  look: [1.35, 0.68, 0.0], fov: 32 },
};

export class CinematicCamera {
  readonly camera: THREE.PerspectiveCamera;
  private curPos = new THREE.Vector3(0.0, 4.6, 12.2);
  private targetPos = new THREE.Vector3(...PRESETS.hero.pos);
  private curLook = new THREE.Vector3(0.0, 1.1, -2.0);
  private targetLook = new THREE.Vector3(...PRESETS.hero.look);
  private targetFov = PRESETS.hero.fov;
  private zoomScale = 1;
  private targetZoom = 1;
  private revealTimer = 0;
  private userIdle = 0;
  public autoRotate = true;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.15, 160);
    this.camera.position.copy(this.curPos);
    this.camera.lookAt(this.curLook);
  }

  /** Plays the opening elevated showroom push-in reveal descending into the hero 3/4 view. */
  triggerReveal() {
    this.curPos.set(0.0, 4.4, 11.4);
    this.curLook.set(0.0, 1.25, -4.0);
    this.targetPos.set(...PRESETS.hero.pos);
    this.targetLook.set(...PRESETS.hero.look);
    this.targetFov = PRESETS.hero.fov;
    this.targetZoom = 1;
    this.revealTimer = 4.2;
  }

  setPreset(name: CameraPreset) {
    const p = PRESETS[name];
    this.targetPos.set(...p.pos);
    this.targetLook.set(...p.look);
    this.targetFov = p.fov;
    this.targetZoom = 1;
    this.revealTimer = 0;
    this.userIdle = 0;
  }

  zoom(delta: number) {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + delta * 0.0011, 0.62, 1.5);
    this.revealTimer = 0;
    this.userIdle = 0;
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    this.userIdle += dt;
    const speed = this.revealTimer > 0 ? 1.55 : 4.8;
    if (this.revealTimer > 0) this.revealTimer = Math.max(0, this.revealTimer - dt);

    const k = Math.min(1, dt * speed);
    this.zoomScale += (this.targetZoom - this.zoomScale) * Math.min(1, dt * 6.0);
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
