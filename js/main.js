import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { free, sight, doors, inDoor } from './world.js';
import { createEnemy } from './enemy.js';

const $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer();
renderer.setPixelRatio(.6);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, .2, 250);
camera.rotation.order = 'YXZ';
scene.add(camera);
const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const ambient = new THREE.HemisphereLight(0x5a6c99, 0x140e0a, .35);
scene.add(ambient);
const lamps = [[11, 11.5], [43.8, 11.5], [-12.7, 11.5], [0, -20.5], [38, -20.5], [76, -20]].map(([x, z]) => {
  const l = new THREE.PointLight(0xffc880, 45, 45, 1.2);
  l.position.set(x, 14, z); scene.add(l); return l;
});
const uv = new THREE.SpotLight(0x7a2bff, 0, 40, .5, .4, 1);
uv.position.set(.5, -.5, 0); uv.target.position.set(0, 0, -10);
camera.add(uv, uv.target);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = async n => (await loader.loadAsync(`assets/${n}.glb`)).scene;
const [house, bonnie, torch, fusebox] = await Promise.all(['rumah', 'bonnie', 'flashlight', 'fusebox'].map(load));
scene.add(house);
const doorNodes = doors.map(d => house.getObjectByName(d.node)?.children.find(c => /^Door\d*$/.test(c.name)));
const doorRest = doorNodes.map(n => n?.rotation.y ?? 0);

// Skala otomatis: sisi terpanjang model = size
function fit(model, size) {
  const box = new THREE.Box3().setFromObject(model), dim = box.getSize(new THREE.Vector3());
  const k = size / Math.max(dim.x, dim.y, dim.z), wrap = new THREE.Group();
  model.scale.multiplyScalar(k);
  model.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(k));
  wrap.add(model); return wrap;
}
const hand = fit(torch, .7); hand.position.set(.55, -.45, -1); hand.rotation.y = Math.PI; camera.add(hand);
const FUSE = { x: 2, z: -53 };
const fuse = fit(fusebox, 4); fuse.position.set(FUSE.x, 7, -53.7); scene.add(fuse);

// Layar TV: peringatan biru
const tvCanvas = Object.assign(document.createElement('canvas'), { width: 512, height: 288 });
const tvTex = new THREE.CanvasTexture(tvCanvas); tvTex.colorSpace = THREE.SRGBColorSpace;
const tv = new THREE.Mesh(new THREE.PlaneGeometry(8, 4.5), new THREE.MeshBasicMaterial({ map: tvTex }));
tv.position.set(33.7, 5.6, -35.5); tv.visible = false; scene.add(tv);
function drawTV(lines) {
  const g = tvCanvas.getContext('2d');
  g.fillStyle = '#000072'; g.fillRect(0, 0, 512, 288);
  g.fillStyle = '#fff'; g.font = '22px VCR'; g.textAlign = 'center';
  lines.forEach((t, i) => g.fillText(t, 256, 60 + i * 42));
  tvTex.needsUpdate = true;
}

let ac;
const sounds = {};
async function initAudio() {
  ac = new AudioContext();
  for (const n of ['door_open', 'door_close', 'walk', 'jumpscare'])
    sounds[n] = await ac.decodeAudioData(await (await fetch(`assets/${n}.mp3`)).arrayBuffer());
}
function sfx(name, dist = 0) {
  if (!sounds[name]) return;
  const src = ac.createBufferSource(), gain = ac.createGain();
  src.buffer = sounds[name]; gain.gain.value = Math.max(0, 1 - dist / 60);
  src.connect(gain).connect(ac.destination); src.start();
}

const enemy = createEnemy(scene, bonnie, sfx);
enemy.root.visible = false;

const keys = new Set();
const pos = new THREE.Vector3(14, 8.5, 9);
let yaw = 0, pitch = 0, state = 'menu', cam = -1, flashes = 2, flashT = 0, charge = 0, power = true, clock = 120, subT = 0;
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

$('start').disabled = false; $('start').textContent = 'Mulai';
$('start').onclick = async () => {
  $('menu').hidden = true;
  initAudio();
  await story([
    'Ayah dan Ibu merantau ke kota.\nMalam ini kakak lembur. Kamu sendirian di rumah.',
    '02.00.\nKamu terbangun. Tenggorokanmu kering sekali…',
  ]);
  state = 'thirsty';
  lock();
};
const lock = () => renderer.domElement.requestPointerLock?.();
renderer.domElement.onclick = lock;
addEventListener('mousemove', e => {
  if (!document.pointerLockElement || cam >= 0) return;
  yaw -= e.movementX * .002;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * .002, -1.4, 1.4);
});

