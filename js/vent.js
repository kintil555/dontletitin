// Ventilasi: kisi di dinding tiap ruangan dan lorong saluran tempat pemain merangkak.
import * as THREE from 'three';

// x,z = titik masuk/keluar; (dx,dz) = arah dinding tempat kisi.
export const VENTS = [
  { name: 'Dapur', x: -12.8, z: 12.4, dx: 0, dz: -1 },
  { name: 'Kamar', x: 12, z: 19.6, dx: -1, dz: 0 },
  { name: 'Ruang Komputer', x: 44, z: 21.2, dx: 0, dz: 1 },
  { name: 'Ruang Keluarga', x: -21.6, z: -22, dx: -1, dz: 0 },
  { name: 'Ruang Depan', x: 67.2, z: -25.2, dx: -1, dz: 0 },
];
const DEPTH = -60, GAP = 4, RIBS = 12;

export function createVents(scene) {
  const frame = new THREE.MeshBasicMaterial({ color: 0x59605c }), hole = new THREE.MeshBasicMaterial({ color: 0x030303 });
  const box = (parent, w, h, d, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  for (const v of VENTS) {
    const grille = new THREE.Group();
    box(grille, 3.4, 2.6, .12, hole);
    for (const y of [-1.3, -.65, 0, .65, 1.3]) box(grille, 3.4, .18, .25, frame, 0, y);
    for (const x of [-1.7, 1.7]) box(grille, .2, 2.8, .25, frame, x);
    grille.position.set(v.x + v.dx * 1.05, 1.7, v.z + v.dz * 1.05);
    grille.rotation.y = Math.atan2(v.dx, v.dz);
    scene.add(grille);
  }

  const duct = new THREE.Group(), metal = new THREE.MeshLambertMaterial({ color: 0x6b7370, side: THREE.BackSide });
  box(duct, 4, 3, RIBS * GAP * 2, metal);
  const ribs = Array.from({ length: RIBS }, () => {
    const rib = new THREE.Group(), dark = new THREE.MeshLambertMaterial({ color: 0x343a38 });
    box(rib, 4, .2, .4, dark, 0, 1.4); box(rib, 4, .2, .4, dark, 0, -1.4);
    box(rib, .2, 3, .4, dark, 1.9); box(rib, .2, 3, .4, dark, -1.9);
    duct.add(rib); return rib;
  });
  const lamp = new THREE.PointLight(0x9fb8a0, 8, 20, 1.2);
  duct.add(lamp);
  duct.position.y = DEPTH; duct.visible = false; scene.add(duct);

  return {
    duct,
    nearest: (p, range = 4) => VENTS.findIndex(v => Math.hypot(p.x - v.x, p.z - v.z) < range),
    // travel = 0..1; kamera diam, rusuk saluran yang bergeser.
    crawl(camera, travel, yaw, pitch) {
      const offset = travel * 40 % GAP;
      ribs.forEach((rib, i) => { rib.position.z = 6 - i * GAP + offset; });
      camera.position.set(0, DEPTH - .2 + Math.sin(travel * 90) * .08, 0);
      camera.rotation.set(pitch, yaw, Math.sin(travel * 45) * .025);
    },
  };
}
