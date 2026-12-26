// Putar di tempat dengan langkah kaki: kaki tumpu tetap di lantai (IK dua tulang),
// kaki sisi arah putar melangkah ke samping dulu, lalu kaki satunya menyusul.
import * as THREE from 'three';

const TIME = .2; // detik per langkah
const LIFT = .9, WIDE = .8, DIP = .2; // tinggi angkat, lebar langkah samping, badan sedikit turun
const LEAD = .8, TRAIL = .4; // putaran maksimum (radian) per langkah
const UP = new THREE.Vector3(0, 1, 0);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createStepper(rig, root, body, onStep) {
  const legs = rig.legs.every(l => l.thigh && l.calf && l.foot) ? rig.legs : null;
  const feet = [0, 1].map(() => ({ pos: new THREE.Vector3(), from: new THREE.Vector3(), home: new THREE.Vector3(), yaw: 0 }));
  const to = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const dir = new THREE.Vector3(), pole = new THREE.Vector3(), knee = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const delta = new THREE.Quaternion(), parent = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  let active = false, swing = null, last = -1;

  const homeAt = (foot, yaw, side, out) => out.copy(foot.home).setX(foot.home.x + side).applyAxisAngle(UP, yaw).add(root.position);

  // Putar tulang dengan rotasi di ruang dunia.
  function spinBone(bone, q) {
    rig.keep(bone);
    bone.parent.getWorldQuaternion(parent);
    inverse.copy(parent).invert();
    bone.quaternion.premultiply(parent).premultiply(q).premultiply(inverse);
    bone.updateMatrixWorld(true);
  }

  function solve(leg, target) {
    leg.thigh.getWorldPosition(a); leg.calf.getWorldPosition(b); leg.foot.getWorldPosition(c);
    const upper = a.distanceTo(b), lower = b.distanceTo(c);
    dir.subVectors(target, a);
    const reach = THREE.MathUtils.clamp(dir.length(), Math.abs(upper - lower) + .01, upper + lower - .001);
    dir.normalize();
    // Arah tekuk lutut mengikuti pose animasi; kalau kaki lurus, lutut ke depan.
    pole.subVectors(b, a);
    u.subVectors(c, a).normalize();
    pole.addScaledVector(u, -pole.dot(u));
    if (pole.lengthSq() < 1e-4) pole.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const cos = THREE.MathUtils.clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1);
    knee.copy(a).addScaledVector(dir, cos * upper).addScaledVector(pole, Math.sqrt(1 - cos * cos) * upper);
    spinBone(leg.thigh, delta.setFromUnitVectors(u.subVectors(b, a).normalize(), v.subVectors(knee, a).normalize()));
    leg.calf.getWorldPosition(b); leg.foot.getWorldPosition(c);
    spinBone(leg.calf, delta.setFromUnitVectors(u.subVectors(c, b).normalize(), v.subVectors(target, b).normalize()));
  }

  // Pilih kaki berikutnya; null = kedua kaki sudah rapat dan badan sudah menghadap target.
  function next(heading, target) {
    const diff = wrap(target - heading);
    if (Math.abs(diff) > .12) {
      const side = Math.sign(diff), lead = Math.sign(feet[0].home.x) === side ? 0 : 1;
      const i = last === lead ? 1 - lead : lead;
      const max = i === lead ? LEAD : TRAIL;
      return { i, turn: THREE.MathUtils.clamp(diff, -max, max), side: i === lead ? side * WIDE : 0 };
    }
    const i = feet.findIndex(f => {
      homeAt(f, heading, 0, to);
      return Math.abs(wrap(f.yaw - heading)) > .15 || Math.hypot(to.x - f.pos.x, to.z - f.pos.z) > .25;
    });
    return i < 0 ? null : { i, turn: diff, side: 0 };
  }

  function stop() {
    active = false; swing = null; last = -1; body.position.y = 0;
  }

  return {
    stop,
    get active() { return active; },
    // Dipanggil tepat setelah pose animasi diterapkan. Mengembalikan arah hadap baru.
    tick(dt, heading, target) {
      if (!legs) return target;
      root.updateMatrixWorld(true);
      feet.forEach((f, i) => {
        legs[i].foot.getWorldPosition(f.home);
        root.worldToLocal(f.home).y -= body.position.y;
      });
      if (!active) {
        if (Math.abs(wrap(target - heading)) <= .12) return heading;
        active = true;
        feet.forEach((f, i) => { legs[i].foot.getWorldPosition(f.pos); f.yaw = heading; });
      }
      if (!swing) {
        const step = next(heading, target);
        if (!step) { stop(); return heading; }
        const f = feet[step.i];
        f.from.copy(f.pos);
        swing = { ...step, t: 0, start: heading, yaw: f.yaw };
      }
      const f = feet[swing.i];
      swing.t = Math.min(1, swing.t + dt / TIME);
      const e = swing.t * swing.t * (3 - 2 * swing.t), end = swing.start + swing.turn;
      heading = swing.start + swing.turn * e;
      homeAt(f, end, swing.side, to);
      f.pos.lerpVectors(f.from, to, e).y += Math.sin(Math.PI * e) * LIFT;
      f.yaw = swing.yaw + wrap(end - swing.yaw) * e;
      if (swing.t >= 1) { last = swing.i; swing = null; onStep?.(); }

      root.rotation.y = heading;
      body.position.y = -DIP;
      root.updateMatrixWorld(true);
      feet.forEach((foot, i) => {
        const bone = legs[i].foot;
        const keep = bone.getWorldQuaternion(new THREE.Quaternion());
        solve(legs[i], foot.pos);
        // Telapak tetap rata dan menghadap arah saat diinjakkan.
        bone.getWorldQuaternion(inverse).invert();
        keep.premultiply(delta.setFromAxisAngle(UP, wrap(foot.yaw - heading))).multiply(inverse);
        spinBone(bone, keep);
      });
      return heading;
    },
  };
}
