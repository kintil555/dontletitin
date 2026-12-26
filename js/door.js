// Pintu berfisika: ditahan klik kiri, didorong dengan mouse, punya momentum, gesekan, dan bantingan.
import * as THREE from 'three';
import { doors, inDoor } from './world.js';

const MAX = 1.7, SHUT = .2, REACH = 7, LET_GO = 12;
const clamp = THREE.MathUtils.clamp;

export function createDoors(house, { onMove, onShut, onSlide }) {
  house.updateMatrixWorld(true);
  const leaves = doors.map(d => {
    const node = house.getObjectByName(d.node)?.children.find(c => /^Door\d*$/.test(c.name));
    if (!node) { console.warn('Daun pintu tidak ada:', d.node); return null; }
    const hinge = node.getWorldPosition(new THREE.Vector3());
    const arm = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()).sub(hinge);
    const rest = node.rotation.y;
    d.angle = d.closed ? 0 : MAX;
    node.rotation.y = rest + d.angle;
    // tangent = arah gerak daun pintu (saat tertutup) ketika sudut bertambah.
    return { node, rest, arm, start: d.angle, startClosed: d.closed, tangent: new THREE.Vector3(arm.z, 0, -arm.x).normalize(), vel: 0, auto: null, shake: 0 };
  });
  const ray = new THREE.Raycaster(), centre = new THREE.Vector2();
  const tangent = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let held = -1, push = 0;
  const release = () => { held = -1; push = 0; };

  return {
    get holding() { return held >= 0; },
    get held() { return held; },
    release,
    // Kembalikan semua pintu ke keadaan awal malam.
    reset() {
      release();
      leaves.forEach((l, i) => {
        if (!l) return;
        doors[i].angle = l.start; doors[i].closed = l.startClosed;
        l.vel = l.shake = 0; l.auto = null;
        l.node.rotation.y = l.rest + l.start;
      });
    },
    // Hantaman dari luar: daun pintu bergetar.
    hit(i) { const l = leaves[i]; if (l) { l.shake = .45; if (held === i) l.vel += 2; } },
    // Terbanting terbuka. Pintu tetap utuh dan bisa ditutup lagi.
    slam(i) {
      const l = leaves[i];
      if (!l) return;
      if (held === i) release();
      l.auto = null; l.vel = 6;
      doors[i].angle = Math.max(doors[i].angle, SHUT + .02); doors[i].closed = false;
    },
    // Pintu yang sedang dibidik titik tengah layar, atau -1.
    aim(camera) {
      ray.setFromCamera(centre, camera); ray.far = REACH;
      for (let o = ray.intersectObject(house, true)[0]?.object; o; o = o.parent) {
        const i = leaves.findIndex(l => l?.node === o);
        if (i >= 0) return i;
      }
      return -1;
    },
    grab(i) { held = i; push = 0; leaves[i].auto = null; },
    // Gerakan mouse diproyeksikan ke arah ayun pintu: maju = dorong, samping = geser.
    drag(dx, dy, yaw) {
      if (held < 0) return;
      tangent.copy(leaves[held].tangent).applyAxisAngle(up, doors[held].angle);
      push += (tangent.x * Math.cos(yaw) - tangent.z * Math.sin(yaw)) * dx
            - (tangent.x * Math.sin(yaw) + tangent.z * Math.cos(yaw)) * dy; // dy positif = mouse maju
    },
    // Untuk kontrol sentuh.
    toggle(i) { if (leaves[i]) leaves[i].auto = doors[i].angle > MAX / 2 ? 0 : MAX; },
    // walk: 1 maju, -1 mundur. bodies: [posisi, jarak] yang menahan pintu agar tidak menutup.
    update(dt, pos, walk, bodies) {
      doors.forEach((d, i) => {
        const l = leaves[i];
        if (!l || !dt) return;
        const before = d.angle;
        if (held === i) {
          const [a, b, c, e] = d.box;
          if (Math.hypot(pos.x - (a + b) / 2, pos.z - (c + e) / 2) > LET_GO) release();
        }
        if (held === i) {
          // Mundur menarik pintu sampai tertutup, maju mendorongnya.
          if (walk) l.vel = THREE.MathUtils.damp(l.vel, walk < 0 ? -3 : 2, 8, dt);
          l.vel += clamp(push * .012, -5, 5);
          push = 0;
          l.vel = clamp(l.vel * Math.exp(-6 * dt), -6, 6);
        } else l.vel *= Math.exp(-1.8 * dt);
        if (l.auto === null) d.angle += l.vel * dt;
        else {
          l.vel = 0;
          d.angle = THREE.MathUtils.damp(d.angle, l.auto, 8, dt);
          if (Math.abs(d.angle - l.auto) < .01) { d.angle = l.auto; l.auto = null; }
        }
        // Badan di ambang pintu mengganjal daunnya.
        const blocked = d.angle < before && bodies.some(([p, pad]) => inDoor(p.x, p.z, pad) === d);
        const min = blocked ? Math.min(before, .5) : 0;
        if (d.angle < min) { d.angle = min; l.vel = 0; l.auto = null; }
        if (d.angle <= 0) {
          if (before > 0) onShut(d, -(d.angle - before) / dt);
          d.angle = 0; l.vel = Math.max(0, l.vel);
        } else if (d.angle > MAX) { d.angle = MAX; l.vel *= -.25; } // memantul di batas ayun
        d.closed = d.angle < SHUT;
        onSlide(d, Math.abs(d.angle - before) / dt);
        const shaking = l.shake > 0;
        if (shaking) l.shake = Math.max(0, l.shake - dt);
        if (d.angle !== before || shaking) {
          l.node.rotation.y = l.rest + d.angle + Math.sin(l.shake * 80) * l.shake * .11;
          onMove(d, before, shaking);
        }
      });
    },
  };
}
