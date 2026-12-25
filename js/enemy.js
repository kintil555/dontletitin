// AI animatronik: patroli antar ruangan, sorot mata, dobrak pintu, kejar.
import * as THREE from 'three';
import { path, sight, inDoor } from './world.js';

const SPOTS = [[10, -20], [45, -20], [-10, -47], [50, -47], [10, 12], [45, 16], [-12, 10], [74, -15]];

export function createEnemy(scene, model, clips, sfx) {
  const mixer = new THREE.AnimationMixer(model), anims = {};
  for (const c of clips) anims[c.name.split('|').pop()] = mixer.clipAction(c);
  let current;
  const play = name => {
    const next = anims[name];
    if (!next || next === current) return;
    next.reset().fadeIn(.3).play(); current?.fadeOut(.3); current = next;
  };
  const root = new THREE.Group();
  const box = new THREE.Box3().setFromObject(model), k = 11 / (box.max.y - box.min.y);
  model.scale.multiplyScalar(k);
  model.position.y = -box.min.y * k;
  const eye = new THREE.SpotLight(0xff2020, 600, 30, .4, .5, 1.2);
  eye.position.set(0, 9.5, 1);
  eye.target.position.set(0, 4, 14);
  root.add(model, eye, eye.target);
  scene.add(root);
  let route = [], stun = 0, bash = 0, think = 0, step = 0, lure = 0, chasing = false;
  let level = { speed: 1, range: 24, stun: 6 };

  const reset = () => { root.position.set(86, 0, -47.5); route = []; stun = bash = lure = 0; chasing = false; play('idle'); };
  reset();

  return {
    root, reset,
    stun() { stun = level.stun; chasing = false; route = []; play('idle'); },
    setLevel(next) { level = next; },
    // true jika pemain di titik itu terlihat sekarang (dipakai saat bersembunyi)
    sees(player) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      const facing = (Math.sin(root.rotation.y) * (player.x - p.x) + Math.cos(root.rotation.y) * (player.z - p.z)) / (dist || 1);
      return stun <= 0 && dist < level.range && (facing > .85 || dist < 7) && sight(p, player);
    },
    lure(target) {
      if (stun > 0) return;
      route = path(root.position, target); lure = 8; chasing = false;
    },
    // true = pemain tertangkap
    update(dt, player, hidden) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      eye.visible = stun <= 0;
      mixer.update(dt);
      lure -= dt;
      if (stun > 0) { stun -= dt; return false; }
      // Saat teralihkan, dia hanya sadar kalau pemain sangat dekat.
      const seen = !hidden && this.sees(player) && (lure <= 0 || dist < 6);
      if (seen) { chasing = true; lure = 0; }
      if (!hidden && dist < 4 && sight(p, player)) return true;
      if (hidden) chasing = false;
      think -= dt;
      if (chasing && think <= 0) { think = .5; route = path(p, player); if (dist > 35) chasing = false; }
      if (!route.length) {
        chasing = false;
        const [x, z] = SPOTS[Math.random() * SPOTS.length | 0];
        route = path(p, { x, z });
        if (!route.length) { play('idle'); return false; }
      }
      const next = route[0], door = inDoor(next.x, next.z, 1.2);
      root.rotation.y = Math.atan2(next.x - p.x, next.z - p.z);
      if (door?.closed) {
        play('idle');
        bash += dt;
        if ((step -= dt) <= 0) { step = 1.2; sfx('door_close', dist, p); }
        if (bash > 7) { door.closed = false; door.broken = true; bash = 0; sfx('door_open', dist, p); }
        return false;
      }
      bash = 0;
      const move = (chasing ? 8 : 4.5) * level.speed * dt, gap = Math.hypot(next.x - p.x, next.z - p.z);
      if (gap <= move) { p.x = next.x; p.z = next.z; route.shift(); }
      else { p.x += (next.x - p.x) / gap * move; p.z += (next.z - p.z) / gap * move; }
      play(chasing ? 'run' : 'walk');
      if ((step -= dt) <= 0) { step = chasing ? .4 : .7; sfx('walk', dist, p); }
      return false;
    },
  };
}
