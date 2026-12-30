// Run node models-src/life/signs.mjs. The display is a separate, forward
// facing primitive so each sign can receive its own runtime picture.
import { model } from './geometry.mjs';

for (let i=1; i<=3; i++) {
  const rim={color:0x353156,light:[0,0x68ddea,0xff6694,0xb18bff][i]};
  const m=model('Billboard'+i,{Rim:rim});
  if (i===1) {
    // Broad lightbox with an inset central mount and glowing side rails.
    m.box('Steel',0,13,0,85,26,30);
    m.box('Steel',0,87,-1,151,130,22);
    for (const s of [-1,1]) m.box('Rim',s*76,87,0,8,105,24);
    m.screen(0,87,11,140,119);
  } else if (i===2) {
    // Tall corner beacon with a double foot and a lit cap.
    for (const s of [-1,1]) m.box('Ink',s*42,9,0,23,18,30);
    m.box('Ink',0,89,-1,134,148,23);
    m.box('Rim',0,165,0,140,9,28);
    m.screen(0,89,12,124,138);
  } else {
    // High-mounted landscape marquee.
    m.box('Steel',0,28,0,24,56,22);
    m.box('Steel',0,5,0,96,10,30);
    m.box('Steel',0,101,-1,161,99,21);
    m.box('Rim',0,54,0,142,8,24);
    m.screen(0,103,11,150,87);
  }
  await m.save(import.meta.url);

  const p=model('Poster'+i,{Frame:[0,0x6da6cc,0xba799e,0x998ad3][i]});
  // Closed extrusions with differently clipped corners and a flat back.
  const [outline,w,h,y] = [
    null,
    [[[-37,0],[37,0],[37,65],[29,73],[-29,73],[-37,65]],66,62,34],
    [[[-29,0],[29,0],[34,6],[34,73],[-34,73],[-34,6]],60,64,37],
    [[[-37,0],[31,0],[37,6],[37,68],[-31,68],[-37,62]],66,58,34]
  ][i];
  p.panel('Frame',outline,-4,7);
  p.screen(0,y,4,w,h);
  await p.save(import.meta.url);
}
