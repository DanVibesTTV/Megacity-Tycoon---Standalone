// Regenerate with node models-src/characters/pawn.mjs from the repository root.
// Megacity Tycoon | Relay. Dimensions and pivot coordinates in 1/1000 board units.
import { Document, NodeIO } from '@gltf-transform/core';
import { fileURLToPath } from 'node:url';
import { Euler, Quaternion } from '../../vendor/three/three.module.js';

const doc=new Document(), buffer=doc.createBuffer();
const pawn=doc.createNode('Pawn').setExtras({kind:'Pawn'});
doc.createScene().addChild(pawn);
const D='Graphite', W='Ceramic', S='Steel', G='PLAYER_GLOW';
const colors={[D]:0x22263e,[W]:0xe5edff,[S]:0x747fa6,[G]:0x090c15};
const groups=new Map(), pivots=new Map();
const unit=v=>v/1000, sub=(a,b)=>a.map((x,i)=>x-b[i]);
function joint(name,parent,x,y,z) {
  pivots.set(name,{name,parent,xyz:[x,y,z],id:pivots.size});
}
// Convex sections, ordered counterclockwise when looking from the positive axis.
function shell(bone,mat,loops) {
  function face(m,points) {
    if(!groups.has(m)) groups.set(m,{p:[],n:[],j:[],w:[],i:[]});
    const {p,n,j,w,i}=groups.get(m),start=p.length/3;
    const [a,b,c]=points,[u,v,t]=sub(b,a),[x,y,z]=sub(c,a);
    const normal=[v*z-t*y,t*x-u*z,u*y-v*x],len=Math.hypot(...normal);
    if (len < 1e-8) throw new Error('Degenerate face on ' + bone);
    for(const pt of points) {
      p.push(...pt.map(unit)); n.push(...normal.map(v=>v/len));
      j.push(pivots.get(bone).id,0,0,0); w.push(1,0,0,0);
    }
    for(let k=2;k<points.length;k++) i.push(start,start+k-1,start+k);
  }
  face(mat,[...loops[0]].reverse());face(mat,loops.at(-1));
  for(let l=1;l<loops.length;l++) {
    const a=loops[l-1],b=loops[l];
    for(let k=0;k<a.length;k++){
      const n=(k+1)%a.length;
      face(mat,[a[k],a[n],b[n],b[k]]);
    }
  }
}
function ring(x,y,z,w,d,c) {
  const a=w/2,b=d/2;
  const pts=c?[[-a+c,b],[a-c,b],[a,b-c],[a,-b+c],[a-c,-b],[-a+c,-b],[-a,-b+c],[-a,b-c]]:[[-a,b],[a,b],[a,-b],[-a,-b]];
  return pts.map(([u,v])=>[x+u,y,z+v]);
}
// Cross sections run bottom to top as [height, width, depth, chamfer, center Z].
function loft(b,m,x,...rows) {
  shell(b,m,rows.map(([y,w,d,c,z=0])=>ring(x,y,z,w,d,c)));
}
function box(b,m,x,y,z,w,h,d,c=0) {
  loft(b,m,x,[y-h/2,w,d,c,z],[y+h/2,w,d,c,z]);
}
function axle(b,m,x,y,z,w,r,steps=8) {
  shell(b,m,[x-w/2,x+w/2].map(t=>Array.from({length:steps},(_,i)=>{
    const a=2*Math.PI*(i+.5)/steps;
    return [t,y+r*Math.cos(a),z+r*Math.sin(a)];
  })));
}
function plate(b,m,z,d,pts) {
  shell(b,m,[z-d/2,z+d/2].map(t=>pts.map(([x,y])=>[x,y,t])));
}

