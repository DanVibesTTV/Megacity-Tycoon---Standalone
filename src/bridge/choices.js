// Words and numbers for a person's decision in another engine (see rules-bridge.js): what each option
// is called, what it does, why it can't be picked, and the numbers of the square on offer. The game's
// own labels stay as they are; an engine that doesn't know these fields shows those.
//
//   options[i]  name, detail   short name, and what it does ('' = nothing to add)
//               reason         only on a disabled option: why it can't be picked now
//               alias          the game's word for it (roll, pass, back, end …), if it has one
//   promptYou                  the question, addressed to the person who decides
//   card                       buy and takeover: the square's numbers, as on the game's info card

import {
  SQUARES, DISTRICTS, TYPES, TYPE_NAMES, TIER_NAMES, COM_NAMES, TYPE_SQUARES, DISTRICT_SQUARES,
} from '../../games/megacity/logic.js';
import { splitChoice } from '../local/choice-text.js';
import { Match } from '../local/match.js';

// What tier 3 of a type adds, as on the game's tier card (SPECIAL in games/megacity/card.js).
const TIER3 = {
  food: 'rivals pay you 10 per Food property when they pass Payday Uplink',
  cyber: 'once per round, you may reroll your dice before moving',
  data: 'Payday Uplink pays you double',
  transit: 'landing on your Transit square, you may jump to another one you own',
};

const fmt = (n) => Math.round(n).toLocaleString('en-US');

