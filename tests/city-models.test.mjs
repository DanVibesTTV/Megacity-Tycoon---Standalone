import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { checkStreetPlan } from '../tools/models/street-plan-check.mjs';
import { FOLDERS, sourceFiles, specFor, checkModel } from '../tools/models/model-spec.mjs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const BUILT = { plaza: 'city-plaza.glb', commercial: 'commercial.glb', monorail: 'monorail.glb' };

for (const [folder, out] of Object.entries(BUILT)) {
  test(`models-src/${folder}: every model meets the spec and is in ${out}`, async () => {
    const built = await io.read(fileURLToPath(new URL(`../assets/models/${out}`, import.meta.url)));
    const names = built.getRoot().listScenes()[0].listChildren().map((n) => n.getName());
    const files = sourceFiles(folder);
    for (const { name, file } of files) {
      assert.equal(specFor(name)?.folder, folder, name);
      assert.deepEqual(checkModel(name, await io.read(file)), [], name);
    }
    assert.deepEqual(names.sort(), files.map((f) => f.name).sort(), 'run: node tools/models/build-models.mjs - plaza,commercial,monorail');
  });
}

test('the check reports a model that is too big, badly named or missing its glow', async () => {
  const [{ file }] = sourceFiles('plaza').filter((f) => f.name === 'CityTower');
  const doc = await io.read(file);
  assert.ok(checkModel('CityNope', doc).length);
  doc.getRoot().listScenes()[0].listChildren()[0].setName('CitySlim').setExtras({ kind: 'CitySlim' });
  doc.getRoot().listMaterials().find((m) => m.getName() === 'PLAYER_GLOW').setName('Glow');
  const problems = checkModel('CitySlim', doc).join('; ');
  assert.match(problems, /along x/);
  assert.match(problems, /no PLAYER_GLOW/);
});

test('monorail and street models have rules of their own', async () => {
  assert.deepEqual(FOLDERS, ['plaza', 'commercial', 'monorail', 'street', 'megastructure', 'streets', 'characters', 'life', 'apartments-new']);
  for (const n of ['Train', 'TrackBeam', 'TrackCurve', 'TrackPillar']) assert.equal(specFor(n).folder, 'monorail');
  for (const n of ['StreetLight', 'PathLight', 'Truck', 'Walker']) assert.equal(specFor(n).folder, 'street');
  for (const folder of ['monorail', 'street']) for (const { name, file } of sourceFiles(folder)) {
    assert.equal(specFor(name)?.folder, folder, name);
    assert.deepEqual(checkModel(name, await io.read(file)), [], name);
  }
  // a building is no beam: wrong frame, and it doesn't reach the beam's ends
  const doc = await io.read(sourceFiles('commercial')[0].file);
  doc.getRoot().listScenes()[0].listChildren()[0].setName('TrackBeam').setExtras({ kind: 'TrackBeam' });
  const problems = checkModel('TrackBeam', doc).join('; ');
  assert.match(problems, /y from .* must stay in/);
  assert.match(problems, /z must reach from/);
});

// A model of one box: [x0, x1, y0, y1, z0, z1].
function boxModel(name, [x0, x1, y0, y1, z0, z1], material = 'Road') {
  const doc = new Document(), buffer = doc.createBuffer();
  const corners = [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].flatMap((z) => [x, y, z])));
  const faces = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive().setMaterial(doc.createMaterial(material).setEmissiveFactor([1, 1, 1])).setIndices(acc('SCALAR', new Uint16Array(faces)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(corners))).setAttribute('NORMAL', acc('VEC3', new Float32Array(24).fill(0.577)));
  doc.createScene().addChild(doc.createNode(name).setExtras({ kind: name }).setMesh(doc.createMesh().addPrimitive(prim)));
  return doc;
}

