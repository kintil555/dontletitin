// Pola sorot senter: titik panas di tengah, cincin gelap dan terang dari reflektor, tepi memudar, lensa agak kotor.
import * as THREE from 'three';

const SIZE = 256;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);
// Value noise 2D, rentang 0..1.
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(i, j), hash(i + 1, j), u), THREE.MathUtils.lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const ring = (r, at, width) => Math.exp(-(((r - at) / width) ** 2));

export function createCookie() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = (i + .5) / SIZE * 2 - 1, y = (j + .5) / SIZE * 2 - 1;
    // Cincin tidak bulat sempurna, seperti reflektor murah.
    const r = Math.hypot(x, y) * (1 + (noise(x * 2.5 + 9, y * 2.5 + 3) - .5) * .09);
    const hot = 1 - smooth(.12, .4, r);
    const spill = .42 * (1 - smooth(.72, .98, r));
    let v = spill + hot * .58 - ring(r, .42, .07) * .12 + ring(r, .63, .06) * .24 + ring(r, .82, .025) * .08;
    v *= .86 + noise(x * 9, y * 9) * .2 + noise(x * 34 + 5, y * 34 + 7) * .08; // bercak lensa
    v = THREE.MathUtils.clamp(v, 0, 1) * (1 - smooth(.92, 1, r));
    const warm = smooth(.2, .8, r); // tepi sedikit lebih kekuningan
    data.set([v * 255, v * (1 - warm * .05) * 255, v * (1 - warm * .14) * 255, 255], (j * SIZE + i) * 4);
  }
  const map = new THREE.DataTexture(data, SIZE, SIZE);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