joint('Hip',null,0,603,0);
joint('Rib','Hip',0,716,0);
joint('Head','Rib',0,1016,0);
box('Hip',S,0,646,0,314,69,188,30);
box('Hip',D,0,701,0,211,89,158,24);
box('Hip',G,0,688,0,217,18,164,24);
loft('Rib',S,0,[735,257,194,41],[894,417,272,58],[965,342,229,50]);
loft('Rib',W,0,[789,297,202,48,31],[916,409,262,51,29],[969,323,193,45,20]);
box('Rib',D,0,980,0,177,70,153,29);
// A signal chevron on the breastplate.
plate('Rib',D,164,48,[[-101,913],[-101,948],[0,913],[0,858]].reverse());
plate('Rib',D,164,48,[[0,858],[0,913],[101,948],[101,913]].reverse());
for(const side of [-1,1]){
  const points=[[0,876],[84,918],[84,935],[0,903]].map(([x,y])=>[x*side,y]);
  plate('Rib',G,189,6,side===1?points:points.reverse());
}
loft('Rib',D,0,[763,209,111,19,-121],[923,266,141,25,-144],[981,223,105,24,-124]);
loft('Rib',G,0,[811,163,36,9,-179],[930,201,60,14,-188],[973,174,76,15,-149]);
box('Rib',S,0,822,-200,99,15,12);
// Chamfered helmet, two short optics behind a projecting brow.
loft('Head',W,0,[1010,227,217,51,10],[1064,337,301,68,6],[1198,352,306,65,6],[1254,267,242,48,-1]);
loft('Head',D,0,[1057,239,126,37,106],[1090,309,155,48,112],[1183,326,156,52,111],[1201,283,136,38,103]);
loft('Head',G,0,[1201,154,295,23,9],[1250,154,253,23,3],[1272,119,204,21,0]);
for(const s of [-1,1]) {
  box('Head',G,s*57,1132,189,33,66,12);
  axle('Head',S,s*168,1127,-23,34,67);
  axle('Head',G,s*186,1127,-23,9,38,6);
  const a=s<0?'R':'L', arm='Arm'+a, fore='Fore'+a, hand='Hand'+a;
  const leg='Thigh'+a,shin='Shin'+a,foot='Boot'+a;
  joint(arm,'Rib',s*312,899,0);
  joint(fore,arm,s*338,714,0);
  joint(hand,fore,s*338,547,0);
  joint(leg,'Hip',s*111,603,0);
  joint(shin,leg,s*111,354,0);
  joint(foot,'Hip',s*111,105,0);
  axle('Rib',D,s*225,899,0,101,49);
  loft(arm,S,s*328,[723,87,108,20],[894,142,163,27]);
  loft(arm,W,s*328,[838,169,215,37],[940,224,262,39],[991,173,196,34]);
  loft(arm,G,s*328,[906,176,273,40],[943,179,271,39],[1002,141,192,32]);
  axle(fore,D,s*338,714,0,121,59);
  axle(fore,S,s*401,714,0,13,35,6);
  loft(fore,W,s*338,[557,127,144,31],[656,175,185,31],[681,141,144,30]);
  box(fore,G,s*338,582,0,146,24,164,30);
  box(hand,D,s*338,514,0,110,101,137,19);
  box(hand,S,s*338,501,61,97,51,29);
  box(hand,S,s*282,522,24,29,53,60);
  // Hip bearing and split leg shells.
  axle(leg,D,s*111,603,0,135,67);
  loft(leg,S,s*111,[397,111,117,24],[519,153,137,27],[543,127,100,21]);
  box(leg,W,s*111,472,66,101,84,34);
  axle(shin,D,s*111,354,0,157,63);
  axle(shin,S,s*191,354,0,14,39,6);
  loft(shin,W,s*111,[161,134,115,29],[259,182,193,38],[304,143,140,30]);
  box(shin,S,s*111,246,92,104,85,29,13);
  box(shin,G,s*111,246,109,62,18,10);
  axle(foot,D,s*111,105,0,145,66);
  box(foot,D,s*111,23,47,194,46,342,43);
  loft(foot,S,s*111,[42,190,336,43,47],[86,180,302,40,44],[112,156,198,33,32]);
  box(foot,W,s*111,67,161,167,48,99,27);
}

const attr=(type,array)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
const floats=(type,values)=>attr(type,new Float32Array(values));
const mesh=doc.createMesh('Shell');
for(const [mat,{p,n,i,j,w}] of groups) {
  const rgb=[16,8,0].map(shift=>((colors[mat]>>shift)&255)/255).map(x=>x<.04045?x/12.92:((x+.055)/1.055)**2.4);
  const material=doc.createMaterial(mat).setBaseColorFactor([...rgb,1]).setMetallicFactor(.08).setRoughnessFactor(.69);
  if(mat===G) material.setEmissiveFactor([1,1,1]);
  mesh.addPrimitive(doc.createPrimitive().setMaterial(material).setIndices(attr('SCALAR',new Uint16Array(i)))
    .setAttribute('JOINTS_0',attr('VEC4',new Uint8Array(j))).setAttribute('WEIGHTS_0',floats('VEC4',w))
    .setAttribute('POSITION',floats('VEC3',p)).setAttribute('NORMAL',floats('VEC3',n)));
  console.log(mat,i.length/3);
}

