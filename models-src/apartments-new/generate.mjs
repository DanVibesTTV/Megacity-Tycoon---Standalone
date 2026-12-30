// Optional residential kit. Run node models-src/apartments-new/generate.mjs.
// Every base has a flat deck. Modules seat on the central 344 x 344 pad.
// Full stages use one wide roof bar per level. The interchangeable roof has
// a single continuous luminous crown, since it can top any of three stages.
import { footprint, model } from '../life/geometry.mjs';

const ink='Ink', glass='Glass', shell='Steel', tile='Ceramic', glow='PLAYER_GLOW';
const building = name => model(name,{Glass:0x37436c,Steel:0x7d89a8,Ceramic:0xced7e5});
const heights=[267,534,800,1096];
const atHeight=(pts,y) => pts.map(([x,z]) => [x,y,z]);
function perimeter(m,pts,y0,y1,paint) {
  for (let i=0; i<pts.length; i++) {
    const j=(i+1)%pts.length;
    m.face(paint(i),[...atHeight([pts[i],pts[j]],y0),...atHeight([pts[j],pts[i]],y1)]);
  }
}
function room(m,y,h,variant,span) {
  const lip=span+32;
  // Glazed storey, recessed sill and either full or partial balcony.
  const outline=footprint(0,0,span,span,35);
  const corners=variant===1 ? shell : ink;
  m.face(ink,atHeight(outline,y).reverse());
  perimeter(m,outline,y,y+10,()=>ink);
  // Split each flat face at the mullions. The glazing and trim meet
  // along common edges, without shallow, overlapping window solids.
  for (const [i,a] of outline.entries()) {
    const b=outline[(i+1)%8];
    const half=span/2-35;
    const cuts=i%2 ? [-half,half] : [-half,-67,-53,53,67,half];
    const point=d => a.map((v,k) => v+(b[k]-v)*((d+half)/(2*half)));
    for(let j=1;j<cuts.length;j++) {
      const mat=i%2 ? corners : j%2 ? glass : variant===3 && j===4 ? glow : shell;
      const strip=[point(cuts[j-1]),point(cuts[j])];
      m.face(mat,[...atHeight(strip,y+10),...atHeight(strip.reverse(),y+h-14)]);
    }
  }
  m.face(glass,atHeight(outline,y+h-14));
  m.box(variant===2?glow:tile,0,y+h-7,0,lip,14,lip,42);
  for (const s of [-1,1]) {
    const offset=variant===1 ? 0 : (variant===2?1:-1)*s*64;
    m.box(variant===2 ? tile : glow,offset,y+14,s*(span/2+9),variant===1?242:149,16,20);
    m.box(variant===3 ? tile : ink,s*(span/2+8),y+14,-offset,17,16,variant===1?215:146);
  }
}
function lobby(m) {
  m.box(ink,0,10,0,414,20,418,45);
  m.box(glow,0,23,0,401,8,404,45);
  m.box(glass,0,56,0,368,60,366,36);
  for(const s of [-1,1]) {
    m.box(shell,s*129,57,0,36,64,380);
    m.box(tile,s*182,57,0,19,64,181);
    m.box(ink,s*31,55,187,59,61,11);
    m.box(glow,s*31,59,193,45,43,3);
  }
  m.box(tile,0,87,0,404,12,399,39);
  m.box(glow,0,81,197,174,10,24);
}
// Flush roof insert. The bars replace parts of the top surface rather than
// sitting above it, so even the first stage takes every extra floor.
function deck(m,top,level,width) {
  const pts=footprint(0,0,width,width,38);
  m.face(ink,atHeight(pts,top-29).reverse());
  perimeter(m,pts,top-29,top-11,()=>ink);
  perimeter(m,pts,top-11,top,()=>glow);
  const mid=footprint(0,0,284,264);
  const rim=atHeight(pts,top),hole=atHeight(mid,top);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    m.face(glow,[rim[i*2],rim[i*2+1],hole[j],hole[i]]);
    m.face(glow,[rim[i*2+1],rim[j*2],hole[j]]);
  }
  const cap=(mat,x,z,w,d)=>m.face(mat,atHeight(footprint(x,z,w,d),top));
  for (const s of [-1,1]) cap(ink,0,s*110,284,44);
  const pitch=level===1?110:level===2?91:level===3?74:58, bar=level===1?88:pitch-21;
  let left=-142;
  for(let i=0;i<level;i++) {
    const x=(i-(level-1)/2)*pitch;
    cap(ink,(left+x-bar/2)/2,0,x-bar/2-left,176);
    cap(glow,x,0,bar,176);
    left=x+bar/2;
  }
  cap(ink,(142+left)/2,0,142-left,176);
}

for(const [i,height] of heights.entries()) {
  const m=building('AptStage'+(i+1));
  lobby(m);
  const floors=[2,5,8,10][i], crown=i===3 ? 100 : 29;
  const rise=(height-crown-93)/floors;
  for(let k=0;k<floors;k++) {
    const tier=Math.floor(k/3);
    room(m,93+rise*k,rise,1+(tier+k)%3,362+i*12-18*tier);
  }
  if(i===3) {
    m.box(ink,0,height-89,0,380,22,380,48);
    m.box(glow,0,height-74,0,359,9,359,37);
    m.box(glass,0,height-49,0,326,41,326,37);
    for(const s of [-1,1])m.box(tile,154*s,height-55,0,36,62,220);
  }
  deck(m,height,i+1,[410,413,406,391][i]);
  await m.save(import.meta.url,{height:height/1000});
}
for(const i of [1,2,3]) {
  const m=building('AptFloor'+i);
  room(m,0,88,i,354);
  await m.save(import.meta.url,{height:.088});
}
{
  const m=building('AptRoof');
  m.box(ink,0,9,0,360,18,360,36);
  m.box(glow,0,21,0,409,12,409,47);
  m.box(glass,0,51,0,344,49,344,39);
  for(const s of [-1,1]) {
    m.box(tile,s*153,51,0,41,49,315);
    m.box(shell,0,51,s*173,43,49,12);
  }
  m.box(ink,0,80,0,383,10,383,36);
  m.loft(glow,0,[[85,428,428,49],[100,428,428,49],[118,304,304,38]]);
  await m.save(import.meta.url,{height:.118});
}
