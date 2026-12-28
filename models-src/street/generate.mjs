// Street furniture and vehicles, in final board units. Run with Node 22+.
import { mesh } from '../monorail/mesh.mjs';
const ink='Graphite', silver='Silver', steel='Steel', glow='PLAYER_GLOW';

{
  const lamp=mesh();
  // The lens faces down and towards the road, clear of the pole.
  lamp.box(steel,0,0,-.024,.022,.03,.024);
  lamp.box(steel,0,.03,-.024,.012,.16,.012);
  lamp.sweep([-.018,.036].map(z=>[
    [-.015,.176,z],[.015,.176,z],[.015,.19,z],[-.015,.19,z]
  ]),i=>i===0?'Lamp':steel,false);
  lamp.face('Lamp',[[-.015,.176,.036],[.015,.176,.036],[.015,.19,.036],[-.015,.19,.036]]);
  lamp.face(steel,[[.015,.176,-.018],[-.015,.176,-.018],[-.015,.19,-.018],[.015,.19,-.018]]);
  await lamp.save('StreetLight',import.meta.url,40);
}
{
  const lamp=mesh();
  const levels=[0,.03].map(y=>[[-.003,y,.003],[.003,y,.003],[.003,y,-.003],[-.003,y,-.003]]);
  // A square post with an overhead light cap.
  const [a,b]=levels;
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    lamp.face('Steel',[a[i],a[j],b[j],b[i]]);
  }
  lamp.face('Lamp',b);
  await lamp.save('PathLight',import.meta.url,12);
}

// Convex segments in the side elevation, swept along the axle.
function axle(m,mat,x,y,z,radius,span,steps=8) {
  m.sweep([x-span/2,x+span/2].map(u=>Array.from({length:steps},(_,i)=>{
    const a=2*Math.PI*i/steps;
    return [u,y+radius*Math.cos(a),z+radius*Math.sin(a)];
  })),mat);
}
{
  const m=mesh();
  m.box(ink,0,.053,0,.204,.052,.62);
  for(const s of [-1,1]) {
    for(const z of [-.235,-.108,.201]) {
      axle(m,ink,s*.099,.057,z,.057,.048);
      axle(m,steel,s*.121,.057,z,.031,.008);
    }
    m.box(steel,s*.109,.103,-.110,.022,.06,.37);
    m.box(glow,s*.116,.11,-.110,.016,.018,.336);
  }
  // Faceted canvas hood with a tinted top and luminous owner bands.
  const hood=[[-.11,.156],[.11,.156],[.11,.209],[.087,.252],[.06,.27],[-.06,.27],[-.087,.252],[-.11,.209]];
  m.sweep([-.298,.072].map(z=>hood.map(([x,y])=>[x,y,z])),i=>[3,5].includes(i)?glow:'Cover','Cover');
  m.box(steel,0,.104,-.112,.224,.052,.392);
  // Sloped windscreen and a contrasting roof visor at the +Z end.
  m.box(ink,0,.086,.2,.222,.06,.212);
  m.sweep([-.105,.105].map(x=>[[x,.146,.302],[x,.146,.103],[x,.217,.103],[x,.217,.233]]),'Glass');
  m.box(steel,0,.217,.172,.223,.022,.156);
  m.box(glow,0,.239,.167,.178,.009,.036);
  for(const s of [-1,1]) {
    m.box(glow,s*.076,.099,.302,.048,.03,.016);
    m.box(ink,s*.099,.141,.129,.024,.084,.043);
  }
  await m.save('Truck',import.meta.url,800);
}

// Struts follow the four splayed legs in the front plane. Use a single
// wheel per leg with an outboard hub and a raised central saddle.
{
  const m=mesh();
  function strut(x0,y0,x1,y1,z,width,depth,mat) {
    const angle=Math.atan2(y1-y0,x1-x0);
    const dx=-Math.sin(angle)*width/2, dy=Math.cos(angle)*width/2;
    m.sweep([z-depth/2,z+depth/2].map(t=>[
      [x0-dx,y0-dy,t],[x1-dx,y1-dy,t],[x1+dx,y1+dy,t],[x0+dx,y0+dy,t]
    ]),mat);
  }
  function wheel(x,y,z,r,d,mat) {
    m.sweep([z-d/2,z+d/2].map(t=>Array.from({length:8},(_,i)=>
      [x+r*Math.cos(i*Math.PI/4),y+r*Math.sin(i*Math.PI/4),t])),mat);
  }
  m.box(ink,0,.18,0,.296,.057,.19);
  m.box(steel,0,.237,0,.225,.053,.166);
  m.box('Glass',0,.234,.086,.152,.045,.032);
  m.box(silver,0,.29,0,.136,.03,.113);
  for(const s of [-1,1]) {
    m.box(ink,s*.106,.247,0,.042,.058,.132);
    for(const f of [-1,1]) {
      const z=f*.078;
      strut(s*.105,.225,s*.211,.15,z,.05,.058,steel);
      strut(s*.211,.15,s*.248,.057,z,.038,.045,silver);
      strut(s*.115,.182,s*.223,.086,z,.026,.032,ink);
      wheel(s*.21,.151,z,.032,.068,ink);
      wheel(s*.248,.057,z,.057,.065,ink);
      wheel(s*.248,.057,f*.114,.033,.012,steel);
      m.box(silver,s*.21-.001,.14,f*.115,.023,.023,.01);
    }
  }
  await m.save('Walker',import.meta.url,600);
}
