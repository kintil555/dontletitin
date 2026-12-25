// Lampu ruang komputer dibatasi ke ruangannya sendiri, jadi tidak tembus dinding.
import * as THREE from 'three';

// Batas dalam ruangan (dari grid.json) dan celah pintu tempat cahaya boleh tumpah.
export const ROOM = { x0: 24.4, x1: 63.6, z0: -.4, z1: 23.2 };
const DOOR = { x0: 52.4, x1: 56.7, z0: -7 };
const glsl = n => n.toFixed(2);

// Lampu titik ke-0 = satu-satunya yang berbayangan (three.js selalu menaruhnya paling depan).
export function confineLamp() {
  const call = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(call)) return console.warn('Pembatas lampu tidak cocok dengan versi three.js');
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(call, `${call}
    #if UNROLLED_LOOP_INDEX == 0
    {
      vec3 wp = (geometryPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
      float room = step(${glsl(ROOM.x0)}, wp.x) * step(wp.x, ${glsl(ROOM.x1)}) * step(${glsl(ROOM.z0)}, wp.z) * step(wp.z, ${glsl(ROOM.z1)});
      float spill = step(${glsl(DOOR.x0)}, wp.x) * step(wp.x, ${glsl(DOOR.x1)}) * step(wp.z, ${glsl(ROOM.z0)}) * smoothstep(${glsl(DOOR.z0)}, ${glsl(ROOM.z0)}, wp.z);
      directLight.color *= max(room, spill);
    }
    #endif`);
}
