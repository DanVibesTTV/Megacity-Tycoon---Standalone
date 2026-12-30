# Online games (host + invite code)

One player hosts: **Host a game** on the main menu gives a 6-digit invite code. Friends pick **Join with a code** and type it in. The host chooses the mode, adds or removes bots, can **Kick** anyone who joined (in the lobby or during the game, where a bot takes the seat), and starts the game.

## Who decides what

The host's PC runs the only real game (`src/net/host.js`). It rolls the dice, plays the bots and keeps everyone's credits. A joined player's PC holds a read-only copy built from the public state the host sends after every move (`Match.mirror`), and sends only *"I pick option N"*. The host checks every pick: is it that player's decision, is the option allowed now, is it for the current move. Editing the copy (hex editor, dev tools) only changes what that player's own screen shows until the next move overwrites it. The card deck order and the dice RNG never leave the host.

## How the PCs reach each other

1. Both connect out to the **code relay** (`tools/relay/code-relay.mjs`), by default at `wss://games.danvibes.net` (the Twitch-Board-Games session server mounts the same relay). It hands out the code and passes the first messages. Nobody opens router ports.
2. Over the relay the two PCs try a **direct link** (WebRTC data channel, `src/net/direct.js`, public STUN servers only to learn addresses). When it opens, game messages move to it.
3. When the direct link can't open (strict routers, some mobile hotspots) or breaks, messages keep going through the relay. Sequence numbers keep them in order when they switch.

The host lobby shows for each player whether they are on a *direct link* or *via the server*.

A direct link lets the two PCs see each other's IP address, as in any peer-to-peer game.

### Own relay / home network

`npm run relay` starts a relay on port 8791. Under **Server** in the Host / Join screens, everyone enters `ws://<that PC's address>:8791`.

## Dropped players, versions

- A player who drops out is played by a bot until they rejoin with the same code (their PC keeps a random player id in `megacity.online.clientId`).
- New players can't join a game that has started. A kicked player can't come back to that game.
- Everyone's game version must have the same first two numbers as the host's: 0.2.0 and 0.2.3 play together, 0.2.0 and 0.3.0 don't (`src/net/version.js`). The automatic version count raises the middle number whenever a change touches what both sides must agree on.
- Online games aren't saved. If the host loses the server, the game goes on locally with bots in the joined seats.

## Code map

| File | What |
|---|---|
| `src/net/transport.js` | Transport interface, invite code helpers, in-memory network for tests |
| `src/net/relay-transport.js` | WebSocket client for the code relay |
| `src/net/direct.js` | Direct link (WebRTC) on top of the relay, with relay fallback |
| `src/net/host.js` / `client.js` | Lobby, game authority, pick checks / the player's mirror |
| `src/net/online-view.js` | Host and Join screens |
| `tools/relay/` | The code relay and a standalone server for it |

The rules engine and the messages are engine-neutral JSON, so a Steam build can add a Steam networking transport with the same interface, and a Godot port can speak the same messages.
