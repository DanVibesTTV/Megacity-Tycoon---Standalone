// Rebuild both parts of the approved street plan with Node 22+ and Python 3
// (Shapely >= 2.1 for the street polygons). No geometry loaded at runtime.
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';

const local = path => fileURLToPath(new URL(path, import.meta.url));
const io = new NodeIO();
const shade = 'Onyx', shell = 'IrisGlass', alloy = 'Titanium', light = 'Porcelain', glow = 'PLAYER_GLOW';
const colors = {
  Onyx: 0x141329, IrisGlass: 0x35345d, Titanium: 0x686b91, Porcelain: 0xa9b8cb, PLAYER_GLOW: 0x0b0c1a,
  Slate: 0x282640, Asphalt: 0x15162b, Kerb: 0x474866, Lane: 0xbbc5d5,
};
const emission = { Porcelain: [.29,.31,.34], PLAYER_GLOW: [1,1,1], Lane: [.085,.089,.092] };
const linear = hex => [16,8,0].map(shift => {
  const x = ((hex >> shift) & 255) / 255;
  return x < .04045 ? x/12.92 : ((x+.055)/1.055)**2.4;
});

// Weld only vertices with matching face normals. Keep one primitive per material.
async function exportModel(name, groups, folder = '.') {
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(name);
  const scene = doc.createScene(name);
  doc.getRoot().setDefaultScene(scene);
  scene.addChild(doc.createNode(name).setMesh(mesh).setExtras({ kind: name }));
  let tris = 0;
  for (const [key, faces] of Object.entries(groups)) {
    const pos = [], normals = [], indices = [], vertices = new Map();
    for (const face of faces) {
      const [a,b,c] = face;
      const [u,v,w] = b.map((val,i) => val-a[i]), [x,y,z] = c.map((val,i) => val-a[i]);
      const n = [v*z-w*y, w*x-u*z, u*y-v*x], len = Math.hypot(...n);
      assert(len > 1e-12, 'Degenerate face in '+name);
      const normal = n.map(t => Math.fround(t/len));
      const ids = face.map(p => {
        const k = [...p.map(Math.fround), ...normal].join(',');
        if (!vertices.has(k)) {
          vertices.set(k, pos.length/3);
          pos.push(...p);
          normals.push(...normal);
        }
        return vertices.get(k);
      });
      for (let j = 2; j < ids.length; j++) indices.push(ids[0], ids[j-1], ids[j]);
    }
    const attr = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const mat = doc.createMaterial(key).setBaseColorFactor([...linear(colors[key]),1])
      .setMetallicFactor(key === alloy ? .27 : .04).setRoughnessFactor(key === shell ? .42 : .73);
    if (emission[key]) mat.setEmissiveFactor(emission[key]);
    assert(vertices.size < 65536);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(mat)
      .setAttribute('POSITION', attr('VEC3', new Float32Array(pos)))
      .setAttribute('NORMAL', attr('VEC3', new Float32Array(normals)))
      .setIndices(attr('SCALAR', new Uint16Array(indices))));
    tris += indices.length/3;
  }
  await io.write(local(folder+'/'+name+'.glb'), doc);
  console.log(name, tris, 'triangles');
}

