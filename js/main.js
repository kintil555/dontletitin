import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { free, sight, doors, inDoor } from './world.js';
import { createEnemy } from './enemy.js';
import { settings, save, LEVELS, initAmbience, initMenu, isTouch } from './extra.js';
import { createTouch } from './touch.js';
import { createRetro } from './retro.js';
import { confineLamp } from './light.js';
import { createVents, VENTS } from './vent.js';
import { createDoors } from './door.js';
import { createItems } from './items.js';
import { createFurniture } from './furniture.js';
import { createAudio } from './audio.js';
import { createHandheld } from './handheld.js';
import { createCookie } from './cookie.js';
import { createGlass } from './glass.js';
import { createMonitor } from './monitor.js';
import { createTV } from './tv.js';
import { createFocus } from './focus.js';
import { createCulling } from './cull.js';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// Raycast lewat BVH: tanpa ini tiap bidikan memeriksa ratusan ribu segitiga (sumber patah-patah).
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const $ = id => document.getElementById(id);
// Minta GPU performa tinggi; antialias layar tidak perlu karena adegan digambar ke render target.
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const retro = createRetro(renderer, isTouch);
const handheld = createHandheld();
confineLamp();
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const FOV = 50; // pandangan pemain; makin kecil makin terasa zoom
const camera = new THREE.PerspectiveCamera(FOV, 1, .2, 250);
camera.rotation.order = 'YXZ';
scene.add(camera);
// Lampu jumpscare: intensitas 0 supaya shader tidak dikompilasi ulang saat menyala.
const scareLight = new THREE.PointLight(0xffffff, 0, 14, 1);
scareLight.position.set(0, -1.2, -.6);
camera.add(scareLight);
const resize = () => { retro.resize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// Rumah gelap: hanya lampu ruang komputer yang menyala.
const ambient = new THREE.HemisphereLight(0x3a4668, 0x0a0806, .18);
scene.add(ambient);
const lamp = new THREE.PointLight(0xffc880, 80, 48, 1.2);
lamp.position.set(43.8, 12, 11.5);
lamp.castShadow = true; lamp.shadow.mapSize.setScalar(isTouch ? 512 : 1024); lamp.shadow.radius = 4; lamp.shadow.bias = -.0005; lamp.shadow.normalBias = .2;
lamp.shadow.autoUpdate = false; lamp.shadow.needsUpdate = true; // bayangan dihitung hanya saat pintu bergerak
scene.add(lamp);
// Cahaya redup di sekitar pemain supaya tetap bisa berjalan dalam gelap.
const glow = new THREE.PointLight(0x7f8fb5, 5, 16, 1);
camera.add(glow);
const uv = new THREE.SpotLight(0x7a2bff, 0, 40, .5, .4, 1);
uv.position.set(.5, -.5, 0); uv.target.position.set(0, 0, -10);
camera.add(uv, uv.target);
// Senter biasa (putih); sinar UV baru ada setelah rangka UV dirakit.
const beam = new THREE.SpotLight(0xfff0d8, 0, 80, .42, .35, 1); // pelemahan mendekati cahaya asli
beam.map = uv.map = createCookie(); // pola sorot senter; tepinya dibentuk tekstur, jadi penumbra kecil
beam.position.set(.5, -.5, 0); beam.target.position.set(0, 0, -10);
camera.add(beam, beam.target);
// Senter berbayangan hanya di komputer (HP terlalu berat).
if (!isTouch) {
  beam.castShadow = true; beam.shadow.mapSize.set(1024, 1024); beam.shadow.bias = -.0004; beam.shadow.normalBias = .05;
  beam.shadow.camera.near = .6; beam.shadow.autoUpdate = false; beam.shadow.needsUpdate = true;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = n => loader.loadAsync(`assets/${n}.glb`);
const [{ scene: house }, { scene: bonnie, animations }, { scene: torch }, { scene: fusebox }, { scene: uvframe }] =
  await Promise.all(['rumah', 'bonnie', 'flashlight', 'fusebox', 'uvframe'].map(load));
scene.add(house);
house.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
// Karpet tipis tidak perlu membuat bayangan (mencegah bintik pada lantai).
house.traverse(o => { if (o.material?.name === 'galicho') o.castShadow = false; });
// Logam licin tanpa environment map memantulkan lampu menjadi putih menyala (keran, gantungan tisu); kasarkan.
house.traverse(o => { const m = o.material; if (m?.metalness > .3) m.roughness = Math.max(m.roughness, .55); });
// Material transmisi membuat three.js merender adegan dua kali: ganti dengan transparansi biasa.
house.traverse(o => {
  const m = o.material;
  if (m?.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, .3); m.depthWrite = false; }
  // Dinding satu lapis tetap menahan cahaya dari sisi mana pun.
  if (m) m.shadowSide = THREE.DoubleSide;
});
// Tekstur karpet besar hanya seperempat permadani (pusatnya di pojok kiri bawah): cerminkan menjadi empat.
const rug = house.getObjectByName('Plane014');
if (rug) {
  const at = rug.geometry.attributes.position, uvs = new Float32Array(at.count * 2);
  rug.geometry.computeBoundingBox();
  const { min, max } = rug.geometry.boundingBox;
  const across = (value, lo, hi) => (2 * value - lo - hi) / (hi - lo); // -1 .. 1 dari tepi ke tepi
  for (let i = 0; i < at.count; i++) {
    uvs[i * 2] = across(at.getZ(i), min.z, max.z);
    uvs[i * 2 + 1] = 1 + across(at.getX(i), min.x, max.x); // sisi panjang mengikuti tinggi gambar
  }
  rug.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const map = rug.material.map.clone();
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  map.offset.set(0, 0); map.repeat.set(1, 1); map.rotation = 0; map.channel = 0;
  rug.material = new THREE.MeshStandardMaterial({ name: 'galicho', map, roughness: 1, side: THREE.DoubleSide });
}
// Data normal kosong (Karpet_Kecil) membuat permukaan jadi kotak hitam: hitung ulang.
house.traverse(o => {
  const g = o.geometry;
  if (!o.isMesh || g.attributes.normal?.count === g.attributes.position.count) return;
  g.deleteAttribute('normal');
  g.computeVertexNormals();
});
// Skala otomatis: sisi terpanjang model = size
function fit(model, size) {
  const box = new THREE.Box3().setFromObject(model), dim = box.getSize(new THREE.Vector3());
  const k = size / Math.max(dim.x, dim.y, dim.z), wrap = new THREE.Group();
  model.scale.multiplyScalar(k);
  model.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(k));
  wrap.add(model); return wrap;
}
const hand = fit(torch, .7); hand.position.set(.55, -.45, -1); hand.rotation.y = Math.PI / 2; camera.add(hand);
const FUSE = { x: 2, z: -53 };
const fuse = fit(fusebox, 4); fuse.position.set(FUSE.x, 7, -53.7); fuse.rotation.y = Math.PI / 2; scene.add(fuse);

// Rangka UV di atas meja komputer. Sedikit berpendar supaya terlihat dalam gelap.
uvframe.traverse(o => { if (o.material) { o.material.emissive.set(0x3a1080); o.material.emissiveIntensity = .5; } });
const frame = fit(uvframe, .9); frame.position.set(28.7, 3.85, 14.3); scene.add(frame);

