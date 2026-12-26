// Kaca jendela kotor: debu di tepi, noda, sidik jari, dan bekas aliran hujan.
// Menangkap kilau senter, memantulkan ruangan, memantulkan sebagian berkas, dan meneruskan sisanya ke luar.
import * as THREE from 'three';

const SIZE = 512;

// Acak tetap supaya pola noda sama setiap kali dimuat.
function random(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function canvas() {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  return c;
}

// Kanvas abu-abu: makin terang makin kotor.
function grime(seed) {
  const c = canvas(), g = c.getContext('2d'), rnd = random(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
  g.globalCompositeOperation = 'lighter';
  const spot = (x, y, r, a) => {
    const fill = g.createRadialGradient(x, y, 0, x, y, r);
    fill.addColorStop(0, `rgba(255,255,255,${a})`); fill.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fill; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let i = 0; i < 25; i++) spot(rnd() * SIZE, rnd() * SIZE, 20 + rnd() * 90, .02 + rnd() * .05);
  for (let i = 0; i < 160; i++) { // debu menumpuk di bawah dan sudut
    const side = rnd() < .5, x = side ? (rnd() < .5 ? rnd() ** 3 : 1 - rnd() ** 3) * SIZE : rnd() * SIZE;
    spot(x, side ? rnd() * SIZE : (1 - rnd() ** 4) * SIZE, 4 + rnd() * 22, .04 + rnd() * .09);
  }
  for (let i = 0; i < 500; i++) spot(rnd() * SIZE, rnd() * SIZE, .6 + rnd() * 2.2, .1 + rnd() * .5);
  g.lineCap = 'round';
  for (let i = 0; i < 10; i++) { // aliran hujan yang mengering
    let x = rnd() * SIZE, y = rnd() * SIZE * .7;
    g.strokeStyle = `rgba(255,255,255,${.04 + rnd() * .1})`; g.lineWidth = 1 + rnd() * 4;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 6 + rnd() * 16; k > 0; k--) g.lineTo(x += (rnd() - .5) * 7, y += 8 + rnd() * 10);
    g.stroke();
    spot(x, y, 3 + rnd() * 5, .35);
  }
  for (let i = 0; i < 2; i++) { // sidik jari dan bekas usapan telapak
    const x = (.15 + rnd() * .7) * SIZE, y = (.45 + rnd() * .45) * SIZE, turn = rnd() * 3;
    spot(x, y, 34, .1);
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,255,255,.14)';
    for (let r = 3; r < 26; r += 3.2) { g.beginPath(); g.ellipse(x, y, r * .72, r, turn, rnd(), 4.6 + rnd()); g.stroke(); }
  }
  return c;
}

// map: warna + alpha kotoran. rough: kaca bersih licin (kilau tajam), bagian kotor kasar (kilau melebar).
function textures(seed) {
  const source = grime(seed).getContext('2d').getImageData(0, 0, SIZE, SIZE).data;
  const color = canvas(), rough = canvas();
  const colorData = new ImageData(SIZE, SIZE), roughData = new ImageData(SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE * 4; i += 4) {
    const d = source[i] / 255;
    colorData.data.set([168, 160, 140, (.03 + Math.min(.4, d * .55)) * 255], i);
    const r = (.07 + Math.min(.55, d * 1.1)) * 255;
    roughData.data.set([r, r, r, 255], i);
  }
  color.getContext('2d').putImageData(colorData, 0, 0);
  rough.getContext('2d').putImageData(roughData, 0, 0);
  const map = new THREE.CanvasTexture(color), roughnessMap = new THREE.CanvasTexture(rough);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = roughnessMap.anisotropy = 8;
  return { map, roughnessMap };
}

function material(seed) {
  const m = new THREE.MeshStandardMaterial({
    name: 'kaca', ...textures(seed), roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // Pracampur alpha: kotoran menutupi latar sebanding alpha, sedangkan pantulan ditambahkan penuh.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    envMapIntensity: 1.6,
  });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      'gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular, diffuseColor.a);');
  };
  m.customProgramCacheKey = () => 'kaca';
  return m;
}

// UV bawaan model tidak bisa dipakai untuk noda: proyeksikan ulang mengikuti bidang kaca.
function planarUV(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox, size = geometry.boundingBox.getSize(new THREE.Vector3());
  const axes = ['x', 'y', 'z'].sort((a, b) => size[a] - size[b]);
  const [thin, u, v] = axes, at = geometry.attributes.position, uvs = new Float32Array(at.count * 2), p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    uvs[i * 2] = (p[u] - min[u]) / (max[u] - min[u]);
    uvs[i * 2 + 1] = (p[v] - min[v]) / (max[v] - min[v]);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return thin;
}