export function explainDecision(match, d) {
  const s = match.state;
  const R = match.game.rules;
  const g = d.seat;
  const me = s.players[g];
  const nameOf = (o) => (o === g ? 'you' : match.players[o].name);
  const alive = s.players.map((_, o) => o).filter((o) => !s.players[o].out);
  const count = (o, t) => TYPE_SQUARES[t].filter((i) => s.owner[i] === o).length;
  const inDistrict = (o, k) => DISTRICT_SQUARES[k].filter((i) => s.owner[i] === o).length;
  const hasApts = (k) => DISTRICT_SQUARES[k].some((i) => s.apts[i] > 0);
  const tradable = (o) => SQUARES.some((q) => q.kind === 'property' && s.owner[q.i] === o && !hasApts(q.district));
  const effect = (kind) => s.effects.some((e) => e.kind === kind);
  const lacks = (price, what = 'It costs') => `${what} ${fmt(price)}, you have ${fmt(me.cash)}`;

  // The fee of a square if something were different: change(state) works on a copy of the match.
  // Without this round's events, which is how the info card counts.
  const feeIf = (sq, change = () => {}) => {
    const m = Match.mirror({ players: match.players, modeId: match.modeId, rules: match.rules, state: s });
    m.state.effects = [];
    m.state.players.forEach((p) => { p.overclock = false; });
    change(m.state);
    return { fee: m.game.fee(sq), com: m.game.comActive(sq), tier: m.game.tier(g, SQUARES[sq].type) };
  };

  const aptPrice = (i) => {
    const full = Math.round(SQUARES[i].price * R.aptCost * (effect('construction') ? 0.75 : 1));
    return me.permit ? Math.round(full / 2) : full;
  };

  function whyNoApartment() {
    const full = DISTRICTS.map((_, k) => k).filter((k) => inDistrict(g, k) === 4);
    if (!full.length) return 'You need all 4 properties of a district first';
    const ready = full.filter((k) => !R.permits || s.permits[g][k]);
    if (!ready.length) return `You need a district permit for ${DISTRICTS[full[0]].name} first. City Levy sells them`;
    if (effect('zoning')) return 'Zoning freeze: no apartments this round';
    const open = ready.flatMap((k) => DISTRICT_SQUARES[k]).filter((i) => s.apts[i] < 4);
    if (!open.length) return 'All your squares there have 4 apartments already';
    return lacks(Math.min(...open.map(aptPrice)), 'The cheapest apartment costs');
  }

  function whyNoTier() {
    const next = TYPES.map((t, k) => ({ t, k: s.bought[g][k], have: count(g, t) })).filter((x) => x.k < 3)
      .map((x) => ({ ...x, need: R.tierCounts[x.k], cost: R.tierCosts[x.k] }));
    if (!next.length) return 'You have every tier already';
    const ready = next.filter((x) => x.have >= x.need).sort((a, b) => a.cost - b.cost)[0];
    if (ready) return lacks(ready.cost, `${TYPE_NAMES[ready.t]} tier ${ready.k + 1} costs`);
    const x = next.sort((a, b) => (a.need - a.have) - (b.need - b.have) || a.need - b.need)[0];
    return `${TYPE_NAMES[x.t]} tier ${x.k + 1} needs ${x.need} ${TYPE_NAMES[x.t]} properties, you own ${x.have}`;
  }

  function whyNoTrade() {
    if (!s.tradeAvailable) {
      const where = { exchange: 'land on Rooftop Lounge', payday: 'pass Payday Uplink', both: 'land on Rooftop Lounge or pass Payday Uplink' }[R.trading];
      return where ? `Only in a turn in which you ${where}` : 'There is no trading in this match';
    }
    if (!tradable(g)) return 'You have no property to trade. Districts with apartments can\'t be traded';
    return 'No rival has a property to trade';
  }

  function whyNoVoucher() {
    if (!me.voucher) return 'You have no permit voucher';
    const open = DISTRICTS.map((x, k) => ({ x, k })).filter(({ k }) => !s.permits[g][k]);
    if (!open.length) return 'You have every district permit already';
    return lacks(Math.min(...open.map(({ x }) => Math.round(x.price * R.permitCost))), 'The cheapest permit costs');
  }

  const comLacks = (o) => lacks(o.data.act === 'comPermit' ? R.comPermitCost : R.comCosts[s.com[o.data.i]]);

  function reason(o) {
    switch (d.kind) {
      case 'jail': return o.alias === 'pay' ? lacks(R.bail) : 'You have no Bail Chip';
      case 'buy': return lacks(s.pending.price);
      case 'permit': return lacks(Math.round(DISTRICTS[o.data].price * R.permitCost));
      case 'pickCom': return comLacks(o);
      case 'tradeWant': return 'It would complete a district for you, and trades can\'t do that in this match';
      case 'tradeGive': return `It would complete a district for ${nameOf(s.pending.rival)}, and trades can't do that in this match`;
      case 'tradeCash': return o.data > 0 ? `You have only ${fmt(me.cash)}` : `${nameOf(s.pending.rival)} has only ${fmt(s.players[s.pending.rival].cash)}`;
      case 'stakeRival': case 'stakeType': return 'You hold this stake already';
      case 'build':
        switch (o.alias) {
          case 'build': return whyNoApartment();
          case 'upgrade': return whyNoTier();
          case 'sell': return 'You have nothing to sell';
          case 'trade': return whyNoTrade();
          case 'permit': return whyNoVoucher();
          case 'commercial': return lacks(Math.min(...comPrices()), 'The cheapest step costs');
          case 'stake': return alive.length < 2 ? 'There is no rival left' : lacks(stakeCost());
          default: return '';
        }
      default: return '';
    }
  }

  const stakeCost = () => (s.stakeOffer?.seat === g && s.stakeOffer.kind === 'switch'
    ? Math.round((s.stakes[g]?.price ?? R.stakeCost) * R.stakeSwitchRate) : R.stakeCost);

  // What the open commercial steps cost: a permit, the base building or the upgrade.
  function comPrices() {
    const out = [];
    TYPES.forEach((t, k) => {
      const have = TYPE_SQUARES[t].filter((i) => s.owner[i] === g && s.com[i] > 0);
      const tier = match.game.tier(g, t);
      if (!s.comPermits[g][k]) { if (tier >= 2 || have.length) out.push(R.comPermitCost); } else if (tier >= 2 && !have.length) out.push(R.comCosts[0]);
      else if (tier >= 3 && have.some((i) => s.com[i] === 1)) out.push(R.comCosts[1]);
    });
    return out.length ? out : [R.comPermitCost];
  }

  // On a glitch card "you" is the player it hits, who is not the one picking.
  function glitchDetail(card) {
    const t = nameOf(s.pending.seat);
    return {
      teleport: `${t} lands on one of 3 squares and picks which`,
      swap: `${t} swaps cash with a player of their choice`,
      blackout: 'One district charges no fees for 1 round',
      overclock: `The next fee ${t} receives is doubled`,
      reverse: `${t} moves backwards on the next roll`,
      jackpot: `${t} calls a coin: win 200 or lose 100`,
    }[card];
  }

  function squareDetail(i) {
    const q = SQUARES[i];
    if (q.kind !== 'property') return `Square ${i}`;
    const o = s.owner[i];
    if (o < 0) return `Square ${i}, unowned, price ${fmt(q.price)}`;
    return o === g ? `Square ${i}, yours` : `Square ${i}, ${nameOf(o)}'s, fee ${fmt(match.game.fee(i))}`;
  }

  // [name, detail], or null to split the game's own label.
  function words(o) {
    const label = match.text(o.label ?? '');
    if (o.alias === 'back' || o.alias === 'no') return [label, ''];
    switch (d.kind) {
      case 'jail': return {
        pay: [label, 'Leave now and roll as normal'],
        bail: [label, `Leave for free and roll as normal${me.bail ? `. You have ${me.bail}` : ''}`],
        roll: [label, `A double frees you. This is try ${me.jailTries + 1} of ${R.detentionTurns}`],
      }[o.alias];
      case 'takeover': {
        const { sq } = s.pending;
        const owner = nameOf(s.owner[sq]);
        return o.alias === 'takeover' ? [label, `${owner} gets the money and loses ${SQUARES[sq].name}`] : [`Leave it to ${owner}`, ''];
      }
      case 'glitch': return [splitChoice(label)?.name ?? label, glitchDetail(o.data)];
      case 'glitchTeleport': return [SQUARES[o.data].name, squareDetail(o.data)];
      case 'transit': return o.data == null ? [label, ''] : [label, squareDetail(o.data)];
      case 'glitchCoin': return [label, 'Right wins 200, wrong loses 100'];
      case 'pickBuild': {
        const to = feeIf(o.data, (x) => { x.apts[o.data]++; }).fee;
        return [SQUARES[o.data].name, `Apartment ${s.apts[o.data] + 1} for ${fmt(aptPrice(o.data))}: fee ${fmt(feeIf(o.data).fee)} → ${fmt(to)}`];
      }
      case 'pickTier': {
        const t = o.data, k = s.bought[g][TYPES.indexOf(t)], n = count(g, t);
        return [TIER_NAMES[t][k], `${TYPE_NAMES[t]} tier ${k + 1} for ${fmt(R.tierCosts[k])}: +${R.tierBonus[k]}× base fee on ${n === 1 ? 'your' : `each of your ${n}`} ${TYPE_NAMES[t]} ${n === 1 ? 'property' : 'properties'}${k === 2 ? `. Also, ${TIER3[t]}` : ''}`];
      }
      case 'pickCom': {
        const { act, t, i } = o.data;
        if (act === 'comPermit') return [`${TYPE_NAMES[t]} commercial permit`, `${fmt(R.comPermitCost)}: lets you build one commercial building on a ${TYPE_NAMES[t]} property`];
        const level = s.com[i];
        const to = feeIf(i, (x) => { x.com[i]++; }).fee;
        return [`${COM_NAMES[t][level]} on ${SQUARES[i].name}`, `${fmt(R.comCosts[level])}: tier bonus ×${R.comMult[level]} here, fee ${fmt(feeIf(i).fee)} → ${fmt(to)}`];
      }
      case 'permit': return [DISTRICTS[o.data].name, `${fmt(Math.round(DISTRICTS[o.data].price * R.permitCost))}, you own ${inDistrict(g, o.data)}/4. With all 4: fees ×${R.fullDistrictMult} and apartments`];
      case 'build': return {
        build: [label, 'Raises the fee of one square'],
        upgrade: [label, 'Raises the fee on all your properties of one type'],
        sell: [label, `Sells apartments or properties to the city for ${Math.round(R.sellRate * 100)}% of their price`],
        trade: [label, 'Swap a property with a rival, with cash on top if you like'],
        permit: [label, 'Buy a district permit now, without landing on City Levy'],
        stake: [label, `You get ${Math.round(R.stakeShare * 100)}% of every fee one rival collects`],
        commercial: [label, 'Multiplies the tier bonus of one property'],
      }[o.alias] ?? [label, ''];
      default: return null;
    }
  }

  function promptYou() {
    const p = s.pending;
    switch (d.kind) {
      case 'roll': return `Roll the dice${s.doubles ? ' again (double!)' : ''}`;
      case 'jail': return `You are in Detention Grid (try ${me.jailTries + 1}/${R.detentionTurns})`;
      case 'reroll': return `You rolled ${s.dice[0]} + ${s.dice[1]}. Keep it or reroll?`;
      case 'buy': return `You landed on ${SQUARES[p.sq].name} (${TYPE_NAMES[SQUARES[p.sq].type]}, ${DISTRICTS[SQUARES[p.sq].district].name})`;
      case 'takeover': return `Take over ${SQUARES[p.sq].name} from ${nameOf(s.owner[p.sq])}?`;
      case 'transit': return 'Jump along your Transit Grid?';
      case 'pickCard': return 'Pick a card';
      case 'glitch': return `Glitch! Pick what happens to ${nameOf(p.seat)}`;
      case 'glitchTeleport': return 'Glitch! Where do you land?';
      case 'glitchSwap': return 'Glitch! Who do you swap cash with?';
      case 'glitchCoin': return 'Jackpot or bust: heads or tails?';
      case 'council': return `City Council, round ${s.round}: you are in last place, so you pick this round's event`;
      case 'build': return `You have ${fmt(me.cash)} cr. What do you do?`;
      case 'pickBuild': return 'Build where?';
      case 'pickCom': return `Commercial buildings. You have ${fmt(me.cash)} cr`;
      case 'pickTier': return 'Upgrade which type?';
      case 'stakeRival': return `Whose fees do you want a share of, for ${fmt(stakeCost())}? You get ${Math.round(R.stakeShare * 100)}% of every fee they collect`;
      case 'stakeType': return `Which of ${nameOf(p.target)}'s types? You get ${Math.round(R.stakeShare * 100)}% of their fees from it`;
      case 'permit': return `Buy a district permit?${p.source === 'voucher' ? ' (voucher)' : ''} You have ${fmt(me.cash)} cr`;
      case 'pickSell': return 'Sell what?';
      case 'tradeRival': return 'Trade with whom?';
      case 'tradeWant': return `Which of ${nameOf(p.rival)}'s properties do you want?`;
      case 'tradeGive': return `Which property do you give for ${SQUARES[p.want].name}?`;
      case 'tradeCash': return 'Any cash on top?';
      case 'tradeAnswer': {
        const extra = p.cash > 0 ? ` and adds ${fmt(p.cash)}` : p.cash < 0 ? ` and wants ${fmt(-p.cash)} on top` : '';
        return `${nameOf(s.current)} offers ${SQUARES[p.give].name} for your ${SQUARES[p.want].name}${extra}`;
      }
      case 'debt': return `You owe ${fmt(s.debts[0].amount)} but have ${fmt(me.cash)}: sell something`;
      default: return match.text(d.prompt ?? '');
    }
  }

  // The numbers of the game's info card (property() in games/megacity/card.js).
  function card() {
    const { sq } = s.pending;
    const q = SQUARES[sq], base = Math.round(q.price * R.baseFee), level = s.com[sq];
    const after = feeIf(sq, (x) => { x.owner[sq] = g; });
    const have = count(g, q.type) + 1;
    const permit = !R.permits || s.permits[g][q.district];
    const hasComPermit = s.comPermits[g][TYPES.indexOf(q.type)];
    const table = [
      ['Fee', fmt(base)],
      ['District + permit', fmt(base * R.fullDistrictMult)],
      ['Apartments 1–4', R.aptMult.map((m) => fmt(base * m)).join(' / ')],
      ['Tier 1–3 bonus', R.tierBonus.map((m) => `+${fmt(base * m)}`).join(' / ')],
    ];
    if (level) table.push([COM_NAMES[q.type][level - 1], `tier bonus ×${R.comMult[level - 1]}`]);
    return {
      sq,
      price: d.kind === 'buy' ? s.pending.price : takeoverPrice(sq),
      owner: s.owner[sq],
      baseFee: base,
      feeNow: match.game.fee(sq),
      feeAfter: after.fee,
      district: { name: DISTRICTS[q.district].name, own: inDistrict(g, q.district) + 1, of: 4, permit },
      type: { name: TYPE_NAMES[q.type], count: have, tier: after.tier, nextTier: after.tier < 3 ? after.tier + 1 : null, nextAt: after.tier < 3 ? R.tierCounts[after.tier] : null },
      com: level ? {
        name: COM_NAMES[q.type][level - 1],
        works: after.com > 0,
        needs: after.com >= level ? null : !hasComPermit ? 'the commercial permit' : `tier ${after.com ? 3 : 2}`,
      } : null,
      table,
    };
  }

  function takeoverPrice(sq) {
    let v = SQUARES[sq].price;
    for (let l = 0; l < s.com[sq]; l++) v += R.comCosts[l];
    return Math.round(v * (effect('merger') ? R.mergerPremium : R.takeoverPremium));
  }

  const out = {
    promptYou: promptYou(),
    options: d.options.map((o) => {
      if (o.hidden) return o.alias ? { alias: o.alias } : {};
      const label = match.text(o.label ?? '');
      const split = words(o) ?? (() => { const x = splitChoice(label); return x ? [x.name, x.detail] : [label, '']; })();
      return {
        name: split[0], detail: split[1],
        ...(o.alias ? { alias: o.alias } : {}),
        ...(o.disabled ? { reason: reason(o) } : {}),
      };
    }),
  };
  if (d.kind === 'buy' || d.kind === 'takeover') out.card = card();
  return out;
}
