// Audio 3D: volume dan arah mengikuti jarak (HRTF), suara di balik dinding atau pintu tertutup teredam.
import { sight } from './world.js';

const FILES = ['door_open', 'door_close', 'walk', 'jumpscare', 'alert', 'tv', 'distortion', 'door_shut', 'door_creak.wav', 'door_latch.wav'];

export function createAudio(volume) {
  const ac = new AudioContext(), master = ac.createGain(), sounds = {}, live = new Set();
  const ear = { x: 0, y: 8, z: 0 };
  master.gain.value = volume;
  master.connect(ac.destination);
  const ready = Promise.all(FILES.map(async n => {
    const [key, ext = 'mp3'] = n.split('.');
    sounds[key] = await ac.decodeAudioData(await (await fetch(`assets/${key}.${ext}`)).arrayBuffer());
  })).catch(err => console.warn('Suara gagal dimuat', err));

  // Suara sintetis (tanpa berkas): desis TV, napas berat, dan megap-megap.
  const synth = (sec, sample) => {
    const buffer = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = sample(i / ac.sampleRate, i / data.length);
    return buffer;
  };
  const white = () => Math.random() * 2 - 1;
  const smooth = k => { let low = 0; return () => low += (white() - low) * k; }; // lowpass sederhana
  const air = smooth(.08), sharp = smooth(.25);
  sounds.static = synth(5, (t, k) => white() * (.3 + .1 * Math.sin(t * 37)) * (Math.random() < .002 ? 3 : 1) * Math.min(1, t * 20, (1 - k) * 20));
  sounds.breath = synth(1.4, (t, k) => air() * Math.sin(Math.PI * k) ** 2 * 1.8);
  sounds.gasp = synth(1.1, (t, k) => sharp() * Math.min(1, t * 14) * (1 - k) ** 1.5 * 2);

  const place = (node, at, y) => {
    if (node.positionX) { node.positionX.value = at.x; node.positionY.value = y; node.positionZ.value = at.z; }
    else node.setPosition(at.x, y, at.z); // Firefox lama
  };

  const creaks = [];
  return {
    ac, master, ready,
    // at kosong = suara 2D (milik pemain sendiri). range = jarak saat suara hilang.
    play(name, at, { gain = 1, range = 70, rate = 1, through = false, loop = false } = {}) {
      if (!sounds[name]) return;
      const src = ac.createBufferSource(), level = ac.createGain();
      src.buffer = sounds[name]; src.loop = loop; src.playbackRate.value = rate; level.gain.value = gain;
      let node = src.connect(level), panner;
      if (at) {
        if (!through && !sight(ear, at)) {
          const muffle = ac.createBiquadFilter();
          muffle.type = 'lowpass'; muffle.frequency.value = 1600;
          node = node.connect(muffle);
        }
        panner = new PannerNode(ac, { panningModel: 'HRTF', distanceModel: 'linear', refDistance: 4, maxDistance: range, rolloffFactor: 1 });
        place(panner, at, 7);
        node = node.connect(panner);
        const entry = { panner, at };
        live.add(entry);
        src.onended = () => live.delete(entry);
      }
      node.connect(master);
      src.start();
      src.level = level;
      return src;
    },
    // Derit pintu: dipanggil tiap frame. Keras dan nadanya mengikuti kecepatan sudut, lamanya mengikuti gerak pintu.
    creak(id, at, speed) {
      const moving = speed > .08, t = ac.currentTime, k = Math.min(1, speed / 4);
      let c = creaks[id];
      if (moving) {
        if (!c) {
          const src = this.play('door_creak', at, { gain: 0, loop: true, through: true });
          if (!src) return;
          c = creaks[id] = { src };
        }
        c.last = t;
      }
      if (!c) return;
      const g = c.src.level.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(moving ? .1 + .45 * Math.sqrt(k) : 0, t, moving ? .05 : .07); // fade masuk / keluar
      g.setTargetAtTime(0, t + .15, .07); // tetap meredup kalau pembaruan berhenti
      if (moving) c.src.playbackRate.setTargetAtTime(.7 + .55 * k, t, .06);
      if (t - c.last > .5) { c.src.stop(); delete creaks[id]; }
    },
    // Posisi dan arah pendengar; sumber yang bergerak ikut diperbarui.
    listen(pos, y, yaw) {
      ear.x = pos.x; ear.y = y; ear.z = pos.z;
      const l = ac.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      if (l.positionX) {
        place(l, ear, y);
        l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz;
        l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
      } else { l.setPosition(ear.x, y, ear.z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
      for (const { panner, at } of live) place(panner, at, 7);
    },
  };
}