// Botol air untuk adegan minum
const bottle = new THREE.Group();
const water = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .55, 12), new THREE.MeshStandardMaterial({ color: 0x8fd3ff, transparent: true, opacity: .7, roughness: .2 }));
const cap = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .1, 12), new THREE.MeshStandardMaterial({ color: 0x2255cc }));
cap.position.y = .33; bottle.add(water, cap); bottle.visible = false; camera.add(bottle);
// Dibuat saat memuat supaya semua suara sudah ter-decode; dibunyikan setelah klik pertama.
const audio = createAudio(settings.volume);
let ambience;
function initAudio() {
  audio.ac.resume();
  ambience ??= initAmbience(audio.ac, audio.master);
}
const sfx = (name, at, opts) => audio.play(name, at, opts);

let shake = 0, quake = 0, quakeT = 0, scare = null, aimT = 0, voice = null, buzz = null;
const HOLD = 22, RECOVER = 10; // detik: kuat menahan napas di persembunyian, pulih penuh di luar
let air = 1, breathT = 0;
const TV_AT = { x: 34, z: -36 }, TV_NOISE = 5, TV_GAP = [45, 90]; // detik; jeda minimum mencegah desis beruntun
const TV_HINT = ['SHUT THE DOORS', 'BUILD A UV LIGHT', 'DISTRACT IT'];
let tvWait = 0, tvNoise = 0, tvFrame = 0, hiss = null;
const enemy = createEnemy(scene, bonnie, animations, {
  sfx,
  // Hentakan langkah: makin dekat makin terasa di kamera.
  stomp(at, power) {
    const near = 1 - Math.hypot(at.x - pos.x, at.z - pos.z) / 35;
    if (near <= 0) return;
    const hit = power * near * near;
    if (hit > quake * Math.exp(-9 * quakeT)) { quake = hit; quakeT = 0; }
  },
  bashDoor(door, burst) {
    const i = doors.indexOf(door), d = doorDist(door);
    doorSys.hit(i);
    if (burst) doorSys.slam(i);
    shake = Math.max(shake, (burst ? .7 : .4) * Math.max(0, 1 - d / 40)); // getaran terasa kalau dekat
  },
});
enemy.show(false);
const vents = createVents(house);
const furniture = createFurniture(house);
const doorSys = createDoors(house, {
  onMove(d, before, shaking) {
    lamp.shadow.needsUpdate = true;
    if (before === 0 && !shaking) sfx('door_latch', doorAt(d), { gain: .5, through: true }); // klik kait saat mulai dibuka
  },
  onSlide(d, speed) { audio.creak(doors.indexOf(d), doorAt(d), speed); },
  onShut(d, speed) {
    // Makin kencang ditutup, makin keras dentumnya.
    sfx('door_shut', doorAt(d), { gain: Math.min(1.6, .35 + speed * .3), rate: .95 + Math.random() * .1, range: speed > 2.5 ? 120 : 70, through: true });
    if (speed > 2.5 && state === 'night') enemy.hear(doorAt(d), 40); // bantingan terdengar animatronik
  },
});
const doorAt = d => ({ x: (d.box[0] + d.box[1]) / 2, z: (d.box[2] + d.box[3]) / 2 });
const doorDist = d => Math.hypot(pos.x - doorAt(d).x, pos.z - doorAt(d).z);
// Tekstur tetap tajam saat dilihat miring.
for (const model of [house, bonnie, torch, fusebox]) model.traverse(o => {
  for (const m of [o.material ?? []].flat()) for (const v of Object.values(m)) if (v?.isTexture) v.anisotropy = 8;
});
bonnie.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
const items = createItems(house, scene, {
  onImpact(p, first) {
    lamp.shadow.needsUpdate = true;
    sfx('door_close', p.clone(), { gain: first ? 1.2 : .6, rate: 1.6 });
    if (first && state === 'night') enemy.lure(p.clone());
  },
});
const monitor = createMonitor(renderer, scene, house);
const tv = createTV(house, scene);

const focus = createFocus({ house, camera, retro });
const node = name => house.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const computerParts = ['Gaming Chair', 'Gaming Desk With Monitor Shelf', '34-Inch Curved Ultrawide Monitor BLACK'].map(node).filter(Boolean);
// urutan sama dengan HIDES
const hideNodes = [
  [node('Ultima Upholstered King Bed')],
  [node('Wardrobe Closet'), ...furniture.pivots('lemari')],
  [...['045', '034', '012'].map(n => node(`Refrigerator.${n}`)), ...furniture.pivots('kulkas')],
];
const leaves = doors.map(d => node(d.node)?.children.find(c => /^Door\d*$/.test(c.name)));
const keys = new Set();
const pos = new THREE.Vector3(14, 8.5, 9);
let yaw = 0, pitch = 0, state = 'menu', cam = -1, flashes = 2, flashT = 0, flashHit = false, charge = 0, power = true, clock = 120, subT = 0;
let leadYaw = 0, leadPitch = 0, prevYaw = 0, prevPitch = 0; // senter mendahului arah tolehan
let uvReady = false, lit = false, sit = 0; // sit: 0 berdiri .. 1 duduk menatap monitor
let paused = false, moving = false, hiding = null, eyeY = 0, roll = 0;
let crouched = false, vent = null, height = 8.5, noise = 0;
const vel = new THREE.Vector2(); // kecepatan pemain (x, z), punya momentum
let heightVel = 0;
let walk = 0, bobPhase = 0, bobAmp = 0, tilt = 0, strafe = 0, lastYaw = 0;
const lastPos = pos.clone(), handRest = hand.position.clone();
// Tempat sembunyi. [x, z] = titik terdekat untuk tombol E; front = berdiri di depan; inside = posisi di dalam;
// h = tinggi kamera di dalam; look = arah pandang keluar; peek = posisi mengintip setelah pintu tertutup.
const HIDES = [
  { name: 'kolong kasur', x: 11, z: 17, front: [11, 13], inside: [11, 17], h: 2.2, look: -Math.PI / 2 },
  { name: 'lemari', x: 17, z: 14, front: [14.5, 14.6], inside: [20.3, 14.6], peek: [17.7, 14.6], h: 7, look: Math.PI / 2 },
  { name: 'kulkas', x: -20.6, z: 18, front: [-20.4, 15], inside: [-20.6, 21.5], peek: [-20.6, 19.9], h: 4.8, look: 0 },
];
const CAMS = [ // [nama, x, z, lihatX, lihatZ]
  ['Ruang Keluarga', -18, -36, 30, -12], ['Lorong', -18, -47, 80, -47], ['Kamar', 1, 2, 15, 18],
  ['Dapur', -3, 2, -18, 20], ['Ruang Komputer', 60, 20, 30, 4], ['Ruang Depan', 61, -4, 30, -36],
];
const say = (t, sec = 4) => { $('sub').textContent = t; subT = sec; };
const near = (x, z, r = 7) => Math.hypot(pos.x - x, pos.z - z) < r;
const wait = ms => new Promise(r => setTimeout(r, ms));

function story(pages) {
  return new Promise(done => {
    let i = 0;
    const el = $('story'), show = () => el.textContent = pages[i] + '\n\n▼';
    el.hidden = false; show();
    el.onclick = () => { if (++i < pages.length) return show(); el.hidden = true; el.onclick = null; done(); };
  });
}

