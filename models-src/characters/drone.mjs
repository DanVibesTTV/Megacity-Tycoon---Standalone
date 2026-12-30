// Cybernetics lane. Run node models-src/characters/drone.mjs.
import { model, tau } from '../life/geometry.mjs';
const m = model('Drone', { Shell:{color:0xc2cfe4,tint:true} });
const glow='PLAYER_GLOW', shell='Shell', ink='Ink';
m.joint('Airframe');
// Forward sensor under the tapering canopy, stripe visible between the fans.
m.loft(shell,0,[[0,72,168,22],[38,116,261,32],[86,114,264,31],[115,82,196,24,8]]);
m.loft(ink,0,[[63,88,102,18,89],[106,95,84,20,91],[134,69,55,14,78]]);
m.box(glow,0,87,137,62,15,12);
m.loft(glow,0,[[103,47,145,10,-29],[121,34,132,9,-28]]);
m.box(ink,0,62,-130,74,34,18);
for (const s of [-1,1]) m.box(glow,21*s,62,-140,19,15,5);

const fans=[];
for (const s of [-1,1]) for (const f of [-1,1]) {
  const x=s*129, z=f*96;
  m.box(ink,s*87,49,z,103,31,26);
  m.ring(glow,shell,x,77,z,54,69,31,10);
  fans.push({id:'Fan'+fans.length,x,z,direction:s*f});
}
// 48.6 blade radius inside a 51.36 minimum duct radius. The rotor
// runs above the support spar. Pair diagonally opposite rotors.
for (const {id,x,z} of fans) {
  m.joint(id,'Airframe',x,78,z);
  m.box(shell,x,78,z,95,9,20);
  m.cylinder(ink,x,82.25,z,14,35.5,6);
}
m.clip('hover',1.6,48,fans.map(({id,direction}) =>
  [id,'y',t => direction * 4 * tau * t]));
await m.save(import.meta.url);
