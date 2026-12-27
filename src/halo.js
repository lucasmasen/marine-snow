// The glow in the water round an animal that makes its own light: some of that light is thrown aside by the water on
// its way to the eye, so in the dark a small light has a soft ball of blue about it.
import * as THREE from '../vendor/three.module.js';
import { W } from './water.js';

export class Halos {
  constructor(scene, max = 160) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);      // where, and how far it reaches (m)
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', this.at); g.setAttribute('glow', this.glow); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uExt: W.uExt, uExpose: W.uExpose },
      vertexShader: `attribute vec4 at; attribute vec3 glow; uniform vec3 uExt; varying vec2 vP; varying vec3 vC;
        void main() { vec4 m = viewMatrix * vec4(at.xyz, 1.0); vC = glow * exp(-uExt * length(m.xyz)); vP = position.xy; m.xy += position.xy * at.w; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform float uExpose; varying vec2 vP; varying vec3 vC;
        void main() { float r = length(vP); float a = 0.012 / (r * r + 0.02) - 0.0118; a = max(a, 0.0) * smoothstep(1.0, 0.5, r); gl_FragColor = vec4(vC * a / uExpose, 1.0); }`,
      blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.max = max; this.n = 0; this.scene = scene; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  put(p, reach, r, g, b) { if (this.n >= this.max) return; this.at.setXYZW(this.n, p.x, p.y, p.z, reach); this.glow.setXYZ(this.n, r, g, b); this.n++; }
  end() { this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.at.needsUpdate = true; this.glow.needsUpdate = true; } }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
