// Grid tabrakan (dibuat dari geometri rumah.glb), pintu, dan pathfinding.
const grid = await (await fetch('assets/grid.json')).json();
const { x0, z0, s } = grid, H = grid.rows.length, W = grid.rows[0].length;
const col = x => Math.floor((x - x0) / s), row = z => Math.floor((z - z0) / s);
export const wall = (x, z) => grid.rows[row(z)]?.[col(x)] !== '.';

export const doors = [
  { node: 'Animated_Interior_Door', name: 'pintu kamar', box: [15.2, 19.5, -1.9, .1] },
  { node: 'Animated_Interior_Door001', name: 'pintu ruang komputer', box: [52.4, 56.7, -1.9, .1] },
  { node: 'Pintu_KamarMandi', name: 'pintu kamar mandi', box: [63.2, 65.2, -14.1, -9.9] },
  { node: 'Pintu_Depan', name: 'pintu depan', box: [80.8, 82.8, -49.7, -45.4] },
].map(d => ({ ...d, closed: d.node === 'Pintu_Depan', angle: 0 }));

export const inDoor = (x, z, pad = 0) => doors.find(({ box: [a, b, c, d] }) =>
  x > a - pad && x < b + pad && z > c - pad && z < d + pad);

// Nama ruangan dari posisi (dipakai AI untuk tahu pemain sudah pindah ruangan).
export const room = ({ x, z }) => z < -39 ? 'lorong' : x >= 63 ? 'belakang' : z < -1 ? 'keluarga'
  : x < -3 ? 'dapur' : x < 24 ? 'kamar' : 'komputer';

export function free(x, z, r = .7) {
  for (const dx of [-r, 0, r]) for (const dz of [-r, 0, r]) if (wall(x + dx, z + dz)) return false;
  return !inDoor(x, z, r)?.closed;
}

export function sight(a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (s / 2));
  for (let i = 1; i < n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
    if (wall(x, z) || inDoor(x, z)?.closed) return false;
  }
  return true;
}

const OPEN = Uint8Array.from({ length: W * H }, (_, n) => {
  const c = n % W, r = n / W | 0;
  return [-1, 0, 1].every(i => [-1, 0, 1].every(j => grid.rows[r + i]?.[c + j] === '.')) ? 1 : 0;
});

// BFS; pintu tertutup dianggap bisa dilewati karena animatronik akan mendobraknya.
export function path(from, to) {
  const id = (c, r) => r * W + c, open = (c, r) => c >= 0 && r >= 0 && c < W && r < H && OPEN[r * W + c];
  const start = id(col(from.x), row(from.z)), goal = id(col(to.x), row(to.z));
  const prev = new Map([[start, start]]), queue = [start];
  let best = start, bestD = Infinity;
  for (let h = 0; h < queue.length; h++) {
    const n = queue[h], c = n % W, r = n / W | 0, d = Math.hypot(c - goal % W, r - (goal / W | 0));
    if (d < bestD) { best = n; bestD = d; }
    if (n === goal) break;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const m = id(c + i, r + j);
      if (!prev.has(m) && open(c + i, r + j)) { prev.set(m, n); queue.push(m); }
    }
  }
  const out = [];
  for (let n = best; n !== start; n = prev.get(n)) out.push({ x: x0 + (n % W + .5) * s, z: z0 + ((n / W | 0) + .5) * s });
  return out.reverse();
}

// Jalur lurus yang cukup lebar untuk animatronik (tidak melewati dinding atau pintu tertutup).
export function walkable(a, b) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (s / 2));
  for (let i = 1; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
    if (inDoor(x, z, 1.2)?.closed) return false;
    for (const dx of [-s, 0, s]) for (const dz of [-s, 0, s]) if (wall(x + dx, z + dz)) return false;
  }
  return true;
}
