import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { sourceFiles, specFor, checkModel } from '../tools/models/model-spec.mjs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const BUILT = { plaza: 'city-plaza.glb', commercial: 'commercial.glb' };

for (const [folder, out] of Object.entries(BUILT)) {
  test(`models-src/${folder}: every model meets the spec and is in ${out}`, async () => {
    const built = await io.read(fileURLToPath(new URL(`../assets/models/${out}`, import.meta.url)));
    const names = built.getRoot().listScenes()[0].listChildren().map((n) => n.getName());
    const files = sourceFiles(folder);
    for (const { name, file } of files) {
      assert.equal(specFor(name)?.folder, folder, name);
      assert.deepEqual(checkModel(name, await io.read(file)), [], name);
    }
    assert.deepEqual(names.sort(), files.map((f) => f.name).sort(), 'run: node tools/models/build-models.mjs - plaza,commercial');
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