test('models that move: one skeleton, the right clips, clips that loop', () => {
  const drone = ({ end = 0, clip = 'hover', skinned = true } = {}) => {
    const doc = boxModel('Drone', [-0.2, 0.2, 0, 0.1, -0.15, 0.15], 'PLAYER_GLOW');
    const root = doc.getRoot(), buffer = root.listBuffers()[0], [node] = root.listScenes()[0].listChildren();
    const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    if (skinned) {
      const joint = doc.createNode('Rotor').setTranslation([0, 0.1, 0]);
      const [prim] = node.getMesh().listPrimitives();
      prim.setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(32))).setAttribute('WEIGHTS_0', acc('VEC4', Float32Array.from({ length: 32 }, (_, i) => +(i % 4 === 0))));
      node.addChild(joint).setSkin(doc.createSkin().addJoint(joint));
      const sampler = doc.createAnimationSampler().setInput(acc('SCALAR', new Float32Array([0, 1]))).setOutput(acc('VEC3', new Float32Array([0, 0.1, 0, 0, 0.1 + end, 0])));
      doc.createAnimation(clip).addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(joint).setTargetPath('translation').setSampler(sampler));
    }
    return checkModel('Drone', doc).join('; ');
  };
  assert.equal(drone(), '');
  assert.match(drone({ end: 0.05 }), /doesn't end as it starts/);
  assert.match(drone({ clip: 'fly' }), /needs the clips hover, has fly/);
  assert.match(drone({ skinned: false }), /needs one skeleton/);
});

test('billboards need a display the game can draw on; apartments keep their height', () => {
  assert.match(checkModel('Poster1', boxModel('Poster1', [-0.03, 0.03, 0, 0.07, -0.004, 0.004])).join('; '), /no SCREEN material/);
  assert.match(checkModel('Poster1', boxModel('Poster1', [-0.03, 0.03, 0, 0.07, -0.004, 0.004], 'SCREEN')).join('; '), /SCREEN needs a flat rectangle/);
  assert.equal(checkModel('AptFloor1', boxModel('AptFloor1', [-0.2, 0.2, 0, 0.088, -0.2, 0.2], 'PLAYER_GLOW')).join('; '), '');
  assert.match(checkModel('AptFloor1', boxModel('AptFloor1', [-0.2, 0.2, 0, 0.07, -0.2, 0.2], 'PLAYER_GLOW')).join('; '), /tall, at least/);
});

test('megastructure and streets: in their ground, clear of dice and coin, hiding nothing', () => {
  const problems = (name, box, material) => checkModel(name, boxModel(name, box, material)).join('; ');
  assert.equal(problems('Mega_0', [-1, 1, 0, 1.8, -3.4, -2]), '');
  assert.equal(problems('Mega_3', [-1, 1, 0.5, 1.8, -3.4, -2], 'PLAYER_GLOW'), '');
  assert.match(problems('Mega_3', [-1, 1, 0.5, 1.8, -3.4, -2]), /PLAYER_GLOW/);
  assert.match(problems('Mega_0', [-1, 1, 0, 1.8, -4.5, -2]), /hides the lanes/);
  assert.match(problems('Mega_0', [-1, 1, 0, 1, -3.4, -1]), /must stay in/);
  assert.equal(problems('Streets', [-4, 4, 0, 0.005, -1, -0.6]), '');
  assert.match(problems('Streets', [-4, 4, 0, 0.02, -1, -0.6]), /coin lands/);
  assert.match(problems('Streets', [1.2, 4, 0, 0.02, 1, 1.4]), /dice land/);
  assert.match(problems('Streets', [3, 4, 0, 0.02, -3.4, -3]), /commercial buildings/);
});

test('the street plan check accepts a smooth plan and names what is wrong with a bad one', () => {
  const y = 0, arc = (n) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n * Math.PI);
  // two half-circles round the dice's right side, and a straight street between their ends
  const oval = { nodes: { a: [2, y, -0.6], b: [2, y, 1.2] }, portals: [], lots: [], streets: [
    { from: 'a', to: 'b', points: [] },
    { from: 'a', to: 'b', points: arc(12).map((t) => [2 + 0.9 * Math.sin(t), y, 0.3 - 0.9 * Math.cos(t)]) }] };
  assert.deepEqual(checkStreetPlan(oval).problems.filter((p) => !p.startsWith('left out')), []);
  const bad = (change) => checkStreetPlan({ ...oval, ...change }).problems.join('; ');
  assert.match(bad({ nodes: { a: [1, y, -0.6], b: [1, y, 1.2] } }), /dice/);
  assert.match(bad({ streets: oval.streets.slice(0, 1) }), /dead end/);
  assert.match(bad({ streets: oval.streets.map((s) => ({ ...s, oneWay: true })) }), /reached/);
  assert.match(bad({ streets: [oval.streets[0], { from: 'a', to: 'b', points: [[2.9, y, 0.3]] }] }), /at one point/);
  assert.match(bad({ lots: [{ plot: 1, x: 2, z: 0.3, rot: 0 }] }), /stands on street 0/);
  assert.match(bad({ nodes: { a: [4.5, y, -0.6], b: [4.5, y, 1.2] } }), /leaves the ground/);
});
