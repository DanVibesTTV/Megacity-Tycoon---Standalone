// Runs the code relay on its own: `npm run relay [-- --port 8791 --host 0.0.0.0]`.
//
// Use it to play over a home network without the internet server (players enter
// ws://<this PC's address>:8791 as the server in Host / Join online), or to run your own relay
// somewhere. Nothing is stored; stop it with Ctrl+C.

import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createCodeRelay } from './code-relay.mjs';

export function startRelayServer({ port = 8791, host = '127.0.0.1', ...options } = {}) {
  const relay = createCodeRelay(options);
  const server = createServer((req, res) => {
    const { rooms, players } = relay.stats();
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Megacity Tycoon code relay: ${rooms} game(s), ${players} player(s) joined\n`);
  });
  server.on('upgrade', (req, socket, head) => { if (!relay.handleUpgrade(req, socket, head)) socket.destroy(); });
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve({
      port: server.address().port,
      relay,
      close: () => new Promise((r) => { relay.close(); server.close(() => r()); server.closeAllConnections?.(); }),
    }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i === -1 ? d : process.argv[i + 1]; };
  const host = arg('host', '0.0.0.0');
  // Run on its own, there is no proxy in front, so the socket's address is the player's.
  const { port } = await startRelayServer({ port: Number(arg('port', 8791)), host, trustProxy: false });
  console.log(`Megacity Tycoon code relay listening on ws://${host}:${port} (Ctrl+C to stop)`);
}
