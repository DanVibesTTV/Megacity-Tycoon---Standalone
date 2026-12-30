// Shared flat-shaded solids and rigid animation for the plaza. Coordinates
// are thousandths of a board unit, Y up, +Z forward. Boxes use their centre.
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';
import { Document, NodeIO } from '@gltf-transform/core';
import { checkModel } from '../../tools/models/model-spec.mjs';

export const tau = 2 * Math.PI;
const unit = x => x / 1000;
const sub = (a,b) => a.map((v,i) => v - b[i]);
const linear = rgb => [16,8,0].map(shift => {
  const x = ((rgb >> shift) & 255) / 255;
  return x < 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});
const palette = {
  Ink: 0x23263f, Steel: 0x717da5, Ceramic: 0xd4e1f8, Glass: 0x354875,
  PLAYER_GLOW: { color: 0x080916, light: 0xffffff },
  SCREEN: 0x181a35
};

// Horizontal footprint in CCW order from above. First edge faces the street.
export function footprint(x,z,w,d,c=0) {
  const a = w/2, b = d/2;
  const pts = c ? [[-a+c,b],[a-c,b],[a,b-c],[a,-b+c],[a-c,-b],[-a+c,-b],[-a,-b+c],[-a,b-c]]
    : [[-a,b],[a,b],[a,-b],[-a,-b]];
  return pts.map(([u,v]) => [x+u,z+v]);
}

