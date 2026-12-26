// Pencahayaan screen-space: ambient occlusion, refleksi (SSR), hamburan cahaya lampu, dan bloom.
// Semua hanya butuh warna + depth, jadi tidak ada render adegan kedua.
import * as THREE from 'three';
import { ROOM } from './light.js';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// Posisi ruang pandang dari depth, dipakai pass AO dan pencahayaan.
const COMMON = `
  uniform sampler2D tDepth; uniform mat4 proj, invProj; uniform vec2 texel; varying vec2 vUv;
  float depthAt(vec2 uv) { return textureLod(tDepth, uv, 0.).r; }
  vec3 viewPos(vec2 uv) {
    vec4 p = invProj * vec4(uv * 2. - 1., depthAt(uv) * 2. - 1., 1.);
    return p.xyz / p.w;
  }
  // Ambil selisih ke tetangga yang paling dekat kedalamannya supaya tepi benda tidak rusak.
  vec3 viewNormal(vec2 uv, vec3 p) {
    vec3 l = p - viewPos(uv - vec2(texel.x, 0.)), r = viewPos(uv + vec2(texel.x, 0.)) - p;
    vec3 d = p - viewPos(uv - vec2(0., texel.y)), u = viewPos(uv + vec2(0., texel.y)) - p;
    return normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  }
  float noise4(vec2 f) { // pola 4x4, rata saat di-blur 4x4
    vec2 q = mod(floor(f), 4.);
    return (mod(q.x * 4. + q.y * 7., 16.) + .5) / 16.;
  }`;

const AO = `${COMMON}
  const float RADIUS = 2.4; // sekitar 45 cm dalam skala rumah
  void main() {
    if (depthAt(vUv) >= 1.) { gl_FragColor = vec4(1.); return; }
    vec3 p = viewPos(vUv), n = viewNormal(vUv, p);
    float screen = min(.15, RADIUS * proj[1][1] / (-p.z) * .5), turn = noise4(gl_FragCoord.xy) * 6.2831, occ = 0.;
    vec2 aspect = vec2(texel.x / texel.y, 1.);
    for (int i = 0; i < 12; i++) {
      float k = (float(i) + .5) / 12., a = turn + float(i) * 2.39996;
      vec3 v = viewPos(vUv + vec2(cos(a), sin(a)) * aspect * screen * sqrt(k)) - p;
      float d2 = dot(v, v);
      occ += max(0., dot(n, v) * inversesqrt(d2 + 1e-4) - .08) * max(0., 1. - d2 / (RADIUS * RADIUS));
    }
    gl_FragColor = vec4(vec3(clamp(1. - occ / 12. * 2.6, 0., 1.)), 1.);
  }`;

