// Bidikan interaksi: cari objek di tengah layar, lalu tampilkan prompt "[ E ]" di atasnya.
import * as THREE from 'three';

const CURVE = new THREE.Vector2(.045, .07); // sama dengan distorsi layar cembung di retro.js

export function createFocus({ house, camera, retro }) {
  const el = document.getElementById('prompt'), keyEl = el.querySelector('span'), textEl = el.querySelector('small');
  const ray = new THREE.Raycaster(), centre = new THREE.Vector2(), box = new THREE.Box3(), part = new THREE.Box3(), top = new THREE.Vector3();
  let current = null, shown = '';

  return {
    get current() { return current; },
    // Target pertama yang terkena sinar (dinding otomatis menghalangi). hit = objek yang bisa dibidik.
    pick(targets, extras) {
      camera.updateMatrixWorld();
      ray.setFromCamera(centre, camera); ray.far = 10;
      const first = ray.intersectObjects([house, ...extras], true).find(h => h.object.visible);
      for (let o = first?.object; o; o = o.parent) {
        const found = targets.find(t => t.hit.includes(o) && first.distance <= t.range);
        if (found) return found;
      }
      return null;
    },
    set(target) {
      current = target;
      retro.setOutline(target?.glow ?? []);
      const id = target ? `${target.key}|${target.label}` : '';
      if (id === shown) return;
      shown = id;
      el.hidden = !target;
      if (!target) return;
      keyEl.textContent = target.key; textEl.textContent = target.label;
      el.classList.remove('open'); void el.offsetWidth; el.classList.add('open'); // ulang animasi membuka
    },
    // Letakkan prompt di atas objek (dipanggil tiap frame).
    place() {
      if (!current) return;
      box.makeEmpty();
      for (const o of current.glow) box.union(part.setFromObject(o));
      let x = 0, y = -.25; // tanpa objek: di bawah titik bidik
      if (!box.isEmpty()) {
        box.getCenter(top); top.y = box.max.y; top.project(camera);
        if (top.z < 1) {
          x = top.x / (1 + CURVE.x * top.y * top.y);
          y = top.y / (1 + CURVE.y * top.x * top.x) + .09;
        }
      }
      el.style.left = `${(THREE.MathUtils.clamp(x, -.7, .7) + 1) * 50}%`;
      el.style.top = `${(1 - THREE.MathUtils.clamp(y, -.5, .7)) * 50}%`;
    },
  };
}
