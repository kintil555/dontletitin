import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { free, sight, doors, inDoor } from './world.js';
import { createEnemy } from './enemy.js';
import { settings, save, LEVELS, initAmbience, initTouch, initMenu, isTouch } from './extra.js';
import { createRetro, ps1, retroTextures } from './retro.js';
import { confineLamp } from './light.js';
import { createVents, VENTS } from './vent.js';
import { createDoors } from './door.js';

const $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const retro = createRetro(renderer);
confineLamp();
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, .2, 250);
camera.rotation.order = 'YXZ';
scene.add(camera);
const resize = () => { retro.resize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// Rumah gelap: hanya lampu ruang komputer yang menyala.
const ambient = new THREE.HemisphereLight(0x3a4668, 0x0a0806, .18);
scene.add(ambient);
const lamp = new THREE.PointLight(0xffc880, 80, 48, 1.2);
lamp.position.set(43.8, 12, 11.5);
lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512); lamp.shadow.bias = -.0005; lamp.shadow.normalBias = .3;
lamp.shadow.autoUpdate = false; lamp.shadow.needsUpdate = true; // bayangan dihitung hanya saat pintu bergerak
scene.add(lamp);
// Cahaya redup di sekitar pemain supaya tetap bisa berjalan dalam gelap.
const glow = new THREE.PointLight(0x7f8fb5, 5, 16, 1);
camera.add(glow);
const uv = new THREE.SpotLight(0x7a2bff, 0, 40, .5, .4, 1);
uv.position.set(.5, -.5, 0); uv.target.position.set(0, 0, -10);
camera.add(uv, uv.target);
// Lampu inframerah CCTV: redup, hanya menyala saat melihat kamera (intensitas 0 supaya shader tidak dikompilasi ulang).
const irLight = new THREE.SpotLight(0xffffff, 0, 60, 1, .9, 1);
irLight.target.position.set(0, 0, -10);
camera.add(irLight, irLight.target);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = n => loader.loadAsync(`assets/${n}.glb`);
const [{ scene: house }, { scene: bonnie, animations }, { scene: torch }, { scene: fusebox }] =
  await Promise.all(['rumah', 'bonnie', 'flashlight', 'fusebox'].map(load));
scene.add(house);
house.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
// Karpet tipis tidak perlu membuat bayangan (mencegah bintik pada lantai).
house.traverse(o => { if (o.material?.name === 'galicho') o.castShadow = false; });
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

// Layar TV: peringatan biru
const tvCanvas = Object.assign(document.createElement('canvas'), { width: 512, height: 288 });
const tvTex = new THREE.CanvasTexture(tvCanvas); tvTex.colorSpace = THREE.SRGBColorSpace;
const tv = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 4.95), new THREE.MeshBasicMaterial({ map: tvTex }));
tv.position.set(33.95, 5.75, -37.1); tv.visible = false; scene.add(tv);
function drawTV(lines) {
  const g = tvCanvas.getContext('2d');
  g.fillStyle = '#000072'; g.fillRect(0, 0, 512, 288);
  g.fillStyle = '#fff'; g.font = '22px VCR'; g.textAlign = 'center';
  lines.forEach((t, i) => g.fillText(t, 256, 60 + i * 42));
  tvTex.needsUpdate = true;
}

// Botol air untuk adegan minum
const bottle = new THREE.Group();
const water = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .55, 12), new THREE.MeshStandardMaterial({ color: 0x8fd3ff, transparent: true, opacity: .7, roughness: .2 }));
const cap = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .1, 12), new THREE.MeshStandardMaterial({ color: 0x2255cc }));
cap.position.y = .33; bottle.add(water, cap); bottle.visible = false; camera.add(bottle);
// Benda lempar pengalih perhatian
const rock = new THREE.Mesh(new THREE.BoxGeometry(.6, .6, .6), new THREE.MeshStandardMaterial({ color: 0x9a6b3f }));
rock.visible = false; scene.add(rock);

let ac, master, ambience;
const sounds = {};
async function initAudio() {
  if (ac) return;
  ac = new AudioContext();
  master = ac.createGain(); master.gain.value = settings.volume; master.connect(ac.destination);
  ambience = initAmbience(ac, master);
  try {
    await Promise.all(['door_open', 'door_close', 'walk', 'jumpscare'].map(async n => {
      sounds[n] = await ac.decodeAudioData(await (await fetch(`assets/${n}.mp3`)).arrayBuffer());
    }));
  } catch (err) { console.warn('Suara gagal dimuat', err); }
}
function sfx(name, dist = 0, at) {
  if (!sounds[name]) return;
  const src = ac.createBufferSource(), gain = ac.createGain(), pan = ac.createStereoPanner();
  src.buffer = sounds[name]; gain.gain.value = Math.max(0, 1 - dist / 60);
  if (at && dist > 1) pan.pan.value = THREE.MathUtils.clamp((Math.cos(yaw) * (at.x - pos.x) - Math.sin(yaw) * (at.z - pos.z)) / dist, -1, 1);
  src.connect(gain).connect(pan).connect(master); src.start();
}

