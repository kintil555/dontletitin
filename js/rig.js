// Pose tambahan di atas animasi bawaan. Rotasi memakai sumbu badan (x kanan-kiri, y atas, z depan),
// jadi tidak bergantung pada arah sumbu lokal tiap tulang.
import * as THREE from 'three';

const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

export function createRig(model, body) {
  const find = part => {
    let bone;
    model.traverse(o => { if (!bone && o.isBone && o.name.includes(part) && !o.name.includes('_end')) bone = o; });
    if (!bone) console.warn('Tulang tidak ada:', part);
    return bone;
  };
  const bones = {
    spine: find('Spine'), neck: find('Neck'), head: find('Head'), jaw: find('Jaw'),
    armL: find('L_Upperarm'), armR: find('R_Upperarm'), foreL: find('L_Forearm'), foreR: find('R_Forearm'),
    earL: find('L_Ear01'), earR: find('R_Ear01'),
  };
  const saved = new Map();
  const parent = new THREE.Quaternion(), frame = new THREE.Quaternion(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();

  function rotate(bone, name, angle) {
    if (!bone || !angle) return;
    bone.parent.getWorldQuaternion(parent).invert();
    axis.copy(AXIS[name]).applyQuaternion(frame).applyQuaternion(parent);
    bone.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
  }

  return {
    head: bones.head,
    legs: ['L', 'R'].map(s => ({ thigh: find(`${s}_Thigh`), calf: find(`${s}_Calf`), foot: find(`${s}_Foot`) })),
    // Simpan rotasi asli tulang di luar pose (kaki) supaya ikut dipulihkan restore().
    keep(bone) { if (!saved.has(bone)) saved.set(bone, bone.quaternion.clone()); },
    // Harus dipanggil sebelum mixer.update supaya tambahan pose tidak menumpuk.
    restore() { for (const [bone, q] of saved) bone.quaternion.copy(q); saved.clear(); },
    // pose: { tulang: [x, y, z] dalam radian }. x positif = menunduk / rahang membuka, lengan negatif = terangkat ke depan.
    apply(pose) {
      body.getWorldQuaternion(frame);
      for (const [name, bone] of Object.entries(bones)) {
        const r = pose[name];
        if (!r || !bone) continue;
        saved.set(bone, bone.quaternion.clone());
        rotate(bone, 'x', r[0]); rotate(bone, 'y', r[1]); rotate(bone, 'z', r[2]);
      }
    },
  };
}
