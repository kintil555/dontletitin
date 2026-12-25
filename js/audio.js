// Audio 3D: volume dan arah mengikuti jarak (HRTF), suara di balik dinding atau pintu tertutup teredam.
import { sight } from './world.js';

const FILES = ['door_open', 'door_close', 'walk', 'jumpscare', 'alert', 'tv'];

export function createAudio(volume) {
  const ac = new AudioContext(), master = ac.createGain(), sounds = {}, live = new Set();
  const ear = { x: 0, y: 8, z: 0 };
  master.gain.value = volume;
  master.connect(ac.destination);
  const ready = Promise.all(FILES.map(async n => {
    sounds[n] = await ac.decodeAudioData(await (await fetch(`assets/${n}.mp3`)).arrayBuffer());
  })).catch(err => console.warn('Suara gagal dimuat', err));

  const place = (node, at, y) => {
    if (node.positionX) { node.positionX.value = at.x; node.positionY.value = y; node.positionZ.value = at.z; }
    else node.setPosition(at.x, y, at.z); // Firefox lama
  };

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
      return src;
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
