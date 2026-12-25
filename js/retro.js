// Gaya PS1: resolusi 240p, vertex goyang, tekstur tajam, dither Bayer 4x4, posterize.
import * as THREE from 'three';

export function createRetro(renderer) {
  const target = new THREE.WebGLRenderTarget(320, 240, {
    type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, levels: { value: 15 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D map; uniform float levels; varying vec2 vUv;
      float bayer2(vec2 p) { p = floor(p); return fract(p.x / 2. + p.y * p.y * .75); }
      float bayer4(vec2 p) { return bayer2(.5 * p) * .25 + bayer2(p); }
      void main() {
        vec3 c = pow(clamp(texture2D(map, vUv).rgb, 0., 1.), vec3(1. / 2.2));
        gl_FragColor = vec4(floor(c * levels + bayer4(gl_FragCoord.xy)) / levels, 1.);
      }`,
    depthTest: false, depthWrite: false,
  });
  const screen = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  screen.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  renderer.setPixelRatio(1);
  return {
    resize(width, height) {
      const w = Math.round(240 * width / height);
      renderer.setSize(w, 240, false);
      target.setSize(w, 240);
      Object.assign(renderer.domElement.style, { width: `${width}px`, height: `${height}px` });
    },
    render(scene, camera) {
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(screen, flat);
    },
  };
}

export function ps1(root) {
  const done = new Set();
  root.traverse(o => {
    for (const m of [o.material ?? []].flat()) {
      if (done.has(m)) continue;
      done.add(m);
      if (m.map) { m.map.magFilter = THREE.NearestFilter; m.map.anisotropy = 1; m.map.needsUpdate = true; }
      m.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
          if (gl_Position.w > 0.) {
            vec2 snap = vec2(160., 120.);
            gl_Position.xy = floor(gl_Position.xy / gl_Position.w * snap + .5) / snap * gl_Position.w;
          }`);
      };
      m.customProgramCacheKey = () => 'ps1';
    }
  });
}
