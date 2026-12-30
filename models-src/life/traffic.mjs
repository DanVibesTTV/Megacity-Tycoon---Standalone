// Run node models-src/life/traffic.mjs. Paint, trim and glass share one
// vertex-coloured primitive. Each vehicle has a second primitive for lamps.
import { model } from './geometry.mjs';
const ink=0x20243d, glass=0x283454, sill=0x465575, light=0xe0edfc, tail=0xff375e;
const paint = rgb => ['Body',rgb];
const lamp='Headlights';
const fleet = [
  // Colour, half-length, half-width, corner cut, belt height.
  [0xffaf29,64,37,11,22], [0x57dbcc,69,39,7,24], [0xff445c,69,39,16,16],
  [0xb989ff,53,35,16,21], [0x5395ff,68,38,10,19]
];
for (const [i,[color,l,w,c,h]] of fleet.entries()) {
  const m=model('Car'+(i+1),{ Body:0xffffff, Headlights:{color:0x51677b,light:0xa9faff} });
  const body=paint(color);
  // Recessed hover skirt, tail lamps wrapped onto the rear facets.
  m.loft((edge,row) => {
    if (row===1) return paint(ink);
    if (edge===3 || edge===5) return paint(tail);
    return edge===4 ? paint(sill) : body;
  },0,[[0,2*w-10,2*l-12,c],[7,2*w,2*l,c],[h,2*w-4,2*l-4,c]],body);

  if (i===0) {
    // Taxi. Short bonnet, black pillars, high-visibility roof beacon.
    m.loft(paint(glass),0,[[h,63,87,9,-6],[40,52,54,9,-10]],body);
    m.box(paint(ink),0,42,-10,34,4,14);
    m.box(lamp,0,47,-10,29,6,10);
    for (const s of [-1,1]) m.box(lamp,s*18,15,l-1,18,6,4);
  } else if (i===1) {
    // Refrigerated courier van. Tall windscreen and raised insulated box.
    m.loft(paint(glass),0,[[h,68,46,6,39],[46,62,31,6,34]],body);
    m.box(paint(light),0,39,-24,70,30,80);
    m.box(body,0,54,-24,17,2,75);
    m.box(lamp,0,15,l-1,54,6,4);
  } else if (i===2) {
    // Low wedge with twin sponsons and a transverse tail wing.
    m.loft(paint(glass),0,[[h,49,85,0,1],[32,33,34,0,-13]],paint(ink));
    for (const s of [-1,1]) {
      m.box(body,30*s,18,-15,11,8,66);
      m.box(lamp,21*s,13,l-8,6,9,13);
    }
    m.box(paint(ink),0,21,-54,74,12,10);
  } else if (i===3) {
    // Short two-seat bubble with a pale lid and wrap-around lamps.
    m.loft(paint(glass),0,[[h,61,80,16,-3],[38,56,63,14,-4],[46,38,42,11,-4]],paint(light));
    m.box(lamp,0,14,l-1,34,7,4);
    m.box(body,0,46,-4,12,3,36);
  } else {
    // Utility pickup. Cab well forward of an open, recessed cargo bed.
    m.loft(paint(glass),0,[[h,65,57,0,24],[41,56,36,0,19]],paint(light));
    m.face(paint(ink),[[-24,19.5,-8],[24,19.5,-8],[24,19.5,-59],[-24,19.5,-59]]);
    for (const s of [-1,1]) {
      m.box(body,s*29,25,-33,10,13,51);
      m.box(lamp,s*18,12,l-1,17,6,4);
    }
    m.box(body,0,24,-60,54,11,7);
  }
  await m.save(import.meta.url);
}

// The pole already stands on the kerb. Its arm goes over the lane toward +X.
{
  const m=model('TrafficLight',{Signal:{color:0x435067,light:0x50ffab}});
  m.box('Steel',0,10,0,18,20,20);
  m.box('Steel',0,70,0,8,112,9);
  m.box('Steel',59,122,0,124,10,10);
  m.box('Ink',89,115,3,66,33,19);
  m.box('Steel',89,131,5,69,6,21);
  m.box('Signal',109,115,13,13,13,4);
  for (const x of [70,89]) {
    m.face('Steel',[[x-6,109,13],[x+6,109,13],[x+6,121,13],[x-6,121,13]]);
  }
  await m.save(import.meta.url);
}