const lock = () => { if (!isTouch) renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); };
const playing = () => (state === 'thirsty' || state === 'night') && $('story').hidden;
function setPause(on) {
  if (on && !playing()) return;
  paused = on; keys.clear(); doorSys.release(); $('pause').hidden = !on;
  if (on) { document.exitPointerLock?.(); audio.ac.suspend(); } else { audio.ac.resume(); lock(); }
}
const look = (dx, dy) => {
  if (cam >= 0 || paused) return;
  if (doorSys.holding) { dx *= .15; dy *= .15; } // pandangan jadi berat saat memegang pintu
  yaw -= dx * .002 * settings.sens;
  pitch = THREE.MathUtils.clamp(pitch - dy * .002 * settings.sens, -1.4, 1.4);
};

function startNight() {
  state = 'night'; enemy.setLevel(LEVELS[settings.diff]); enemy.reset(); enemy.show(true);
  tv.visible = true; tv.draw(TV_HINT);
  tvWait = THREE.MathUtils.randFloat(30, 50); stopHiss();
  settings.night = true; save();
  say('Rakit senter UV di meja komputer, lalu periksa CCTV. Tutup semua pintu!', 8);
  lock();
}

const culling = createCulling(renderer, scene, house, [...leaves, ...vents.covers.flat(), ...furniture.pivots('lemari'), ...furniture.pivots('kulkas'), ...furniture.solids]);
// Pass bayangan dijalankan terpisah (kamera buta) supaya occlusion culling tidak menghapus pembuat bayangan.
const blind = new THREE.PerspectiveCamera(1, 1, .1, .2), tiny = new THREE.WebGLRenderTarget(1, 1);
blind.position.y = -500;
function updateShadows() {
  if (!lamp.shadow.needsUpdate && !enemy.eyeShadow.needsUpdate) return;
  renderer.setRenderTarget(tiny);
  renderer.render(scene, blind);
}
retro.setCulling(culling);
const glass = createGlass(scene, house);

// Semua pekerjaan berat (BVH, upload tekstur/geometri, kompilasi shader) selesai di layar judul.
async function warmUp() {
  $('start').textContent = 'Menyiapkan…';
  await document.fonts.load('22px VCR').catch(() => {});
  await audio.ready;
  const textures = new Set(), meshes = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    meshes.push(o);
    for (const m of [].concat(o.material)) for (const v of Object.values(m)) if (v?.isTexture && v.image) textures.add(v);
  });
  let slice = performance.now();
  const breathe = async () => { // beri browser kesempatan menggambar tombol
    if (performance.now() - slice < 40) return;
    await new Promise(r => setTimeout(r));
    slice = performance.now();
  };
  for (const { geometry, isSkinnedMesh } of meshes) {
    if (!isSkinnedMesh && !geometry.boundsTree) geometry.computeBoundsTree({ indirect: true });
    await breathe();
  }
  for (const t of textures) { renderer.initTexture(t); await breathe(); }

  // Gambar sekali dengan semuanya terlihat, termasuk yang baru muncul di tengah permainan.
  const hidden = [], culled = [];
  scene.traverse(o => {
    if (!o.visible) { hidden.push(o); o.visible = true; }
    if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  enemy.show(true);
  tv.visible = true; tv.draw(['DON\'T LET IT IN']);
  monitor.show('CAM 1');
  retro.setCulling(null);
  await renderer.compileAsync(scene, camera);
  retro.setOutline([enemy.root, house]); // shader garis tepi (mesh biasa dan skinned)
  lamp.shadow.needsUpdate = enemy.eyeShadow.needsUpdate = true;
  retro.render(scene, camera);
  monitor.update(0, CAMS[0]);
  retro.setIR(false);
  retro.render(scene, camera);
  retro.setOutline([]);
  monitor.hide(); tv.visible = false; enemy.show(false);
  for (const o of hidden) o.visible = false;
  for (const o of culled) o.frustumCulled = true;
  glass.capture(renderer);
  retro.setCulling(culling);
  lamp.shadow.needsUpdate = true;
}
await warmUp();

$('start').disabled = false; $('start').textContent = 'Mulai';
$('resume2').hidden = !settings.night;
initMenu({ onVolume: v => { audio.master.gain.value = v; }, onResume: () => { goFullscreen(); setPause(false); } });
$('start').onclick = async () => {
  goFullscreen();
  $('menu').hidden = true;
  initAudio();
  await story([
    'Ayah dan Ibu merantau ke kota.\nMalam ini kakak lembur. Kamu sendirian di rumah.',
    '02.00.\nKamu terbangun. Tenggorokanmu kering sekali…',
  ]);
  state = 'cutscene';
  lock();
  await wakeUp();
  state = 'thirsty';
};
$('resume2').onclick = () => { goFullscreen(); $('menu').hidden = true; initAudio(); startNight(); };
renderer.domElement.onclick = lock;
addEventListener('mousemove', e => {
  if (!document.pointerLockElement) return;
  doorSys.drag(e.movementX, -e.movementY, yaw);
  look(e.movementX, e.movementY);
});
// Klik kiri tahan = pegang pintu yang dibidik, lepas = lepaskan (momentum tetap jalan).
addEventListener('mousedown', e => {
  if (e.button || !document.pointerLockElement || paused || !playing() || cam >= 0 || hiding || vent) return;
  if (items.held) return throwItem();
  const i = doorSys.aim(camera);
  if (i >= 0) return doorSys.grab(i);
  pickItem();
});
addEventListener('mouseup', e => { if (!e.button) doorSys.release(); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !paused) setPause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });

// Animasi berbasis waktu yang ikut berhenti saat jeda
const tweens = [];
const tween = (sec, fn) => new Promise(done => tweens.push({ t: 0, sec, fn, done }));
async function wakeUp() {
  pitch = 1.1;
  await tween(2.5, k => { eyeY = -5 * (1 - k); roll = .5 * (1 - k); pitch = 1.1 * (1 - k); });
}

async function drink() {
  state = 'cutscene';
  say('Kamu meraih sebotol air…');
  hand.visible = false; bottle.visible = true;
  await tween(1, k => { bottle.position.set(.4 - .4 * k, -.8 + .55 * k, -1.1); bottle.rotation.x = 0; });
  await tween(1.8, k => { bottle.position.z = -1.1 + .4 * k; bottle.rotation.x = 1.3 * k; pitch = .45 * k; });
  bottle.visible = false; hand.visible = true;
  say('Pandanganmu kabur…');
  renderer.domElement.style.cssText += ';filter:blur(4px);transition:filter 3s';
  await wait(1500);
  say('Kok… pusing… ngantuk sekali…');
  renderer.domElement.style.filter = 'blur(12px)';
  $('fade').style.opacity = 1;
  await wait(4000);
  renderer.domElement.style.filter = ''; renderer.domElement.style.transition = '';
  pos.set(33, 8.5, -22); yaw = 0; pitch = -.1;
  tv.visible = true; tv.draw(['!! EMERGENCY ALERT !!', 'A PSYCHOTIC ANIMATRONIC', 'HAS ESCAPED FROM', 'MILITARY CONTAINMENT']);
  $('fade').style.opacity = 0;
  // Tanpa dialog teks: pemain menonton siaran TV, petunjuknya muncul di layar TV.
  await tween(5, () => {});
  tv.draw(['SHUT THE DOORS', 'USE UV LIGHT', 'DISTRACT IT']);
  await tween(5, () => {});
  startNight();
}