async function drink() {
  state = 'cutscene';
  say('Kamu meraih sebotol air… pandanganmu kabur.');
  renderer.domElement.style.cssText += ';filter:blur(4px);transition:filter 3s';
  await wait(3000);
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
  state = 'night'; enemy.reset(); enemy.root.visible = true;
  say('Pergi ke ruang komputer dan periksa CCTV. Tutup semua pintu!', 8);
  lock();
}

function interact() {
  if (cam >= 0) return setCam(-1);
  const door = doors.find(d => near((d.box[0] + d.box[1]) / 2, (d.box[2] + d.box[3]) / 2, 5));
  if (door) {
    if (door.broken) return say('Pintunya sudah jebol.');
    if (!door.closed && inDoor(pos.x, pos.z, .8) === door) return say('Menyingkir dulu dari pintu.');
    door.closed = !door.closed;
    return sfx(door.closed ? 'door_close' : 'door_open');
  }
  if (state === 'thirsty' && pos.x < -2 && pos.z > 13) return drink();
  if (state !== 'night') return;
  if (near(FUSE.x, FUSE.z) && !power) { power = true; return say('Listrik menyala lagi.'); }
  if (near(31, 11)) power ? setCam(0) : say('Listrik mati. Benerin sekring di lorong.');
}

function setCam(i) {
  cam = i;
  document.body.classList.toggle('cctv', i >= 0);
  hand.visible = i < 0;
}

function flash() {
  if (state !== 'night' || cam >= 0 || flashT > 0) return;
  if (!flashes) return say('Baterai senter UV habis. Cas di ruang komputer (tahan R).');
  flashes--; flashT = .6;
  const p = enemy.root.position, dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz);
  if (d < 25 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d > .85 && sight(pos, p)) {
    enemy.stun(); say('Dia buta sejenak. LARI!');
  }
}

addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') flash();
  const n = +e.key;
  if (cam >= 0 && n >= 1 && n <= CAMS.length) setCam(n - 1);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

async function end(win) {
  state = 'end'; setCam(-1); document.exitPointerLock?.();
  if (!win) {
    sfx('jumpscare');
    const p = enemy.root.position;
    camera.position.copy(pos); camera.lookAt(p.x, 9, p.z); renderer.render(scene, camera);
    await wait(1800);
  }
  await story([win ? '06.00.\nSuara motor kakak terdengar di depan rumah.\nKamu selamat.' : 'Dia menemukanmu.']);
  location.reload();
}

function update(dt) {
  if (subT > 0 && (subT -= dt) <= 0) $('sub').textContent = '';
  if (state === 'menu' || state === 'end' || !$('story').hidden) return;
  if (cam < 0 && state !== 'cutscene') {
    const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const step = (keys.has('ShiftLeft') ? 13 : 9) * dt / (Math.hypot(f, r) || 1);
    const x = pos.x + (-Math.sin(yaw) * f + Math.cos(yaw) * r) * step;
    const z = pos.z + (-Math.cos(yaw) * f - Math.sin(yaw) * r) * step;
    if (free(x, pos.z)) pos.x = x;
    if (free(pos.x, z)) pos.z = z;
  }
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
    // Di depan komputer tidak berarti aman: dia tetap bisa melihatmu.
    if (enemy.update(dt, pos, false)) return end(false);
    const hh = String(clock / 60 | 0).padStart(2, '0'), mm = String(clock % 60 | 0).padStart(2, '0');
    task = `${hh}.${mm}   UV: ${flashes}/2${charging ? `   Mengecas ${charge * 25 | 0}%` : ''}\n` +
      (power ? 'Awasi CCTV (E di komputer). Tutup pintu.' : 'LISTRIK MATI. Cari kotak sekring di lorong.');
  }
  $('hud').textContent = task;
}

const clockT = new THREE.Timer();
renderer.setAnimationLoop(t => {
  clockT.update(t);
  const dt = Math.min(.05, clockT.getDelta());
  update(dt);
  if (state === 'end') return;
  flashT -= dt;
  uv.intensity = flashT > 0 ? 900 : 0;
  lamps.forEach(l => l.visible = power);
  ambient.intensity = power ? .35 : .12;
  doors.forEach((d, i) => {
    d.angle = THREE.MathUtils.damp(d.angle, d.closed ? 0 : 1.7, 8, dt);
    if (doorNodes[i]) doorNodes[i].rotation.y = doorRest[i] + d.angle;
  });
  if (cam >= 0) {
    const [name, x, z, tx, tz] = CAMS[cam];
    camera.position.set(x, 14, z); camera.lookAt(tx, 3, tz);
    $('hud').textContent += `\nCAM ${cam + 1}: ${name}   [1–6] ganti · [E] keluar`;
  } else {
    camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0);
  }
  renderer.render(scene, camera);
});