const LIGHT = `${COMMON}
  uniform sampler2D tColor, tAO; uniform mat4 camWorld; uniform vec3 lampPos, roomMin, roomMax; uniform float scatter;
  uniform vec3 torchPos, torchDir, torchColor;
  // Berkas senter volumetrik: cicil sepanjang sinar pandang sampai permukaan pertama.
  float beamVolume(vec3 dir, float far) {
    float len = min(far, 32.) / 20., t = len * noise4(gl_FragCoord.xy), sum = 0.;
    for (int i = 0; i < 20; i++, t += len) {
      vec3 v = dir * t - torchPos;
      float d = length(v);
      sum += smoothstep(.9, .97, dot(v / d, torchDir)) * smoothstep(.5, 4., d) / (1. + d * d * .012) * len;
    }
    return sum;
  }
  float blurredAO(float z) {
    float sum = 0., weight = 0.;
    for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) {
      vec2 uv = vUv + (vec2(x, y) + .5) * texel;
      float w = 1. / (.05 + abs(viewPos(uv).z - z));
      sum += texture2D(tAO, uv).r * w; weight += w;
    }
    return sum / weight;
  }
  vec3 project(vec3 p) {
    vec4 c = proj * vec4(p, 1.);
    return vec3(c.xy / c.w * .5 + .5, c.w);
  }
  // SSR: telusuri sinar pantul di depth buffer, lalu persempit dengan pencarian biner.
  vec4 reflection(vec3 p, vec3 r) {
    float t = .25 * (.6 + noise4(gl_FragCoord.xy)), prev = 0.;
    for (int i = 0; i < 28; i++) {
      vec3 q = p + r * t, s = project(q);
      if (s.z <= 0. || any(greaterThan(abs(s.xy - .5), vec2(.5)))) break;
      float behind = viewPos(s.xy).z - q.z; // positif: sinar berada di belakang permukaan
      if (behind > 0. && behind < .6 + (t - prev)) {
        float lo = prev, hi = t;
        for (int j = 0; j < 5; j++) {
          float mid = (lo + hi) * .5; q = p + r * mid;
          if (viewPos(project(q).xy).z > q.z) hi = mid; else lo = mid;
        }
        vec2 uv = project(p + r * hi).xy, edge = smoothstep(vec2(0.), vec2(.12), uv) * smoothstep(vec2(0.), vec2(.12), 1. - uv);
        vec2 b = texel * (1. + hi * .12); // makin jauh makin kabur, seperti permukaan agak kasar
        vec3 c = texture2D(tColor, uv).rgb * .4 + (texture2D(tColor, uv + b).rgb + texture2D(tColor, uv - b).rgb
          + texture2D(tColor, uv + vec2(b.x, -b.y)).rgb + texture2D(tColor, uv + vec2(-b.x, b.y)).rgb) * .15;
        return vec4(c, edge.x * edge.y * (1. - float(i) / 28.));
      }
      prev = t; t = t * 1.16 + .25;
    }
    return vec4(0.);
  }
  // Integral analitik cahaya titik di sepanjang sinar pandang, dibatasi ke kotak ruang komputer.
  float volume(vec3 origin, vec3 dir, float far) {
    vec3 a = (roomMin - origin) / dir, b = (roomMax - origin) / dir, lo = min(a, b), hi = max(a, b);
    float t0 = max(0., max(lo.x, max(lo.y, lo.z))), t1 = min(far, min(hi.x, min(hi.y, hi.z)));
    if (t1 <= t0) return 0.;
    float tc = dot(lampPos - origin, dir);
    float h = max(1.2, length(origin + dir * tc - lampPos));
    return (atan((t1 - tc) / h) - atan((t0 - tc) / h)) / h;
  }
  void main() {
    vec3 color = texture2D(tColor, vUv).rgb, p = viewPos(vUv);
    mat3 toWorld = mat3(camWorld);
    if (depthAt(vUv) < 1.) {
      color *= mix(1., blurredAO(p.z), .9);
      vec3 n = viewNormal(vUv, p);
      float flatness = smoothstep(.9, .98, (toWorld * n).y); // hanya lantai dan permukaan datar
      if (flatness > 0.) {
        vec3 v = normalize(p);
        float fresnel = .05 + .95 * pow(1. - max(0., dot(n, -v)), 4.);
        vec4 hit = reflection(p + n * .05, reflect(v, n));
        color = mix(color, hit.rgb, hit.a * flatness * min(.55, fresnel));
      }
    }
    vec3 origin = camWorld[3].xyz, ray = toWorld * p;
    float far = length(ray);
    color += vec3(1., .72, .42) * scatter * volume(origin, ray / far, far);
    color += torchColor * beamVolume(normalize(p), length(p));
    gl_FragColor = vec4(color, 1.);
  }`;

// Perkecil ke 1/4 dengan merata-rata seluruh blok piksel (tanpa ini bloom bergaris) dan batasi silau.
const BRIGHT = `uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
  vec3 tap(float x, float y) {
    vec3 c = texture2D(map, vUv + texel * vec2(x, y)).rgb;
    c = vec3(c.r < 64. ? c.r : 0., c.g < 64. ? c.g : 0., c.b < 64. ? c.b : 0.); // buang NaN/tak hingga
    return max(min(c, 2.5) - .6, 0.);
  }
  void main() { gl_FragColor = vec4((tap(-1., -1.) + tap(1., -1.) + tap(-1., 1.) + tap(1., 1.)) * .25, 1.); }`;