function pickItem() {
  const item = items.aim(camera);
  if (!item || items.held) return false;
  items.pick(item, camera);
  lamp.shadow.needsUpdate = true;
  say(`Kamu mengambil ${item.label}.${isTouch ? '' : ' [G] / klik lempar.'}`, 3);
  return true;
}
function throwItem() {
  if (!playing() || cam >= 0 || hiding || vent) return;
  if (!items.held) return pickItem() || say('Bidik barang lalu ambil dulu.', 2);
  items.throwHeld(camera, pos);
}

function stopHiss() {
  hiss?.stop(); hiss = null; tvNoise = 0;
}
// Sesekali TV mendesis keras: animatronik terpancing memeriksanya.
function updateTV(dt) {
  if (tvNoise > 0) {
    if ((tvNoise -= dt) <= 0) { stopHiss(); tv.draw(TV_HINT); }
    else if ((tvFrame -= dt) <= 0) { tvFrame = 1 / 15; tv.static(); }
    return;
  }
  if ((tvWait -= dt) > 0) return;
  tvWait = THREE.MathUtils.randFloat(...TV_GAP); tvNoise = TV_NOISE; tvFrame = 0;
  hiss = sfx('static', TV_AT, { through: true, range: 110 });
  enemy.distract(TV_AT);
  say('TV berdesis keras…', 3);
}
// Terlalu lama sembunyi membuat sesak: napas makin berat, lalu tersedak keluar dan terdengar.
function updateBreath(dt) {
  const before = air;
  air = THREE.MathUtils.clamp(air + dt / (hiding ? -HOLD : RECOVER), 0, 1);
  $('choke').style.opacity = THREE.MathUtils.clamp((.65 - air) / .55, 0, 1);
  if (!hiding || moving) return;
  if (before >= .45 && air < .45) say('Sesak… napasmu hampir habis.', 3);
  if (air < .65 && (breathT -= dt) <= 0) {
    breathT = .8 + air * 2.5; // makin sesak, makin cepat
    sfx('breath', null, { gain: 1.3 - air });
  }
  if (air > 0) return;
  hide();
  sfx('gasp', null, { gain: 1.4 });
  enemy.hear(pos, 30, true);
  say('Kamu tersedak dan megap-megap keluar!', 4);
}

function setHiding(value) {
  hiding = value;
  if (!value) $('blanket').setAttribute('hidden', '');
}

// Geser kamera ke titik, tinggi, dan arah tertentu. dip = merunduk sesaat di tengah jalan.
function glide(sec, [x, z], h, look, dip = 0) {
  const x0 = pos.x, z0 = pos.z, h0 = hiding.height, yaw0 = yaw, pitch0 = pitch;
  const turn = Math.atan2(Math.sin(look - yaw0), Math.cos(look - yaw0));
  return tween(sec, k => {
    const e = k * k * (3 - 2 * k);
    pos.set(x0 + (x - x0) * e, 8.5, z0 + (z - z0) * e);
    hiding.height = h0 + (h - h0) * e - Math.sin(Math.PI * k) * dip;
    yaw = yaw0 + turn * e; pitch = pitch0 * (1 - e);
  });
}

const swing = (name, from, to, sec) => {
  sfx(to > from ? 'door_open' : 'door_close', pos, { gain: .6, through: true });
  return tween(sec, k => {
    furniture.setOpen(name, from + (to - from) * k * k * (3 - 2 * k));
    lamp.shadow.needsUpdate = true;
  });
};

async function enterHide(spot) {
  const doored = furniture.pivots(spot.name).length > 0;
  const face = Math.atan2(spot.front[0] - spot.inside[0], spot.front[1] - spot.inside[1]); // menghadap perabot
  const toSpot = Math.atan2(pos.x - spot.inside[0], pos.z - spot.inside[1]);
  moving = true;
  await glide(.45, spot.front, doored ? 8 : 4, doored ? face : toSpot);
  if (doored) await swing(spot.name, 0, 1, .55);
  furniture.setInside(spot.name, true);
  await glide(.8, spot.inside, spot.h, doored ? face : spot.look, doored ? 1.2 : 0);
  if (doored) {
    await glide(.35, spot.inside, spot.h, spot.look); // berbalik menghadap keluar
    await swing(spot.name, 1, 0, .5);
    pos.set(spot.peek[0], 8.5, spot.peek[1]); // mengintip dari celah pintu
    furniture.setInside(spot.name, false);
  }
  $('blanket').removeAttribute('hidden');
  moving = false;
}

async function exitHide() {
  const { spot, back, look } = hiding, doored = furniture.pivots(spot.name).length > 0;
  moving = true;
  $('blanket').setAttribute('hidden', '');
  if (doored) {
    pos.set(spot.inside[0], 8.5, spot.inside[1]);
    furniture.setInside(spot.name, true);
    await swing(spot.name, 0, 1, .4);
  }
  await glide(.7, spot.front, 8.5, spot.look, doored ? 1.2 : 0);
  furniture.setInside(spot.name, false);
  if (doored) swing(spot.name, 1, 0, .5);
  await glide(.3, [back.x, back.z], 8.5, look);
  setHiding(null); hand.visible = true; height = 8.5; heightVel = 0; moving = false;
  say('Kamu keluar.');
}

function hide(chosen) {
  if (moving) return;
  if (hiding) return exitHide();
  const spot = chosen ?? HIDES.find(s => near(s.x, s.z, 4.5));
  if (!spot) return false;
  if (air < .35) return say('Masih ngos-ngosan. Atur napas dulu.', 2);
  // Sudah keburu terlihat = ketahuan: langsung diterkam, atau dia pura-pura mencari dulu. Kalau belum, aman.
  const caught = state === 'night' && enemy.noticed(pos, crouched), drama = Math.random() < .5;
  if (caught) enemy.found(pos, drama);
  crouched = false;
  setHiding({ spot, back: pos.clone(), look: yaw, height }); // tinggi mulai dari posisi sekarang
  hand.visible = false;
  say(caught && !drama ? 'Dia melihatmu masuk!' : `Sembunyi di ${spot.name}.${isTouch ? '' : ' [E] keluar.'}`);
  enterHide(spot);
}

function toggleCrouch() {
  if (cam >= 0 || hiding || vent || state === 'cutscene') return;
  crouched = !crouched;
  say(crouched ? 'Jongkok. Langkahmu senyap.' : 'Berdiri.', 2);
}

// Buka kisi, merangkak tembus dinding, tutup lagi.
async function useVent({ vent: i, side }) {
  const from = VENTS[i][side], to = VENTS[i][1 - side];
  const start = pos.clone(), startYaw = yaw, startPitch = pitch;
  const face = Math.atan2(from.x - to.x, from.z - to.z);
  const turn = Math.atan2(Math.sin(face - startYaw), Math.cos(face - startYaw));
  vent = { y: height }; hand.visible = false;
  sfx('door_open');
  if (state === 'night') enemy.hear(to, 30); // kisi berderit
  await tween(.6, k => {
    vents.setOpen(i, k);
    pos.set(THREE.MathUtils.lerp(start.x, from.x, k), 8.5, THREE.MathUtils.lerp(start.z, from.z, k));
    yaw = startYaw + turn * k; pitch = startPitch * (1 - k); vent.y = THREE.MathUtils.lerp(height, 2, k);
  });
  await tween(1.2, k => {
    pos.set(THREE.MathUtils.lerp(from.x, to.x, k), 8.5, THREE.MathUtils.lerp(from.z, to.z, k));
    roll = Math.sin(k * Math.PI * 4) * .04;
    // Gelap sesaat ketika melewati tebal dinding.
    renderer.domElement.style.filter = `brightness(${Math.min(1, Math.abs(k - .5) * 3)})`;
  });
  renderer.domElement.style.filter = '';
  sfx('door_close');
  await tween(.5, k => { vents.setOpen(i, 1 - k); vent.y = THREE.MathUtils.lerp(2, 4.5, k); });
  vent = null; height = 4.5; hand.visible = true;
}

