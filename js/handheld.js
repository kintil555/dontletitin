// Kamera genggam: getaran tangan berlapis, napas, goyang langkah, dan jeda saat menoleh.
// Hanya menambah offset setelah kamera diposisikan, jadi arah jalan dan input tidak berubah.

const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
// Value noise 1D yang mulus, rentang -1..1.
function noise(t) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return hash(i) + (hash(i + 1) - hash(i)) * u;
}
// Dua lapis frekuensi: ayunan lengan (lambat) dan koreksi (sedang). Tanpa getar cepat karena bikin pusing.
const layered = (t, seed) => noise(t * .7 + seed) * .75 + noise(t * 1.8 + seed + 31.7) * .25;

export function createHandheld() {
  let time = 0, breath = 0, move = 0, lagYaw = 0, lagPitch = 0, lastYaw = null, lastPitch = 0;
  let followForward = 0, followSide = 0, low = 0;
  // Menyimpang berlawanan arah toleh, lalu menyusul.
  const lag = (value, delta, dt) => Math.max(-.04, Math.min(.04, value - delta * .25)) * Math.exp(-11 * dt);

  return {
    // motion: 0 diam, ~1 jalan, 1.3 lari. strength: pengaturan pemain (0 = mati). dt 0 = beku (jeda).
    apply(camera, { dt, yaw, pitch, motion, stepPhase, strength, forward = 0, side = 0, crouched = false, heightVel = 0 }) {
      if (lastYaw === null) { lastYaw = yaw; lastPitch = pitch; }
      if (dt > 0) {
        move += (motion - move) * (1 - Math.exp(-5 * dt));
        time += dt * (1 + move * .6); // bergerak = ayunan sedikit lebih cepat
        breath += dt * (1.6 + move * 2.4);
        lagYaw = lag(lagYaw, Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw)), dt);
        lagPitch = lag(lagPitch, pitch - lastPitch, dt);
        lastYaw = yaw; lastPitch = pitch;
        const follow = 1 - Math.exp(-4 * dt);
        followForward += (forward - followForward) * follow;
        followSide += (side - followSide) * follow;
        low += ((crouched ? 1 : 0) - low) * follow;
      }
      // Posisi jongkok kurang stabil: getaran sedikit lebih besar.
      const amp = (1 + move * .6 + low * .3) * strength, inhale = Math.sin(breath);
      const step = Math.sin(stepPhase * 2) * move * strength; // dua hentakan per siklus langkah
      const sway = { yaw: lagYaw * strength, pitch: lagPitch * strength };

      // Pedoman kenyamanan: miring (roll) paling memicu mual, jadi dibuat paling kecil.
      // Inersia badan: mengangguk saat mengerem/melaju, miring tipis saat berhenti menyamping.
      camera.rotation.x += (forward - followForward) * .0035 * strength;
      camera.rotation.z += (side - followSide) * .0012 * strength;
      // Jongkok/berdiri: pandangan ikut terayun selama badan bergerak naik-turun.
      camera.rotation.x += heightVel * .0028 * strength;
      camera.rotation.z += heightVel * .0005 * strength + Math.cos(stepPhase) * low * move * .004 * strength;

      // Ayunan pandangan kecil; rasa "digenggam" terutama dari geser posisi, langkah, dan senter.
      const driftYaw = layered(time, 13.1), driftPitch = layered(time, 0);
      camera.rotation.x += driftPitch * .008 * amp + inhale * .003 * strength + step * .0045 + sway.pitch;
      camera.rotation.y += driftYaw * .009 * amp + sway.yaw;
      camera.rotation.z += layered(time, 27.9) * .0025 * amp + Math.cos(stepPhase) * move * .0025 * strength;
      camera.translateX(layered(time, 41.3) * .07 * amp);
      camera.translateY(layered(time, 59.7) * .05 * amp + inhale * .035 * strength);
      // Senter bergerak lebih banyak daripada pandangan: terasa, tapi dunia tetap stabil.
      sway.handYaw = sway.yaw * 1.5 + driftYaw * .03 * amp;
      sway.handPitch = sway.pitch * 1.5 + driftPitch * .025 * amp + step * .02;
      return sway;
    },
  };
}
