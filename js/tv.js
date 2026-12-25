// Siaran di layar TV: digambar langsung pada mesh layar asli, teks menyesuaikan ukuran layar.
import * as THREE from 'three';

export function createTV(house, scene) {
  let mesh;
  house.traverse(o => { if (o.material?.name === 'Screen (tv)') mesh = o; });
  house.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh), size = box.getSize(new THREE.Vector3());
  const geometry = mesh.geometry.clone(), at = geometry.attributes.position, point = new THREE.Vector3();
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
    uv.set([(point.x - box.min.x) / size.x, (point.y - box.min.y) / size.y], i * 2);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.geometry = geometry;

  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: Math.round(640 * size.y / size.x) });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const off = mesh.material, on = new THREE.MeshBasicMaterial({ map: texture });
  // Cahaya biru TV ke ruangan (intensitas 0 saat mati supaya shader tidak dikompilasi ulang).
  const light = new THREE.PointLight(0x3355ff, 0, 24, 1);
  light.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z + 1.5);
  scene.add(light);

  // Semut TV: digambar kecil lalu diperbesar supaya murah.
  const snow = Object.assign(document.createElement('canvas'), { width: 96, height: 54 });
  const pen = snow.getContext('2d'), pixels = pen.createImageData(snow.width, snow.height);

  return {
    static() {
      const d = pixels.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = Math.random() * 255; d[i + 3] = 255; }
      pen.putImageData(pixels, 0, 0);
      const g = canvas.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(snow, 0, 0, canvas.width, canvas.height);
      texture.needsUpdate = true;
    },
    get visible() { return mesh.material === on; },
    set visible(value) { mesh.material = value ? on : off; light.intensity = value ? 4 : 0; },
    draw(lines) {
      const g = canvas.getContext('2d'), { width: w, height: h } = canvas;
      g.fillStyle = '#000072'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '100px VCR';
      const widest = Math.max(...lines.map(t => g.measureText(t).width));
      const px = Math.min(100 * w * .86 / widest, h * .8 / lines.length / 1.5);
      g.font = `${px}px VCR`;
      lines.forEach((t, i) => g.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * px * 1.5));
      texture.needsUpdate = true;
    },
  };
}
