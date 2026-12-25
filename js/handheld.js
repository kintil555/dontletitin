// Kamera genggam: getaran tangan berlapis, napas, goyang langkah, dan jeda saat menoleh.
// Hanya menambah offset setelah kamera diposisikan, jadi arah jalan dan input tidak berubah.

const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
// Value noise 1D yang mulus, rentang -1..1.
function noise(t) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return hash(i) + (hash(i + 1) - hash(i)) * u;
}
// Tiga lapis frekuensi: ayunan lengan (lambat), koreksi (sedang), tremor (cepat).
const layered = (t, seed) => noise(t * .45 + seed) * .65 + noise(t * 1.7 + seed + 31.7) * .27 + noise(t * 6.5 + seed + 77.3) * .08;

export function createHandheld() {
  let time = 0, breath = 0, move = 0, lagYaw = 0, lagPitch = 0, lastYaw = null, lastPitch = 0;
  let followForward = 0, followSide = 0, low = 0;
  // Menyimpang berlawanan arah toleh, lalu menyusul.
  const lag = (value, delta, dt) => Math.max(-.07, Math.min(.07, value - delta * .35)) * Math.exp(-9 * dt);

  return {
    // motion: 0 diam, ~1 jalan, 1.3 lari. strength: pengaturan pemain (0 = mati). dt 0 = beku (jeda).
    apply(camera, { dt, yaw, pitch, motion, stepPhase, strength, forward = 0, side = 0, crouched = false, heightVel = 0 }) {
      if (lastYaw === null) { lastYaw = yaw; lastPitch = pitch; }
      if (dt > 0) {
        move += (motion - move) * (1 - Math.exp(-5 * dt));
        time += dt * (1 + move * 1.4); // bergerak = getaran lebih cepat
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
      const amp = (1 + move * 1.3 + low * .45) * strength, inhale = Math.sin(breath);
      const step = Math.sin(stepPhase * 2) * move * strength; // dua hentakan per siklus langkah
      const sway = { yaw: lagYaw * strength, pitch: lagPitch * strength };

      // Inersia badan: mengangguk saat mengerem/melaju, miring saat berhenti menyamping.
      camera.rotation.x += (forward - followForward) * .006 * strength;
      camera.rotation.z += (side - followSide) * .004 * strength;
      // Jongkok/berdiri: pandangan ikut terayun selama badan bergerak naik-turun.
      camera.rotation.x += heightVel * .004 * strength;
      camera.rotation.z += heightVel * .0022 * strength + Math.cos(stepPhase) * low * move * .012 * strength;

      // Rotasi dominan (seperti operator kamera sungguhan), posisi hanya sedikit.
      camera.rotation.x += layered(time, 0) * .014 * amp + inhale * .004 * strength + step * .005 + sway.pitch;
      camera.rotation.y += layered(time, 13.1) * .016 * amp + sway.yaw;
      camera.rotation.z += layered(time, 27.9) * .011 * amp + Math.cos(stepPhase) * move * .006 * strength;
      camera.translateX(layered(time, 41.3) * .07 * amp);
      camera.translateY(layered(time, 59.7) * .05 * amp + inhale * .035 * strength);
      return sway;
    },
  };
}
