// Indexed, flat-shaded transport parts. Section loops wind counterclockwise
// looking into the positive end of the sweep axis.
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { strict as assert } from 'node:assert';
const colors = {
  Graphite:0x17192e, Glass:0x33416a, Steel:0x656e91, Silver:0xc2cbde,
  PLAYER_GLOW:0x0b0c1a, TRACK_LIGHT:0x14182b, Lamp:0xd9c8b3, Cover:0xb1b5c6,
};
const linear = rgb => [16,8,0].map(shift => {
  const x = ((rgb >> shift) & 255) / 255;
  return x < .04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
});
export function mesh() {
  const groups = new Map();
  function face(mat, points) {
    if (!groups.has(mat)) groups.set(mat, {pos:[], normals:[], indices:[]});
    const {pos,normals,indices} = groups.get(mat);
    const [a,b,c]=points, start=pos.length/3;
    const [u,v,w]=b.map((n,i)=>n-a[i]), [x,y,z]=c.map((n,i)=>n-a[i]);
    const n=[v*z-w*y,w*x-u*z,u*y-v*x], len=Math.hypot(...n);
    assert(len>1e-12);
    for(const p of points) {
      pos.push(...p);
      normals.push(...n.map(d=>d/len));
    }
    for(let i=2;i<points.length;i++) indices.push(start,start+i-1,start+i);
  }
  function sweep(rows, material, caps=true) {
    for(let t=1;t<rows.length;t++) {
      const a=rows[t-1], b=rows[t];
      for(let i=0;i<a.length;i++) {
        const j=(i+1)%a.length;
        const m=typeof material==='function'?material(i,t):material;
        if(m) face(m,[a[i],a[j],b[j],b[i]]);
      }
    }
    if(caps) {
      const m=caps===true?material:caps;
      face(m,[...rows[0]].reverse());
      face(m,rows.at(-1));
    }
  }
  function box(m,x,y,z,w,h,d) {
    sweep([z-d/2,z+d/2].map(q=>[[x-w/2,y,q],[x+w/2,y,q],[x+w/2,y+h,q],[x-w/2,y+h,q]]),m);
  }
  async function save(name,url,budget) {
    const doc=new Document(), buffer=doc.createBuffer(), model=doc.createMesh(name);
    const attr=(type,data)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(data);
    let tris=0;
    for(const [key,{pos,normals,indices}] of groups) {
      const mat=doc.createMaterial(key).setBaseColorFactor([...linear(colors[key]),1])
        .setMetallicFactor(key==='Silver' ? .32 : .08).setRoughnessFactor(.6);
      if(key==='PLAYER_GLOW'||key==='TRACK_LIGHT') mat.setEmissiveFactor([1,1,1]);
      if(key==='Cover') mat.setExtras({playerTint:true});
      if(key==='Lamp') mat.setEmissiveFactor([.95,.80,.62]);
      assert(indices.length<1800);
      tris+=indices.length/3;
      model.addPrimitive(doc.createPrimitive().setMaterial(mat)
        .setAttribute('POSITION',attr('VEC3',new Float32Array(pos)))
        .setAttribute('NORMAL',attr('VEC3',new Float32Array(normals)))
        .setIndices(attr('SCALAR',new Uint16Array(indices))));
    }
    assert(tris<=budget);
    doc.createScene(name).addChild(doc.createNode(name).setMesh(model).setExtras({kind:name}));
    await new NodeIO().write(fileURLToPath(new URL(name+'.glb',url)),doc);
    console.log(name,tris,'triangles',groups.size,'materials');
  }
  return {face,sweep,box,save};
}
