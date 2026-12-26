// AI animatronik: patroli, curiga, menyelidiki suara, mengejar, mencari, dobrak pintu.
import * as THREE from 'three';
import { path, sight, inDoor, walkable, room } from './world.js';
import { createRig } from './rig.js';
import { createStepper } from './step.js';

const SPOTS = [[10, -20], [45, -20], [-10, -47], [50, -47], [10, 12], [45, 16], [-12, 10], [74, -15]];
const FRAME = 1 / 12; // animasi patah-patah ala PS1
const STAND = 4.6; // jarak ke tengah pintu saat mendobrak
const SPEED = 3; // pengali kecepatan semua mode (turunkan bila terlalu sulit)
const rand = (a, b) => a + Math.random() * (b - a);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createEnemy(scene, model, clips, { sfx, bashDoor, stomp }) {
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
  const eye = new THREE.SpotLight(0xff2020, 600, 60, .7, .5, 1.2);
  eye.position.set(0, 9.5, 1);
  eye.target.position.set(0, 4, 14);
  // Bayangan mata: dinding dan pintu menahan cahayanya. Diperbarui ±15 fps.
  eye.castShadow = true;
  eye.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 256 : 512); eye.shadow.camera.near = .5; eye.shadow.camera.far = 80;
  eye.shadow.bias = -.001; eye.shadow.normalBias = .25; eye.shadow.autoUpdate = false;
  body.add(model);
  // Lampu mata tidak ikut disembunyikan: jumlah lampu berubah = semua shader dikompilasi ulang (patah-patah).
  root.add(body, eye, eye.target);
  scene.add(root);
  model.updateMatrixWorld(true);
  model.traverse(o => { // batas diperbesar supaya tetap benar saat lengan terentang, frustum culling tetap jalan
    if (!o.isSkinnedMesh) return;
    o.computeBoundingSphere(); o.boundingSphere.radius *= 2.5;
  });
  let active = false, shadowWait = 0;
  const light = on => { eye.intensity = on ? 600 : 0; };
  const rig = createRig(model, body);
  const stepper = createStepper(rig, root, body, () => { sfx('walk', root.position, { range: 60 }); stomp?.(root.position, .5); });

  let level = { speed: 1, range: 60, stun: 6 };
  let playerRoom, moves; // pelacak pindah ruangan saat dikejar
  let mode, route, goal, wait, stun, bash, step, speed, heading, suspicion, repath, lost, checks, clock, frame, twitch, lastSpot, spin, lean;
  let gaze, gazeHold, gazeKick, gazeTilt, glance, glanceWait, facing, pivot, idleYaw;
  let drama, act, alert, startleCd, swing, hits, struck, jerk, jerkT, scared;
  const headAt = new THREE.Vector3(), aimHead = new THREE.Vector3();
  const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  function go(point, next) {
    goal = { x: point.x, z: point.z };
    mode = next; wait = 0; route = path(root.position, goal);
  }
  function reset() {
    root.position.set(86, 0, -47.5);
    stepper.stop();
    mode = 'patrol'; route = []; goal = null; wait = 6; playerRoom = null; moves = 0; stun = bash = step = speed = suspicion = repath = lost = checks = clock = frame = twitch = spin = lean = 0;
    alert = startleCd = swing = hits = jerkT = scared = 0; struck = false; jerk = [0, 0, 0]; body.position.set(0, 0, 0);
    heading = -Math.PI / 2; lastSpot = -1;
    gaze = facing = idleYaw = heading; gazeHold = gazeKick = gazeTilt = glance = glanceWait = 0; pivot = null; root.rotation.y = heading; body.rotation.set(0, 0, 0); play('idle');
  }
  reset();

  // Patroli: kadang sengaja mendekati daerah pemain.
  function patrol(player) {
    const order = SPOTS.map((s, i) => i).filter(i => i !== lastSpot);
    if (Math.random() < .7) order.sort((a, b) => Math.hypot(SPOTS[a][0] - player.x, SPOTS[a][1] - player.z) - Math.hypot(SPOTS[b][0] - player.x, SPOTS[b][1] - player.z));
    lastSpot = order[Math.random() < .4 ? 0 : Math.random() * order.length | 0];
    const [x, z] = SPOTS[lastSpot];
    go({ x, z }, 'patrol');
  }
  // Berputar dengan percepatan dan perlambatan, bukan langsung menghadap.
  function turn(target, rate, dt) {
    const diff = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
    spin = THREE.MathUtils.damp(spin, THREE.MathUtils.clamp(diff * 5, -rate, rate), 9, dt);
    heading += spin * dt;
    return Math.abs(diff);
  }
  // Kedutan kepala: melompat ke sudut acak lalu diam sesaat.
  function twitching(dt, power, every) {
    if ((jerkT -= dt) <= 0) { jerkT = rand(every * .5, every * 1.5); jerk = [rand(-power, power), rand(-power, power), rand(-power, power)]; }
    return jerk;
  }
  // Menoleh ala burung: kepala melompat ke arah baru, kelewatan sedikit, lalu diam mematung.
  // gaze disimpan sebagai arah dunia, jadi kepala tetap terkunci saat badan berputar di bawahnya.
  function look(dt, yaw) {
    gazeHold -= dt;
    const diff = wrap(yaw - gaze);
    if (gazeHold > 0 || Math.abs(diff) < .2) return;
    gaze = yaw; gazeKick = Math.sign(diff) * .2; gazeTilt = rand(-.35, .35);
    gazeHold = rand(.18, .35);
    frame = FRAME; // tampil seketika, tidak menunggu giliran frame animasi
  }
  function addGaze(p) {
    const yaw = THREE.MathUtils.clamp(wrap(gaze - heading), -1.4, 1.4) + gazeKick;
    const [nx = 0, ny = 0, nz = 0] = p.neck ?? [], [hx = 0, hy = 0, hz = 0] = p.head ?? [];
    p.neck = [nx, ny + yaw * .35, nz];
    p.head = [hx, hy + yaw * .65, hz + gazeTilt];
    gazeKick = 0;
    return p;
  }
  function pose(kind, dt) {
    const s = Math.sin, t = clock;
    if (kind === 'run') { // membungkuk, menerjang, lengan mencakar, rahang mengatup-ngatup
      const [x, y, z] = twitching(dt, .55, .18), claw = s(t * 11) * .45;
      return {
        spine: [.38 + s(t * 14) * .06, s(t * 7) * .14, 0], neck: [-.2, 0, z * .5], head: [-.25 + x * .4, y, z],
        jaw: [.55 + s(t * 26) * .22, 0, 0], armL: [-1.25 + claw, 0, .35], armR: [-1.25 - claw, 0, -.35],
        foreL: [-.5 - claw * .5, 0, 0], foreR: [-.5 + claw * .5, 0, 0], earL: [x, 0, z], earR: [y, 0, -z],
      };
    }
    if (kind === 'alert') { // tersentak: kepala patah ke samping, rahang menganga
      const [x, y, z] = twitching(dt, .3, .09), k = Math.min(1, (.3 - alert) * 15);
      return {
        spine: [-.18 * k, 0, 0], neck: [0, 0, .35 * k], head: [-.3 * k + x, y, .55 * k + z], jaw: [.8 * k, 0, 0],
        armL: [-.3 * k, 0, .7 * k], armR: [-.3 * k, 0, -.7 * k], earL: [x * 2, 0, 0], earR: [y * 2, 0, 0],
      };
    }
    if (kind === 'bash') { // ancang-ancang (0-.55), hantam (.55-.68), mental balik
      const p = swing, wind = p < .55 ? THREE.MathUtils.smoothstep(p, 0, .5) : 0;
      const hit = p < .55 ? 0 : p < .68 ? (p - .55) / .13 : 1 - (p - .68) / .32;
      const [, , z] = twitching(dt, .35, .15);
      return {
        spine: [-.3 * wind + .55 * hit, 0, 0], head: [-.2 * wind + .1 * hit, 0, z], jaw: [.2 + .7 * hit, 0, 0],
        armL: [-2.5 * wind - 1.3 * hit, 0, .25], armR: [-2.5 * wind - 1.3 * hit, 0, -.25],
        foreL: [-.7 * wind, 0, 0], foreR: [-.7 * wind, 0, 0],
      };
    }
    if (kind === 'stun') return { spine: [.3, s(t * 23) * .2, 0], head: [.45, s(t * 31) * .4, 0], jaw: [.3, 0, 0], armL: [-2, 0, -.3], armR: [-2, 0, .3], foreL: [-1.2, 0, 0], foreR: [-1.2, 0, 0] };
    // berjalan / diam: kepala pelan menyapu, sesekali berkedut
    const [x, , z] = twitching(dt, .25, 1.1);
    return { spine: [.1, 0, 0], head: [x * .5, 0, z], jaw: [.14 + Math.max(0, s(t * 2.1)) * .12, 0, 0], earL: [x, 0, 0], earR: [z, 0, 0] };
  }
  // turnTo: arah hadap yang dituju dengan langkah kaki (null = tidak sedang putar di tempat).
  function animate(dt, rate, kind = 'walk', turnTo = null) {
    frame += dt;
    if (frame < FRAME) return;
    if (current) current.timeScale = rate;
    rig.restore();
    mixer.update(frame);
    root.updateMatrixWorld(true);
    const p = pose(kind, frame);
    rig.apply(kind === 'walk' || kind === 'run' || kind === 'alert' ? addGaze(p) : p);
    if (turnTo === null) { stepper.stop(); gaze = kind === 'bash' || kind === 'stun' ? heading : gaze; }
    else {
      heading = stepper.tick(frame, heading, turnTo);
      spin = 0;
    }
    root.rotation.y = heading;
    frame = 0;
  }
  // Mendengar sesuatu: menjerit dan tersentak sebelum bergerak.
  function startle() {
    if (startleCd > 0) return;
    startleCd = 6; alert = .3; jerkT = 0;
    sfx('alert', root.position, { range: 130, gain: 1.2 });
  }

  return {
    root, reset,
    eyeShadow: eye.shadow,
    get active() { return active; },
    show(on) { active = on; body.visible = on; light(on); if (on) eye.shadow.needsUpdate = true; },
    // Titik badan untuk deteksi senter UV: kepala, dada, pinggul, bahu kiri-kanan.
    parts() {
      const p = root.position, sx = Math.cos(heading) * 2, sz = -Math.sin(heading) * 2;
      rig.head.getWorldPosition(points[0]);
      points[1].set(p.x, 6, p.z); points[2].set(p.x, 3, p.z);
      points[3].set(p.x + sx, 6.5, p.z + sz); points[4].set(p.x - sx, 6.5, p.z - sz);
      return points;
    },
    stun() { alert = 0; stepper.stop(); pivot = null; body.position.z = 0; stun = level.stun; mode = 'search'; route = []; checks = 2; suspicion = speed = 0; goal = { x: root.position.x, z: root.position.z }; play('idle'); },
    setLevel(next) { level = next; eye.distance = next.range; },
    // true jika pemain di titik itu terlihat sekarang (jongkok lebih sulit dilihat)
    sees(player, crouched = false) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      const facing = (Math.sin(heading) * (player.x - p.x) + Math.cos(heading) * (player.z - p.z)) / (dist || 1);
      const range = level.range * (crouched ? .6 : 1);
      return stun <= 0 && dist < range && (facing > .25 || dist < (crouched ? 6 : 12)) && sight(p, player);
    },
    // Apakah dia sudah melihat pemain saat pemain mulai sembunyi (termasuk baru saja lolos dari pandangan).
    noticed(player, crouched) { return stun <= 0 && (this.sees(player, crouched) || (mode === 'chase' && lost < 1.5)); },
    // Ketahuan: datangi tempat sembunyi. theatrical = celingukan dulu sebelum menerkam.
    found(spot, theatrical) {
      alert = 0; drama = theatrical; act = 0;
      go(spot, 'hunt');
    },
    // Suara: diselidiki kalau cukup dekat dan dia tidak sedang mengejar.
    // running = suara lari, langsung dihampiri sambil berlari.
    hear(point, radius, running = false) {
      if (stun > 0 || mode === 'chase' || mode === 'hunt') return false;
      radius *= 1.5;
      if (Math.hypot(point.x - root.position.x, point.z - root.position.z) > radius) return false;
      if (running) { if (mode !== 'rush') startle(); go(point, 'rush'); return true; }
      if (mode === 'rush') return true; // suara pelan tidak mengalihkan dari suara lari
      if (mode === 'investigate' && goal && Math.hypot(point.x - goal.x, point.z - goal.z) < 4) return true;
      startle();
      go(point, 'investigate');
      return true;
    },
    // Desis TV: mengalihkan perhatian, kecuali dia sedang mengejar atau mendatangi persembunyian.
    distract(point) {
      if (stun > 0 || mode === 'chase' || mode === 'hunt') return false;
      suspicion = 0; startle(); go(point, 'investigate');
      return true;
    },
    lure(target) { if (stun <= 0 && mode !== 'hunt') { suspicion = 0; startle(); go(target, 'investigate'); } },
    // Jumpscare: kepala diletakkan tepat di depan kamera (at = mata pemain, dir = arah pandang datar).
    scare(dt, at, dir) {
      if (!scared) { stepper.stop(); mixer.stopAllAction(); rig.restore(); anims.idle?.reset().play(); jerkT = 0; }
      scared += dt; clock += dt;
      body.rotation.set(0, 0, 0); body.position.set(0, 0, 0);
      light(false);
      root.rotation.y = Math.atan2(-dir.x, -dir.z);
      rig.restore(); mixer.update(dt); root.updateMatrixWorld(true);
      const [x, y, z] = twitching(dt, .5, .06), open = Math.min(1, scared * 6);
      rig.apply({
        spine: [.3, y * .3, 0], neck: [-.1, 0, z * .4], head: [-.15 + x * .5, y * .6, z],
        jaw: [open * (.95 + Math.sin(clock * 34) * .3), 0, 0],
        armL: [-1.7 + x * .4, 0, .55], armR: [-1.7 - x * .4, 0, -.55], foreL: [-.6, 0, 0], foreR: [-.6, 0, 0],
        earL: [x, 0, z], earR: [y, 0, -z],
      });
      root.updateMatrixWorld(true);
      // Menerjang dari jauh, mundur sedikit, lalu menyambar lagi.
      const lunge = Math.min(1, scared / .16);
      const d = scared < 1.1 ? 11 - 6.2 * lunge * lunge : scared < 1.35 ? 4.8 + (scared - 1.1) * 6 : Math.max(3.4, 6.3 - (scared - 1.35) * 14);
      rig.head.getWorldPosition(headAt);
      aimHead.set(at.x + dir.x * d + y * .25, at.y - 1.05 + x * .25, at.z + dir.z * d + z * .25);
      root.position.add(aimHead.sub(headAt));
    },
    // true = pemain tertangkap
    update(dt, player, hidden, crouched = false) {
      const p = root.position, dist = Math.hypot(player.x - p.x, player.z - p.z);
      light(stun <= 0);
      if ((shadowWait -= dt) <= 0 && stun <= 0 && dist < 90) { shadowWait = 1 / (matchMedia('(pointer: coarse)').matches ? 8 : 15); eye.shadow.needsUpdate = true; }
      clock += dt;
      startleCd -= dt;
      if (stun > 0) {
        stun -= dt;
        swing = hits = 0;
        body.rotation.z = Math.sin(clock * 30) * .05;
        animate(dt, 1, 'stun');
        return false;
      }
      if (!hidden && dist < 4 && sight(p, player)) return true;

      // Curiga naik bertahap; makin dekat makin cepat ketahuan.
      const seen = !hidden && this.sees(player, crouched);
      suspicion = THREE.MathUtils.clamp(suspicion + dt * (seen ? (dist < 20 ? 12 : crouched ? 2.4 : 5) : -.4), 0, 1);
      if (seen && (suspicion >= 1 || mode === 'chase')) {
        if (mode !== 'chase') { sfx('door_open', p); repath = 0; }
        mode = 'chase'; lost = moves = 0; playerRoom = room(player);
      }
      // Pemain keluar dari persembunyian sebelum diterkam: kejar lagi.
      if (!hidden && mode === 'hunt') { mode = 'chase'; lost = moves = repath = 0; playerRoom = room(player); }
      if (hidden && mode === 'chase') { mode = 'search'; checks = 5; route = goal ? path(p, goal) : []; }

      if (alert > 0 && mode !== 'chase' && goal) {
        alert -= dt; speed = 0; play('idle');
        look(dt, Math.atan2(goal.x - p.x, goal.z - p.z));
        animate(dt, 2.5, 'alert');
        return false;
      }
      alert = 0;

      // Kejaran tidak pernah berhenti sendiri. Lolos hanya dengan sembunyi, atau saat tak terlihat
      // masuk ke satu ruangan lalu pindah lagi ke ruangan lain.
      if (mode === 'chase') {
        const now = room(player);
        if (seen) { lost = moves = 0; playerRoom = now; }
        else {
          lost += dt;
          if (now !== playerRoom) { playerRoom = now; moves++; }
        }
        if (moves >= 2 && lost > 2) { mode = 'search'; checks = 4; wait = .5; suspicion = 0; route = path(p, goal); }
        else {
          goal = { x: player.x, z: player.z };
          if ((repath -= dt) <= 0) { repath = .2; route = path(p, goal); }
          if (!route.length && walkable(p, goal)) route = [goal];
        }
      }

      if (mode === 'hunt' && (act > 0 || !route.length || (Math.hypot(goal.x - p.x, goal.z - p.z) < 6 && sight(p, goal)))) {
        if (!drama) return true;
        // Basa-basi: celingukan kiri-kanan, lalu pelan menoleh ke persembunyian dan menjerit.
        const face = Math.atan2(player.x - p.x, player.z - p.z), before = act;
        act += dt; speed = 0; play('idle');
        const looking = act < 3.5;
        const scan = looking ? face + Math.PI * .6 + Math.round(Math.sin(act * 1.8)) * 1.4 : face;
        look(dt, scan);
        body.rotation.set(0, 0, 0); body.position.z = 0;
        if (before < 3.5 && !looking) sfx('alert', p, { range: 130, gain: 1.2 });
        animate(dt, looking ? .6 : 2.5, looking ? 'walk' : 'alert', scan);
        return act > 4.6;
      }

      // Berdiri menatap arah pemain saat mulai curiga.
      if (mode !== 'chase' && seen && suspicion > .2) {
        const at = Math.atan2(player.x - p.x, player.z - p.z);
        look(dt, at); speed = 0;
        body.rotation.z = .12; play('idle'); animate(dt, .3, 'walk', gazeHold > .1 && !stepper.active ? null : at);
        return false;
      }
      body.position.z = THREE.MathUtils.damp(body.position.z, 0, 8, dt);
      // Kepala miring saat diam, berpindah halus.
      body.rotation.z = THREE.MathUtils.damp(body.rotation.z, route.length || mode === 'chase' ? 0 : lean, 8, dt);

      // Berhenti, melihat kiri-kanan, lalu menentukan tujuan baru.
      if (!route.length && mode !== 'chase' && mode !== 'hunt') {
        if (mode === 'rush') { mode = 'investigate'; wait = 0; }
        speed = 0; play('idle');
        if (wait <= 0) wait = mode === 'investigate' ? 1 : rand(.5, 1.2);
        wait -= dt;
        // Kepala menoleh dulu, sesaat kemudian badan menyusul dengan langkah.
        if ((twitch -= dt) <= 0) {
          twitch = rand(.8, 1.4); lean = rand(-.18, .18);
          idleYaw = heading + (Math.random() < .5 ? -1 : 1) * rand(.6, 1.4);
          gazeHold = 0; facing = twitch - .3;
        }
        look(dt, idleYaw);
        animate(dt, .6, 'walk', twitch < facing ? idleYaw : null);
        if (wait > 0) return false;
        if (mode === 'investigate') { mode = 'search'; checks = 4; }
        if (mode === 'search' && checks-- > 0 && goal) {
          route = path(p, { x: goal.x + rand(-10, 10), z: goal.z + rand(-10, 10) });
        } else patrol(player);
        return false;
      }

      // Potong jalur zig-zag: lompati titik yang bisa dicapai lurus.
      while (route.length > 1 && walkable(p, route[1])) route.shift();
      const next = route[0];
      if (!next) { play('idle'); look(dt, heading); animate(dt, 1); return false; }
      const door = inDoor(next.x, next.z, 1.2);
      const running = mode === 'chase' || mode === 'rush' || (mode === 'hunt' && !drama);
      // Titik yang terlalu dekat tidak dipakai untuk arah hadap (sudutnya melompat-lompat).
      const aimAt = route.length > 1 && Math.hypot(next.x - p.x, next.z - p.z) < .8 ? route[1] : next;
      const aimYaw = Math.atan2(aimAt.x - p.x, aimAt.z - p.z);
      // Belokan tajam saat jalan biasa: berhenti, noleh, lalu putar badan dengan langkah kaki.
      if (running || door?.closed) pivot = null;
      else if (pivot === null && Math.abs(wrap(aimYaw - heading)) > 1) { pivot = 0; gazeHold = 0; }
      if (pivot !== null) {
        look(dt, aimYaw);
        pivot += dt; speed = 0; play('idle');
        body.rotation.x = 0;
        animate(dt, 1, 'walk', pivot > .2 ? aimYaw : null);
        if (pivot > .2 && Math.abs(wrap(aimYaw - heading)) < .3) pivot = null;
        return false;
      }
      const off = turn(aimYaw, running ? 15 : 9, dt);
      root.rotation.y = heading;
      if (door?.closed) { // dobrak: beberapa hantaman sampai pintu terbanting terbuka (tidak jebol)
        speed = 0; play('idle'); stepper.stop(); gaze = heading;
        const [x0, x1, z0, z1] = door.box, rate = mode === 'chase' ? 3 : 2.5;
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = x1 - x0 < z1 - z0;
        // Berdiri pada jarak tetap tegak lurus pintu supaya telinga dan cakar tidak menembus.
        const sx = alongX ? cx + Math.sign(p.x - cx) * STAND : cx, sz = alongX ? cz : cz + Math.sign(p.z - cz) * STAND;
        p.x = THREE.MathUtils.damp(p.x, sx, 6, dt); p.z = THREE.MathUtils.damp(p.z, sz, 6, dt);
        turn(Math.atan2(cx - p.x, cz - p.z), 9, dt);
        root.rotation.y = heading;
        swing += dt * rate;
        if (swing >= 1) { swing -= 1; struck = false; }
        // Mundur saat ancang-ancang; maju sedikit saja saat menghantam supaya tidak menembus daun pintu.
        const lunge = swing < .55 ? -1.2 * THREE.MathUtils.smoothstep(swing, 0, .5) : swing < .68 ? -1.2 + (swing - .55) / .13 * 1.4 : .2 * (1 - (swing - .68) / .32);
        body.position.z = lunge; body.rotation.x = 0; body.rotation.z = 0;
        animate(dt, 4, 'bash');
        if (!struck && swing >= .68) {
          struck = true;
          const burst = ++hits >= (mode === 'chase' ? 5 : 6);
          sfx('door_close', p, { range: 130, gain: 1.6, rate: burst ? .6 : rand(.75, .95), through: true });
          bashDoor(door, burst);
          if (burst) { hits = swing = 0; sfx('door_open', p, { range: 100, through: true }); }
        }
        return false;
      }
      swing = hits = 0; struck = false;
      const top = (running ? 10 : mode === 'patrol' ? 4 : 5.5) * level.speed * SPEED;
      const aim = off > 1.3 ? top * .35 : top * (1 - off / 3);
      speed += THREE.MathUtils.clamp(aim - speed, -90 * dt, (running ? 42 : 15) * dt);
      // Sisa jarak diteruskan ke titik berikutnya supaya kecepatan tinggi tidak tertahan per frame.
      let move = speed * dt;
      while (move > 0 && route.length) {
        const n = route[0], gap = Math.hypot(n.x - p.x, n.z - p.z);
        if (inDoor(n.x, n.z, 1.2)?.closed) break;
        if (gap <= move) { p.x = n.x; p.z = n.z; route.shift(); move -= gap; }
        else { p.x += (n.x - p.x) / gap * move; p.z += (n.z - p.z) / gap * move; move = 0; }
      }
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, running ? .14 : 0, 6, dt);
      // Menoleh ke arah belokan berikutnya sebelum sampai di sudut; di jalan lurus sesekali melirik.
      const [n0, n1] = route;
      let lookAt = aimYaw;
      if (n1 && Math.hypot(n0.x - p.x, n0.z - p.z) < 8) lookAt = Math.atan2(n1.x - n0.x, n1.z - n0.z);
      else if (!running) {
        if ((glanceWait -= dt) <= 0) { glanceWait = rand(1.2, 2.6); glance = (Math.random() < .5 ? -1 : 1) * rand(.7, 1.2); gazeHold = 0; }
        if (glanceWait > .8) lookAt += glance;
      }
      look(dt, lookAt);
      play(running ? 'run' : 'walk');
      animate(dt, THREE.MathUtils.clamp(speed / (running ? 12 : 8), .6, 2.8), running ? 'run' : 'walk');
      if ((step -= dt) <= 0 && speed > 1) {
        step = running ? .22 : .4;
        sfx('walk', p, running ? { gain: 1.5, range: 90, rate: .85 } : { range: 60 });
        stomp?.(p, running ? .9 : .6);
      }
      return false;
    },
  };
}
