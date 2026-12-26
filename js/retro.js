// Rantai gambar akhir: efek cahaya, tone mapping filmik, gradasi warna, lalu filter layar.
import * as THREE from 'three';
import { createFx } from './fx.js';
import { createFilter } from './filter.js';

const MAX_HEIGHT = 720;

// mobile: tanpa filter blur/unsharp (4 pass penuh), efek lebih ringan, dan resolusi mengikuti FPS.
export function createRetro(renderer, mobile = false) {
  const fx = createFx(renderer, mobile), filter = mobile ? null : createFilter(fx.draw);
  let limit = mobile ? 540 : MAX_HEIGHT, ceiling = MAX_HEIGHT, time = 0, frames = 0, smooth = 0;
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, bloom: { value: null }, glow: { value: 0 }, curve: { value: new THREE.Vector2(.045, .07) }, ir: { value: 0 }, time: { value: 0 }, mask: { value: null }, outline: { value: 0 }, texel: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D map, bloom; uniform float glow; uniform vec2 curve; uniform float ir, time; uniform sampler2D mask; uniform float outline; uniform vec2 texel; varying vec2 vUv;
      // Kurva filmik ACES (pendekatan Narkowicz): kontras seperti kamera, highlight melandai halus.
      vec3 aces(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main() {
        // Layar cembung: distorsi barel seperti tabung CRT, diperbesar pas sampai sudut supaya tanpa tepi hitam.
        vec2 p = vUv * 2. - 1.;
        p *= (1. + curve * p.yx * p.yx) / (1. + curve);
        vec2 uv = p * .5 + .5;
        vec3 c = texture2D(map, uv).rgb;
        if (glow > 0.) c += texture2D(bloom, uv).rgb * glow;
        c = pow(aces(c * 1.25), vec3(1. / 2.2));
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(vec3(l), c, .82);                                      // warna diredam
        c *= mix(vec3(.9, .98, 1.12), vec3(1.06, 1., .92), smoothstep(.05, .6, l)); // bayangan dingin, terang hangat
        vec2 d = uv - .5;
        c *= 1. - smoothstep(.1, .6, dot(d, d)) * .65;                 // vignette
        if (ir > 0.) { // CCTV inframerah: hampir monokrom, bayangan sedikit terangkat, bintik sensor halus
          float m = dot(c, vec3(.299, .587, .114));
          m = pow(max(m, 0.), .85) * 1.08 + .012;
          m += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .045;
          c = mix(c, m * vec3(.95, 1.02, .97), .88);
        }
        if (outline > 0.) { // garis tepi: piksel di luar objek yang bertetangga dengan objek
          float near = 0.;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * .7854;
            near = max(near, texture2D(mask, uv + vec2(cos(a), sin(a)) * texel * 4.).r);
          }
          c = mix(c, vec3(1.), clamp(near - texture2D(mask, uv).r, 0., 1.));
        }
        gl_FragColor = vec4(c, 1.);
      }`,
    depthTest: false, depthWrite: false,
  });
  renderer.setPixelRatio(1);
  const mask = new THREE.WebGLRenderTarget(1, 1), white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  let marked = [], culling = null;
  const mark = (nodes, on) => { for (const n of nodes) n.traverse(o => on ? o.layers.enable(1) : o.layers.disable(1)); };
  return {
    resize(width, height) {
      const HEIGHT = Math.round(Math.min(limit, Math.max(360, height * devicePixelRatio)));
      const w = Math.round(HEIGHT * width / height);
      renderer.setSize(w, HEIGHT, false);
      fx.resize(w, HEIGHT);
      mask.setSize(w, HEIGHT); material.uniforms.texel.value.set(1 / w, 1 / HEIGHT);
      filter?.resize(w, HEIGHT);
      Object.assign(renderer.domElement.style, { width: `${width}px`, height: `${height}px` });
    },
    // Rata-rata 2 detik. true = batas resolusi berubah. Level yang pernah terlalu berat tidak dicoba lagi.
    adapt(dt) {
      if (dt <= 0 || dt > .25) return false; // abaikan sendatan sesaat (pindah tab, kompilasi)
      time += dt; frames++;
      if (time < 2) return false;
      const ms = time / frames * 1000, before = limit;
      time = frames = 0;
      smooth = ms < 18 ? smooth + 1 : 0;
      if (ms > 24 && limit > 360) { limit -= 90; ceiling = limit; }
      else if (smooth >= 3 && limit < ceiling) { limit += 90; smooth = 0; }
      return limit !== before;
    },
    setIR(on) { material.uniforms.ir.value = on ? 1 : 0; },
    setEffects(on) { fx.setEnabled(on); },
    setCulling(c) { culling = c; },
    // Objek yang diberi garis tepi (dirender sebagai siluet di layer 1).
    setOutline(nodes) { mark(marked, false); marked = nodes; mark(marked, true); },
    setTorch(light, strength) { fx.setTorch(light, strength); },
    setLamp(lamp) { fx.setLamp(lamp, material.uniforms.ir.value > 0); },
    render(scene, camera) {
      material.uniforms.time.value = performance.now() / 1000;
      const out = fx.render(scene, camera, culling);
      material.uniforms.map.value = out.color;
      material.uniforms.bloom.value = out.bloom;
      material.uniforms.glow.value = out.bloom ? .6 : 0;
      material.uniforms.mask.value = mask.texture;
      material.uniforms.outline.value = marked.length ? 1 : 0;
      if (marked.length) { // setelah fx.render, supaya bayangan sudah diperbarui dengan layer normal
        const layers = camera.layers.mask;
        camera.layers.set(1); scene.overrideMaterial = white;
        renderer.setRenderTarget(mask); renderer.clear(); renderer.render(scene, camera);
        camera.layers.mask = layers; scene.overrideMaterial = null;
      }
      if (filter) filter.render(material);
      else fx.draw(material, null);
    },
  };
}
