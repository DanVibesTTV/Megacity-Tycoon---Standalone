// Run node models-src/life/motion.mjs. All three props animate independently
// of their placement on the plaza. The root joint fixes the plinth to the ground.
import { model, tau } from './geometry.mjs';

const amber = { color:0x493122, light:0xffad39 };
{
  // Twin search heads on a rotating shoulder. The turret scans through 106°.
  const m = model('Turret', {Amber:amber});
  const base='Ink', body='Steel', plate='Ceramic', lamp='Amber';
  m.joint('Plinth');
  m.loft(base,0,[[0,310,310,85],[27,310,310,85],[55,252,252,67]]);
  m.cylinder(body,0,69,0,119,38,8);
  m.cylinder(lamp,0,92,0,111,8,8);
  for (const s of [-1,1]) {
    m.box(plate,s*132,33,0,34,32,115);
    m.box(lamp,0,27,s*148,84,12,10);
  }
  m.joint('Azimuth','Plinth',0,96,0);
  m.cylinder(base,0,112,0,116,32,8);
  m.loft(body,0,[[126,186,159,40,-23],[175,221,167,42,-18],[234,198,150,40,-18]]);
  m.loft(plate,0,[[222,185,139,40,-18],[257,145,111,30,-21]]);
  m.box(base,0,260,-21,86,17,68);
  m.box(lamp,0,269,-21,60,8,22);

  m.box(lamp,0,188,62,32,19,6);
  for (const s of [-1,1]) {
    m.cylinder(base,s*104,188,-15,38,25,6,'x');
    m.cylinder(lamp,s*118,188,-15,20,7,6,'x');
    m.box(base,s*59,194,83,48,57,106);
    m.box(plate,s*59,194,100,56,62,47,10);
    m.box(lamp,s*59,194,137,31,37,7);
    m.box(base,s*59,194,141,15,20,4);
  }
  m.clip('idle',5.6,84,[['Azimuth','y',t => .93*Math.sin(tau*t)]]);
  await m.save(import.meta.url);
}

{
  // Open freight gantry. The sled runs between the uprights, and the
  // collars wrap their inner guide faces without crossing the rails.
  const m = model('Lift',{Cargo:0xf78a42,Marker:amber});
  const base='Ink', rail='Steel', crate='Cargo', light='Marker';
  m.joint('Dock');
  m.loft(base,0,[[0,354,336,43],[24,354,336,43],[36,331,313,39]]);
  for (const s of [-1,1]) {
    m.box(rail,s*149,173,0,42,306,96,12);
    m.box(base,s*149,186,0,45,272,46);
    m.box(rail,s*149,323,0,54,30,106,10);
    m.box(light,s*149,337,0,30,6,56);
    for(const f of [-1,1]) {
      m.box(light,s*149,180,f*48,12,226,5);
      m.box(rail,s*91,35,f*146,56,11,26);
    }
  }
  m.joint('Sled','Dock',0,46,0);
  m.box(rail,0,54,0,234,24,256,26);
  m.box(base,0,65,0,210,11,227,15);
  for (const s of [-1,1]) {
    m.box(crate,s*118,67,0,13,48,114);
    m.box(light,0,55,s*128,105,9,4);
  }
  m.box(crate,0,114,0,176,90,153,16);
  m.box(base,0,157,0,179,14,156,18);
  m.box(crate,0,165,0,148,9,128,12);
  for (const s of [-1,1]) {
    m.box(rail,s*48,119,0,15,104,161);
    m.box(light,0,122,s*77,41,20,5);
  }
  // Ease in and out at each landing with short dwells.
  const travel = t => Math.max(0, Math.min(1, (0.5-Math.cos(t*tau)*.5-.07)/.86));
  m.clip('idle',5,100,[['Sled','move',t => {
    const u=travel(t);
    return [0,153*u*u*(3-2*u),0];
  }]]);
  await m.save(import.meta.url);
}

{
  // A floating plaza guide. A single translucent shell material surrounds
  // the solid face panel. The mitts and lower fins are projected separately.
  const m=model('HoloBot',{
    Beam:{color:0x16465b,light:0x54f8ed},
    Projection:{color:0x3380d3,light:0x2d99d8,alpha:.76}
  });
  const base='Ink', cap='Steel', beam='Beam', holo='Projection';
  m.joint('Emitter');
  m.loft(base,0,[[0,302,302,88],[19,302,302,88],[35,242,242,71]]);
  m.ring(beam,cap,0,33,0,87,117,12,12);
  m.cylinder(beam,0,36,0,59,9,10);
  for (const s of [-1,1]) {
    m.box(cap,132*s,23,0,38,38,80,10);
    m.box(beam,133*s,42,0,17,6,47);
    m.box(beam,0,15,150*s,69,8,5);
  }
  m.joint('Guide','Emitter',0,116,0);
  m.loft(holo,0,[[71,45,39,10],[109,87,56,16],[134,69,50,12]]);
  m.box(beam,0,110,29,39,11,6);
  m.cylinder(beam,0,63,0,21,6,8);
  m.joint('Display','Guide',0,180,0);
  m.loft(holo,0,[[144,99,66,21],[164,146,101,29],[204,146,101,29],[224,103,71,20]]);
  m.box(base,0,184,47,106,43,22,10);
  m.box(beam,0,223,0,34,7,54,7);
  for (const s of [-1,1]) {
    m.box(beam,s*23,185,59,13,25,5);
    m.cylinder(beam,s*74,184,0,19,8,8,'x');
  }
  for (const s of [-1,1]) {
    m.joint(s===1?'Port':'Starboard','Guide',s*75,119,0);
    m.loft(holo,s*75,[[87,23,25,6],[110,38,45,11],[132,31,33,8]]);
    m.box(beam,s*75,101,19,20,7,8);
  }
  m.clip('idle',6,96,[
    ['Guide','y',t => tau*t],
    ['Guide','move',t => [0,8*Math.sin(2*tau*t),0]],
    ['Display','y',t => .22*Math.sin(2*tau*t)],
    ['Port','move',t => [5*Math.sin(tau*t),7*Math.sin(2*tau*t),0]],
    ['Starboard','move',t => [-5*Math.sin(tau*t),-7*Math.sin(2*tau*t),0]]
  ]);
  await m.save(import.meta.url);
}