export function model(name, custom={}) {
  const doc = new Document(), buffer = doc.createBuffer();
  const top = doc.createNode(name).setExtras({ kind: name });
  doc.createScene().addChild(top);
  const groups = new Map(), joints = new Map(), colors = {...palette, ...custom};
  const attr = (type, data) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(data);
  const floats = (type, data) => attr(type, new Float32Array(data));
  let active;
  function joint(id, parent=null, x=0, y=0, z=0) {
    assert(!joints.has(id) && (parent ? joints.has(parent) : !joints.size));
    const at = [x,y,z], base = joints.get(parent);
    const offset = sub(at,base?.at ?? [0,0,0]);
    const node = doc.createNode(id).setTranslation(offset.map(unit));
    (base?.node ?? top).addChild(node);
    active = { node, at, offset, index: joints.size };
    joints.set(id,active);
  }
  // [material, RGB] selects a vertex colour without creating another draw call.
  function face(paint, points, uv=null) {
    const [key, rgb] = Array.isArray(paint) ? paint : [paint];
    if (!groups.has(key)) groups.set(key,{ p:[], n:[], i:[], uv:[], c:[], j:[] });
    const g = groups.get(key), start = g.p.length/3;
    const [a,b,c] = points, [u,v,w] = sub(b,a), [x,y,z] = sub(c,a);
    const normal = [v*z-w*y,w*x-u*z,u*y-v*x], len = Math.hypot(...normal);
    assert(len > 1e-8, name + ': degenerate ' + key + ' face');
    for (const pt of points) {
      g.p.push(...pt.map(unit));
      g.n.push(...normal.map(t => t/len));
      if (rgb != null) g.c.push(...linear(rgb));
      if (active) g.j.push(active.index,0,0,0);
    }
    if (uv) g.uv.push(...uv);
    for (let k=2; k<points.length; k++) g.i.push(start,start+k-1,start+k);
  }
  // Loop winding is CCW when viewed from the positive end of the sweep.
  function sweep(mat, loops, caps=mat) {
    face(caps,[...loops[0]].reverse());
    face(caps,loops.at(-1));
    for (let k=1; k<loops.length; k++) {
      const a=loops[k-1], b=loops[k];
      assert.equal(a.length,b.length);
      for (let i=0; i<a.length; i++) {
        const j=(i+1)%a.length;
        face(typeof mat === 'function' ? mat(i,k) : mat, [a[i],a[j],b[j],b[i]]);
      }
    }
  }
  // Rows: [height, width, depth, corner cut, z offset, x offset].
  function loft(mat,x,rows,caps=mat) {
    sweep(mat,rows.map(([y,w,d,c=0,z=0,dx=0]) =>
      footprint(x+dx,z,w,d,c).map(([a,b]) => [a,y,b])),caps);
  }
  function box(mat,x,y,z,w,h,d,c=0) {
    loft(mat,x,[[y-h/2,w,d,c,z],[y+h/2,w,d,c,z]]);
  }
  function slab(mat,outline,y,h) {
    sweep(mat,[y,y+h].map(v => outline.map(([x,z]) => [x,v,z])));
  }
  function panel(mat,outline,z,d) {
    sweep(mat,[z,z+d].map(t => outline.map(([x,y]) => [x,y,t])));
  }
  function cylinder(mat,x,y,z,r,h,n=8,axis='y') {
    sweep(mat,[-h/2,h/2].map(t => Array.from({length:n},(_,i) => {
      const a=tau*(i+.5)/n, u=r*Math.cos(a), v=r*Math.sin(a);
      if (axis==='z') return [x+u,y+v,z+t];
      if (axis==='x') return [x+t,y+u,z+v];
      return [x+u,y+t,z-v];
    })));
  }
  // Closed annulus. Top and underside can share the same emissive band.
  function ring(mat,edge,x,y,z,r,R,h,n=12) {
    const point = (i,d,s) => [x+d*Math.cos(i*tau/n),y+s*h/2,z-d*Math.sin(i*tau/n)];
    for (let i=0; i<n; i++) {
      const a=point(i,r,1), b=point(i,R,1), c=point(i+1,R,1), d=point(i+1,r,1);
      const e=point(i,r,-1), f=point(i,R,-1), g=point(i+1,R,-1), k=point(i+1,r,-1);
      face(mat,[a,b,c,d]); face(mat,[k,g,f,e]); face(edge,[b,f,g,c]); face(edge,[a,d,k,e]);
    }
  }
  function screen(x,y,z,w,h) {
    face('SCREEN',[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]],
      [0,1,1,1,1,0,0,0]);
  }
  // A track specifies either a local axis and angle, or a displacement from rest.
  function clip(id,duration,steps,tracks) {
    const anim = doc.createAnimation(id);
    const frames = Array.from({length:steps+1},(_,i) => i/steps);
    const times = floats('SCALAR', frames.map(t => t*duration));
    for (const [bone,axis,sample] of tracks) {
      const {node,offset} = joints.get(bone);
      const move = axis==='move';
      const data = frames.flatMap(t => {
        const v=sample(t);
        if (move) return v.map((d,i) => unit(offset[i]+d));
        return [...['x','y','z'].map(a => a===axis ? Math.sin(v/2) : 0),Math.cos(v/2)];
      });
      const sampler = doc.createAnimationSampler().setInterpolation('LINEAR')
        .setInput(times).setOutput(floats(move?'VEC3':'VEC4',data));
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler)
        .setTargetNode(node).setTargetPath(move?'translation':'rotation'));
    }
  }
  async function save(source,extras={}) {
    top.setExtras({kind:name,...extras});
    const mesh=doc.createMesh(name+'Shell');
    top.setMesh(mesh);
    if (joints.size) {
      const skin=doc.createSkin(name+'Rig'), inverse=[];
      for (const {node,at,index} of joints.values()) {
        skin.addJoint(node);
        if (!index) skin.setSkeleton(node);
        inverse.push(1,0,0,0,0,1,0,0,0,0,1,0,...at.map(v => -unit(v)),1);
      }
      top.setSkin(skin.setInverseBindMatrices(floats('MAT4',inverse)));
    }
    let tris=0;
    for (const [key,g] of groups) {
      assert(key in colors,key);
      const opt=colors[key];
      const m=doc.createMaterial(key).setRoughnessFactor(.72).setMetallicFactor(.06)
        .setBaseColorFactor([...linear(opt.color ?? opt),opt.alpha ?? 1]);
      if (opt.light) m.setEmissiveFactor(linear(opt.light));
      if (opt.alpha) m.setAlphaMode('BLEND');
      if (opt.tint) m.setExtras({playerTint:true});
      const prim=doc.createPrimitive().setMaterial(m).setIndices(attr('SCALAR',new Uint16Array(g.i)))
        .setAttribute('POSITION',floats('VEC3',g.p)).setAttribute('NORMAL',floats('VEC3',g.n));
      if (g.c.length) {
        assert.equal(g.c.length,g.p.length);
        prim.setAttribute('COLOR_0',floats('VEC3',g.c));
      }
      if (g.uv.length) {
        assert.equal(g.uv.length*3,g.p.length*2);
        prim.setAttribute('TEXCOORD_0',floats('VEC2',g.uv));
      }
      if (joints.size) {
        assert.equal(g.j.length*3,g.p.length*4);
        prim.setAttribute('JOINTS_0',attr('VEC4',new Uint8Array(g.j)))
          .setAttribute('WEIGHTS_0',floats('VEC4',g.j.map((_,i) => +(i%4===0))));
      }
      mesh.addPrimitive(prim);
      tris+=g.i.length/3;
    }
    const io=new NodeIO(), bytes=await io.writeBinary(doc);
    assert.deepEqual(checkModel(name,await io.readBinary(bytes)),[],name);
    const {writeFile}=await import('node:fs/promises');
    await writeFile(fileURLToPath(new URL(name+'.glb',source)),bytes);
    console.log(name,tris,'triangles,',groups.size,'materials,',joints.size,'joints');
  }
  return { joint, face, sweep, loft, box, slab, panel, cylinder, ring, screen, clip, save };
}
