// Filter layar: blur lembut, blur horizontal, lalu unsharp mask. Semua radius dalam piksel render (360p).
import * as THREE from 'three';

export const FILTER_DEFAULT = { blur: .5, hblur: .8, sharp: .8, radius: 2 };

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// Gaussian satu arah; jarak sampel melebar saat sigma besar supaya jumlah sampel tetap.
const GAUSS = `uniform sampler2D map; uniform vec2 dir; uniform float sigma; varying vec2 vUv;
  void main() {
    if (sigma < .05) { gl_FragColor = texture2D(map, vUv); return; }
    float spacing = max(1., sigma / 3.), total = 0.;
    vec3 sum = vec3(0.);
    for (int i = -8; i <= 8; i++) {
      float o = float(i) * spacing, w = exp(-.5 * o * o / (sigma * sigma));
      sum += texture2D(map, vUv + dir * o).rgb * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, 1.);
  }`;

// Unsharp mask: tambahkan selisih gambar dengan rata-rata tetangga pada jarak radius.
const UNSHARP = `uniform sampler2D map; uniform vec2 texel; uniform float amount, radius; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(map, vUv).rgb, low = vec3(0.);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .7854;
      low += texture2D(map, vUv + vec2(cos(a), sin(a)) * texel * radius).rgb;
    }
    gl_FragColor = vec4(clamp(c + (c - low * .125) * amount, 0., 1.), 1.);
  }`;

export function createFilter(draw) {
  const rt = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const a = rt(), b = rt(), texel = new THREE.Vector2(), values = { ...FILTER_DEFAULT };
  const pass = (fragmentShader, uniforms) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false });
  const gauss = pass(GAUSS, { map: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 0 } });
  const unsharp = pass(UNSHARP, { map: { value: null }, texel: { value: texel }, amount: { value: 0 }, radius: { value: 0 } });
  const blur = (from, to, x, y, sigma) => {
    const u = gauss.uniforms;
    u.map.value = from.texture; u.dir.value.set(x, y); u.sigma.value = sigma;
    draw(gauss, to);
  };
  return {
    set(next) { Object.assign(values, next); },
    resize(w, h) { a.setSize(w, h); b.setSize(w, h); texel.set(1 / w, 1 / h); },
    // Menggambar material ke layar lewat rantai filter.
    render(material) {
      const { blur: soft, hblur, sharp, radius } = values;
      if (!soft && !hblur && !sharp) return draw(material, null);
      draw(material, a);
      blur(a, b, texel.x, 0, soft + hblur);
      blur(b, a, 0, texel.y, soft);
      unsharp.uniforms.map.value = a.texture;
      unsharp.uniforms.amount.value = sharp;
      unsharp.uniforms.radius.value = radius;
      draw(unsharp, null);
    },
  };
}