function interact() {
  if (paused || !playing()) return;
  if (cam >= 0) return setCam(-1);
  if (hiding) return hide();
  if (vent) return;
  if (focus.current?.act) return focus.current.act();
  const grille = vents.nearest(pos);
  if (grille && crouched) return useVent(grille); // berdiri: interaksi lain tetap jalan
  if (state === 'thirsty' && pos.x < -2 && pos.z > 13) return drink();
  if (state !== 'night') return pickItem();
  if (pickItem()) return;
  if (HIDES.some(s => near(s.x, s.z, 4.5))) return hide();
  if (near(FUSE.x, FUSE.z) && !power) { power = true; return say('Listrik menyala lagi.'); }
  if (near(31, 11, 8)) useComputer();
}

function useComputer() {
  if (!uvReady) {
    uvReady = true; frame.visible = false; sfx('door_close', null, { rate: 2 });
    return say(isTouch ? 'Rangka UV terpasang di senter.' : 'Rangka UV terpasang di senter. [F] tembak UV, [V] lampu biasa.', 6);
  }
  power ? setCam(0) : say('Listrik mati. Benerin sekring di lorong.');
}

// Apa yang sedang dibidik: { key, label, glow (diberi garis tepi), act (dijalankan tombol E) }.
function findFocus() {
  if (paused || !playing() || cam >= 0 || hiding || vent || doorSys.holding) return null;
  if (!items.held) {
    const item = items.aim(camera);
    if (item) return { key: 'E', short: 'Ambil', label: `Ambil ${item.label}`, glow: [item.group], act: pickItem };
  }
  const targets = leaves.map((leaf, i) => ({
    hit: [leaf], glow: [leaf], range: 7, door: i,
    key: 'KLIK KIRI',
    label: isTouch ? `Geser tombol PINTU untuk ${doors[i].closed ? 'membuka' : 'menutup'}` : `Tahan untuk ${doors[i].closed ? 'membuka' : 'menutup'} pintu`,
    act: null,
  })).filter(t => t.hit[0]);
  vents.covers.forEach((sides, i) => sides.forEach((cover, side) => cover && targets.push({
    hit: [cover], glow: [cover], range: 7,
    key: crouched ? 'E' : 'C', short: 'Merangkak', label: crouched ? `Merangkak ke ${VENTS[i][1 - side].name}` : 'Jongkok dulu',
    act: crouched && vents.nearest(pos, 5) ? () => useVent({ vent: i, side }) : null,
  })));
  if (state === 'night') {
    if (!uvReady) targets.push({ hit: [frame, ...computerParts], glow: [frame], range: 9, key: 'E', short: 'Rakit', label: 'Pasang rangka UV', act: useComputer });
    else targets.push({ hit: computerParts, glow: computerParts, range: 9, key: 'E', short: 'CCTV', label: power ? 'Duduk & lihat CCTV' : 'Listrik mati', act: useComputer });
    HIDES.forEach((spot, i) => targets.push({ hit: hideNodes[i], glow: hideNodes[i], range: 8, key: 'E', short: 'Sembunyi', label: `Sembunyi di ${spot.name}`, act: () => hide(spot) }));
    if (!power) targets.push({ hit: [fuse], glow: [fuse], range: 9, key: 'E', short: 'Sekring', label: 'Nyalakan sekring', act: () => { power = true; say('Listrik menyala lagi.'); } });
  }
  return focus.pick(targets, [fuse, ...(frame.visible ? [frame] : []), ...items.list.filter(i => i !== items.held).map(i => i.group)])
    ?? (state === 'thirsty' && pos.x < -2 && pos.z > 13 ? { key: 'E', short: 'Minum', label: 'Ambil air', glow: [], act: drink } : null);
}

function setCam(i) {
  if (i >= 0 && i === cam) return; // kamera yang sama: bukan perpindahan
  cam = i;
  doorSys.release();
  hand.visible = i < 0;
  $('dot').hidden = i >= 0;
  if (i < 0) return;
  buzz?.stop();
  buzz = sfx('distortion', null, { gain: .7 });
  monitor.show(`CAM ${i + 1} ${CAMS[i][0].toUpperCase()}`);
}

function toggleLight() {
  if (paused || !playing() || cam >= 0 || hiding || vent) return;
  lit = !lit;
  sfx('door_close', null, { gain: .3, rate: 3 });
}

function flash() {
  if (!uvReady) return toggleLight();
  if (paused || !playing() || state !== 'night' || cam >= 0 || hiding || vent || flashT > 0) return;
  if (!flashes) return say('Baterai senter UV habis. Cas di ruang komputer (tahan R).');
  flashes--; flashT = .6; flashHit = false;
  tryStun();
}

// Senter UV mengenai dia kalau salah satu bagian badannya masuk berkas dan tidak terhalang dinding/pintu.
// Diperiksa selama sinar menyala, bukan hanya pada frame tombol ditekan.
const UV_RANGE = 40, BODY = 2.2; // BODY = jari-jari kira-kira tiap bagian badan
const sightRay = new THREE.Raycaster(), eyeAt = new THREE.Vector3(), aimDir = new THREE.Vector3(), beamDir = new THREE.Vector3(), toPart = new THREE.Vector3();
sightRay.firstHitOnly = true;
function tryStun() {
  if (flashHit || !enemy.active) return;
  camera.updateMatrixWorld();
  camera.getWorldPosition(eyeAt);
  camera.getWorldDirection(aimDir);
  // Berkas yang terlihat mendahului tolehan, jadi arah berkas juga dihitung.
  uv.target.getWorldPosition(beamDir).sub(eyeAt).normalize();
  for (const part of enemy.parts()) {
    const d = toPart.copy(part).sub(eyeAt).length();
    if (d > UV_RANGE) continue;
    toPart.divideScalar(d);
    const angle = Math.min(toPart.angleTo(aimDir), toPart.angleTo(beamDir));
    if (angle > uv.angle + Math.atan(BODY / d)) continue;
    sightRay.set(eyeAt, toPart); sightRay.far = Math.max(0, d - 1);
    if (sightRay.intersectObject(house, true).length) continue;
    flashHit = true; enemy.stun(); say('Dia buta sejenak. LARI!');
    return;
  }
}

