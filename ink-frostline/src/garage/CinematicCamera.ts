import * as THREE from 'three';

export type CameraPreset = 'hero' | 'rear' | 'side' | 'top' | 'wheel' | 'detail';

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  hero:   { pos: [5.35, 2.15, 6.25],   look: [0.0, 0.72, 0.0], fov: 34 },
  rear:   { pos: [-5.6, 2.05, -4.9], look: [0.0, 0.72, 0.0], fov: 38 },
  side:   { pos: [0.0, 1.52, 7.6],   look: [0.0, 0.74, 0.0], fov: 34 },
  top:    { pos: [0.5, 7.8, 3.0],    look: [0.0, 0.50, 0.0], fov: 40 },
  wheel:  { pos: [2.75, 0.75, 2.95], look: [1.34, 0.62, 0.88], fov: 32 },
  detail: { pos: [4.1, 1.18, 2.75],  look: [1.35, 0.68, 0.0], fov: 32 },
};

/** Wrap angle delta to [-PI, PI] for shortest-arc spherical orbit interpolation. */
function shortestDelta(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class CinematicCamera {
  readonly camera: THREE.PerspectiveCamera;
  private curPos = new THREE.Vector3(5.5, 2.8, 6.1);
  private targetPos = new THREE.Vector3(...PRESETS.hero.pos);
  private curLook = new THREE.Vector3(0.0, .84, 0);
  private targetLook = new THREE.Vector3(...PRESETS.hero.look);
  private targetFov = PRESETS.hero.fov;
  private zoomScale = 1;
  private targetZoom = 1;
  private revealTimer = 0;
  private userIdle = 0;
  private autoCycleTimer = 0;
  private autoCycleIdx = 0;
  private readonly cycleOrder: CameraPreset[] = ['hero', 'side', 'rear', 'detail', 'top', 'wheel'];
  public autoRotate = false;
  public autoCycle = false;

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
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + delta * 0.0011, 0.65, 1.5);
    this.revealTimer = 0;
    this.userIdle = 0;
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    this.userIdle += dt;
    // Automatically glide to a new camera angle every ~5.5s when viewing cars (pauses during user interaction)
    if (this.autoCycle && this.userIdle > 5.5 && this.revealTimer <= 0) {
      this.autoCycleTimer += dt;
      if (this.autoCycleTimer >= 5.2) {
        this.autoCycleTimer = 0;
        this.autoCycleIdx = (this.autoCycleIdx + 1) % this.cycleOrder.length;
        const p = PRESETS[this.cycleOrder[this.autoCycleIdx]!];
        this.targetPos.set(...p.pos);
        this.targetLook.set(...p.look);
        this.targetFov = p.fov;
        this.targetZoom = 1;
      }
    }
    const speed = this.revealTimer > 0 ? 1.55 : 3.2;
    if (this.revealTimer > 0) this.revealTimer = Math.max(0, this.revealTimer - dt);

    const k = Math.min(1, dt * speed);
    this.zoomScale += (this.targetZoom - this.zoomScale) * Math.min(1, dt * 6.0);
    this.curLook.lerp(this.targetLook, k);

    // Spherical orbit interpolation around the car so transitions (e.g. HERO -> REAR) NEVER clip inside the body.
    const curOff = this.curPos.clone().sub(this.curLook);
    const goalOff = this.targetPos.clone().sub(this.targetLook).multiplyScalar(this.zoomScale);

    const curR = Math.max(3.6, Math.hypot(curOff.x, curOff.z));
    const goalR = Math.max(3.6, Math.hypot(goalOff.x, goalOff.z)) * Math.max(1, 1.6 / this.camera.aspect);
    const curYaw = Math.atan2(curOff.x, curOff.z);
    const goalYaw = Math.atan2(goalOff.x, goalOff.z);

    const r = curR + (goalR - curR) * k;
    const yaw = curYaw + shortestDelta(curYaw, goalYaw) * k;
    const y = this.curPos.y + (this.targetLook.y + goalOff.y - this.curPos.y) * k;

    this.curPos.set(
      this.curLook.x + Math.sin(yaw) * r,
      Math.max(0.55, y),
      this.curLook.z + Math.cos(yaw) * r
    );
    this.camera.position.copy(this.curPos);
    this.camera.lookAt(this.curLook);
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov += (this.targetFov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
  }
}
