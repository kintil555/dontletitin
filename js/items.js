// Barang asli rumah.glb yang bisa diambil, dilempar, memantul, lalu diambil lagi.
import * as THREE from 'three';

const NAMES = [ // [nama node, sebutan]
  ['Plastic Toilet Brush', 'sikat toilet'], ['toilet_paper.001', 'tisu gulung'],
  ['cushion', 'bantal sofa'], ['cushion.001', 'bantal sofa'], ['cushion.002', 'bantal sofa'],
  ['cushion.003', 'bantal sofa'], ['cushion.004', 'bantal sofa'],
  ['book_cover.005', 'buku'], ['book_cover.006', 'buku'], ['book_cover.007', 'buku'], ['Phone', 'telepon'],
  ['Orange Pillow', 'bantal'], ['Mid White Pillow', 'bantal'], ['Back White Pillow', 'bantal'],
  ['Dispenser', 'botol sabun'],
];
const REACH = 9, GRAVITY = 40, SPEED = 30, HELD_SIZE = 1.1;

export function createItems(house, scene, { onImpact }) {
  house.updateMatrixWorld(true);
  const items = [];
  for (const [name, label] of NAMES) {
    const node = house.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
    if (!node) { console.warn('Barang tidak ada:', name); continue; }
    const box = new THREE.Box3().setFromObject(node), size = box.getSize(new THREE.Vector3());
    const group = new THREE.Group();
    box.getCenter(group.position);
    scene.add(group);
    group.updateMatrixWorld();
    group.attach(node);
    items.push({ group, label, size, home: group.position.clone(), half: size.y / 2, vel: new THREE.Vector3(), flying: false, hits: 0, t: 0 });
  }

  const ray = new THREE.Raycaster(), centre = new THREE.Vector2();
  const eye = new THREE.Vector3(), dir = new THREE.Vector3(), to = new THREE.Vector3(), normal = new THREE.Vector3();
  let held = null;

  function land(item) {
    item.flying = false; item.vel.set(0, 0, 0);
  }
  function fly(item, dt) {
    const { group, vel } = item, p = group.position;
    vel.y -= GRAVITY * dt;
    const step = vel.length() * dt;
    if (!step) return;
    dir.copy(vel).normalize();
    const pad = Math.max(.15, Math.min(item.half, .6));
    ray.set(p, dir); ray.far = step + pad;
    const hit = ray.intersectObject(house, true)[0];
    if (hit?.face) {
      normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      if (normal.dot(dir) > 0) normal.negate();
      const impact = -vel.dot(normal);
      p.copy(hit.point).addScaledVector(normal, pad);
      vel.addScaledVector(normal, impact * 1.3).multiplyScalar(.6); // memantul sambil kehilangan tenaga
      if (impact > 6 && item.hits++ < 2) onImpact(p, item.hits === 1);
      if (normal.y > .7 && vel.length() < 5) land(item);
    } else p.addScaledVector(vel, dt);
    if (p.y < item.half) { // lantai
      p.y = item.half;
      if (vel.y < -6 && item.hits++ < 2) onImpact(p, item.hits === 1);
      vel.y *= -.3; vel.x *= .6; vel.z *= .6;
      if (vel.length() < 4) land(item);
    }
    item.t += dt;
    if (item.t > 6) land(item);
    if (p.y < -5 || Math.abs(p.x - 30) > 80 || Math.abs(p.z + 15) > 60) { p.copy(item.home); land(item); }
  }

  return {
    get held() { return held; },
    list: items,
    // Semua barang kembali ke tempat asalnya.
    reset() {
      held = null;
      for (const item of items) {
        const { group } = item;
        scene.add(group);
        group.position.copy(item.home); group.quaternion.identity(); group.scale.setScalar(1); group.visible = true;
        group.traverse(o => { if (o.isMesh) o.castShadow = true; });
        item.vel.set(0, 0, 0); item.flying = false; item.hits = item.t = 0;
      }
    },
    // Barang yang dibidik dan terjangkau, atau null.
    aim(camera) {
      camera.updateMatrixWorld();
      ray.setFromCamera(centre, camera); ray.far = REACH;
      eye.copy(ray.ray.origin); dir.copy(ray.ray.direction);
      const free = items.filter(i => i !== held && !i.flying);
      const hit = ray.intersectObjects([house, ...free.map(i => i.group)], true)[0];
      for (let o = hit?.object; o; o = o.parent) {
        const item = free.find(i => i.group === o);
        if (item) return item;
      }
      // Toleransi: barang kecil tidak perlu dibidik tepat.
      let best = null, score = .95;
      for (const item of free) {
        to.copy(item.group.position).sub(eye);
        const d = to.length(), dot = to.dot(dir) / d;
        if (d < REACH && dot > score && (!hit || hit.distance > d - 1.5)) { best = item; score = dot; }
      }
      return best;
    },
    pick(item, camera) {
      held = item; item.flying = false;
      item.group.traverse(o => { o.castShadow = false; });
      camera.add(item.group);
      item.group.quaternion.identity();
      item.group.position.set(-.7, -.6, -1.5);
      item.group.scale.setScalar(Math.min(1, HELD_SIZE / Math.max(item.size.x, item.size.y, item.size.z)));
    },
    // from = posisi badan pemain (pasti di dalam rumah), jadi lemparan tidak mulai di balik dinding.
    throwHeld(camera, from) {
      const item = held;
      if (!item) return false;
      held = null;
      camera.getWorldDirection(to);
      camera.getWorldPosition(eye);
      scene.add(item.group);
      item.group.scale.setScalar(1);
      item.group.position.set(from.x, eye.y - .5, from.z);
      item.vel.copy(to).multiplyScalar(SPEED).y += 6;
      item.flying = true; item.hits = 0; item.t = 0;
      return true;
    },
    show(visible) { if (held) held.group.visible = visible; },
    update(dt) {
      for (const item of items) {
        if (!item.flying) continue;
        for (let i = 0; i < 2; i++) if (item.flying) fly(item, dt / 2);
        item.group.rotation.x += dt * 9; item.group.rotation.z += dt * 6;
      }
    },
  };
}
