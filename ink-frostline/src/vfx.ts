import * as THREE from 'three';

interface Puff {
  x: number; y: number; z: number; floorY: number;
  vx: number; vy: number; vz: number;
  age: number; life: number; size: number; color: THREE.Color;
}
interface Skid { x: number; y: number; z: number; angle: number; age: number; life: number; }
interface Wave { mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; age: number; life: number; maxR: number; }

export class InkVfx {
  private dummy = new THREE.Object3D();
  private maxPuffs = 260;
  private maxSkids = 220;
  private puffs: Puff[] = [];
  private skids: Skid[] = [];
  private waves: Wave[] = [];
  private puffMesh: THREE.InstancedMesh;
  private skidMesh: THREE.InstancedMesh;
  shake = 0;

  constructor(private scene: THREE.Scene) {
    this.puffMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.26, 1),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false }),
      this.maxPuffs,
    );
    this.puffMesh.count = 0;
    this.puffMesh.frustumCulled = false;
    scene.add(this.puffMesh);

    const skidGeo = new THREE.PlaneGeometry(0.36, 0.95);
    skidGeo.rotateX(-Math.PI / 2);
    this.skidMesh = new THREE.InstancedMesh(
      skidGeo,
      new THREE.MeshBasicMaterial({ color: '#1e2430', transparent: true, opacity: 0.36, depthWrite: false }),
      this.maxSkids,
    );
    this.skidMesh.count = 0;
    this.skidMesh.frustumCulled = false;
    scene.add(this.skidMesh);
  }

  clear() {
    this.puffs.length = 0;
    this.skids.length = 0;
    this.puffMesh.count = 0;
    this.skidMesh.count = 0;
    for (const w of this.waves) {
      this.scene.remove(w.mesh);
      w.mesh.geometry.dispose();
      w.mesh.material.dispose();
    }
    this.waves.length = 0;
    this.shake = 0;
  }

  addShake(amount: number) {
    this.shake = Math.min(1.35, this.shake + amount);
  }

  burst(x: number, z: number, hexColor = '#1b1a22', count = 18, big = false, baseY = 0) {
    const col = new THREE.Color(hexColor);
    const white = new THREE.Color('#f5efe0');
    for (let i = 0; i < count; i++) {
      if (this.puffs.length >= this.maxPuffs) this.puffs.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = (big ? 5 : 2.5) + Math.random() * (big ? 14 : 7);
      this.puffs.push({
        x, y: baseY + 0.45, z, floorY: baseY + 0.1,
        vx: Math.cos(a) * spd, vy: (big ? 6 : 3.5) + Math.random() * (big ? 9 : 5), vz: Math.sin(a) * spd,
        age: 0, life: (big ? 0.55 : 0.35) + Math.random() * 0.25,
        size: big ? 1.15 : 0.72,
        color: i % 3 === 0 ? white : col,
      });
    }
    const geo = new THREE.RingGeometry(0.75, 1.0, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: hexColor, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, baseY + 0.22, z);
    this.scene.add(mesh);
    this.waves.push({ mesh, age: 0, life: big ? 0.55 : 0.38, maxR: big ? 8.5 : 4.2 });
    // Do NOT shake the player's camera from global/distant AI bursts (pickups, boosts, eliminations across the map)
  }

  spawnWheelSpray(x: number, z: number, angle: number, speed: number, steer: number, boost: boolean, baseY = 0) {
    const fx = Math.cos(angle), fz = Math.sin(angle), rx = -fz, rz = fx;
    const col = boost ? new THREE.Color('#ffcb52') : new THREE.Color('#eef3f8');
    for (const side of [-0.76, 0.76]) {
      if (this.puffs.length >= this.maxPuffs) this.puffs.shift();
      this.puffs.push({
        x: x - fx * 1.45 + rx * side, y: baseY + 0.18, z: z - fz * 1.45 + rz * side, floorY: baseY + 0.08,
        vx: -fx * 1.8 + rx * ((Math.random() - 0.5) * 2.5 - steer * 1.5),
        vy: 1.3 + Math.random() * 1.8,
        vz: -fz * 1.8 + rz * ((Math.random() - 0.5) * 2.5 - steer * 1.5),
        age: 0, life: 0.28 + Math.random() * 0.2,
        size: 0.42 + Math.min(0.4, Math.abs(speed) * 0.02),
        color: col,
      });
    }
  }

  spawnSkid(x: number, z: number, angle: number, baseY = 0) {
    const fx = Math.cos(angle), fz = Math.sin(angle), rx = -fz, rz = fx;
    for (const side of [-0.76, 0.76]) {
      if (this.skids.length >= this.maxSkids) this.skids.shift();
      this.skids.push({
        x: x - fx * 1.2 + rx * side, y: baseY + 0.06, z: z - fz * 1.2 + rz * side,
        angle: -angle + Math.PI / 2, age: 0, life: 3.0,
      });
    }
  }

  update(dt: number, _camera: THREE.Camera) {
    const d = this.dummy;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs[i] = this.puffs[this.puffs.length - 1]!;
        this.puffs.pop();
        continue;
      }
      const k = p.age / p.life;
      d.position.set(p.x + p.vx * p.age, Math.max(p.floorY, p.y + p.vy * p.age - 7 * p.age * p.age), p.z + p.vz * p.age);
      d.scale.setScalar(p.size * (0.7 + k * 0.8) * (1 - k * 0.82));
      d.rotation.set(p.age * 4, p.age * 3, i);
      d.updateMatrix();
      this.puffMesh.setMatrixAt(i, d.matrix);
      this.puffMesh.setColorAt(i, p.color);
    }
    this.puffMesh.count = this.puffs.length;
    this.puffMesh.instanceMatrix.needsUpdate = true;
    if (this.puffMesh.instanceColor) this.puffMesh.instanceColor.needsUpdate = true;

    for (let i = this.skids.length - 1; i >= 0; i--) {
      const s = this.skids[i]!;
      s.age += dt;
      if (s.age >= s.life) {
        this.skids[i] = this.skids[this.skids.length - 1]!;
        this.skids.pop();
        continue;
      }
      d.position.set(s.x, s.y, s.z);
      d.rotation.set(0, s.angle, 0);
      d.scale.set(1, 1, 1 - s.age / s.life);
      d.updateMatrix();
      this.skidMesh.setMatrixAt(i, d.matrix);
    }
    this.skidMesh.count = this.skids.length;
    this.skidMesh.instanceMatrix.needsUpdate = true;

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]!;
      w.age += dt;
      if (w.age >= w.life) {
        this.scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        w.mesh.material.dispose();
        this.waves.splice(i, 1);
        continue;
      }
      const k = w.age / w.life;
      w.mesh.scale.setScalar(1 + k * w.maxR);
      w.mesh.material.opacity = (1 - k) * 0.8;
    }

    if (this.shake > 0.01) {
      this.shake *= Math.exp(-dt * 14);
    } else {
      this.shake = 0;
    }
  }

  /** Returns a non-destructive screen-shake offset so camera lerp never feeds shake back into itself. */
  getShakeOffset(out: THREE.Vector3): THREE.Vector3 {
    if (this.shake > 0.01) {
      out.set(
        (Math.random() - 0.5) * this.shake,
        (Math.random() - 0.5) * this.shake * 0.45,
        0,
      );
    } else {
      out.set(0, 0, 0);
    }
    return out;
  }
}