const enemy = createEnemy(scene, bonnie, animations, sfx);
enemy.root.visible = false;
const vents = createVents(house);
const doorSys = createDoors(house, {
  onMove(d, before) {
    lamp.shadow.needsUpdate = true;
    if (before === 0) sfx('door_open', doorDist(d), doorAt(d)); // kerit saat mulai dibuka
  },
  onShut(d, speed) {
    sfx('door_close', speed > 2.5 ? 0 : doorDist(d), doorAt(d));
    if (speed > 2.5 && state === 'night') enemy.hear(doorAt(d), 40); // bantingan terdengar animatronik
  },
});
const doorAt = d => ({ x: (d.box[0] + d.box[1]) / 2, z: (d.box[2] + d.box[3]) / 2 });
const doorDist = d => Math.hypot(pos.x - doorAt(d).x, pos.z - doorAt(d).z);
await Promise.all([house, bonnie, torch, fusebox].map(m => retroTextures(m).catch(e => console.warn('Tekstur retro dilewati:', e))));
// Vertex goyang hanya untuk animatronik: pada rumah, snapping merusak depth dan membuat poligon berkedip.
ps1(bonnie);

const keys = new Set();
const pos = new THREE.Vector3(14, 8.5, 9);
let yaw = 0, pitch = 0, state = 'menu', cam = -1, flashes = 2, flashT = 0, charge = 0, power = true, clock = 120, subT = 0;
let paused = false, hiding = null, exposed = false, ammo = 3, flight = null, eyeY = 0, roll = 0;
let crouched = false, vent = null, height = 8.5, noise = 0;
let walk = 0, bobPhase = 0, bobAmp = 0, tilt = 0, strafe = 0, lastYaw = 0;
const lastPos = pos.clone(), handRest = hand.position.clone();
const HIDES = [ // [nama, x, z, tinggi kamera, arah pandang]
  ['kolong kasur', 11, 17, 2.2, -Math.PI / 2], ['lemari', 17, 14, 7, Math.PI / 2],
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
  if (on) { document.exitPointerLock?.(); ac?.suspend(); } else { ac?.resume(); lock(); }
}
const look = (dx, dy) => {
  if (cam >= 0 || paused) return;
  if (doorSys.holding) { dx *= .15; dy *= .15; } // pandangan jadi berat saat memegang pintu
  yaw -= dx * .002 * settings.sens;
  pitch = THREE.MathUtils.clamp(pitch - dy * .002 * settings.sens, -1.4, 1.4);
};

function startNight() {
  state = 'night'; enemy.setLevel(LEVELS[settings.diff]); enemy.reset(); enemy.root.visible = true;
  tv.visible = true; drawTV(['TUTUP PINTU', 'GUNAKAN SINAR UV', 'ALIHKAN PERHATIANNYA']);
  settings.night = true; save();
  say('Pergi ke ruang komputer dan periksa CCTV. Tutup semua pintu!', 8);
  lock();
}

