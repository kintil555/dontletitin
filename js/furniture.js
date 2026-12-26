// Perabot tempat sembunyi yang pintunya bisa dibuka (pintu bawaan rumah.glb dipasang ke poros engsel).
import * as THREE from 'three';

// hinge = titik engsel di lantai (dunia), open = sudut saat terbuka penuh.
const SPEC = {
  lemari: [
    { parts: ['Door_L'], hinge: [18.1, 10.61], open: -1.75 },
    { parts: ['Door_R'], hinge: [18.1, 17.02], open: 1.75 },
  ],
  kulkas: [ // hanya pintu bawah; freezer tetap tertutup
    { parts: ['Refrigerator.011', 'Refrigerator.051', 'Refrigerator.033'], hinge: [-22.42, 20.25], open: 1.85 },
  ],
};

export function createFurniture(house) {
  house.updateMatrixWorld(true);
  const find = name => house.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  const sets = Object.fromEntries(Object.entries(SPEC).map(([name, leaves]) => [name, leaves.map(({ parts, hinge: [x, z], open }) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0, z);
    house.add(pivot);
    house.worldToLocal(pivot.position);
    pivot.quaternion.copy(house.getWorldQuaternion(new THREE.Quaternion()).invert());
    pivot.updateMatrixWorld(true);
    for (const part of parts) {
      const node = find(part);
      if (node) pivot.attach(node); else console.warn('Pintu perabot tidak ada:', part);
    }
    return { pivot, rest: pivot.quaternion.clone(), open };
  })]));

  // Bagian dalam kulkas: lapisan terang redup di depan badan, terlihat saat pintu dibuka.
  const liner = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 6.1),
    new THREE.MeshStandardMaterial({ color: 0x9fb4bd, emissive: 0x1b2a30, roughness: .6 }));
  liner.position.set(-20.6, 3.55, 20.405);
  liner.rotation.y = Math.PI;
  house.attach(liner);

  // Badan kulkas tidak berongga: disembunyikan selagi kamera ada di dalamnya.
  const solid = { kulkas: [find('Refrigerator.045'), liner].filter(Boolean) };

  const turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  return {
    solids: Object.values(solid).flat(),
    setInside(name, on) { for (const o of solid[name] ?? []) o.visible = !on; },
    pivots: name => (sets[name] ?? []).map(l => l.pivot),
    // k = 0 tertutup .. 1 terbuka. Nama tanpa pintu (kolong kasur) diabaikan.
    setOpen(name, k) {
      for (const l of sets[name] ?? []) l.pivot.quaternion.copy(turn.setFromAxisAngle(UP, l.open * k)).premultiply(l.rest);
    },
    reset() { for (const name in sets) { this.setOpen(name, 0); this.setInside(name, false); } },
  };
}
