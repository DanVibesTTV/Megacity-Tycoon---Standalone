// The rules as a small program beside another engine: one JSON message per line on standard input,
// the answers as lines on standard output (src/bridge/rules-bridge.js lists them).
// It opens no network port, and it ends when the engine closes its input, so nothing is left running.
//
//   node tools/unreal/rules.mjs

import { createInterface } from 'node:readline';
import { RulesBridge } from '../../src/bridge/rules-bridge.js';

const bridge = new RulesBridge();
const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
console.log = console.info = console.warn = (...a) => console.error(...a); // stdout carries messages only

send(bridge.hello());
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  let msg;
  try { msg = JSON.parse(line); } catch { send({ t: 'error', reason: 'Not JSON', move: null }); continue; }
  if (msg?.t === 'quit') break;
  bridge.handle(msg).forEach(send);
}
process.stdin.destroy();