$('start').disabled = false; $('start').textContent = 'Mulai';
$('resume2').hidden = !settings.night;
initMenu({ onVolume: v => { if (master) master.gain.value = v; }, onResume: () => setPause(false) });
$('start').onclick = async () => {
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
$('resume2').onclick = () => { $('menu').hidden = true; initAudio(); startNight(); };
renderer.domElement.onclick = lock;
addEventListener('mousemove', e => {
  if (!document.pointerLockElement) return;
  doorSys.drag(e.movementX, -e.movementY, yaw);
  look(e.movementX, e.movementY);
});
// Klik kiri tahan = pegang pintu yang dibidik, lepas = lepaskan (momentum tetap jalan).
addEventListener('mousedown', e => {
  if (e.button || !document.pointerLockElement || paused || !playing() || cam >= 0 || hiding || vent) return;
  const i = doorSys.aim(camera);
  if (i < 0) return;
  if (doors[i].broken) return say('Pintunya sudah jebol.');
  doorSys.grab(i);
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
  tv.visible = true; drawTV(['!! PERINGATAN DARURAT !!', 'ANIMATRONIK PSIKOPAT', 'LEPAS DARI PENANGKARAN', 'MILITER']);
  $('fade').style.opacity = 0;
  await wait(2500);
  document.exitPointerLock?.();
  await story([
    'PERINGATAN DARURAT\nSebuah animatronik psikopat lepas dari penangkaran militer.',
    'LANGKAH 1\nTutup pintu rumah rapat-rapat.',
    'LANGKAH 2\nSinari dengan sinar UV. Dia akan buta sejenak.',
    'LANGKAH 3\nJika dia sudah masuk, lempar benda untuk mengalihkan perhatiannya.',
  ]);
  drawTV(['TUTUP PINTU', 'GUNAKAN SINAR UV', 'ALIHKAN PERHATIANNYA']);
  startNight();
}

function throwItem() {
  if (state !== 'night' || cam >= 0 || hiding || vent || flight) return;
  if (!ammo) return say('Tidak ada lagi benda untuk dilempar.');
  ammo--;
  const to = pos.clone();
  for (let d = 1; d <= 26; d++) {
    const x = pos.x - Math.sin(yaw) * d, z = pos.z - Math.cos(yaw) * d;
    if (!free(x, z, .3)) break;
    to.set(x, .3, z);
  }
  to.y = .3;
  flight = { from: pos.clone(), to, t: 0 };
  rock.visible = true;
}

function hide() {
  if (hiding) { pos.copy(hiding.back); hiding = null; hand.visible = true; return say('Kamu keluar.'); }
  const spot = HIDES.find(([, x, z]) => near(x, z, 4.5));
  if (!spot) return false;
  const [name, x, z, h, look] = spot;
  exposed = state === 'night' && enemy.sees(pos, crouched);
  crouched = false;
  hiding = { back: pos.clone(), height: h };
  pos.set(x, 8.5, z); yaw = look; pitch = 0; hand.visible = false;
  say(exposed ? 'Dia melihatmu masuk!' : `Sembunyi di ${name}. [E] keluar.`);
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
  const grille = vents.nearest(pos);
  if (grille && crouched) return useVent(grille); // berdiri: interaksi lain tetap jalan
  // Di PC pintu hanya lewat klik kiri; E khusus layar sentuh (tidak ada mouse).
  const door = isTouch && doors.find(d => near((d.box[0] + d.box[1]) / 2, (d.box[2] + d.box[3]) / 2, 5));
  if (door) {
    if (door.broken) return say('Pintunya sudah jebol.');
    if (!door.closed && inDoor(pos.x, pos.z, .8) === door) return say('Menyingkir dulu dari pintu.');
    return doorSys.toggle(doors.indexOf(door));
  }
  if (state === 'thirsty' && pos.x < -2 && pos.z > 13) return drink();
  if (state !== 'night') return;
  if (HIDES.some(([, x, z]) => near(x, z, 4.5))) return hide();
  if (near(FUSE.x, FUSE.z) && !power) { power = true; return say('Listrik menyala lagi.'); }
  if (near(31, 11)) power ? setCam(0) : say('Listrik mati. Benerin sekring di lorong.');
}

function setCam(i) {
  cam = i;
  doorSys.release();
  retro.setIR(i >= 0);
  irLight.intensity = i >= 0 ? 14 : 0;
  hand.visible = i < 0;
}

function flash() {
  if (paused || !playing() || state !== 'night' || cam >= 0 || hiding || vent || flashT > 0) return;
  if (!flashes) return say('Baterai senter UV habis. Cas di ruang komputer (tahan R).');
  flashes--; flashT = .6;
  const p = enemy.root.position, dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz);
  if (d < 25 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d > .85 && sight(pos, p)) {
    enemy.stun(); say('Dia buta sejenak. LARI!');
  }
}

function press(code, key = '') {
  if (code === 'Escape' || code === 'KeyP') return setPause(!paused);
  if (paused || !playing()) return;
  if (code === 'KeyE') interact();
  if (code === 'KeyF') flash();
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
initTouch({ stick, keys, press, look });

async function end(win) {
  state = 'end'; setCam(-1); doorSys.release(); renderer.domElement.style.filter = ''; document.exitPointerLock?.();
  if (win) { settings.night = false; save(); }
  if (!win) {
    sfx('jumpscare');
    const p = enemy.root.position;
    camera.position.set(pos.x, height, pos.z); camera.lookAt(p.x, 9, p.z); retro.render(scene, camera);
    await wait(1800);
  }
  await story([win ? '06.00.\nSuara motor kakak terdengar di depan rumah.\nKamu selamat.' : 'Dia menemukanmu.']);
  location.reload();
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
  const lean = walking ? -strafe * .03 + THREE.MathUtils.clamp(dt ? turn / dt * .008 : 0, -.025, .025) : 0;
  tilt = THREE.MathUtils.damp(tilt, lean, 7, dt);
  const side = Math.cos(bobPhase) * bobAmp, up = Math.abs(Math.sin(bobPhase)) * bobAmp;
  hand.position.set(handRest.x + side * .025, handRest.y + up * .03, handRest.z);
}

function update(dt) {
  if (paused) return;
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
    const step = (crouched ? 4.5 : running ? 13 : 9) * dt / Math.max(1, Math.hypot(f, r));
    const x = pos.x + (-Math.sin(yaw) * f + Math.cos(yaw) * r) * step;
    const z = pos.z + (-Math.cos(yaw) * f - Math.sin(yaw) * r) * step;
    if (free(x, pos.z)) pos.x = x;
    if (free(pos.x, z)) pos.z = z;
    strafe = THREE.MathUtils.clamp(r, -1, 1);
    walk = f < -.3 ? -1 : f > .3 ? 1 : 0;
    // Lari terdengar oleh animatronik.
    if (state === 'night' && running && (f || r) && (noise -= dt) <= 0) { noise = .6; enemy.hear(pos, 30, true); }
  }
  updateMotion(dt);
  if (hiding || vent) doorSys.release();
  doorSys.update(dt, pos, walk, enemy.root.visible ? [[pos, .8], [enemy.root.position, 1.2]] : [[pos, .8]]);
  let task = state === 'thirsty' ? 'Haus. Ambil air di dapur (E).' : '';
  if (state === 'night') {
    clock += dt * 240 / 360;
    if (clock >= 360) return end(true);
    const charging = keys.has('KeyR') && power && flashes < 2 && near(31, 11);
    charge = charging ? charge + dt : 0;
    if (charge >= 4) {
      charge = 0; flashes = 2;
      if (Math.random() < .6) { power = false; setCam(-1); say('CKLEK! Listrik anjlok. Benerin sekring di lorong.', 6); }
      else say('Senter UV penuh.');
    }
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / .6);
      rock.position.lerpVectors(flight.from, flight.to, flight.t).y += Math.sin(Math.PI * flight.t) * 2;
      if (flight.t === 1) {
        sfx('door_close', Math.hypot(flight.to.x - pos.x, flight.to.z - pos.z), flight.to);
        enemy.lure(flight.to); flight = null;
      }
    }
    // Di depan komputer tidak berarti aman: dia tetap bisa melihatmu.
    const target = hiding ? hiding.back : pos;
    if (enemy.update(dt, target, hiding && !exposed, crouched)) return end(false);
    const hh = String(clock / 60 | 0).padStart(2, '0'), mm = String(clock % 60 | 0).padStart(2, '0');
    task = `${hh}.${mm}   UV: ${flashes}/2   Lempar: ${ammo}${charging ? `   Mengecas ${charge * 25 | 0}%` : ''}\n` +
      (power ? 'Awasi CCTV (E di komputer). Tutup pintu.' : 'LISTRIK MATI. Cari kotak sekring di lorong.');
  }
  const grille = !vent && state !== 'cutscene' && vents.nearest(pos);
  if (grille) task += crouched ? `\n[E] Merangkak ke ${VENTS[grille.vent][1 - grille.side].name}` : '\n[C] Jongkok untuk membuka ventilasi';
  if (!isTouch && !vent && !hiding && cam < 0 && doors.some(d => !d.broken && doorDist(d) < 6))
    task += doorSys.holding ? '\nGeser mouse = dorong · mundur = tutup' : '\n[Tahan klik kiri] pegang pintu';
  $('hud').textContent = task;
}

