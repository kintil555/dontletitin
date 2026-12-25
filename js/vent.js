// Ventilasi bawaan rumah.glb (Vent_* dengan penutup VentTutup_*), sepasang di dua sisi dinding.
import * as THREE from 'three';

// sides = penutup di rumah.glb dan titik berdiri di depannya.
const side = (name, node, x, z) => ({ name, node: `VentTutup_${node}`, x, z });
export const VENTS = [
  [side('Kamar', 'Kamar', 21, 20), side('Ruang Komputer', 'Kerja', 26, 20)],
  [side('Kamar Mandi', 'KamarMandi', 66.8, -4.9), side('Ruang Keluarga', 'KamarMandi_B', 61.8, -4.9)],
  [side('Dapur', 'Dapur', -21.6, 3.1), side('Luar Rumah', 'Dapur_B', -26.8, 3.1)],
  [side('Ruang Keluarga', 'Keluarga', -21.6, -4.9), side('Luar Rumah', 'Keluarga_B', -26.8, -4.9)],
];
const Z = new THREE.Vector3(0, 0, 1); // semua ventilasi ada di dinding yang membujur sumbu z

export function createVents(house) {
  house.updateMatrixWorld(true);
  const covers = VENTS.map(sides => sides.map((s, i) => {
    const node = house.getObjectByName(s.node);
    if (!node) { console.warn('Penutup ventilasi tidak ada:', s.node); return null; }
    const axis = Z.clone().applyQuaternion(node.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    // Engsel di tepi atas; terayun ke arah ruangan sisi itu.
    return { node, axis, rest: node.quaternion.clone(), swing: Math.sign(s.x - sides[1 - i].x) * 1.7 };
  }));
  const turn = new THREE.Quaternion();

  return {
    covers: covers.map(sides => sides.map(c => c?.node)),
    // Sisi ventilasi terdekat: { vent, side } atau null.
    nearest(p, range = 3.5) {
      for (let vent = 0; vent < VENTS.length; vent++) {
        const side = VENTS[vent].findIndex(s => Math.hypot(p.x - s.x, p.z - s.z) < range);
        if (side >= 0) return { vent, side };
      }
      return null;
    },
    // open = 0 tertutup .. 1 terbuka (kedua sisi).
    setOpen(vent, open) {
      for (const c of covers[vent]) c?.node.quaternion.copy(turn.setFromAxisAngle(c.axis, c.swing * open)).multiply(c.rest);
    },
  };
}
