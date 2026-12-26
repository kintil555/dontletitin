# Don’t Let It In

Game horor web (Three.js 0.186). Jalankan: `python3 -m http.server`, lalu buka http://localhost:8000.

## Struktur
- `index.html`: UI dan gaya
- `js/main.js`: alur cerita, pemain, CCTV, senter UV, listrik
- `js/enemy.js`: AI animatronik (`SPEED` = pengali kecepatan)
- `js/focus.js`: bidikan interaksi, prompt `[ E ]`, dan garis tepi objek
- `js/tv.js`: siaran peringatan di layar TV
- `js/monitor.js`: duduk di kursi komputer, CCTV di layar monitor
- `js/extra.js`: pengaturan, suara latar, kontrol sentuh
- `js/handheld.js`: kamera genggam (getaran tangan, napas, goyang langkah); kekuatannya diatur di menu jeda
- `js/retro.js`: gambar akhir (hingga 720p, tone mapping ACES, gradasi warna, layar cembung)
- `js/glass.js`: kaca jendela kotor, pantulan senter, halaman luar
- `js/vent.js`: membuka ventilasi bawaan `rumah.glb` dan merangkak tembus dinding
- `js/fx.js`: ambient occlusion, refleksi SSR, hamburan cahaya lampu, bloom (bisa dimatikan di menu jeda)
- `js/cull.js`: occlusion culling (occlusion query GPU)
- `js/touch.js`: kontrol HP (joystick nipplejs, tombol kontekstual, geser pintu)
- Mode HP: resolusi 360–720p mengikuti FPS, tanpa filter layar, efek cahaya diringankan (`js/retro.js`, `js/fx.js`)
- `js/light.js`: membatasi lampu ke ruang komputer
- `js/furniture.js`: pintu lemari dan kulkas untuk animasi sembunyi
- `js/door.js`: pintu berfisika (tahan klik kiri, dorong dengan mouse, mundur untuk menutup)
- `js/world.js`: tabrakan, pintu, pathfinding
- `js/rig.js`: pose tambahan animatronik (lari, waspada, dobrak, jumpscare)
- `js/cookie.js`: tekstur pola sorot senter
- `js/filter.js`: blur, blur horizontal, dan unsharp mask layar
- `js/step.js`: putar badan dengan langkah kaki (kaki tumpu dikunci dengan IK)
- `js/items.js`: barang rumah yang bisa diambil dan dilempar
- `js/audio.js`: audio 3D berdasarkan jarak
- `assets/grid.json`: grid tabrakan dari `rumah.glb` (buat ulang jika rumah berubah)

Kredit model: lihat `assets/LICENSES.txt` (CC-BY-4.0).
