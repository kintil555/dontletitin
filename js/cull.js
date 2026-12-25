// Occlusion culling: benda rumah dikelompokkan per petak, lalu tiap petak diuji dengan occlusion query GPU.
// Frustum culling per mesh sudah dilakukan three.js; ini membuang yang ada di balik dinding.
import * as THREE from 'three';

const CELL = 8, BIG = 16, PAD = .4, NEAR = 1.5;

// skip: node yang bisa bergerak (daun pintu, kisi ventilasi). Mesh besar (dinding, lantai, plafon) selalu digambar.
export function createCulling(renderer, scene, house, skip) {
  const gl = renderer.getContext();
  house.updateMatrixWorld(true);
  const cells = new Map(), box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3();
  const moving = new Set();
  for (const node of skip) node?.traverse(o => moving.add(o));
  house.traverse(o => {
    if (!o.isMesh || moving.has(o)) return;
    box.setFromObject(o).getSize(size);
    if (size.x > BIG || size.z > BIG) return;
    box.getCenter(mid);
    const key = `${Math.floor(mid.x / CELL)},${Math.floor(mid.z / CELL)}`;
    let cell = cells.get(key);
    if (!cell) cells.set(key, cell = { box: new THREE.Box3(), meshes: [], hidden: 0, query: null, pending: false });
    cell.box.union(box); cell.meshes.push(o);
  });

  const probes = new THREE.Scene();
  probes.matrixAutoUpdate = false;
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const list = [...cells.values()];
  for (const cell of list) {
    cell.box.expandByScalar(PAD);
    cell.query = gl.createQuery();
    const probe = cell.probe = new THREE.Mesh(cube, material);
    cell.box.getCenter(probe.position); cell.box.getSize(probe.scale);
    probe.updateMatrixWorld(); probe.matrixAutoUpdate = false;
    probe.onBeforeRender = () => {
      if (cell.pending) return;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, cell.query);
      cell.active = true;
    };
    probe.onAfterRender = () => {
      if (!cell.active) return;
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      cell.active = false; cell.pending = true;
    };
    probes.add(probe);
  }

  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), eye = new THREE.Vector3();
  const show = (cell, on) => { for (const m of cell.meshes) m.visible = on; };

  return {
    // Sebelum render utama: sembunyikan petak yang terbukti tertutup.
    apply(camera) {
      camera.updateMatrixWorld();
      camera.getWorldPosition(eye);
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const cell of list) {
        if (cell.pending && gl.getQueryParameter(cell.query, gl.QUERY_RESULT_AVAILABLE)) {
          cell.pending = false;
          cell.hidden = gl.getQueryParameter(cell.query, gl.QUERY_RESULT) ? 0 : cell.hidden + 1;
        }
        // Di luar pandangan atau kamera di dalam petak: anggap terlihat supaya tidak muncul mendadak.
        const inside = cell.box.distanceToPoint(eye) < NEAR;
        if (inside || !frustum.intersectsBox(cell.box)) cell.hidden = 0;
        cell.probe.visible = !inside;
        show(cell, cell.hidden < 3);
      }
    },
    // Sesudah render utama (depth masih terikat): uji kotak tiap petak, lalu pulihkan semua mesh.
    query(camera) {
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(probes, camera);
      renderer.autoClear = auto;
      for (const cell of list) show(cell, true);
    },
  };
}
