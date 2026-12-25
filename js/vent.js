// Ventilasi tembus dinding: sepasang kisi di dua ruangan yang bersebelahan.
import * as THREE from 'three';

// sides = titik berdiri di depan kisi, masing-masing di satu sisi dinding.
export const VENTS = [
  [{ name: 'Kamar', x: 21, z: 19.6 }, { name: 'Ruang Komputer', x: 26.2, z: 19.6 }],
  [{ name: 'Ruang Keluarga', x: 46, z: -3.2 }, { name: 'Ruang Komputer', x: 46, z: 1.8 }],
  [{ name: 'Dapur', x: -1.2, z: 11 }, { name: 'Kamar', x: 2, z: 11 }],
];

export function createVents(scene, house) {
  const frame = new THREE.MeshStandardMaterial({ color: 0x8a918d, roughness: .7 });
  const hole = new THREE.MeshBasicMaterial({ color: 0x020202 });
  const box = (parent, w, h, d, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  house.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const flaps = VENTS.map(sides => sides.map((side, i) => {
    const other = sides[1 - i];
    const dir = new THREE.Vector3(other.x - side.x, 0, other.z - side.z), length = dir.length();
    dir.normalize();
    // Tempel tepat di permukaan dinding rumah.
    ray.set(new THREE.Vector3(side.x, 1.7, side.z), dir); ray.far = length;
    const reach = ray.intersectObject(house, true)[0]?.distance ?? 1.2;
    const grille = new THREE.Group(), flap = new THREE.Group();
    grille.position.set(side.x + dir.x * reach, 1.7, side.z + dir.z * reach);
    grille.rotation.y = Math.atan2(-dir.x, -dir.z); // +z lokal menghadap ke ruangan
    box(grille, 3.2, 2.6, .06, hole, 0, 0, .04);
    for (const x of [-1.7, 1.7]) box(grille, .2, 2.9, .2, frame, x, 0, .12);
    for (const y of [-1.4, 1.4]) box(grille, 3.6, .2, .2, frame, 0, y, .12);
    flap.position.set(0, 1.3, .25); // engsel di tepi atas
    for (const y of [-.25, -.75, -1.3, -1.85, -2.35]) box(flap, 3.2, .22, .12, frame, 0, y).rotation.x = .4;
    for (const x of [-1.55, 0, 1.55]) box(flap, .12, 2.6, .1, frame, x, -1.3);
    grille.add(flap); scene.add(grille);
    return flap;
  }));

  return {
    // Sisi kisi terdekat: { vent, side } atau null.
    nearest(p, range = 3.5) {
      for (let vent = 0; vent < VENTS.length; vent++) {
        const side = VENTS[vent].findIndex(s => Math.hypot(p.x - s.x, p.z - s.z) < range);
        if (side >= 0) return { vent, side };
      }
      return null;
    },
    // open = 0 tertutup .. 1 terbuka (kedua sisi).
    setOpen(vent, open) { for (const flap of flaps[vent]) flap.rotation.x = -1.9 * open; },
  };
}
