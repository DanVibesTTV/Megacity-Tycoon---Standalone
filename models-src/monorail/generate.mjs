// One shared cross-section sweeps along the straight and through each corner.
import { mesh } from './mesh.mjs';
const ink='Graphite', silver='Silver', glass='Glass', steel='Steel', glow='PLAYER_GLOW';
const profile=[
  [-.038,-.08],[.038,-.08],[.067,-.042],[.067,-.023],[.067,0],
  [-.067,0],[-.067,-.023],[-.067,-.042],
];
for(const curved of [false,true]) {
  const m=mesh();
  const sections=curved?9:2;
  const rows=Array.from({length:sections},(_,i)=>profile.map(([x,y])=>{
    if(!curved) return [x,y,i ? .6275 : -.6275];
    const a=(i-4)*Math.PI/32;
    return [(1.3+x)*Math.cos(a),y,(1.3+x)*Math.sin(a)];
  }));
  // Open ends are always joined to the identical adjacent profile.
  m.sweep(rows,i=>[2,6].includes(i)?'TRACK_LIGHT':i===4?silver:steel,false);
  await m.save(curved?'TrackCurve':'TrackBeam',import.meta.url,curved?300:100);
}
{
  const m=mesh();
  m.box(steel,0,-.822,0,.092,.057,.185);
  m.box(silver,0,-.765,0,.054,.612,.067);
  m.box(steel,0,-.153,0,.092,.083,.177);
  await m.save('TrackPillar',import.meta.url,60);
}

// Fairing narrows into the windscreen. The hull and fan clear the rail
// even at the ends of the rigid car on a corner.
const train=mesh();
const shell=[
  // z, half width, floor, roof
  [-.409,.049,.008,.085],[-.333,.064,.005,.102],[.266,.064,.005,.102],
  [.361,.062,.005,.092],[.448,.056,.005,.058],[.493,.043,.005,.038],[.51,.024,.009,.029],
];
const body=shell.map(([z,w,f,r])=>[
  [-w*.72,f],[w*.72,f],[w,f+.007],[w,f+(r-f)*.39],[w*.93,f+(r-f)*.73],
  [w*.78,f+(r-f)*.89],[w*.52,r],[-w*.52,r],[-w*.78,f+(r-f)*.89],
  [-w*.93,f+(r-f)*.73],[-w,f+(r-f)*.39],[-w,f+.007]
].map(([x,y])=>[x,y,z]));
train.sweep(body,(i,t)=>{
  if(t===4 && i>=4 && i<=9) return glass;
  if((i===3||i===9)&&t<5) return glass;
  if((i===5||i===7)&&t<=3) return glow;
  return i===0 ? steel : silver;
},silver);
for(const s of [-1,1]) {
  for(let i=0;i<6;i++) train.box(silver,s*.061,.042,-.303+i*.111,.007,.038,.009);
  train.box(steel,s*.032,.104,-.172,.012,.008,.214);
  train.box(glow,s*.033,.006,.497,.019,.012,.015);
}
train.box(steel,0,.101,-.173,.085,.005,.235);
// A hollow duct and six swept vanes face backwards. No logo or baked lights.
const point=(i,r,z)=>[Math.cos(i*Math.PI/8)*r,.065+Math.sin(i*Math.PI/8)*r,z];
const duct=[[-.510,.057],[-.493,.061],[-.432,.061],[-.399,.047],
  [-.399,.040],[-.49,.044],[-.51,.044],[-.510,.057]];
for(let i=0;i<16;i++){
  const row=duct.map(([z,r])=>[point(i,r,z),point(i+1,r,z)]);
  for(let j=1;j<row.length;j++){
    const [a,b]=row[j-1], [c,d]=row[j];
    train.face([silver,silver,steel,silver,ink,glow,steel][j-1],[a,b,d,c]);
  }
}
train.sweep([-.504,-.395].map(z=>Array.from({length:8},(_,i)=>point(i*2,.015,z))),steel);
for(let j=0;j<6;j++){
  const a=j*16/6;
  train.face(silver,[point(a,.012,-.501),point(a+.55,.012,-.501),point(a+1.6,.045,-.485),point(a+.7,.045,-.485)]);
}
await train.save('Train',import.meta.url,1500);