// All sections are wound for a Y-up board. X and Z denote the footprint centre.
// Successive decks can shift sideways to form stepped fins or cantilevers.
function moduleGeometry(stage) {
  const groups = {};
  const face = (m, points) => (groups[m] ??= []).push(points);
  function loft(m, x, y, z, outline, h, scale = 1, dx = 0, dz = 0) {
    const base = outline.map(([a,b]) => [x+a,y,z+b]);
    const top = outline.map(([a,b]) => [x+dx+a*scale,y+h,z+dz+b*scale]);
    for (let i=0; i<base.length; i++) {
      const j = (i+1)%base.length;
      face(m, [base[i],base[j],top[j],top[i]]);
    }
    face(m, top);
    if (y > 0) face(m, base.reverse());
  }
  function block(m,x,y,z,w,h,d,cut=0,...slope) {
    const a=w/2, b=d/2, k=Math.min(cut,a*.92,b*.92);
    const outline=k ? [[-a,k-b],[-a,b-k],[k-a,b],[a-k,b],[a,b-k],[a,k-b],[a-k,-b],[k-a,-b]]
      : [[-a,-b],[-a,b],[a,b],[a,-b]];
    loft(m,x,y,z,outline,h,...slope);
  }
  const polar = (a,r) => [r*Math.sin(a), r*Math.cos(a)];
  function drum(m,x,y,z,r,h,scale=1,n=12) {
    loft(m,x,y,z,Array.from({length:n}, (_,i) => polar((i+.5)*2*Math.PI/n,r)),h,scale);
  }
  // An annulus with an open centre. Shorter sectors have closed end plates.
  function ring(m,y,z,r,width,h,from=0,count=16) {
    const at = (i,rad,dy) => {
      const [a,b] = polar((i+.5)*Math.PI/8,rad);
      return [a,y+dy,z+b];
    };
    for (let i=from; i<from+count; i++) {
      const section = j => [at(j,r,0),at(j,r,h),at(j,r-width,h),at(j,r-width,0)];
      const a=section(i), b=section(i+1);
      for (let k=0; k<4; k++) {
        const t=(k+1)%4;
        face(m,[a[k],b[k],b[t],a[t]]);
      }
      if (count < 16 && i===from) face(m,a);
      if (count < 16 && i===from+count-1) face(m,b.reverse());
    }
  }

  if (stage===0) {
    // Foundation and low rear gallery. Both gate canopies are carried by piers
    // outside the ramp edges, leaving the full road open under the fascia.
    block(shade,0,0,-4.25,2.60,.53,.40,.115);
    block(shade,0,0,-3.882,1.244,.465,.362);
    block(shade,0,.415,-3.879,2.58,.115,.342);
    block(shell,0,.53,-4.09,2.68,.22,.73,.11,.95);
    block(alloy,0,.75,-4.09,2.55,.055,.70,.095);
    block(shade,0,.805,-4.09,2.34,.04,.57,.07);
    for (const side of [-1,1]) {
      const x=side*.85;
      // A 0.40-deep dark pocket behind each portal, closed at Z -4.05.
      // Keep the entire tunnel level with the last point on the ramp.
      block(shade,x,.006,-3.85,.478,.122,.40);
      block(shade,side*1.188,0,-3.889,.224,.438,.364);
      block(shade,x,.39,-3.831,.535,.053,.456);
      for (const dx of [-.30,.30]) {
        block(alloy,x+dx,0,-3.69,.122,.475,.41,.026);
        block(light,x+dx,.145,-3.48,.055,.275,.025);
      }
      block(shade,x,.405,-3.65,.78,.14,.42,.055);
      block(light,x,.508,-3.432,.47,.047,.03);
      block(alloy,x,.545,-3.65,.81,.062,.46,.06,.91);
      for (let i=-1; i<=1; i++) block(shell,x+i*.15,.606,-3.60,.104,.052,.245);
      block(light,x,.843,-4.05,.51,.022,.046);
    }
    // A ribbed octagonal drum with a luminous pupil that remains visible
    // through the crown when the final module arrives.
    drum(shade,0,0,-3.42,.552,.165,.94,8);
    drum(shell,0,.165,-3.42,.49,.755,1,8);
    for (let i=-2; i<=2; i++) {
      const [x,z]=polar(i*Math.PI/4,.46);
      block(alloy,x,.13,z-3.42,.098,.78,.098);
    }
    for (const y of [.275,.51,.745]) drum(shade,0,y,-3.42,.513,.05,1,8);
    drum(alloy,0,.92,-3.42,.495,.12,1.10);
    drum(shade,0,1.04,-3.42,.55,.105,.95);
    ring(light,1.145,-3.42,.437,.048,.032);
    drum(shell,0,1.145,-3.42,.328,.065,.84);
    drum(light,0,1.21,-3.42,.125,.043,.86,8);
  }

  const side=stage%2 ? -1 : 1;
  if (stage===1 || stage===2) {
    // Low fan-shaped shoulders behind the gates, with exposed roof rails.
    const x=side*.88;
    block(shell,x,.835,-4.06,1.01,.155,.52,.085,.93,side*.11);
    block(shade,x+side*.11,.99,-4.06,.955,.057,.50,.078);
    for (let j=0; j<3; j++) {
      const xx=x+side*(.04+j*.185);
      block(alloy,xx,1.047,-4.065,.124,.082+j*.027,.445,.023,.8,side*.042);
    }
    block(glow,x+side*.076,1.042,-3.843,.788,.061,.076);
    block(glow,x-side*.21,.98,-4.034,.079,.095,.43);
    block(shade,side*1.282,.472,-4.075,.243,.29,.444,.049);
    block(alloy,side*1.377,.63,-4.093,.165,.39,.357,.042,.86,-side*.072);
  }
  if (stage===3 || stage===4) {
    // Outboard flight of stepped blades. The inner return ties into the gallery.
    const x=side*1.312;
    block(shade,x,.556,-3.591,.464,.295,.66,.073);
    block(alloy,x,.851,-3.539,.49,.112,.70,.075,.94);
    block(shell,x,.963,-3.50,.415,.405,.58,.048,.91,side*.035,.065);
    for (let i=0; i<3; i++)
      block(shade,x+side*.02,1.01+i*.113,-3.47,.424,.04,.60,.055);
    block(alloy,x+side*.035,1.368,-3.42,.443,.068,.62,.06);
    block(shade,x+side*.035,1.436,-3.42,.364,.055,.55,.034);
    for (let i=0; i<3; i++)
      block(i===1 ? alloy : shell,x-side*.025,1.016+i*.113,-3.163,.144,.035,.034);
    block(glow,x+side*.132,.929,-3.161,.082,.557,.076);
    block(glow,x+side*.132,1.491,-3.35225,.082,.038,.3945);
    block(glow,x+side*.014,1.491,-3.59,.316,.038,.081);
    block(alloy,x-side*.057,1.491,-3.372,.092,.146,.271,.022,.76,0,.075);
    block(shell,x-side*.087,1.485,-3.305,.084,.091,.18);
  }
  if (stage===5) {
    // The front observation deck crosses the avenue without a street pier.
    block(shade,0,.375,-2.636,.475,.124,1.128,.09,1.13);
    block(alloy,0,.499,-2.585,.646,.13,1.156,.098,1.08);
    block(shell,0,.629,-2.562,.655,.206,1.052,.101);
    block(shade,0,.835,-2.535,.718,.055,1.071,.125);
    block(alloy,0,.89,-2.523,.754,.071,1.068,.13,.95);
    block(shade,0,.961,-2.489,.565,.052,.833,.109);
    for (const sign of [-1,1]) {
      block(glow,sign*.263,.957,-2.458,.067,.067,.626);
      block(alloy,sign*.305,.524,-2.23,.12,.298,.128,.03);
    }
    block(glow,0,.811,-2.012,.412,.055,.049);
    // Recessed front windows under the observation lip.
    block(shade,0,.662,-2.034,.434,.119,.034);
    for (let i=-1; i<=1; i++) block(i ? alloy : light,i*.128,.691,-2.011,.088,.053,.024);
    for (let i=0; i<3; i++) block(shell,0,1.013,-2.678+i*.17,.32,.052,.094);
  }
  if (stage===6 || stage===7) {
    // Suspended side galleries connect to the fifth deck. Leave the mouths
    // of both ramps visible in the space between the gallery and the fins.
    const x=side*.884;
    block(shade,x,.547,-2.46,1.226,.119,.342,.075);
    block(alloy,x,.666,-2.46,1.267,.073,.397,.077);
    block(shell,x,.739,-2.46,1.191,.187,.36,.069);
    block(shade,x,.926,-2.46,1.231,.055,.392,.078);
    block(glow,x-side*.04,.981,-2.354,.82,.039,.065);
    for (let j=0; j<3; j++) {
      block(alloy,x+side*(j-1)*.19,.981,-2.52,.092,.058,.176);
    }
    block(shade,x-side*.114,.763,-2.277,.773,.128,.021);
    for (let j=0; j<5; j++) {
      const col=x+side*(j*.149-.41);
      block(j===1 || j===4 ? alloy : shell,col,.796,-2.257,.103,.057,.024);
    }
    const end=side*1.38;
    block(alloy,end,.47,-2.446,.309,.618,.51,.072,.85);
    block(shade,end,1.088,-2.446,.269,.05,.444,.046);
    block(glow,end,1.138,-2.446,.127,.046,.325);
    block(glow,end,.678,-2.214,.076,.422,.078);
  }
  if (stage===8) {
    // The segmented halo grows on four outward-splayed struts.
    for (const sign of [-1,1]) for (const front of [-1,1]) {
      block(alloy,sign*.331,1.089,-3.42+front*.313,.111,.56,.11,0,1.12,sign*.092,front*.093);
    }
    ring(shade,1.649,-3.42,.743,.269,.114);
    ring(alloy,1.763,-3.42,.773,.23,.073);
    ring(shell,1.836,-3.42,.703,.156,.044);
    for (let i=0; i<4; i++) {
      ring(glow,1.88,-3.42,.686,.093,.055,4*i,3);
      const [x,z]=polar(i*Math.PI/2,.653);
      block(alloy,x,1.836,-3.42+z,i%2 ? .217 : .134,.139,i%2 ? .134 : .217,.031,.74);
    }
  }
  // Tip the crown towards the rear, keeping the back row in view. Shear
  // its four feet less than the halo so their bases stay on the drum.
  if (stage===8) {
    for (const faces of Object.values(groups)) {
      for (const p of new Set(faces.flat())) {
        const rise = Math.min(1, (p[1]-1.089)/.56);
        p[2] += .285*rise;
        p[1] -= .135 - .155*(p[2]+3.135);
      }
    }
  }
  return groups;
}

for (let i=0; i<=8; i++) await exportModel('Mega_'+i, moduleGeometry(i));
const streets = execFileSync(process.env.PYTHON || 'python3', [local('../streets/geometry.py')]);
await exportModel('Streets', JSON.parse(streets), '../streets');