// One rigid influence per vertex. Mesh and skeleton share the same rest space.
const skin=doc.createSkin('Relay'), inverse=[];
for(const pivot of pivots.values()) {
  const {name,xyz,parent}=pivot, base=pivots.get(parent);
  pivot.node=doc.createNode(name).setTranslation(sub(xyz,base?.xyz??[0,0,0]).map(unit));
  (base?.node??pawn).addChild(pivot.node);
  skin.addJoint(pivot.node);
  inverse.push(1,0,0,0,0,1,0,0,0,0,1,0,...xyz.map(x=>-unit(x)),1);
}
skin.setSkeleton(pivots.get('Hip').node).setInverseBindMatrices(floats('MAT4',inverse));
pawn.setMesh(mesh).setSkin(skin);


const {sin,cos,PI,atan2,hypot,acos}=Math;
// One cycle covers 612 thousandths of a board unit, with two planted phases.
const stride = 612;
const rot=(x=0,y=0,z=0)=>new Quaternion().setFromEuler(new Euler(x,y,z,'ZYX'));
function pose(t,walk) {
  const p=2*PI*t, wave=sin(p);
  const sway=walk?19*cos(p):5*wave;
  const hip=walk?576+15*cos(2*p):593;
  const torso=walk?rot(.079+.015*cos(2*p-.4),.088*wave,.023*cos(p)):rot(.014*sin(2*p),.043*wave,.016*cos(p));
  const result={
    Hip:[sway,hip,0].map(unit),
    Rib:torso.toArray(),
    Head:torso.clone().invert().multiply(walk?rot(.032,.025*sin(p-.4),.012*cos(p)):rot(.036*cos(2*p-.45),.17*sin(p-.45),.037*sin(p))).toArray()
  };
  for(const [sign,side] of [[1,'L'],[-1,'R']]) {
    const phase=(t+(sign===1?0:.5))%1;
    // The ankle travels backwards at constant speed while planted.
    // The return curve matches that velocity at both ends, with flat landings.
    const u=(phase-.25)*2, swing=u>0&&u<1;
    const z=walk ? (stride / 4)*(swing?-cos(PI*u)-sin(2*PI*u)/PI:-4*(phase>.5?phase-1:phase)):0;
    const lift=walk&&swing?65*sin(PI*u)**2:0;
    const pitch=.16*lift/65*sin(2*PI*u);
    // Solve two 249-unit links in the tilted plane through the ankle and hip.
    const down=hip-105-lift, tilt=atan2(-sway,down), vertical=hypot(down,sway);
    const reach = hypot(vertical,z) / (2 * 249);
    if (reach > 1) throw new Error('Ankle out of reach at phase ' + phase);
    const bend=acos(reach), thigh=-atan2(z,vertical)-bend;
    result['Thigh'+side]=rot(thigh,0,tilt).toArray();
    result['Shin'+side]=rot(2*bend).toArray();
    // Independent ankle targets keep soles on the plane even when the game
    // crossfades clips at an arbitrary point in the step.
    result['Boot'+side]=rot(pitch).toArray();
    result['Boot'+side+'Pos']=[111*sign-sway,-down,z].map(unit);
    const swingArm=sign*sin(p-.1);
    result['Arm'+side]=rot(walk ? .12-.36*swingArm:.065+.045*sign*wave,0,sign*(walk ? .041:.022)).toArray();
    result['Fore'+side]=rot(walk ? -.34-.13*sign*sin(p-.55):-.16-.036*cos(2*p)).toArray();
    result['Hand'+side]=rot(walk ? .055*sign*sin(p-.73):.025*wave).toArray();
  }
  return result;
}
// Reuse the first pose for the last sample to close both loops exactly.
for(const [name,duration,count] of [['idle',4.8,96],['walk',.8,96]]) {
  const anim=doc.createAnimation(name);
  const times=floats('SCALAR',Array.from({length:count+1},(_,i)=>duration*i/count));
  const frames=Array.from({length:count+1},(_,i)=>pose((i%count)/count,name==='walk'));
  for(const key of Object.keys(frames[0])) {
    const pivot=pivots.get(key.replace(/Pos$/, ''));
    const move=frames[0][key].length===3;
    const sampler=doc.createAnimationSampler().setInput(times).setInterpolation('LINEAR')
      .setOutput(floats(move?'VEC3':'VEC4',frames.flatMap(f=>f[key])));
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler)
      .setTargetNode(pivot.node).setTargetPath(move?'translation':'rotation'));
  }
}
await new NodeIO().write(fileURLToPath(new URL('Pawn.glb',import.meta.url)),doc);
