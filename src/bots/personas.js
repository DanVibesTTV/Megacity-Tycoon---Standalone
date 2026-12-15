// Bot personalities for the setup screen, the online lobby and the decision log.
// Plain data, no DOM: a persona is a focus (what the bot collects), a style (how much risk it
// takes) and a name that says both. The difficulty (level) is picked separately. The numbers
// behind focus, style and level live in games/megacity/logic.js (BOT_FOCUS, BOT_STYLE,
// BOT_LEVEL). Doc: docs/bots.md.

export const FOCI = [
  { id: 'district', name: 'District control', hint: 'Owns whole districts and builds apartment towers.' },
  { id: 'type', name: 'Type control', hint: 'Collects one trade across the city and buys its tiers.' },
  { id: 'balanced', name: 'Balanced', hint: 'Takes what pays best, district or type.' },
];

export const STYLES = [
  { id: 'aggressive', name: 'Aggressive', hint: 'Spends down to little cash, takes over, blocks rivals.' },
  { id: 'steady', name: 'Steady', hint: 'The classic bot: buys when it can afford to.' },
  { id: 'passive', name: 'Passive', hint: 'Keeps a big cushion, avoids takeovers and risky trades.' },
];

export const LEVELS = [
  { id: 'easy', name: 'Easy', hint: 'Misjudges now and then, never offers trades.' },
  { id: 'normal', name: 'Normal', hint: 'Plays its plan without mistakes.' },
  { id: 'hard', name: 'Hard', hint: 'Keeps cash for the fees ahead, blocks and watches the leader.' },
];

export const PERSONAS = [
  { id: 'district-aggressive', focus: 'district', style: 'aggressive', name: 'DistrictKingBot', blurb: 'Grabs whole districts and takes over whatever stands in the way.' },
  { id: 'district-steady', focus: 'district', style: 'steady', name: 'BlockBuilderBot', blurb: 'Fills a district square by square, then builds towers.' },
  { id: 'district-passive', focus: 'district', style: 'passive', name: 'LandlordBot', blurb: 'Sits on a safe district and collects the rent.' },
  { id: 'type-aggressive', focus: 'type', style: 'aggressive', name: 'BusinessTycoonBot', blurb: 'Corners one trade across the city, buying its tiers early.' },
  { id: 'type-steady', focus: 'type', style: 'steady', name: 'TradeBaronBot', blurb: 'Builds a network of one type and upgrades it.' },
  { id: 'type-passive', focus: 'type', style: 'passive', name: 'CollectorBot', blurb: 'Patiently collects one type, never overspends.' },
  { id: 'balanced-aggressive', focus: 'balanced', style: 'aggressive', name: 'CorporateRaiderBot', blurb: 'Buys anything that pays and raids the leader.' },
  { id: 'balanced-steady', focus: 'balanced', style: 'steady', name: 'CityPlannerBot', blurb: 'Weighs districts and types, plays the numbers.' },
  { id: 'balanced-passive', focus: 'balanced', style: 'passive', name: 'IndexFundBot', blurb: 'Spreads its money thin and safe.' },
];

export const RANDOM_PERSONA = 'random';
export const DEFAULT_LEVEL = 'normal';

export const personaById = (id) => PERSONAS.find((p) => p.id === id) ?? null;
export const levelById = (id) => LEVELS.find((l) => l.id === id) ?? LEVELS.find((l) => l.id === DEFAULT_LEVEL);
export const isPersonaName = (name) => PERSONAS.some((p) => name === p.name || new RegExp(`^${p.name} \\d+$`).test(name));

// What logic.js takes for one seat: { focus, style, level }, or null for a seat without a
// persona (an old save, or a person's seat that a bot took over): it plays as the classic bot.
export function botPersonaFor(player) {
  if (!player?.bot) return null;
  const p = personaById(player.persona);
  if (!p) return null;
  return { focus: p.focus, style: p.style, level: levelById(player.level).id };
}

// Short label for lists: "DistrictKingBot · Hard".
export function describeBot(player) {
  const p = personaById(player?.persona);
  const l = levelById(player?.level);
  return p ? `${FOCI.find((f) => f.id === p.focus).name} · ${STYLES.find((s) => s.id === p.style).name} · ${l.name}` : 'Classic bot';
}

// Settles "Random" personas (pick(n) → 0..n-1) and gives each bot its persona's name, numbered
// when two bots share one (DistrictKingBot, DistrictKingBot 2). Names a person typed stay.
// players: [{ name, bot, persona, level }] → a new list.
export function resolveBots(players, pick = (n) => Math.floor(Math.random() * n)) {
  const taken = new Set(players.filter((p) => p.bot && personaById(p.persona)).map((p) => p.persona));
  const out = players.map((p) => {
    if (!p.bot) return { ...p };
    let persona = p.persona;
    if (!personaById(persona)) {
      const free = PERSONAS.filter((x) => !taken.has(x.id));
      const pool = free.length ? free : PERSONAS;
      persona = pool[pick(pool.length)].id;
      taken.add(persona);
    }
    return { ...p, persona, level: levelById(p.level).id };
  });
  const counts = {};
  for (const p of out) {
    if (!p.bot) continue;
    const name = personaById(p.persona).name;
    if (!isAutoName(p.name)) continue;
    counts[name] = (counts[name] ?? 0) + 1;
    p.name = counts[name] > 1 ? `${name} ${counts[name]}` : name;
  }
  return out;
}

// A name the game gave (so it may be replaced): "Bot Cyan", a persona name, or empty.
export const isAutoName = (name) => !String(name ?? '').trim() || /^Bot [A-Z][a-z]+$/.test(name) || isPersonaName(name);