function press(code, key = '') {
  if (code === 'Escape' || code === 'KeyP') return setPause(!paused);
  if (paused || !playing()) return;
  if (code === 'KeyE') interact();
  if (code === 'KeyF') flash();
  if (code === 'KeyV') toggleLight();
  if (code === 'KeyG') throwItem();
  if (code === 'KeyC') toggleCrouch();
  if (cam >= 0) {
    const n = +key;
    if (n >= 1 && n <= CAMS.length) setCam(n - 1);
    if (code === 'ArrowRight') setCam((cam + 1) % CAMS.length);
    if (code === 'ArrowLeft') setCam((cam + CAMS.length - 1) % CAMS.length);
  }
}
addEventListener('keydown', e => { keys.add(e.code); if (!e.repeat) press(e.code, e.key); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); doorSys.release(); });
const stick = { x: 0, y: 0 };
const toggleDoor = i => {
  if (!doors[i].closed && inDoor(pos.x, pos.z, .8) === doors[i]) return say('Menyingkir dulu dari pintu.');
  doorSys.toggle(i);
};
const touch = isTouch ? createTouch({
  stick, keys, look,
  actions: {
    grab: i => doorSys.grab(i), release: () => doorSys.release(), toggle: toggleDoor,
    drag: (dx, dy) => doorSys.drag(dx, dy, yaw),
    throwItem, flash, light: toggleLight, crouch: toggleCrouch,
    camera: step => setCam((cam + CAMS.length + step) % CAMS.length),
    pause: () => setPause(true),
  },
}) : null;
if (isTouch) $('help').textContent = 'Joystick kiri: jalan (dorong jauh = lari) · geser kanan: lihat · tombol muncul saat bisa dipakai · pintu: tahan lalu geser tombol PINTU, atau ketuk';

// Layar penuh dan mendatar (browser yang tidak mendukung mengabaikannya).
// Layar HP tidak meredup/mati selagi bermain (kunci lepas sendiri saat tab disembunyikan).
const keepAwake = () => { if (isTouch) navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

async function goFullscreen() {
  keepAwake();
  if (!isTouch || document.fullscreenElement) return;
  try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch {}
}
const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)');
portrait.addEventListener('change', e => { if (e.matches) setPause(true); });

// Pintu terdekat yang sedang dihadapi (tidak perlu dibidik tepat di HP).
const facing = (x, z) => (-Math.sin(yaw) * (x - pos.x) - Math.cos(yaw) * (z - pos.z)) / (Math.hypot(x - pos.x, z - pos.z) || 1);
function doorAhead() {
  if (focus.current?.door !== undefined) return focus.current.door;
  return doors.findIndex(d => doorDist(d) < 5.5 && facing(doorAt(d).x, doorAt(d).z) > .4);
}

// Tombol HP apa saja yang berlaku saat ini.
function touchContext() {
  if (paused || !playing()) return {};
  const c = { pause: true };
  if (cam >= 0) return { ...c, cams: true, action: { label: 'Berdiri', run: () => setCam(-1) } };
  if (hiding) return { ...c, action: { label: 'Keluar', run: () => hide() } };
  if (vent) return c;
  c.crouch = crouched ? 'Berdiri' : 'Jongkok';
  c.light = true;
  c.uv = state === 'night' && uvReady && flashes > 0 && `UV ${flashes}`;
  c.charge = state === 'night' && uvReady && power && flashes < 2 && near(31, 11);
  c.throw = !!items.held;
  c.door = doorSys.holding ? doorSys.held : doorAhead();
  const f = focus.current, grille = crouched && vents.nearest(pos);
  const act = (label, run) => ({ ...c, action: { label, run } });
  if (f?.act) return act(f.short, f.act);
  if (grille) return act('Merangkak', () => useVent(grille));
  if (state === 'thirsty') return pos.x < -2 && pos.z > 13 ? act('Minum', drink) : c;
  if (state !== 'night') return c;
  const spot = HIDES.find(s => near(s.x, s.z, 4.5));
  if (spot) return act('Sembunyi', () => hide(spot));
  if (!power && near(FUSE.x, FUSE.z)) return act('Sekring', () => { power = true; say('Listrik menyala lagi.'); });
  if (near(31, 11, 8) && facing(27, 11.4) > .4) return act(uvReady ? 'CCTV' : 'Rakit', useComputer);
  return c;
}

async function end(win) {
  state = 'end'; setCam(-1); touch?.update({}); $('blanket').setAttribute('hidden', ''); focus.set(null); voice?.stop(); sit = 0; monitor.hide(); doorSys.release(); renderer.domElement.style.filter = ''; document.exitPointerLock?.();
  stopHiss(); $('choke').style.opacity = 0;
  if (win) { settings.night = false; save(); }
  else {
    await jumpscare();
    renderer.domElement.style.visibility = 'hidden';
  }
  $('hud').textContent = $('sub').textContent = '';
  await story([win ? '06.00.\nSuara motor kakak terdengar di depan rumah.\nKamu selamat.' : 'Dia menemukanmu.']);
  if (win) return location.reload();
  await revive();
}

// Kalah: layar memutih, lalu pemain terbangun lagi di kamar. Tanpa memuat ulang.
async function revive() {
  lock(); // masih dalam klik pemain, jadi kursor boleh dikunci lagi
  const fade = $('fade');
  // Layar masih hitam penuh sisa jumpscare: kosongkan dulu tanpa transisi, baru memutih pelan.
  Object.assign(fade.style, { transition: 'none', opacity: 0, background: '#fff', zIndex: 3 });
  void fade.offsetWidth;
  Object.assign(fade.style, { transition: 'opacity 2.5s linear', opacity: 1 });
  await wait(2800);
  resetNight();
  state = 'cutscene';
  fade.style.transition = 'opacity .3s'; // bangun: putihnya langsung hilang
  fade.style.opacity = 0;
  await wakeUp();
  Object.assign(fade.style, { background: '', zIndex: '', transition: '' });
  startNight();
}

// Semua yang berubah selama bermain dikembalikan seperti awal malam.
function resetNight() {
  tweens.length = 0; keys.clear(); stick.x = stick.y = 0;
  doorSys.reset(); items.reset();
  VENTS.forEach((_, i) => vents.setOpen(i, 0));
  enemy.reset(); enemy.show(false);
  pos.set(14, 8.5, 9); lastPos.copy(pos); vel.set(0, 0);
  yaw = prevYaw = lastYaw = 0; pitch = prevPitch = 1.1; leadYaw = leadPitch = 0;
  flashes = 2; flashT = charge = noise = subT = shake = quake = sit = 0; flashHit = false;
  air = 1; breathT = 0; stopHiss(); $('choke').style.opacity = 0;
  clock = 120; power = true; uvReady = lit = crouched = false; frame.visible = true;
  cam = -1; hiding = vent = null; moving = false; setHiding(null); furniture.reset();
  height = 8.5; heightVel = bobPhase = bobAmp = tilt = strafe = walk = 0; eyeY = -5; roll = .5;
  voice = null; tv.visible = false; bottle.visible = false; hand.visible = true;
  scareLight.intensity = 0; $('dot').hidden = false; $('hud').textContent = $('sub').textContent = '';
  lamp.intensity = 80; lamp.shadow.needsUpdate = true;
  camera.position.set(pos.x, height + eyeY, pos.z); camera.rotation.set(pitch, yaw, roll);
  renderer.domElement.style.visibility = renderer.domElement.style.filter = '';
}

