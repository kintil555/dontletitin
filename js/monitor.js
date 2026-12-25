// Layar monitor di meja komputer: menampilkan CCTV langsung (render target) dan posisi duduk di kursi.
import * as THREE from 'three';

const CENTER = new THREE.Vector3(26.85, 5.85, 11.4), SEAT = new THREE.Vector3(31.2, 6.6, 11.4);
const W = 3.9, H = 1.62, FPS = 1 / 15;

export function createMonitor(renderer, scene, house) {
  const target = new THREE.WebGLRenderTarget(640, 266);
  const view = new THREE.PerspectiveCamera(55, W / H, .5, 250);
  // Lampu inframerah CCTV: intensitas 0 di luar render CCTV supaya shader tidak dikompilasi ulang.
  const ir = new THREE.SpotLight(0xffffff, 0, 90, 1.1, .9, 1);
  scene.add(ir, ir.target);

  const label = Object.assign(document.createElement('canvas'), { width: 640, height: 266 });
  const labelTex = new THREE.CanvasTexture(label);
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, text: { value: labelTex }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      uniform sampler2D map, text; uniform float time; varying vec2 vUv;
      void main() {
        float m = dot(texture2D(map, vUv).rgb, vec3(.299, .587, .114)) * 1.8 + .006;
        m += (fract(sin(dot(vUv + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .02;
        m *= .82 + .18 * step(.5, fract(vUv.y * 133.));
        vec2 d = vUv - .5;
        m *= 1. - dot(d, d) * .9;
        vec3 c = max(m, 0.) * vec3(.9, 1.05, .95);
        gl_FragColor = vec4(mix(c, vec3(.8), texture2D(text, vUv).a), 1.);
      }`,
  });

  // Bidang mengikuti lengkung layar: tiap titik ditempelkan ke permukaan monitor dengan raycast.
  const geometry = new THREE.PlaneGeometry(W, H, 32, 6);
  geometry.rotateY(Math.PI / 2);
  geometry.translate(CENTER.x, CENTER.y, CENTER.z);
  house.updateMatrixWorld(true);
  const surface = house.getObjectByName('screen_low002') ?? house.getObjectByName('monitor_body001');
  const at = geometry.attributes.position, ray = new THREE.Raycaster(), origin = new THREE.Vector3(), back = new THREE.Vector3(-1, 0, 0);
  for (let i = 0; i < at.count; i++) {
    ray.set(origin.set(30, at.getY(i), at.getZ(i)), back);
    const hit = surface && ray.intersectObject(surface, true)[0];
    at.setX(i, hit ? hit.point.x + .04 : 27.1);
  }
  const screen = new THREE.Mesh(geometry, material);
  screen.visible = false;
  scene.add(screen);

  let wait = 0;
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
      screen.visible = true; wait = 0;
    },
    hide() { screen.visible = false; },
    // Gambar ulang CCTV ±15 fps (hemat, sekaligus terasa seperti kamera sungguhan).
    update(dt, [, x, z, tx, tz]) {
      material.uniforms.time.value += dt;
      if ((wait -= dt) > 0) return;
      wait = FPS;
      view.position.set(x, 14, z); view.lookAt(tx, 3, tz);
      ir.position.copy(view.position); ir.target.position.set(tx, 3, tz);
      ir.intensity = 30; screen.visible = false; // layar tidak boleh membaca render target-nya sendiri
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, view);
      renderer.setRenderTarget(null);
      ir.intensity = 0; screen.visible = true;
    },
  };
}
