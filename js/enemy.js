// AI animatronik: patroli antar ruangan, sorot mata, dobrak pintu, kejar.
import * as THREE from 'three';
import { path, sight, inDoor } from './world.js';

const SPOTS = [[10, -20], [45, -20], [-10, -47], [50, -47], [10, 12], [45, 16], [-12, 10], [74, -15]];

export function createEnemy(scene, model, sfx) {
  const root = new THREE.Group();
  const box = new THREE.Box3().setFromObject(model), k = 11 / (box.max.y - box.min.y);
  model.scale.multiplyScalar(k);
  model.position.y = -box.min.y * k;
  const eye = new THREE.SpotLight(0xff2020, 600, 30, .4, .5, 1.2);
  eye.position.set(0, 9.5, 1);
  eye.target.position.set(0, 4, 14);
  root.add(model, eye, eye.target);
  scene.add(root);
  let route = [], stun = 0, bash = 0, think = 0, step = 0, chasing = false;

  const reset = () => { root.position.set(86, 0, -47.5); route = []; stun = bash = 0; chasing = false; };
  reset();

  return {
    root, reset,
    stun() { stun = 6; chasing = false; route = []; },
    // true = pemain tertangkap
    update(dt, player, hidden) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      eye.visible = stun <= 0;
      if (stun > 0) { stun -= dt; return false; }
      const facing = (Math.sin(root.rotation.y) * (player.x - p.x) + Math.cos(root.rotation.y) * (player.z - p.z)) / (dist || 1);
      const seen = !hidden && dist < 24 && (facing > .85 || dist < 7) && sight(p, player);
      if (seen) chasing = true;
      if (dist < 4 && sight(p, player)) return true;
      think -= dt;
      if (chasing && think <= 0) { think = .5; route = path(p, player); if (dist > 35) chasing = false; }
      if (!route.length) {
        chasing = false;
        const [x, z] = SPOTS[Math.random() * SPOTS.length | 0];
        route = path(p, { x, z });
        if (!route.length) return false;
      }
      const next = route[0], door = inDoor(next.x, next.z, 1.2);
      root.rotation.y = Math.atan2(next.x - p.x, next.z - p.z);
      if (door?.closed) {
        bash += dt;
        if ((step -= dt) <= 0) { step = 1.2; sfx('door_close', dist); }
        if (bash > 7) { door.closed = false; door.broken = true; bash = 0; sfx('door_open', dist); }
        return false;
      }
      bash = 0;
      const move = (chasing ? 8 : 4.5) * dt, gap = Math.hypot(next.x - p.x, next.z - p.z);
      if (gap <= move) { p.x = next.x; p.z = next.z; route.shift(); }
      else { p.x += (next.x - p.x) / gap * move; p.z += (next.z - p.z) / gap * move; }
      model.rotation.z = Math.sin(performance.now() / 160) * .04;
      if ((step -= dt) <= 0) { step = chasing ? .4 : .7; sfx('walk', dist); }
      return false;
    },
  };
}