// Halaman luar: tanah, pagar, dan batang pohon supaya cahaya yang tembus kaca jatuh ke sesuatu.
function yard(scene, box) {
  const rnd = random(77), middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const soil = new THREE.MeshStandardMaterial({ color: 0x2a2a1e, roughness: 1 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: .95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size.x + 80, size.z + 80), soil);
  ground.rotation.x = -Math.PI / 2; ground.position.set(middle.x, -3, middle.z); ground.receiveShadow = true;
  const group = new THREE.Group(); group.add(ground);
  const add = (geometry, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, wood);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  };
  const post = new THREE.BoxGeometry(.5, 8, .5), trunk = new THREE.CylinderGeometry(.5, .9, 22, 9);
  const x0 = box.min.x - 12, x1 = box.max.x + 12, z0 = box.min.z - 12, z1 = box.max.z + 12;
  for (let x = x0; x <= x1; x += 2.2) for (const z of [z0, z1]) add(post, x, 1, z);
  for (let z = z0; z <= z1; z += 2.2) for (const x of [x0, x1]) add(post, x, 1, z);
  for (let i = 0; i < 70; i++) {
    const x = x0 - 14 + rnd() * (x1 - x0 + 28), z = z0 - 14 + rnd() * (z1 - z0 + 28);
    if (x > box.min.x - 4 && x < box.max.x + 4 && z > box.min.z - 4 && z < box.max.z + 4) continue;
    add(trunk, x, 8, z);
  }
  scene.add(group);
}

export function createGlass(scene, house) {
  house.updateMatrixWorld(true);
  const panes = [];
  house.traverse(o => { if (o.isMesh && o.material.name === 'Glass.002') panes.push(o); });
  const materials = [material(11), material(29), material(47)];
  panes.forEach((pane, i) => {
    pane.geometry = pane.geometry.clone();
    planarUV(pane.geometry);
    pane.material = materials[i % materials.length].clone();
    pane.material.onBeforeCompile = materials[0].onBeforeCompile;
    pane.material.customProgramCacheKey = materials[0].customProgramCacheKey;
    pane.castShadow = false; // cahaya menembus kaca
  });
  yard(scene, new THREE.Box3().setFromObject(house));

  // Pantulan senter: lampu sorot bayangan cermin dari berkas yang mengenai kaca.
  const bounce = new THREE.SpotLight(0xdfe8ff, 0, 40, .45, .8, 1);
  scene.add(bounce, bounce.target);
  const ray = new THREE.Raycaster(), from = new THREE.Vector3(), dir = new THREE.Vector3(), normal = new THREE.Vector3();
  ray.firstHitOnly = true;
  const solid = [];
  house.traverse(o => { if (o.isMesh) solid.push(o); });

  return {
    bounce,
    // Tangkap pantulan ruangan sekali di depan tiap kaca (dipanggil saat memuat, lampu menyala).
    capture(renderer) {
      for (const pane of panes) {
        const bounds = new THREE.Box3().setFromObject(pane), size = bounds.getSize(new THREE.Vector3());
        const at = bounds.getCenter(new THREE.Vector3()), axis = size.x < size.z ? 'x' : 'z';
        const middle = new THREE.Box3().setFromObject(house).getCenter(new THREE.Vector3());
        at[axis] += Math.sign(middle[axis] - at[axis]) * .8; // sedikit ke arah dalam rumah
        const target = new THREE.WebGLCubeRenderTarget(128); // 8-bit: tanpa nilai tak hingga yang membuat pantulan jadi hitam
        const cube = new THREE.CubeCamera(.2, 120, target);
        cube.position.copy(at);
        pane.visible = false;
        cube.update(renderer, scene);
        pane.visible = true;
        pane.material.envMap = target.texture;
        pane.material.needsUpdate = true;
      }
    },
    // light: senter yang menyala (anak kamera).
    update(camera, light) {
      bounce.intensity = 0;
      if (!light.intensity) return;
      camera.updateMatrixWorld();
      light.getWorldPosition(from);
      light.target.getWorldPosition(dir).sub(from).normalize();
      ray.set(from, dir); ray.far = 40;
      const hit = ray.intersectObjects(solid, false)[0];
      if (!hit || hit.object.material.name !== 'kaca') return;
      normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      if (normal.dot(dir) > 0) normal.negate();
      bounce.position.copy(hit.point).addScaledVector(normal, .15);
      bounce.target.position.copy(bounce.position).add(dir.reflect(normal));
      bounce.target.updateMatrixWorld();
      bounce.color.copy(light.color);
      bounce.intensity = Math.min(light.intensity, 12) * .5 / (1 + hit.distance * .08);
    },
  };
}