const BLUR = `uniform sampler2D map; uniform vec2 dir; varying vec2 vUv;
  vec3 tap(float o) { return texture2D(map, vUv + dir * o).rgb; }
  void main() {
    gl_FragColor = vec4(tap(0.) * .227 + (tap(1.385) + tap(-1.385)) * .316 + (tap(3.231) + tap(-3.231)) * .0705, 1.);
  }`;

export function createFx(renderer) {
  const rt = (options = {}) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...options });
  const scene = rt({ depthBuffer: true, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const ao = rt(), lit = rt(), bloomA = rt(), bloomB = rt();
  const shared = {
    tDepth: { value: scene.depthTexture }, proj: { value: new THREE.Matrix4() }, invProj: { value: new THREE.Matrix4() },
    texel: { value: new THREE.Vector2() },
  };
  const pass = (fragmentShader, uniforms) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false });
  const aoPass = pass(AO, shared);
  const lightPass = pass(LIGHT, {
    ...shared, tColor: { value: scene.texture }, tAO: { value: ao.texture }, camWorld: { value: new THREE.Matrix4() },
    lampPos: { value: new THREE.Vector3() }, scatter: { value: 0 },
    torchPos: { value: new THREE.Vector3() }, torchDir: { value: new THREE.Vector3(0, 0, -1) }, torchColor: { value: new THREE.Color(0) },
    roomMin: { value: new THREE.Vector3(ROOM.x0, 0, ROOM.z0) }, roomMax: { value: new THREE.Vector3(ROOM.x1, 16, ROOM.z1) },
  });
  const blurPass = pass(BLUR, { map: { value: null }, dir: { value: new THREE.Vector2() } });
  const brightPass = pass(BRIGHT, { map: { value: lit.texture }, texel: shared.texel });
  const quadScene = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quadScene.add(quad);
  const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(quadScene, flat); };
  const blur = (from, to, x, y) => {
    const u = blurPass.uniforms;
    u.map.value = from.texture; u.dir.value.set(x, y);
    draw(blurPass, to);
  };
  let enabled = true, spread = 1;
  return {
    draw,
    setEnabled(on) { enabled = on; },
    // lamp: PointLight ruangan; kekuatan hamburan mengikuti intensitasnya (ikut berkedip/mati).
    setLamp(lamp, ir) {
      lightPass.uniforms.lampPos.value.copy(lamp.position);
      lightPass.uniforms.scatter.value = ir ? 0 : lamp.intensity * .0007;
    },
    // light: senter (anak kamera, jadi posisinya sudah dalam ruang pandang).
    setTorch(light, strength) {
      const u = lightPass.uniforms;
      u.torchPos.value.copy(light.position);
      u.torchDir.value.copy(light.target.position).sub(light.position).normalize();
      u.torchColor.value.copy(light.color).multiplyScalar(light.intensity ? strength : 0);
    },
    resize(w, h) {
      scene.setSize(w, h); ao.setSize(w, h); lit.setSize(w, h);
      bloomA.setSize(Math.ceil(w / 4), Math.ceil(h / 4)); bloomB.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
      shared.texel.value.set(1 / w, 1 / h);
      spread = h / 360;
    },
    // Mengembalikan tekstur warna akhir dan tekstur bloom.
    render(world, camera, culling) {
      renderer.setRenderTarget(scene);
      culling?.apply(camera);
      renderer.render(world, camera);
      culling?.query(camera); // saat depth adegan masih terikat
      if (!enabled) return { color: scene.texture, bloom: null };
      shared.proj.value.copy(camera.projectionMatrix);
      shared.invProj.value.copy(camera.projectionMatrixInverse);
      lightPass.uniforms.camWorld.value.copy(camera.matrixWorld);
      draw(aoPass, ao);
      draw(lightPass, lit);
      const x = spread / bloomA.width, y = spread / bloomA.height;
      draw(brightPass, bloomA);
      blur(bloomA, bloomB, x, 0);
      blur(bloomB, bloomA, 0, y);
      blur(bloomA, bloomB, x * 2.5, 0); // lintasan kedua lebih lebar: pendar lebih lembut
      blur(bloomB, bloomA, 0, y * 2.5);
      return { color: lit.texture, bloom: bloomA.texture };
    },
  };
}
