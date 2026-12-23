import * as THREE from 'three';

export interface SnowfallController {
  update: (dt: number, elapsed: number) => void;
}

/** Zero-CPU GLSL shader snowfall — updates only a single uTime uniform per frame. */
export function createSnowfallSystem(scene: THREE.Scene): SnowfallController {
  const count = 650;
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 46;
    pos[i * 3 + 1] = Math.random() * 18;
    pos[i * 3 + 2] = -14.8 - Math.random() * 34;
    seed[i * 2] = 1.0 + Math.random() * 1.4;      // fall speed
    seed[i * 2 + 1] = Math.random() * Math.PI * 2; // drift phase
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute vec2 aSeed;
      uniform float uTime;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - uTime * aSeed.x, 18.0) - 0.5;
        p.x += sin(uTime * 0.7 + aSeed.y) * 0.9;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(24.0 / -mv.z, 1.5, 4.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(0.9, 0.95, 1.0, (1.0 - d * 2.0) * 0.72);
      }
    `,
  });

  const snow = new THREE.Points(geo, mat);
  snow.frustumCulled = false;
  scene.add(snow);

  return {
    update(_dt: number, elapsed: number) {
      mat.uniforms.uTime!.value = elapsed;
    },
  };
}