// Arah dengan ruang kosong di depan pemain (utamakan arah animatronik), supaya wajahnya tidak tertutup dinding.
function scareDir(from) {
  const p = enemy.root.position, toward = Math.atan2(p.x - from.x, p.z - from.z);
  let best = toward, bestRoom = -1;
  for (let i = 0; i < 16; i++) {
    const a = toward + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 8;
    let room = 0;
    while (room < 7 && free(from.x + Math.sin(a) * (room + .5), from.z + Math.cos(a) * (room + .5), .3)) room += .5;
    if (room > bestRoom) { best = a; bestRoom = room; }
    if (room >= 4) break;
  }
  return new THREE.Vector3(Math.sin(best), 0, Math.cos(best));
}
function jumpscare() {
  touch?.update({});
  tweens.length = 0; moving = false; // animasi sembunyi dibatalkan
  if (hiding) { furniture.setInside(hiding.spot.name, false); furniture.setOpen(hiding.spot.name, 1); }
  if (hiding) { pos.copy(hiding.back); setHiding(null); } // diseret keluar dari persembunyian
  hand.visible = false; items.show(false); uv.intensity = beam.intensity = 0;
  retro.setTorch(beam, 0);
  $('hud').textContent = $('sub').textContent = ''; $('dot').hidden = true;
  const eyePos = new THREE.Vector3(pos.x, 8, pos.z), dir = scareDir(pos);
  sfx('jumpscare', null, { gain: 1.3 });
  $('fade').style.transition = 'none'; // gelapnya diatur per frame di updateScare
  return new Promise(done => { scare = { t: 0, eyePos, dir, done }; });
}
function updateScare(dt) {
  const { eyePos, dir } = scare, t = scare.t += dt, k = t < 1.4 ? .16 : .32;
  enemy.scare(dt, eyePos, dir);
  camera.position.set(eyePos.x + (Math.random() - .5) * k, eyePos.y + (Math.random() - .5) * k, eyePos.z + (Math.random() - .5) * k);
  camera.rotation.set((Math.random() - .5) * .05, Math.atan2(-dir.x, -dir.z) + (Math.random() - .5) * .05, (Math.random() - .5) * .16);
  camera.fov = FOV - 10 * Math.min(1, t / .16) + Math.sin(t * 40) * 2;
  camera.updateProjectionMatrix();
  const strobe = Math.sin(t * 47) > -.2;
  scareLight.color.set(strobe ? 0xfff2e0 : 0xff1010);
  scareLight.intensity = strobe ? 45 : 14;
  updateShadows();
  retro.setLamp(lamp);
  retro.render(scene, camera);
  // Layar menghitam cepat (0,65 → 0,8 dtk) sebelum suara jumpscare (2,7 dtk) berakhir.
  $('fade').style.opacity = THREE.MathUtils.clamp((t - .65) / .15, 0, 1);
  if (t > 2.6) { const { done } = scare; scare = null; done(); }
}

// View bobbing mengikuti jarak yang benar-benar ditempuh; tilt saat menyamping dan menoleh.
function updateMotion(dt) {
  const walking = cam < 0 && !hiding && !vent && state !== 'cutscene';
  const moved = walking ? Math.hypot(pos.x - lastPos.x, pos.z - lastPos.z) : 0;
  const speed = dt ? moved / dt : 0;
  bobPhase += moved * .75; // satu langkah tiap ~4 unit
  bobAmp = THREE.MathUtils.damp(bobAmp, Math.min(1.3, speed / 9), 8, dt);
  const turn = Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw));
  lastYaw = yaw;
  const lean = walking ? -strafe * .01 + THREE.MathUtils.clamp(dt ? turn / dt * .003 : 0, -.008, .008) : 0;
  tilt = THREE.MathUtils.damp(tilt, lean, 7, dt);
  const side = Math.cos(bobPhase) * bobAmp, up = Math.abs(Math.sin(bobPhase)) * bobAmp;
  hand.position.set(handRest.x + side * .025, handRest.y + up * .03, handRest.z);
}

function update(dt) {
  if (paused) return focus.set(null);
  if (subT > 0 && (subT -= dt) <= 0) $('sub').textContent = '';
  if (state === 'menu' || state === 'end' || !$('story').hidden) return;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const a = tweens[i];
    a.t = Math.min(1, a.t + dt / a.sec); a.fn(a.t);
    if (a.t === 1) { tweens.splice(i, 1); a.done(); }
  }
  strafe = 0;
  walk = 0;
  lastPos.copy(pos);
  if (cam < 0 && !hiding && !vent && state !== 'cutscene') {
    const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + stick.y;
    const r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stick.x;
    const running = keys.has('ShiftLeft') && !crouched;
    const step = (crouched ? 4.5 : running ? 9 * 1.1 : 9) * dt / Math.max(1, Math.hypot(f, r));
    // Kecepatan mengejar target: cepat saat mulai jalan, lebih lambat saat berhenti (meluncur sedikit).
    const rate = f || r ? 9 : 5, blend = 1 - Math.exp(-rate * dt), top = dt ? step / dt : 0;
    vel.x += ((-Math.sin(yaw) * f + Math.cos(yaw) * r) * top - vel.x) * blend;
    vel.y += ((-Math.cos(yaw) * f - Math.sin(yaw) * r) * top - vel.y) * blend;
    const x = pos.x + vel.x * dt, z = pos.z + vel.y * dt;
    if (free(x, pos.z)) pos.x = x; else vel.x = 0;
    if (free(pos.x, z)) pos.z = z; else vel.y = 0;
    strafe = THREE.MathUtils.clamp(r, -1, 1);
    walk = f < -.3 ? -1 : f > .3 ? 1 : 0;
    // Lari terdengar oleh animatronik.
    if (state === 'night' && running && (f || r) && (noise -= dt) <= 0) {
      noise = .6; // jangkauan nyata ×1,5: 30 bila terlihat lurus, ±20 bila terhalang dinding/pintu
      enemy.hear(pos, sight(enemy.root.position, pos) ? 20 : 13, true);
    }
  } else vel.set(0, 0); // sembunyi, ventilasi, CCTV, cutscene: momentum hilang
  updateMotion(dt);
  if (hiding || vent) doorSys.release();
  doorSys.update(dt, pos, walk, enemy.active ? [[pos, .8], [enemy.root.position, 1.2]] : [[pos, .8]]);
  let task = state === 'thirsty' ? 'Haus. Ambil air di dapur.' : '';
  if (state === 'night') {
    clock += dt * 240 / 360;
    if (clock >= 360) return end(true);
    const charging = keys.has('KeyR') && uvReady && power && flashes < 2 && near(31, 11);
    charge = charging ? charge + dt : 0;
    if (charge >= 4) {
      charge = 0; flashes = 2;
      if (Math.random() < .6) { power = false; setCam(-1); say('CKLEK! Listrik anjlok. Benerin sekring di lorong.', 6); }
      else say('Senter UV penuh.');
    }
    updateTV(dt);
    updateBreath(dt);
    // Di depan komputer tidak berarti aman: dia tetap bisa melihatmu.
    const target = hiding ? hiding.back : pos;
    if (enemy.update(dt, target, !!hiding, crouched)) return end(false);
    const hh = String(clock / 60 | 0).padStart(2, '0'), mm = String(clock % 60 | 0).padStart(2, '0');
    task = `${hh}.${mm}   ${uvReady ? `UV: ${flashes}/2` : 'Senter biasa'}${items.held ? `   Pegang: ${items.held.label}` : ''}${charging ? `   Mengecas ${charge * 25 | 0}%` : ''}\n` +
      (power ? (uvReady ? 'Awasi CCTV di komputer. Tutup pintu.' : 'Rakit senter UV di meja komputer.') : 'LISTRIK MATI. Cari kotak sekring di lorong.') +
      (hiding ? `\nNapas: ${Math.ceil(air * 100)}%` : '');
  }
  items.update(dt);
  items.show(cam < 0 && !hiding && !vent && state !== 'cutscene');
  if ((aimT -= dt) <= 0) { // raycast ke seluruh rumah cukup beberapa kali per detik
    aimT = .1;
    focus.set(findFocus());
  }
  const grille = !vent && state !== 'cutscene' && vents.nearest(pos);
  if (grille && !isTouch) task += crouched ? `\n[E] Merangkak ke ${VENTS[grille.vent][1 - grille.side].name}` : '\n[C] Jongkok untuk membuka ventilasi';
  if (!isTouch && !vent && !hiding && cam < 0 && doors.some(d => doorDist(d) < 6))
    task += doorSys.holding ? '\nGeser mouse = dorong · mundur = tutup' : '';
  $('hud').textContent = task;
}

