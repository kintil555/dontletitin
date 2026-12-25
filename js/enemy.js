// AI animatronik: patroli, curiga, menyelidiki suara, mengejar, mencari, dobrak pintu.
import * as THREE from 'three';
import { path, sight, inDoor, walkable } from './world.js';

const SPOTS = [[10, -20], [45, -20], [-10, -47], [50, -47], [10, 12], [45, 16], [-12, 10], [74, -15]];
const FRAME = 1 / 12; // animasi patah-patah ala PS1
const rand = (a, b) => a + Math.random() * (b - a);

export function createEnemy(scene, model, clips, sfx) {
  const mixer = new THREE.AnimationMixer(model), anims = {};
  for (const c of clips) anims[c.name.split('|').pop()] = mixer.clipAction(c);
  let current;
  const play = name => {
    const next = anims[name];
    if (!next || next === current) return;
    next.reset().fadeIn(.25).play(); current?.fadeOut(.25); current = next;
  };
  const root = new THREE.Group(), body = new THREE.Group();
  const box = new THREE.Box3().setFromObject(model), k = 11 / (box.max.y - box.min.y);
  model.scale.multiplyScalar(k);
  model.position.y = -box.min.y * k;
  const eye = new THREE.SpotLight(0xff2020, 600, 30, .4, .5, 1.2);
  eye.position.set(0, 9.5, 1);
  eye.target.position.set(0, 4, 14);
  body.add(model);
  root.add(body, eye, eye.target);
  scene.add(root);

  let level = { speed: 1, range: 24, stun: 6 };
  let mode, route, goal, wait, stun, bash, step, speed, heading, suspicion, repath, lost, checks, clock, frame, twitch, lastSpot;

  function go(point, next) {
    goal = { x: point.x, z: point.z };
    mode = next; wait = 0; route = path(root.position, goal);
  }
  function reset() {
    root.position.set(86, 0, -47.5);
    mode = 'patrol'; route = []; goal = null; wait = 2; stun = bash = step = speed = suspicion = repath = lost = checks = clock = frame = twitch = 0;
    heading = -Math.PI / 2; lastSpot = -1; root.rotation.y = heading; body.rotation.set(0, 0, 0); play('idle');
  }
  reset();

  // Patroli: kadang sengaja mendekati daerah pemain.
  function patrol(player) {
    const order = SPOTS.map((s, i) => i).filter(i => i !== lastSpot);
    if (Math.random() < .4) order.sort((a, b) => Math.hypot(SPOTS[a][0] - player.x, SPOTS[a][1] - player.z) - Math.hypot(SPOTS[b][0] - player.x, SPOTS[b][1] - player.z));
    lastSpot = order[Math.random() < .4 ? 0 : Math.random() * order.length | 0];
    const [x, z] = SPOTS[lastSpot];
    go({ x, z }, 'patrol');
  }
  function turn(target, rate, dt) {
    const diff = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
    heading += THREE.MathUtils.clamp(diff, -rate * dt, rate * dt);
    return Math.abs(diff);
  }
  function animate(dt, rate) {
    frame += dt;
    if (frame < FRAME) return;
    if (current) current.timeScale = rate;
    mixer.update(frame); frame = 0;
  }

  return {
    root, reset,
    stun() { stun = level.stun; mode = 'search'; route = []; checks = 2; suspicion = speed = 0; goal = { x: root.position.x, z: root.position.z }; play('idle'); },
    setLevel(next) { level = next; },
    // true jika pemain di titik itu terlihat sekarang (jongkok lebih sulit dilihat)
    sees(player, crouched = false) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      const facing = (Math.sin(heading) * (player.x - p.x) + Math.cos(heading) * (player.z - p.z)) / (dist || 1);
      const range = level.range * (crouched ? .6 : 1);
      return stun <= 0 && dist < range && (facing > .75 || dist < (crouched ? 4.5 : 7)) && sight(p, player);
    },
    // Suara: diselidiki kalau cukup dekat dan dia tidak sedang mengejar.
    hear(point, radius) {
      if (stun > 0 || mode === 'chase') return false;
      if (Math.hypot(point.x - root.position.x, point.z - root.position.z) > radius) return false;
      if (mode === 'investigate' && goal && Math.hypot(point.x - goal.x, point.z - goal.z) < 4) return true;
      go(point, 'investigate');
      return true;
    },
    lure(target) { if (stun <= 0) { suspicion = 0; go(target, 'investigate'); } },
    // true = pemain tertangkap
    update(dt, player, hidden, crouched = false) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      eye.visible = stun <= 0;
      clock += dt;
      if (stun > 0) {
        stun -= dt;
        body.rotation.z = Math.sin(clock * 30) * .05;
        animate(dt, 1);
        return false;
      }
      if (!hidden && dist < 4 && sight(p, player)) return true;

      // Curiga naik bertahap; makin dekat makin cepat ketahuan.
      const seen = !hidden && this.sees(player, crouched);
      suspicion = THREE.MathUtils.clamp(suspicion + dt * (seen ? (dist < 10 ? 4 : crouched ? .8 : 1.6) : -.4), 0, 1);
      if (seen && (suspicion >= 1 || mode === 'chase')) {
        if (mode !== 'chase') { sfx('door_open', dist, p); repath = 0; }
        mode = 'chase'; lost = 0; goal = { x: player.x, z: player.z };
      }
      if (hidden && mode === 'chase') { mode = 'search'; checks = 3; route = goal ? path(p, goal) : []; }

      if (mode === 'chase') {
        if (!seen) lost += dt;
        if ((repath -= dt) <= 0) { repath = .4; route = path(p, goal); }
        if (lost > 1 && !route.length) { mode = 'search'; checks = 3; wait = 1.5; }
      }

      // Berdiri menatap arah pemain saat mulai curiga.
      if (mode !== 'chase' && seen && suspicion > .2) {
        turn(Math.atan2(player.x - p.x, player.z - p.z), 3, dt);
        root.rotation.y = heading; speed = 0;
        body.rotation.z = .12; play('idle'); animate(dt, .3);
        return false;
      }
      body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 8, dt);

      // Berhenti, melihat kiri-kanan, lalu menentukan tujuan baru.
      if (!route.length && mode !== 'chase') {
        speed = 0; play('idle');
        if (wait <= 0) wait = mode === 'investigate' ? 3 : rand(1.5, 3.5);
        wait -= dt;
        heading += Math.cos(clock * 2.2) * 1.6 * dt;
        root.rotation.y = heading;
        if ((twitch -= dt) <= 0) { twitch = rand(.6, 2); body.rotation.z = rand(-.18, .18); }
        animate(dt, .6);
        if (wait > 0) return false;
        if (mode === 'investigate') { mode = 'search'; checks = 2; }
        if (mode === 'search' && checks-- > 0 && goal) {
          route = path(p, { x: goal.x + rand(-10, 10), z: goal.z + rand(-10, 10) });
        } else patrol(player);
        return false;
      }

      // Potong jalur zig-zag: lompati titik yang bisa dicapai lurus.
      while (route.length > 1 && walkable(p, route[1])) route.shift();
      const next = route[0];
      if (!next) { play('idle'); animate(dt, 1); return false; }
      const door = inDoor(next.x, next.z, 1.2);
      const off = turn(Math.atan2(next.x - p.x, next.z - p.z), mode === 'chase' ? 7 : 3.5, dt);
      root.rotation.y = heading;
      if (door?.closed) {
        speed = 0; play('idle'); animate(dt, 2);
        bash += dt;
        body.rotation.x = Math.max(0, Math.sin(clock * 9)) * .15;
        if ((step -= dt) <= 0) { step = 1.2; sfx('door_close', dist, p); }
        if (bash > (mode === 'chase' ? 5 : 7)) { door.closed = false; door.broken = true; bash = 0; sfx('door_open', dist, p); }
        return false;
      }
      bash = 0;
      const top = (mode === 'chase' ? 10 : mode === 'patrol' ? 4 : 5.5) * level.speed;
      const aim = off > 1.3 ? .5 : top * (1 - off / 3);
      speed += THREE.MathUtils.clamp(aim - speed, -30 * dt, (mode === 'chase' ? 9 : 5) * dt);
      const move = speed * dt, gap = Math.hypot(next.x - p.x, next.z - p.z);
      if (gap <= move) { p.x = next.x; p.z = next.z; route.shift(); }
      else { p.x += (next.x - p.x) / gap * move; p.z += (next.z - p.z) / gap * move; }
      const running = mode === 'chase';
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, running ? .14 : 0, 6, dt);
      play(running ? 'run' : 'walk');
      animate(dt, THREE.MathUtils.clamp(speed / (running ? 9 : 4.5), .4, 1.6));
      if ((step -= dt) <= 0) { step = running ? .4 : .75; sfx('walk', dist, p); }
      return false;
    },
  };
}
