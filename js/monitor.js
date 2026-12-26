// Layar monitor di meja komputer: menampilkan CCTV langsung (render target) dan posisi duduk di kursi.
import * as THREE from 'three';

const CENTER = new THREE.Vector3(26.85, 5.85, 11.4), SEAT = new THREE.Vector3(31.2, 6.6, 11.4);
const FPS = 1 / 15;
const BURST = .53; // detik, sama dengan panjang assets/distortion.mp3

export function createMonitor(renderer, scene, house) {
  // CCTV dipasang langsung pada mesh layar asli (UV dihitung dari posisi dunia), jadi penuh tanpa sisa tepi.
  house.updateMatrixWorld(true);
  const surface = house.getObjectByName('screen_low002');
  const bounds = new THREE.Box3().setFromObject(surface), size = bounds.getSize(new THREE.Vector3());
  const W = size.z, H = size.y, parts = [];
  surface.traverse(o => { if (o.isMesh) parts.push([o, o.material]); });
  const target = new THREE.WebGLRenderTarget(640, 266);
  const view = new THREE.PerspectiveCamera(55, W / H, .5, 250);
  // Lampu inframerah CCTV: intensitas 0 di luar render CCTV supaya shader tidak dikompilasi ulang.
  const ir = new THREE.SpotLight(0xffffff, 0, 90, 1.1, .9, 1);
  scene.add(ir, ir.target);

  const label = Object.assign(document.createElement('canvas'), { width: 640, height: 266 });
  const labelTex = new THREE.CanvasTexture(label);
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, text: { value: labelTex }, time: { value: 0 }, glitch: { value: 0 },
      area: { value: new THREE.Vector4(bounds.max.z, bounds.min.y, W, H) } },
    vertexShader: 'uniform vec4 area; varying vec2 vUv; void main() { vec4 w = modelMatrix * vec4(position, 1.); vUv = vec2((area.x - w.z) / area.z, (w.y - area.y) / area.w); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform sampler2D map, text; uniform float time, glitch; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float lum(vec2 p) { return dot(texture2D(map, p).rgb, vec3(.299, .587, .114)); }
      void main() {
        // Ganti kamera: sobekan blok, baris bergetar, gelombang, gambar bergulir, warna terpisah, dan semut.
        vec2 p = vUv;
        float tick = floor(time * 24.);
        float band = floor(p.y * 9. + hash(vec2(tick, 3.)) * 9.);
        p.x += glitch * step(.55, hash(vec2(band, tick))) * (hash(vec2(tick, band)) - .5) * .3;
        p.x += glitch * ((hash(vec2(floor(p.y * 90.), tick)) - .5) * .07 + sin(p.y * 28. + time * 55.) * .025);
        p.y = fract(p.y + glitch * glitch * (.12 * sin(time * 23.) + .2 * step(.75, hash(vec2(tick, 7.)))));
        vec2 split = vec2(glitch * .022, 0.);
        vec3 s = vec3(lum(p + split), lum(p), lum(p - split)) * 1.8 + .006;
        s = mix(s, vec3(hash(floor(vUv * vec2(320., 133.)) + fract(time) * 91.) * .6), glitch * .55);
        s += glitch * .35 * smoothstep(.1, 0., abs(vUv.y - fract(time * 3.)));
        s *= 1. + glitch * (hash(vec2(tick, 11.)) - .5) * .9; // kedip kecerahan
        s += (hash(vUv + fract(time)) - .5) * .02;
        s *= .82 + .18 * step(.5, fract(vUv.y * 133.));
        vec2 d = vUv - .5;
        s *= 1. - dot(d, d) * .9;
        vec3 c = max(s, 0.) * vec3(.9, 1.05, .95);
        gl_FragColor = vec4(mix(c, vec3(.8), texture2D(text, vec2(p.x, vUv.y)).a), 1.);
      }`,
  });

  let wait = 0, age = BURST;
  return {
    seat: SEAT, center: CENTER,
    // FOV yang membuat lebar layar mengisi ±85% pandangan.
    fov: aspect => THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(H, W / aspect) / 2 / .85 / (SEAT.x - 27))),
    show(name) {
      const g = label.getContext('2d');
      g.clearRect(0, 0, 640, 266);
      g.fillStyle = '#fff'; g.font = '22px VCR';
      g.fillText(name, 18, 34); g.fillText('● REC', 540, 34);
      labelTex.needsUpdate = true;
      for (const [mesh] of parts) mesh.material = material;
      material.uniforms.glitch.value = 1; age = wait = 0;
    },
    hide() { for (const [mesh, original] of parts) mesh.material = original; },
    // Gambar ulang CCTV ±15 fps (hemat, sekaligus terasa seperti kamera sungguhan).
    update(dt, [, x, z, tx, tz]) {
      material.uniforms.time.value += dt;
      // Kekuatan mengikuti suara: desis stabil, hentakan di detik .44, lalu putus.
      age += dt;
      material.uniforms.glitch.value = age < .44 ? 1 - age * .6 : age < .48 ? 1 : Math.max(0, (BURST - age) / (BURST - .48));
      if ((wait -= dt) > 0) return;
      wait = FPS;
      view.position.set(x, 14, z); view.lookAt(tx, 3, tz);
      ir.position.copy(view.position); ir.target.position.set(tx, 3, tz);
      ir.intensity = 30; surface.visible = false; // layar tidak boleh membaca render target-nya sendiri
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, view);
      renderer.setRenderTarget(null);
      ir.intensity = 0; surface.visible = true;
    },
  };
}