const clockT = new THREE.Timer();
renderer.setAnimationLoop(t => {
  clockT.update(t);
  if (isTouch && !paused && state !== 'menu' && state !== 'end' && retro.adapt(clockT.getDelta())) resize();
  const dt = THREE.MathUtils.clamp(clockT.getDelta(), 0, .05); // delta pertama bisa negatif setelah loading lama
  update(dt);
  if (scare) return updateScare(dt);
  if (state === 'end') return;
  audio?.listen(pos, camera.position.y, yaw);
  // Suara siaran TV berulang dari posisi TV selama TV menyala.
  if (tv.visible && !voice) voice = sfx('tv', { x: 34, z: -36 }, { loop: true, through: true, range: 90, gain: 1 });
  if (!paused) { flashT -= dt; if (flashT > 0 && state === 'night') tryStun(); }
  ambience?.(power && state !== 'menu', tv.visible ? Math.max(0, 1 - Math.hypot(pos.x - 34, pos.z + 37) / 30) : 0);
  uv.intensity = flashT > 0 ? 900 : 0;
  // Sesekali berkedip supaya ruangan terasa hidup.
  lamp.intensity = !power ? 0 : Math.sin(t * .0013) > .97 && Math.sin(t * .09) > 0 ? 35 : 80;
  ambient.intensity = power ? .18 : .1;
  if (cam >= 0) monitor.update(paused ? 0 : dt, CAMS[cam]);
  // Duduk/berdiri halus; monitor tetap menyala sampai kamera benar-benar menjauh.
  if (!paused) sit = THREE.MathUtils.damp(sit, cam >= 0 ? 1 : 0, 5, dt);
  if (cam < 0 && sit < .02) { sit = 0; monitor.hide(); }
  beam.intensity = lit && cam < 0 && !hiding && !vent && state !== 'cutscene' ? 8 : 0;
  const fov = THREE.MathUtils.lerp(FOV, monitor.fov(camera.aspect), sit * sit);
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (cam >= 0 && !paused && !isTouch) $('hud').textContent += `\n[1–6] ganti kamera · [E] berdiri`;
  {
    camera.position.copy(pos);
    // Kamera langsung mengikuti mouse; hanya senter yang sedikit mendahului ke arah tolehan.
    if (!paused && dt) {
      const turnX = Math.atan2(Math.sin(yaw - prevYaw), Math.cos(yaw - prevYaw)) / dt, turnY = (pitch - prevPitch) / dt;
      leadYaw = THREE.MathUtils.damp(leadYaw, THREE.MathUtils.clamp(turnX * .14, -.4, .4), 6, dt);
      leadPitch = THREE.MathUtils.damp(leadPitch, THREE.MathUtils.clamp(turnY * .14, -.3, .3), 6, dt);
      prevYaw = yaw; prevPitch = pitch;
    }
    for (const light of [beam, uv]) light.target.position.set(.5 - Math.tan(leadYaw) * 10, -.5 + Math.tan(leadPitch) * 10, -10);
    camera.rotation.set(pitch, yaw, roll);
    // Pegas: badan turun/naik lalu sedikit membal, tidak berhenti kaku.
    if (!paused) {
      heightVel += (((crouched ? 4.5 : 8.5) - height) * 90 - heightVel * 13) * dt;
      height += heightVel * dt;
    }
    camera.position.y = (vent ? vent.y : hiding ? hiding.height : height) + eyeY;
    const side = Math.cos(bobPhase) * bobAmp * .08;
    if (shake > .01 && !paused) {
      shake *= Math.exp(-6 * dt);
      camera.position.x += (Math.random() - .5) * shake;
      camera.position.y += (Math.random() - .5) * shake;
      camera.rotation.z += (Math.random() - .5) * shake * .08;
    }
    camera.position.x += Math.cos(yaw) * side;
    camera.position.z -= Math.sin(yaw) * side;
    camera.position.y += (Math.abs(Math.sin(bobPhase)) - .5) * bobAmp * .2;
    camera.rotation.z += tilt + Math.cos(bobPhase) * bobAmp * .002;
    const sway = handheld.apply(camera, { dt: paused ? 0 : dt, yaw, pitch, motion: bobAmp, stepPhase: bobPhase, strength: settings.handheld,
      forward: -Math.sin(yaw) * vel.x - Math.cos(yaw) * vel.y, side: Math.cos(yaw) * vel.x - Math.sin(yaw) * vel.y,
      crouched, heightVel: vent || hiding ? 0 : heightVel,
    });
    // Senter ikut tertinggal sedikit saat menoleh, supaya terasa dipegang tangan (posisi dasar diatur updateMotion).
    if (!paused) { hand.rotation.y = Math.PI / 2 + sway.handYaw + leadYaw; hand.rotation.z = -sway.handPitch + leadPitch; }
  }
  if (sit > 0) {
    const s = sit * sit * (3 - 2 * sit), seat = monitor.seat, to = monitor.center;
    const face = Math.atan2(seat.x - to.x, seat.z - to.z), from = camera.rotation.y;
    camera.position.lerp(seat, s);
    camera.rotation.set(
      THREE.MathUtils.lerp(camera.rotation.x, Math.atan2(to.y - seat.y, Math.hypot(to.x - seat.x, to.z - seat.z)), s),
      from + Math.atan2(Math.sin(face - from), Math.cos(face - from)) * s,
      camera.rotation.z * (1 - s),
    );
  }
  // Getar hentakan langkah animatronik; ditambahkan terakhir supaya terasa juga saat duduk di CCTV.
  if (quake > 0 && !paused) {
    const q = quake * Math.exp(-9 * (quakeT += dt));
    camera.position.y -= Math.cos(quakeT * 45) * q * .35;
    camera.rotation.x += Math.sin(quakeT * 53) * q * .018;
    camera.rotation.z += Math.sin(quakeT * 37) * q * .025;
    if (q < .005) quake = 0;
  }
  retro.setEffects(settings.light);
  updateShadows();
  glass.update(camera, uv.intensity ? uv : beam);
  beam.shadow.needsUpdate = beam.intensity > 0;
  retro.setLamp(lamp);
  retro.setTorch(uv.intensity ? uv : beam, uv.intensity ? .001 : .0012);
  retro.render(scene, camera);
  focus.place();
  touch?.update(touchContext());
});