const clockT = new THREE.Timer();
renderer.setAnimationLoop(t => {
  clockT.update(t);
  const dt = Math.min(.05, clockT.getDelta());
  update(dt);
  if (state === 'end') return;
  if (!paused) flashT -= dt;
  ambience?.(power && state !== 'menu', tv.visible ? Math.max(0, 1 - Math.hypot(pos.x - 34, pos.z + 37) / 30) : 0);
  uv.intensity = flashT > 0 ? 900 : 0;
  // Sesekali berkedip supaya ruangan terasa hidup.
  lamp.intensity = !power ? 0 : Math.sin(t * .0013) > .97 && Math.sin(t * .09) > 0 ? 35 : 80;
  ambient.intensity = power ? .18 : .1;
  if (cam >= 0) {
    const [name, x, z, tx, tz] = CAMS[cam];
    camera.position.set(x, 14, z); camera.lookAt(tx, 3, tz);
    $('hud').textContent += `\nCAM ${cam + 1}: ${name}   [1–6] ganti · [E] keluar`;
  } else {
    camera.position.copy(pos); camera.rotation.set(pitch, yaw, roll);
    if (!paused) height = THREE.MathUtils.damp(height, crouched ? 4.5 : 8.5, 10, dt);
    camera.position.y = (vent ? vent.y : hiding ? hiding.height : height) + eyeY;
    const side = Math.cos(bobPhase) * bobAmp * .12;
    camera.position.x += Math.cos(yaw) * side;
    camera.position.z -= Math.sin(yaw) * side;
    camera.position.y += (Math.abs(Math.sin(bobPhase)) - .5) * bobAmp * .28;
    camera.rotation.z += tilt + Math.cos(bobPhase) * bobAmp * .006;
  }
  retro.render(scene, camera);
});
