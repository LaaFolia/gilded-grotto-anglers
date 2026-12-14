// Gilded Grotto Anglers — a side-view cross-section fishing game.
// One frame shows the sunset dock above water and three depth zones below it.
// Cast with a power meter, steer the sinking hook, win the balance-bar fight,
// then sell or auction your catch at the simulated dock marketplace. A treasure
// chest in the deep hides an Ancient Key: the whirlpool it opens leads to a
// crystal grotto with secret species and secret items. No network, no libraries:
// all art is drawn on canvas and all sound is synthesized.
import { SPECIES, RODS, BAITS, MUTATIONS, NPCS, FEED_NAMES, RARITY } from './data.js';
import { sfx, setMuted, isMuted } from './audio.js';

const W = 1280, H = 720, WATER_Y = 268;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = parseInt(params.get('seed') || '7', 10) || 7;
function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const rand = (a, b) => a + rng() * (b - a);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- state
const G = {
  screen: 'title',            // title | play | results
  phase: 'idle',              // idle | charging | flying | sinking | fight | card
  panel: null,                // null | shop | bestiary | market
  paused: false,
  time: 0,
  dayLeft: 240, quota: 900, earned: 0,
  coins: 120, catches: 0, bestValue: 0, bestName: '—',
  rodIdx: 0, baitIdx: 0, enchantLuck: 0, hasSecretRod: false,
  creel: [],                  // caught fish waiting to be sold / auctioned
  dex: {},                    // speciesId -> count
  power: 0, powerDir: 1,
  hook: { x: 330, y: WATER_Y - 60, vx: 0, vy: 0 },
  biteIn: 0, fight: null, card: null, stagedCard: null,
  hasKey: false, whirlpool: false, inGrotto: false, grottoChests: 0,
  feed: [], feedX: 0, chat: [], chatTimer: 2,
  market: { mult: { common: 1, uncommon: 1.1, rare: 1.3, epic: 1.5, legendary: 2, secret: 3 }, timer: 0 },
  auction: null, trade: null, tradeTimer: 26,
  toast: '', toastT: 0, particles: [], bubbles: [], ripples: [],
  buttons: [], mouse: { x: 0, y: 0, down: false }, keys: {},
  milestone50: false, milestone100: false,
};
const rod = () => RODS[G.rodIdx];
const bait = () => BAITS[G.baitIdx];
const luck = () => rod().luck + bait().luck + G.enchantLuck;
const isNight = () => G.dayLeft < 90;
const dexCount = () => Object.keys(G.dex).length;
const dexPct = () => Math.round((dexCount() / SPECIES.length) * 100);

function toast(msg) { G.toast = msg; G.toastT = 3.2; statusEl.textContent = msg; }
function feedPush(msg) { G.feed.unshift(msg); if (G.feed.length > 8) G.feed.pop(); }

// Ambient fish schools that swim the zones (pure decoration + bite targets).
const ambient = [];
for (let i = 0; i < 26; i++) {
  const zone = i % 3;
  ambient.push({
    x: rand(380, 1240), y: WATER_Y + 46 + zone * 128 + rand(-26, 60),
    dir: rng() < 0.5 ? 1 : -1, sp: rand(14, 42), s: rand(0.55, 1.15),
    spId: pick(SPECIES.filter((f) => f.zone === zone)).id, wob: rand(0, 6.28),
  });
}
const grottoFish = [];
for (let i = 0; i < 12; i++) {
  grottoFish.push({
    x: rand(300, 1220), y: WATER_Y + 60 + rand(0, 330), dir: rng() < 0.5 ? 1 : -1,
    sp: rand(12, 34), s: rand(0.7, 1.3), spId: pick(SPECIES.filter((f) => f.zone === 3)).id, wob: rand(0, 6.28),
  });
}
for (let i = 0; i < 40; i++) G.bubbles.push({ x: rand(340, 1270), y: rand(WATER_Y + 20, 700), r: rand(1.5, 4.5), sp: rand(12, 38) });

// ---------------------------------------------------------------- fish rolls
function rollSpecies(zone) {
  const pool = SPECIES.filter((f) => f.zone === zone && (!f.night || isNight() || G.inGrotto));
  const luckBoost = 1 + luck() / 100;
  const weights = pool.map((f) => {
    const base = { common: 100, uncommon: 42, rare: 13, epic: 3.2, legendary: 0.55, secret: 0.8 }[f.rarity];
    const rareBoost = f.rarity === 'common' ? 1 : Math.pow(luckBoost, f.rarity === 'uncommon' ? 0.7 : 1.4);
    return base * rareBoost;
  });
  let total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) { roll -= weights[i]; if (roll <= 0) return pool[i]; }
  return pool[0];
}

function rollCatch(zone) {
  const sp = rollSpecies(zone);
  const t = Math.pow(rng(), 1.6);                       // big specimens are rarer
  const cm = Math.round(lerp(sp.cm[0], sp.cm[1], t));
  const kg = +(lerp(sp.kg[0], sp.kg[1], t) * rand(0.9, 1.12)).toFixed(2);
  let mutation = null;
  const mutChance = 1 + luck() / 60;
  for (const m of MUTATIONS) if (rng() < m.chance * mutChance) { mutation = m; break; }
  const sizeMult = 0.7 + t * 0.9;
  const value = Math.max(2, Math.round(sp.value * sizeMult * (mutation ? mutation.mult : 1)));
  return { sp, cm, kg, mutation, value, perfect: false };
}

function zoneAt(y) {
  if (G.inGrotto) return 3;
  if (y < WATER_Y + 128) return 0;
  if (y < WATER_Y + 256) return 1;
  return 2;
}

// ---------------------------------------------------------------- actions
function startDay() {
  Object.assign(G, {
    screen: 'play', phase: 'idle', panel: null, dayLeft: 240, earned: 0,
    coins: 120, catches: 0, bestValue: 0, bestName: '—', creel: [], dex: {},
    rodIdx: 0, baitIdx: 0, enchantLuck: 0, hasSecretRod: false,
    hasKey: false, whirlpool: false, inGrotto: false, grottoChests: 0,
    card: null, stagedCard: null, fight: null, auction: null, trade: null,
    milestone50: false, milestone100: false,
  });
  feedPush('@captain_koi just joined the dock');
  toast('Cast! Hold CLICK or SPACE, release to throw. Quota: earn 900 coins before dark.');
}

function castLine() {
  const p = G.power;
  G.phase = 'flying';
  G.hook = { x: 338, y: WATER_Y - 88, vx: 150 + p * 380, vy: -(220 + p * 260) };
  sfx.cast();
}

function startFight(zone) {
  const catchObj = rollCatch(zone);
  if (catchObj.kg > rod().maxKg) {
    toast(`Too heavy! ${catchObj.kg} kg beats your rod's ${rod().maxKg} kg limit — it snaps free!`);
    sfx.slip(); G.phase = 'idle'; return;
  }
  G.fight = {
    catch: catchObj, fishPos: rand(0.25, 0.75), fishVel: 0, target: rand(0.15, 0.85),
    barPos: 0.25, barVel: 0, meter: 0.32, onTime: 0, totalTime: 0, dartT: 0, zone,
  };
  G.phase = 'fight';
  sfx.bite();
  toast(`BITE! Hold to raise the bar, release to drop it. Keep it on the fish!`);
}

function winFight() {
  const f = G.fight;
  const c = f.catch;
  c.perfect = f.totalTime > 0 && f.onTime / f.totalTime > 0.92;
  if (c.perfect) c.value = Math.round(c.value * 1.5);
  G.catches++;
  G.creel.push(c);
  const first = !G.dex[c.sp.id];
  G.dex[c.sp.id] = (G.dex[c.sp.id] || 0) + 1;
  if (c.value > G.bestValue) { G.bestValue = c.value; G.bestName = (c.mutation ? c.mutation.name + ' ' : '') + c.sp.name; }
  G.card = { kind: 'fish', catch: c, first };
  G.phase = 'card'; G.fight = null;
  sfx.catchJingle(c.sp.rarity);
  if (c.perfect) sfx.perfect();
  const label = `${c.mutation ? c.mutation.name + ' ' : ''}${c.sp.name}`;
  if (c.sp.rarity !== 'common') feedPush(`@you just caught a ${label} (${RARITY[c.sp.rarity].label})!`);
  if (!G.milestone50 && dexPct() >= 50) { G.milestone50 = true; G.coins += 250; toast('Bestiary 50% milestone: +250 coins!'); }
  if (!G.milestone100 && dexPct() >= 100) { G.milestone100 = true; G.coins += 1000; toast('Bestiary 100%! +1000 coins!'); }
  burst(G.hook.x, WATER_Y, RARITY[c.sp.rarity].color, 26);
}

function chestCatch() {
  G.catches++;
  if (G.inGrotto) {
    G.grottoChests++;
    if (G.grottoChests === 1) {
      G.enchantLuck += 25;
      G.card = { kind: 'item', title: 'Enchant Stone', icon: '◆', color: '#ff9ee8',
        text: 'A humming crystal from the grotto floor.', effect: 'Permanent +25% Luck' };
      sfx.secret();
    } else if (!G.hasSecretRod) {
      G.hasSecretRod = true; G.rodIdx = 4;
      G.card = { kind: 'item', title: 'Grotto Crystal Rod', icon: '✦', color: '#aef4ff',
        text: 'The secret rod of the grotto, grown from living crystal.',
        effect: 'Luck +160 · Control 270 · Max 400 kg' };
      sfx.secret();
      feedPush('@you found the Grotto Crystal Rod (SECRET)!');
    } else {
      const coins = 400; G.coins += coins; G.earned += coins;
      G.card = { kind: 'item', title: 'Grotto Treasure Chest', icon: '▣', color: '#ffd94d',
        text: 'Old coins and cut gems.', effect: `+${coins} coins` };
      sfx.chest();
    }
  } else if (!G.hasKey) {
    G.hasKey = true; G.whirlpool = true;
    G.card = { kind: 'item', title: 'Ancient Key', icon: '⚿', color: '#ffd94d',
      text: 'Pulled from a chest in the deep. The water nearby starts to swirl...',
      effect: 'A whirlpool portal appeared! Press G or click it.' };
    sfx.chest();
    feedPush('@you pulled an Ancient Key from the deep!');
  } else {
    const coins = 220; G.coins += coins; G.earned += coins;
    G.card = { kind: 'item', title: 'Sunken Treasure Chest', icon: '▣', color: '#ffd94d',
      text: 'Barnacled, but full of coin.', effect: `+${coins} coins` };
    sfx.chest();
  }
  G.phase = 'card';
  burst(G.hook.x, WATER_Y, '#ffd94d', 30);
}

function sellCatch(c, mult) {
  const price = Math.round(c.value * (mult ?? G.market.mult[c.sp.rarity]));
  G.coins += price; G.earned += price;
  G.creel = G.creel.filter((x) => x !== c);
  sfx.coin();
  return price;
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) G.particles.push({
    x, y, vx: rand(-130, 130), vy: rand(-190, -30), life: rand(0.5, 1.1), color, r: rand(2, 5),
  });
}

// ---------------------------------------------------------------- update
function update(dt) {
  G.time += dt;
  if (G.toastT > 0) G.toastT -= dt;
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 340 * dt; p.life -= dt; }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const b of G.bubbles) { b.y -= b.sp * dt; if (b.y < WATER_Y + 6) { b.y = rand(620, 705); b.x = rand(340, 1270); } }
  for (const r of G.ripples) { r.r += 46 * dt; r.a -= dt * 0.8; }
  G.ripples = G.ripples.filter((r) => r.a > 0);
  const school = G.inGrotto ? grottoFish : ambient;
  for (const f of school) {
    f.x += f.dir * f.sp * dt;
    if (f.x > 1260) f.dir = -1;
    if (f.x < 370) f.dir = 1;
  }
  G.feedX += dt * 55;

  // Simulated community: chat bubbles + a live catch feed, all local.
  G.chatTimer -= dt;
  if (G.chatTimer <= 0) {
    G.chatTimer = rand(3.5, 7);
    const npc = pick(NPCS);
    G.chat = G.chat.filter((c) => c.name !== npc.name);
    G.chat.push({ name: npc.name, text: pick(npc.lines), t: 4.5 });
    if (rng() < 0.55) {
      const sp = pick(SPECIES.filter((s) => s.zone < 3));
      const mut = rng() < 0.3 ? pick(MUTATIONS).name + ' ' : '';
      feedPush(`${pick(FEED_NAMES)} just caught a ${mut}${sp.name} (${RARITY[sp.rarity].label})!`);
    }
  }
  for (const c of G.chat) c.t -= dt;
  G.chat = G.chat.filter((c) => c.t > 0);

  // Marketplace prices drift; rare tiers swing hardest.
  G.market.timer -= dt;
  if (G.market.timer <= 0) {
    G.market.timer = 4;
    for (const k of Object.keys(G.market.mult)) {
      const swing = k === 'common' ? 0.06 : 0.16;
      G.market.mult[k] = clamp(G.market.mult[k] * rand(1 - swing, 1 + swing), 0.6, 3.6);
    }
  }
  // NPC auction bids climb while an auction runs.
  if (G.auction) {
    G.auction.t -= dt;
    G.auction.bidTimer -= dt;
    if (G.auction.bidTimer <= 0 && G.auction.t > 0) {
      G.auction.bidTimer = rand(0.7, 1.5);
      G.auction.bid = Math.round(G.auction.bid * rand(1.06, 1.22));
      G.auction.bidder = pick(FEED_NAMES);
      sfx.reel();
    }
    if (G.auction.t <= 0) {
      const price = sellCatch(G.auction.catch, 1);
      const final = Math.max(price, G.auction.bid);
      G.coins += final - price; G.earned += final - price;
      toast(`Auction sold to ${G.auction.bidder} for ${final} coins!`);
      feedPush(`${G.auction.bidder} won the auction for ${final} coins!`);
      G.auction = null;
    }
  }
  // NPC trade offers for your best creel fish.
  G.tradeTimer -= dt;
  if (G.trade) { G.trade.t -= dt; if (G.trade.t <= 0) G.trade = null; }
  else if (G.tradeTimer <= 0 && G.screen === 'play') {
    G.tradeTimer = rand(24, 40);
    const best = [...G.creel].sort((a, b) => b.value - a.value)[0];
    if (best && best.value >= 60) {
      G.trade = { catch: best, offer: Math.round(best.value * rand(1.25, 1.7)), from: pick(FEED_NAMES), t: 14 };
      toast(`${G.trade.from} offers ${G.trade.offer} coins for your ${best.sp.name}! (Market panel)`);
    }
  }

  if (G.screen !== 'play' || G.paused || G.panel) return;
  G.dayLeft -= dt;
  if (G.dayLeft <= 0) { G.dayLeft = 0; G.screen = 'results'; return; }

  const hold = G.mouse.down || G.keys[' '];
  if (G.phase === 'idle' && hold && !G.card) { G.phase = 'charging'; G.power = 0; G.powerDir = 1; }
  else if (G.phase === 'charging') {
    G.power += G.powerDir * dt * 1.15;
    if (G.power >= 1) { G.power = 1; G.powerDir = -1; }
    if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
    if (!hold) castLine();
  } else if (G.phase === 'flying') {
    G.hook.vy += 620 * dt;
    G.hook.x += G.hook.vx * dt;
    G.hook.y += G.hook.vy * dt;
    if (G.hook.y >= WATER_Y && G.hook.vy > 0) {
      G.hook.y = WATER_Y;
      G.phase = 'sinking';
      G.biteIn = rand(1.4, 3.4);
      G.ripples.push({ x: G.hook.x, r: 6, a: 0.9 });
      sfx.splash();
    }
    if (G.hook.x > 1250) { G.phase = 'idle'; toast('Cast too far — it splashed past the cove.'); }
  } else if (G.phase === 'sinking') {
    const steer = (G.keys['arrowright'] || G.keys['d'] ? 1 : 0) - (G.keys['arrowleft'] || G.keys['a'] ? 1 : 0);
    G.hook.x = clamp(G.hook.x + steer * 190 * dt, 360, 1245);
    const maxY = G.inGrotto ? 668 : WATER_Y + 128 * (rod().depth + 1) - 14;
    G.hook.y = Math.min(G.hook.y + 74 * dt, maxY);
    if (rng() < dt * 2) sfx.bubble();
    G.biteIn -= dt;
    if (G.biteIn <= 0) {
      const zone = zoneAt(G.hook.y);
      const chestChance = G.inGrotto ? 0.16 : zone === 2 ? 0.07 : 0.012;
      if (rng() < chestChance) chestCatch();
      else startFight(zone);
    }
  } else if (G.phase === 'fight' && G.fight) {
    const f = G.fight;
    const sp = f.catch.sp;
    f.dartT -= dt;
    if (f.dartT <= 0) {
      f.dartT = sp.behaviour === 'dart' ? rand(0.35, 0.8) : rand(0.9, 1.8);
      f.target = sp.behaviour === 'sinker' ? rand(0.05, 0.45)
        : sp.behaviour === 'floater' ? rand(0.55, 0.95) : rand(0.08, 0.92);
    }
    const accel = (f.target - f.fishPos) * (sp.behaviour === 'dart' ? 14 : 5.5) * sp.speed;
    f.fishVel += accel * dt;
    f.fishVel *= Math.pow(0.12, dt);
    f.fishPos = clamp(f.fishPos + f.fishVel * dt, 0.02, 0.98);
    // Player bar: hold to rise, release to fall.
    f.barVel += (hold ? 2.6 : -2.1) * dt;
    f.barVel *= Math.pow(0.02, dt);
    const barH = rod().control / 420;
    f.barPos = clamp(f.barPos + f.barVel * dt, 0, 1 - barH);
    const onFish = f.fishPos >= f.barPos && f.fishPos <= f.barPos + barH;
    f.totalTime += dt;
    if (onFish) { f.onTime += dt; f.meter += dt * 0.24; if (rng() < dt * 6) sfx.reel(); }
    else f.meter -= dt * 0.17;
    if (f.meter >= 1) winFight();
    else if (f.meter <= 0) {
      toast(`The ${sp.name} slipped the hook...`);
      sfx.slip(); G.fight = null; G.phase = 'idle';
    }
  }
}

// ---------------------------------------------------------------- input
function toLogical(e) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / W, rect.height / H);
  const ox = (rect.width - W * scale) / 2, oy = (rect.height - H * scale) / 2;
  return { x: (e.clientX - rect.left - ox) / scale, y: (e.clientY - rect.top - oy) / scale };
}
canvas.addEventListener('pointermove', (e) => { G.mouse = { ...G.mouse, ...toLogical(e) }; });
canvas.addEventListener('pointerdown', (e) => {
  const p = toLogical(e);
  G.mouse = { ...p, down: true };
  for (const b of [...G.buttons].reverse()) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.fn(); G.mouse.down = false; return; }
  }
  if (G.screen === 'title') { startDay(); G.mouse.down = false; return; }
  if (G.screen === 'results') { G.screen = 'title'; G.mouse.down = false; return; }
  if (G.phase === 'card' && G.card) { G.card = null; G.phase = 'idle'; G.mouse.down = false; }
});
window.addEventListener('pointerup', () => { G.mouse.down = false; });
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  G.keys[k] = true;
  if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
  if (k === 'm') { setMuted(!isMuted()); toast(isMuted() ? 'Sound off (M)' : 'Sound on (M)'); }
  if (k === 'p' && G.screen === 'play') G.paused = !G.paused;
  if (k === 'r') startDay();
  if (G.screen === 'title' && (k === ' ' || k === 'enter')) { startDay(); return; }
  if (G.screen === 'results' && (k === ' ' || k === 'enter')) { G.screen = 'title'; return; }
  if (G.screen !== 'play') return;
  if (k === 's') G.panel = G.panel === 'shop' ? null : 'shop';
  if (k === 'b') G.panel = G.panel === 'bestiary' ? null : 'bestiary';
  if (k === 't') G.panel = G.panel === 'market' ? null : 'market';
  if (k === 'escape') G.panel = null;
  if (k === 'g') toggleGrotto();
  if (k === ' ' && G.phase === 'card' && G.card) { G.card = null; G.phase = 'idle'; }
});
window.addEventListener('keyup', (e) => { G.keys[e.key.toLowerCase()] = false; });

function toggleGrotto() {
  if (G.inGrotto) { G.inGrotto = false; G.phase = 'idle'; toast('Back at the sunset dock.'); sfx.splash(); }
  else if (G.whirlpool) {
    G.inGrotto = true; G.phase = 'idle'; G.panel = null;
    toast('The whirlpool pulls you into the Gilded Grotto...');
    sfx.secret();
    feedPush('@you vanished into the whirlpool?!');
  }
}

// ---------------------------------------------------------------- drawing helpers
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size = 16, color = '#fff', align = 'left', weight = '600') {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function button(x, y, w, h, label, fn, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? 'rgba(90,100,120,0.55)' : hover ? (opts.hover || '#ffb84d') : (opts.bg || 'rgba(20,32,52,0.88)');
  rr(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = opts.border || 'rgba(255,214,150,0.75)'; ctx.lineWidth = 1.5; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 15, opts.disabled ? '#aab' : hover && !opts.keepColor ? '#33200a' : (opts.color || '#ffe9c4'), 'center', '700');
  if (!opts.disabled) G.buttons.push({ x, y, w, h, fn });
}

function drawFishShape(x, y, s, dir, sp, alpha = 1, silhouette = false) {
  const body = silhouette ? 'rgba(16,24,40,0.85)' : sp.body;
  const fin = silhouette ? 'rgba(16,24,40,0.85)' : sp.fin;
  ctx.save();
  ctx.translate(x, y); ctx.scale(dir * s, s); ctx.globalAlpha = alpha;
  if (!silhouette && RARITY[sp.rarity].glow !== 'rgba(184,199,217,0.0)') {
    ctx.shadowColor = RARITY[sp.rarity].color; ctx.shadowBlur = 16;
  }
  ctx.fillStyle = fin;
  ctx.beginPath(); // tail
  if (sp.shape === 3) { ctx.moveTo(-34, 0); ctx.lineTo(-52, -9); ctx.lineTo(-52, 9); }
  else if (sp.shape === 4) { ctx.moveTo(-30, 0); ctx.lineTo(-50, -16); ctx.lineTo(-44, 0); ctx.lineTo(-50, 16); }
  else { ctx.moveTo(-26, 0); ctx.lineTo(-44, -15); ctx.lineTo(-44, 15); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  const len = sp.shape === 3 ? 52 : sp.shape === 4 ? 40 : 34;
  const tall = sp.shape === 1 ? 17 : sp.shape === 4 ? 10 : sp.shape === 3 ? 8 : 13;
  ctx.ellipse(0, 0, len, tall, 0, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = fin; // dorsal + pectoral fins
  ctx.beginPath(); ctx.moveTo(-8, -tall + 2); ctx.lineTo(6, -tall - 11); ctx.lineTo(16, -tall + 3); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(2, 4); ctx.lineTo(-8, 15); ctx.lineTo(10, 10); ctx.closePath(); ctx.fill();
  if (!silhouette) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(4, -tall * 0.35, len * 0.55, tall * 0.32, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(len * 0.62, -3, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14202e'; ctx.beginPath(); ctx.arc(len * 0.66, -3, 2.4, 0, Math.PI * 2); ctx.fill();
    if (sp.id === 'angler' || sp.id === 'crystal' || sp.id === 'heart') { // lure light
      ctx.strokeStyle = fin; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(len * 0.7, -tall); ctx.quadraticCurveTo(len * 0.95, -tall - 16, len * 1.05, -tall - 6); ctx.stroke();
      ctx.fillStyle = '#ffe98a'; ctx.shadowColor = '#ffe98a'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(len * 1.05, -tall - 6, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
}

function drawAngler(x, y, color, hat, rodAngle, name, rodName, isPlayer) {
  ctx.save(); ctx.translate(x, y);
  const bob = Math.sin(G.time * 2 + x) * 1.6;
  ctx.translate(0, bob);
  ctx.strokeStyle = '#2c2118'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(-6, 0); ctx.moveTo(0, -34); ctx.lineTo(9, 0); ctx.stroke(); // legs
  ctx.fillStyle = color; rr(-11, -66, 22, 36, 8); ctx.fill(); // coat
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(1, -76, 11, 0, Math.PI * 2); ctx.fill(); // head
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.ellipse(1, -84, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
  rr(-9, -97, 20, 14, 5); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(4, -58); ctx.lineTo(22, -48); ctx.stroke(); // arm
  const tipX = 22 + Math.cos(rodAngle) * 108, tipY = -48 + Math.sin(rodAngle) * 108;
  ctx.strokeStyle = isPlayer && G.hasSecretRod ? '#aef4ff' : '#6b4a2a'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(16, -44); ctx.quadraticCurveTo(22 + Math.cos(rodAngle) * 60, -48 + Math.sin(rodAngle) * 62 - 6, tipX, tipY); ctx.stroke();
  ctx.restore();
  if (name) {
    text(name, x + 4, y - 112, 13, isPlayer ? '#ffd94d' : '#d9ecff', 'center', '700');
    if (rodName) text(rodName, x + 4, y - 97, 10.5, 'rgba(220,235,255,0.75)', 'center', '500');
  }
  return { tipX: x + 22 + Math.cos(rodAngle) * 108, tipY: y + bob - 48 + Math.sin(rodAngle) * 108 };
}

function drawScene() {
  const night = isNight() && !G.inGrotto;
  // ---- sky / cave backdrop
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  if (G.inGrotto) { sky.addColorStop(0, '#160f2e'); sky.addColorStop(1, '#2c1a52'); }
  else if (night) { sky.addColorStop(0, '#0b1533'); sky.addColorStop(0.7, '#27356b'); sky.addColorStop(1, '#5a4a7a'); }
  else { sky.addColorStop(0, '#3a4a8f'); sky.addColorStop(0.45, '#c65d7b'); sky.addColorStop(0.8, '#ff9e5e'); sky.addColorStop(1, '#ffd166'); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, WATER_Y);

  if (G.inGrotto) {
    // crystal cave: stalactites + glowing crystals
    for (let i = 0; i < 16; i++) {
      const x = i * 84 + ((i * 37) % 30), len = 46 + ((i * 53) % 90);
      ctx.fillStyle = '#241544';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 34, 0); ctx.lineTo(x + 17, len); ctx.closePath(); ctx.fill();
    }
    const crystalCols = ['#ff9ee8', '#7af2ff', '#c792ff', '#aef4ff'];
    for (let i = 0; i < 22; i++) {
      const x = 30 + i * 58 + ((i * 29) % 24), hgt = 26 + ((i * 41) % 58);
      const col = crystalCols[i % 4];
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.moveTo(x, WATER_Y + 4); ctx.lineTo(x + 9, WATER_Y - hgt); ctx.lineTo(x + 18, WATER_Y + 4); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }
    text('✦ THE GILDED GROTTO ✦', 640, 138, 30, '#ffd9f4', 'center', '800');
    text('secret waters · secret species · press G to leave', 640, 166, 15, '#c9b8ff', 'center', '600');
  } else {
    // sun / moon, clouds, hills
    const sunX = 1010, sunY = night ? 74 : 196;
    ctx.fillStyle = night ? '#f4f0dc' : '#fff3b0';
    ctx.shadowColor = night ? '#dfe8ff' : '#ffd166'; ctx.shadowBlur = 46;
    ctx.beginPath(); ctx.arc(sunX, sunY, night ? 30 : 44, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    if (night) for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + ((i * 13) % 10) / 16})`;
      ctx.fillRect((i * 173) % W, (i * 67) % 190, 2.4, 2.4);
    }
    ctx.fillStyle = night ? 'rgba(40,52,96,0.8)' : 'rgba(255,214,190,0.75)';
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 260 + G.time * (6 + i * 2)) % (W + 260)) - 130, cy = 44 + (i % 3) * 42;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 74, 17, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 44, cy + 6, 52, 13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = night ? '#1c2a52' : '#7a4a6b';
    ctx.beginPath(); ctx.moveTo(0, WATER_Y);
    for (let x = 0; x <= W; x += 80) ctx.lineTo(x, WATER_Y - 34 - Math.sin(x * 0.008 + 2) * 30);
    ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = night ? '#141f3f' : '#5d3a58';
    ctx.beginPath(); ctx.moveTo(0, WATER_Y);
    for (let x = 0; x <= W; x += 80) ctx.lineTo(x, WATER_Y - 12 - Math.sin(x * 0.011) * 20);
    ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  }

  // ---- water with three depth zones
  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  if (G.inGrotto) { water.addColorStop(0, '#3a2a7a'); water.addColorStop(0.5, '#241a5e'); water.addColorStop(1, '#120b36'); }
  else if (night) { water.addColorStop(0, '#1d3a66'); water.addColorStop(0.5, '#12294f'); water.addColorStop(1, '#081830'); }
  else { water.addColorStop(0, '#2e8fa3'); water.addColorStop(0.35, '#1d6f8f'); water.addColorStop(0.7, '#144a73'); water.addColorStop(1, '#0a2c52'); }
  ctx.fillStyle = water; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
  // god rays
  ctx.save(); ctx.globalAlpha = G.inGrotto ? 0.10 : 0.13; ctx.fillStyle = G.inGrotto ? '#ff9ee8' : '#ffe9b0';
  for (let i = 0; i < 5; i++) {
    const x = 480 + i * 180 + Math.sin(G.time * 0.4 + i) * 22;
    ctx.beginPath(); ctx.moveTo(x, WATER_Y); ctx.lineTo(x + 54, WATER_Y); ctx.lineTo(x + 150, H); ctx.lineTo(x + 40, H); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  if (!G.inGrotto) {
    const zones = [['SHALLOWS', WATER_Y + 20], ['MID-WATER', WATER_Y + 148], ['THE DEEP', WATER_Y + 276]];
    ctx.setLineDash([7, 9]); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.5;
    for (const y of [WATER_Y + 128, WATER_Y + 256]) { ctx.beginPath(); ctx.moveTo(340, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const [label, y] of zones) text(label, 1252, y, 12, 'rgba(220,240,255,0.55)', 'right', '700');
    if (rod().depth < 2) text('🔒 deeper line needed', 1252, WATER_Y + 300, 12, 'rgba(255,201,77,0.8)', 'right', '600');
  }
  // surface shimmer + ripples
  ctx.strokeStyle = 'rgba(255,240,210,0.8)'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) ctx.lineTo(x, WATER_Y + Math.sin(x * 0.045 + G.time * 2.4) * 2.6);
  ctx.stroke();
  for (const r of G.ripples) {
    ctx.strokeStyle = `rgba(255,255,255,${r.a})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, WATER_Y + 3, r.r, r.r * 0.24, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // plants, rocks, treasure chest on the deep floor
  for (let i = 0; i < 18; i++) {
    const x = 370 + i * 52 + ((i * 31) % 22), hgt = 40 + ((i * 47) % 80);
    ctx.strokeStyle = G.inGrotto ? 'rgba(122,242,255,0.55)' : 'rgba(46,160,110,0.75)';
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, H);
    ctx.quadraticCurveTo(x + Math.sin(G.time * 1.3 + i) * 12, H - hgt * 0.6, x + Math.sin(G.time * 1.3 + i + 1) * 18, H - hgt);
    ctx.stroke();
  }
  ctx.fillStyle = G.inGrotto ? '#2c1a52' : '#173a5e';
  for (let i = 0; i < 9; i++) {
    const x = 400 + i * 104 + ((i * 43) % 30);
    ctx.beginPath(); ctx.ellipse(x, H - 4, 52 + (i % 3) * 16, 22 + (i % 4) * 7, 0, Math.PI, Math.PI * 2); ctx.fill();
  }
  if (!G.inGrotto) drawChest(1120, H - 34, 0.9);
  else drawChest(1080, H - 34, 1.05);

  // ambient fish + bubbles
  const school = G.inGrotto ? grottoFish : ambient;
  for (const f of school) {
    const sp = SPECIES.find((s) => s.id === f.spId);
    if (sp.night && !night && !G.inGrotto) continue;
    drawFishShape(f.x, f.y + Math.sin(G.time * 2.2 + f.wob) * 5, f.s, f.dir, sp, 0.92);
  }
  ctx.fillStyle = 'rgba(220,245,255,0.5)';
  for (const b of G.bubbles) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }

  // whirlpool portal
  if (G.whirlpool && !G.inGrotto) {
    const x = 930, y = WATER_Y + 8;
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = `rgba(174,244,255,${0.85 - i * 0.18})`; ctx.lineWidth = 4 - i * 0.6;
      ctx.beginPath();
      ctx.ellipse(x, y, 26 + i * 17, (26 + i * 17) * 0.3, 0, G.time * (2.4 - i * 0.4), G.time * (2.4 - i * 0.4) + 4.2);
      ctx.stroke();
    }
    text('✦ WHIRLPOOL — press G ✦', x, y - 42, 16, '#aef4ff', 'center', '800');
    G.buttons.push({ x: x - 90, y: y - 34, w: 180, h: 68, fn: toggleGrotto });
  }

  drawDockAndAnglers();
}

function drawChest(x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.shadowColor = '#ffd94d'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#7a4a22'; rr(-30, -16, 60, 32, 6); ctx.fill();
  ctx.fillStyle = '#96602e'; rr(-30, -30, 60, 18, 8); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd94d'; ctx.fillRect(-4, -30, 8, 46);
  rr(-8, -12, 16, 16, 3); ctx.fill();
  ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.arc(0, -4, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawDockAndAnglers() {
  const dockY = WATER_Y - 14;
  // posts + planks
  ctx.fillStyle = '#4a3220';
  for (const x of [36, 150, 264, 352]) ctx.fillRect(x, dockY, 13, 120);
  ctx.fillStyle = '#7a5533';
  for (let i = 0; i < 9; i++) { rr(8 + i * 44, dockY - 12, 42, 13, 3); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,190,120,0.35)'; ctx.fillRect(8, dockY - 12, 396, 3);
  // lantern post
  ctx.fillStyle = '#3a2818'; ctx.fillRect(382, dockY - 96, 7, 96);
  ctx.fillStyle = '#ffe98a'; ctx.shadowColor = '#ffca6a'; ctx.shadowBlur = 26;
  rr(372, dockY - 122, 27, 30, 6); ctx.fill(); ctx.shadowBlur = 0;
  ctx.strokeStyle = '#3a2818'; ctx.lineWidth = 2.5; rr(372, dockY - 122, 27, 30, 6); ctx.stroke();

  // NPC anglers on the dock (simulated community) + the player at the end
  const npcX = [66, 148, 228];
  NPCS.slice(0, 3).forEach((npc, i) => {
    drawAngler(npcX[i], dockY - 12, npc.color, npc.hat, -0.62 + Math.sin(G.time * 0.9 + i * 2) * 0.05, npc.name, npc.rod, false);
    const chat = G.chat.find((c) => c.name === npc.name);
    if (chat) {
      const wdt = Math.max(120, chat.text.length * 7.4);
      const bx = clamp(npcX[i] - wdt / 2 + (i - 1) * 34, 8, 600), by = dockY - 192 + (i === 1 ? 46 : 0);
      ctx.fillStyle = 'rgba(255,252,244,0.96)'; rr(bx, by, wdt, 34, 11); ctx.fill();
      ctx.beginPath(); ctx.moveTo(npcX[i] - 7, by + 34); ctx.lineTo(npcX[i] + 9, by + 34); ctx.lineTo(npcX[i], by + 48); ctx.closePath(); ctx.fill();
      text(chat.text, bx + wdt / 2, by + 18, 14.5, '#243044', 'center', '600');
    }
  });
  const charging = G.phase === 'charging';
  const angle = charging ? -0.9 - G.power * 0.5 : G.phase === 'idle' ? -0.72 : -0.42;
  const tip = drawAngler(322, dockY - 12, '#ffd166', '#c65d3b', angle, '@you', rod().name, true);

  // line + hook
  if (G.phase === 'flying' || G.phase === 'sinking' || G.phase === 'fight') {
    ctx.strokeStyle = 'rgba(240,248,255,0.9)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(tip.tipX, tip.tipY);
    ctx.quadraticCurveTo((tip.tipX + G.hook.x) / 2, Math.min(tip.tipY, G.hook.y) - 26, G.hook.x, G.hook.y);
    ctx.stroke();
    ctx.fillStyle = '#ff5e5e'; ctx.beginPath(); ctx.arc(G.hook.x, G.hook.y, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(G.hook.x, G.hook.y - 3, 3.4, 0, Math.PI * 2); ctx.fill();
    if (G.phase === 'fight' && G.fight) {
      const sp = G.fight.catch.sp;
      const fx = G.hook.x + Math.sin(G.time * 7) * 16, fy = G.hook.y + 26 + Math.cos(G.time * 5.4) * 8;
      drawFishShape(fx, fy, 1.05, Math.sin(G.time * 7) > 0 ? 1 : -1, sp);
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(G.hook.x, WATER_Y + 4, 22 + i * 15 + Math.sin(G.time * 6 + i) * 4, 6 + i * 3.4, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  if (charging) { // power meter
    const x = 272, y = dockY - 168;
    ctx.fillStyle = 'rgba(10,18,32,0.8)'; rr(x, y, 150, 24, 9); ctx.fill();
    const grad = ctx.createLinearGradient(x, 0, x + 150, 0);
    grad.addColorStop(0, '#7fe0a8'); grad.addColorStop(0.6, '#ffd166'); grad.addColorStop(1, '#ff5e5e');
    ctx.fillStyle = grad; rr(x + 3, y + 3, 144 * G.power, 18, 7); ctx.fill();
    text('POWER', x + 75, y - 13, 13, '#ffe9c4', 'center', '800');
  }
}

// ---------------------------------------------------------------- HUD & panels
function drawHUD() {
  ctx.fillStyle = 'rgba(10,18,32,0.78)'; rr(12, 10, 690, 52, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  const mins = Math.floor(G.dayLeft / 60), secs = Math.floor(G.dayLeft % 60);
  text(`🪙 ${G.coins}`, 30, 37, 21, '#ffd94d', 'left', '800');
  text(`🎣 ${G.catches} caught`, 150, 37, 17, '#eaf4ff', 'left', '700');
  text(`✦ Luck ${luck()}%`, 292, 37, 17, '#ff9ee8', 'left', '800');
  text(`${isNight() ? '🌙 ' : ''}${mins}:${String(secs).padStart(2, '0')}`, 420, 37, 18, isNight() ? '#bfe3ff' : '#ffe9c4', 'left', '800');
  // quota bar
  text(`Quota ${Math.min(G.earned, G.quota)}/${G.quota}`, 512, 27, 13, '#cfe4ff', 'left', '700');
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(512, 40, 172, 11, 5); ctx.fill();
  ctx.fillStyle = G.earned >= G.quota ? '#7fe0a8' : '#ffb84d';
  rr(512, 40, 172 * clamp(G.earned / G.quota, 0, 1), 11, 5); ctx.fill();

  button(716, 12, 128, 48, '🛒 Shop [S]', () => { G.panel = G.panel === 'shop' ? null : 'shop'; });
  button(852, 12, 168, 48, `📖 Bestiary ${dexPct()}% [B]`, () => { G.panel = G.panel === 'bestiary' ? null : 'bestiary'; });
  button(1028, 12, 150, 48, '🏪 Market [T]', () => { G.panel = G.panel === 'market' ? null : 'market'; });
  button(1186, 12, 82, 48, isMuted() ? '🔇 [M]' : '🔊 [M]', () => setMuted(!isMuted()));

  // live catch feed ticker
  const feedText = G.feed.length ? G.feed.join('    ✦    ') + '    ✦    ' : 'Welcome to the dock ✦ ';
  ctx.fillStyle = 'rgba(10,18,32,0.72)'; ctx.fillRect(0, H - 34, W, 34);
  ctx.fillStyle = '#ffd94d'; rr(0, H - 34, 118, 34, 0); ctx.fill();
  text('● LIVE FEED', 59, H - 16, 14, '#33200a', 'center', '800');
  ctx.save(); ctx.beginPath(); ctx.rect(122, H - 34, W - 122, 34); ctx.clip();
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  const tw = Math.max(ctx.measureText(feedText).width, 1);
  const off = 130 - (G.feedX % tw);
  text(feedText, off, H - 16, 16, '#d9ecff', 'left', '600');
  text(feedText, off + tw, H - 16, 16, '#d9ecff', 'left', '600');
  ctx.restore();

  if (G.toastT > 0 && G.toast) {
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
    const wdt = ctx.measureText(G.toast).width + 44;
    ctx.fillStyle = 'rgba(10,18,32,0.88)'; rr(640 - wdt / 2, 74, wdt, 42, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.7)'; ctx.stroke();
    text(G.toast, 640, 96, 17, '#ffe9c4', 'center', '700');
  }
  if (G.paused) {
    ctx.fillStyle = 'rgba(6,10,20,0.55)'; ctx.fillRect(0, 0, W, H);
    text('PAUSED — press P to resume', 640, 340, 40, '#fff', 'center', '800');
  }
}

function drawFightBar() {
  const f = G.fight; if (!f) return;
  const x = 1146, y = 118, w = 58, h = 420;
  ctx.fillStyle = 'rgba(10,18,32,0.85)'; rr(x - 34, y - 52, w + 68, h + 104, 16); ctx.fill();
  ctx.strokeStyle = RARITY[f.catch.sp.rarity].color; ctx.lineWidth = 2; ctx.stroke();
  text(f.catch.sp.name, x + w / 2, y - 34, 15, RARITY[f.catch.sp.rarity].color, 'center', '800');
  text(RARITY[f.catch.sp.rarity].label, x + w / 2, y - 15, 12.5, '#cfe4ff', 'center', '700');
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, '#2e8fa3'); grad.addColorStop(1, '#0a2c52');
  ctx.fillStyle = grad; rr(x, y, w, h, 12); ctx.fill();
  const barH = (rod().control / 420) * h;
  const barY = y + h - (f.barPos * h) - barH;
  const onFish = f.fishPos >= f.barPos && f.fishPos <= f.barPos + rod().control / 420;
  ctx.fillStyle = onFish ? 'rgba(127,224,168,0.9)' : 'rgba(255,209,102,0.85)';
  rr(x + 4, barY, w - 8, barH, 10); ctx.fill();
  const fishY = y + h - f.fishPos * h;
  drawFishShape(x + w / 2, fishY, 0.62, 1, f.catch.sp);
  // catch meter
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(x - 22, y + h + 14, w + 44, 16, 8); ctx.fill();
  ctx.fillStyle = f.meter > 0.65 ? '#7fe0a8' : f.meter > 0.3 ? '#ffd166' : '#ff5e5e';
  rr(x - 22, y + h + 14, (w + 44) * clamp(f.meter, 0, 1), 16, 8); ctx.fill();
  text('HOLD / RELEASE', x + w / 2, y + h + 46, 12.5, '#ffe9c4', 'center', '800');
}

function drawCatchCard(card, cx = 640, cy = 348, withButtons = true) {
  const w = 430, h = 300, x = cx - w / 2, y = cy - h / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 34;
  ctx.fillStyle = 'rgba(14,24,44,0.96)'; rr(x, y, w, h, 20); ctx.fill();
  ctx.restore();
  if (card.kind === 'fish') {
    const c = card.catch, r = RARITY[c.sp.rarity];
    ctx.strokeStyle = c.mutation ? c.mutation.color : r.color; ctx.lineWidth = 3; rr(x, y, w, h, 20); ctx.stroke();
    if (c.perfect) {
      ctx.fillStyle = '#ffd94d'; rr(cx - 118, y - 19, 236, 38, 19); ctx.fill();
      text('★ PERFECT CATCH +50% ★', cx, y + 1, 17, '#33200a', 'center', '800');
    }
    text(`${c.mutation ? c.mutation.name.toUpperCase() + ' ' : ''}${c.sp.name}`, cx, y + 40, 29, c.mutation ? c.mutation.color : '#fff', 'center', '800');
    text(`${r.label}${card.first ? ' · NEW BESTIARY ENTRY!' : ''}`, cx, y + 68, 16, r.color, 'center', '800');
    const glow = ctx.createRadialGradient(cx, y + 128, 8, cx, y + 128, 120);
    glow.addColorStop(0, r.glow); glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow; ctx.fillRect(cx - 150, y + 60, 300, 150);
    drawFishShape(cx, y + 128, 1.9, 1, c.sp);
    if (c.mutation) for (let i = 0; i < 9; i++) {
      ctx.fillStyle = c.mutation.color;
      const sx = cx - 130 + ((i * 67) % 260), sy = y + 84 + ((i * 41) % 92);
      text('✦', sx, sy, 15, c.mutation.color, 'center', '800');
    }
    text(`${c.cm} cm   ·   ${c.kg} kg${c.mutation ? `   ·   mutation ×${c.mutation.mult}` : ''}`, cx, y + 196, 18, '#eaf4ff', 'center', '700');
    if (r.odds) text(`rarity odds ≈ 1 in ${r.odds.toLocaleString('en-US')}`, cx, y + 220, 15, '#9fc4e8', 'center', '600');
    text(`worth ${c.value} coins`, cx, y + 246, 19, '#ffd94d', 'center', '800');
    if (withButtons) {
      button(cx - 196, y + h - 48, 186, 38, `Sell now +${Math.round(c.value * G.market.mult[c.sp.rarity])} 🪙`, () => {
        const price = sellCatch(c); G.card = null; G.phase = 'idle'; toast(`Sold for ${price} coins!`);
      }, { bg: '#2e7a4f', hover: '#7fe0a8', color: '#eafff2' });
      button(cx + 10, y + h - 48, 186, 38, 'Keep in creel 🎒', () => { G.card = null; G.phase = 'idle'; });
    }
  } else {
    ctx.strokeStyle = card.color; ctx.lineWidth = 3; rr(x, y, w, h, 20); ctx.stroke();
    text('SECRET ITEM', cx, y + 36, 15, card.color, 'center', '800');
    text(card.icon, cx, y + 108, 74, card.color, 'center', '800');
    text(card.title, cx, y + 168, 30, '#fff', 'center', '800');
    text(card.text, cx, y + 202, 15.5, '#cfe4ff', 'center', '600');
    text(card.effect, cx, y + 234, 17, '#ffd94d', 'center', '800');
    if (withButtons) button(cx - 100, y + h - 48, 200, 38, 'Take it ✦', () => { G.card = null; G.phase = 'idle'; },
      { bg: '#6b3fa0', hover: '#c792ff', color: '#f4eaff' });
  }
}

function panelFrame(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(8,14,28,0.62)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(14,24,44,0.97)'; rr(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  text(title, x + w / 2, y + 32, 26, '#ffe9c4', 'center', '800');
  button(x + w - 52, y + 12, 40, 40, '✕', () => { G.panel = null; }, { size: 17 });
}

function drawShop(x = 240, y = 92, w = 800, h = 536) {
  panelFrame(x, y, w, h, '🛒 Dock Shop — rods & bait');
  text(`🪙 ${G.coins} coins · total Luck ${luck()}% (rod ${rod().luck}% + bait ${bait().luck}% + enchant ${G.enchantLuck}%)`,
    x + w / 2, y + 64, 16, '#ff9ee8', 'center', '700');
  RODS.forEach((r, i) => {
    const ry = y + 92 + i * 62;
    const owned = i === G.rodIdx, canAfford = r.price >= 0 && G.coins >= r.price;
    ctx.fillStyle = owned ? 'rgba(127,224,168,0.16)' : 'rgba(255,255,255,0.05)';
    rr(x + 28, ry, w - 56, 54, 12); ctx.fill();
    text(`${r.secret ? '✦ ' : ''}${r.name}`, x + 48, ry + 20, 18, r.secret ? '#aef4ff' : '#fff', 'left', '800');
    text(`Luck +${r.luck}% · Control ${r.control} · Line depth ${r.depth === 3 ? 'grotto' : ['shallows', 'mid', 'deep'][r.depth]} · Max ${r.maxKg} kg`,
      x + 48, ry + 41, 14, '#9fc4e8', 'left', '600');
    if (owned) text('EQUIPPED', x + w - 128, ry + 28, 15, '#7fe0a8', 'center', '800');
    else if (r.price < 0) text(G.hasSecretRod ? 'OWNED' : 'grotto only 🔒', x + w - 128, ry + 28, 14, '#ff9ee8', 'center', '700');
    else button(x + w - 208, ry + 9, 160, 38, `Buy ${r.price} 🪙`, () => {
      if (G.coins < r.price) { sfx.denied(); return; }
      G.coins -= r.price; G.rodIdx = i; sfx.buy(); toast(`${r.name} equipped! Luck now ${luck()}%.`);
    }, { disabled: !canAfford, bg: '#2e7a4f', hover: '#7fe0a8', color: '#eafff2' });
  });
  const by = y + 92 + RODS.length * 62 + 8;
  text('Bait (more Luck = rarer fish & mutations):', x + 48, by, 15, '#ffe9c4', 'left', '700');
  BAITS.forEach((b, i) => {
    const bx = x + 28 + i * ((w - 56) / 4);
    const owned = i === G.baitIdx;
    ctx.fillStyle = owned ? 'rgba(127,224,168,0.16)' : 'rgba(255,255,255,0.05)';
    rr(bx, by + 16, (w - 72) / 4, 62, 12); ctx.fill();
    text(b.name, bx + (w - 72) / 8, by + 34, 14.5, '#fff', 'center', '800');
    text(`Luck +${b.luck}%`, bx + (w - 72) / 8, by + 54, 13, '#ff9ee8', 'center', '700');
    if (!owned && b.price > 0) G.buttons.push({ x: bx, y: by + 16, w: (w - 72) / 4, h: 62, fn: () => {
      if (G.coins < b.price) { sfx.denied(); toast(`Need ${b.price} coins for ${b.name}.`); return; }
      G.coins -= b.price; G.baitIdx = i; sfx.buy(); toast(`${b.name} on the hook! Luck ${luck()}%.`);
    }});
    if (!owned && b.price > 0) text(`${b.price} 🪙`, bx + (w - 72) / 8, by + 70, 12.5, '#ffd94d', 'center', '700');
    if (owned) text('IN USE', bx + (w - 72) / 8, by + 70, 12.5, '#7fe0a8', 'center', '800');
  });
}

function drawBestiary(x = 190, y = 92, w = 900, h = 536, compact = false) {
  panelFrame(x, y, w, h, compact ? `📖 Bestiary ${dexPct()}%` : `📖 Bestiary — ${dexCount()}/${SPECIES.length} species (${dexPct()}%)`);
  text(compact ? '50% = +250 🪙 · 100% = +1000 🪙' : 'Milestones: 50% = +250 🪙 · 100% = +1000 🪙 · night species 🌙 · grotto species ✦',
    x + w / 2, y + 64, 15, '#9fc4e8', 'center', '600');
  const cols = compact ? 3 : 5;
  const cw = (w - 56 - (cols - 1) * 12) / cols, ch = compact ? 76 : 128;
  SPECIES.forEach((sp, i) => {
    const cx = x + 28 + (i % cols) * (cw + 12), cy = y + 84 + Math.floor(i / cols) * (ch + (compact ? 9 : 12));
    const caught = (G.dex[sp.id] || 0) > 0;
    ctx.fillStyle = caught ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.35)';
    rr(cx, cy, cw, ch, 12); ctx.fill();
    ctx.strokeStyle = caught ? RARITY[sp.rarity].color : 'rgba(140,160,190,0.35)';
    ctx.lineWidth = 1.6; ctx.stroke();
    drawFishShape(cx + cw / 2, cy + (compact ? 25 : 44), compact ? 0.66 : 0.95, 1, sp, 1, !caught);
    text(caught ? sp.name : '???', cx + cw / 2, cy + ch - (compact ? 30 : 40), compact ? 13 : 15,
      caught ? '#fff' : '#7a8aa5', 'center', '800');
    text(`${RARITY[sp.rarity].label}${sp.night ? ' 🌙' : ''}${sp.zone === 3 ? ' ✦ grotto' : ''}${caught ? ` · ×${G.dex[sp.id]}` : ''}`,
      cx + cw / 2, cy + ch - (compact ? 13 : 19), 12, caught ? RARITY[sp.rarity].color : '#5d6d87', 'center', '700');
  });
}

function drawMarket(x = 190, y = 92, w = 900, h = 536) {
  panelFrame(x, y, w, h, '🏪 Dock Marketplace — live prices');
  text('Prices drift every few seconds — sell at the peak, or auction a trophy!',
    x + w / 2, y + 62, 15, '#9fc4e8', 'center', '600');
  const tiers = Object.keys(RARITY);
  tiers.forEach((k, i) => {
    const bx = x + 28 + i * ((w - 56) / 6);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; rr(bx, y + 82, (w - 72) / 6, 58, 11); ctx.fill();
    text(RARITY[k].label, bx + (w - 72) / 12, y + 102, 14, RARITY[k].color, 'center', '800');
    const m = G.market.mult[k];
    text(`×${m.toFixed(2)} ${m >= 1.25 ? '▲' : m <= 0.85 ? '▼' : '●'}`, bx + (w - 72) / 12, y + 126, 17,
      m >= 1.25 ? '#7fe0a8' : m <= 0.85 ? '#ff8a8a' : '#eaf4ff', 'center', '800');
  });
  // creel list
  const listY = y + 162;
  text(`🎒 Your creel (${G.creel.length} fish)`, x + 40, listY, 17, '#ffe9c4', 'left', '800');
  const sorted = [...G.creel].sort((a, b) => b.value - a.value).slice(0, 5);
  if (!sorted.length) text('Empty — go catch something worth selling!', x + 40, listY + 36, 15, '#9fc4e8', 'left', '600');
  sorted.forEach((c, i) => {
    const ry = listY + 18 + i * 46;
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; rr(x + 28, ry, w - 330, 40, 10); ctx.fill();
    drawFishShape(x + 76, ry + 20, 0.55, 1, c.sp);
    text(`${c.mutation ? c.mutation.name + ' ' : ''}${c.sp.name} · ${c.kg} kg`, x + 126, ry + 21, 15.5,
      c.mutation ? c.mutation.color : '#fff', 'left', '700');
    text(`${Math.round(c.value * G.market.mult[c.sp.rarity])} 🪙`, x + w - 330, ry + 21, 16, '#ffd94d', 'right', '800');
  });
  const total = G.creel.reduce((s, c) => s + Math.round(c.value * G.market.mult[c.sp.rarity]), 0);
  button(x + 28, y + h - 64, 250, 46, `Sell all for ${total} 🪙`, () => {
    if (!G.creel.length) { sfx.denied(); return; }
    let sum = 0; while (G.creel.length) sum += sellCatch(G.creel[0]);
    toast(`Sold the whole creel for ${sum} coins!`);
  }, { bg: '#2e7a4f', hover: '#7fe0a8', color: '#eafff2', size: 16 });
  // auction + trade column
  const ax = x + w - 286;
  ctx.fillStyle = 'rgba(255,158,232,0.08)'; rr(ax, listY - 14, 258, 252, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,158,232,0.55)'; ctx.stroke();
  text('🔨 NPC Auction', ax + 129, listY + 12, 18, '#ff9ee8', 'center', '800');
  const best = [...G.creel].sort((a, b) => b.value - a.value)[0];
  if (G.auction) {
    const a = G.auction;
    text(`${a.catch.mutation ? a.catch.mutation.name + ' ' : ''}${a.catch.sp.name}`, ax + 129, listY + 46, 16, '#fff', 'center', '800');
    text(`top bid ${a.bid} 🪙`, ax + 129, listY + 78, 24, '#ffd94d', 'center', '800');
    text(`by ${a.bidder} · ${Math.ceil(a.t)}s left`, ax + 129, listY + 106, 14, '#cfe4ff', 'center', '600');
    button(ax + 29, listY + 132, 200, 44, 'Accept bid now', () => { G.auction.t = 0.01; },
      { bg: '#6b3fa0', hover: '#c792ff', color: '#f4eaff' });
  } else if (best && (best.value >= 80 || best.mutation)) {
    text(`Auction your best:`, ax + 129, listY + 44, 14.5, '#cfe4ff', 'center', '600');
    text(`${best.mutation ? best.mutation.name + ' ' : ''}${best.sp.name} (${best.value} 🪙)`, ax + 129, listY + 70, 15.5, '#fff', 'center', '800');
    button(ax + 29, listY + 96, 200, 44, 'Start auction 🔨', () => {
      G.auction = { catch: best, bid: Math.round(best.value * 0.9), bidder: pick(FEED_NAMES), t: 16, bidTimer: 0.6 };
      feedPush(`@you listed a ${best.sp.name} at auction!`);
      sfx.chest();
    }, { bg: '#6b3fa0', hover: '#c792ff', color: '#f4eaff' });
  } else {
    text('Catch a rare or mutated', ax + 129, listY + 52, 14.5, '#cfe4ff', 'center', '600');
    text('fish (80+ 🪙) to auction it.', ax + 129, listY + 76, 14.5, '#cfe4ff', 'center', '600');
  }
  if (G.trade) {
    const ty = listY + 196;
    ctx.fillStyle = 'rgba(255,217,77,0.12)'; rr(ax + 10, ty, 238, 66, 12); ctx.fill();
    text(`💬 ${G.trade.from} offers`, ax + 129, ty + 18, 14, '#ffe9c4', 'center', '700');
    text(`${G.trade.offer} 🪙 for your ${G.trade.catch.sp.name}`, ax + 129, ty + 40, 14.5, '#ffd94d', 'center', '800');
    G.buttons.push({ x: ax + 10, y: ty, w: 238, h: 66, fn: () => {
      const c = G.trade.catch, offer = G.trade.offer, from = G.trade.from;
      G.creel = G.creel.filter((v) => v !== c);
      G.coins += offer; G.earned += offer; G.trade = null; sfx.coin();
      toast(`Trade done with ${from}: +${offer} coins!`);
    }});
    text('click to accept trade', ax + 129, ty + 58, 11.5, '#cfe4ff', 'center', '600');
  }
  text(`🪙 ${G.coins} · earned ${G.earned}/${G.quota} quota`, x + w - 40, y + h - 40, 16, '#ffd94d', 'right', '800');
}

function drawTitle() {
  ctx.fillStyle = 'rgba(8,14,28,0.34)'; ctx.fillRect(0, 0, W, 300);
  text('GILDED GROTTO', 640, 108, 76, '#ffd94d', 'center', '900');
  text('A N G L E R S', 640, 162, 40, '#ff9ee8', 'center', '800');
  text('Cast at sunset · sell at the market · find the secret grotto', 640, 202, 19, '#eaf4ff', 'center', '600');
  button(490, 228, 300, 56, '▶  START FISHING', () => startDay(), { bg: '#c65d3b', hover: '#ffb84d', color: '#fff7ea', size: 21 });
  ctx.fillStyle = 'rgba(10,18,32,0.82)'; rr(150, 600, 980, 76, 14); ctx.fill();
  text('Hold CLICK / SPACE to charge the cast, release to throw · steer the hook with ← →', 640, 624, 16, '#eaf4ff', 'center', '700');
  text('In a fight: hold to raise the bar, release to drop it · S shop · B bestiary · T market · G grotto · P pause · M mute · R restart', 640, 652, 14.5, '#9fc4e8', 'center', '600');
}

function drawResults() {
  ctx.fillStyle = 'rgba(8,14,28,0.66)'; ctx.fillRect(0, 0, W, H);
  const won = G.earned >= G.quota;
  ctx.fillStyle = 'rgba(14,24,44,0.97)'; rr(340, 130, 600, 430, 22); ctx.fill();
  ctx.strokeStyle = won ? '#7fe0a8' : '#ffb84d'; ctx.lineWidth = 3; ctx.stroke();
  text(won ? '🌅 QUOTA SMASHED!' : '🌙 The dock goes dark...', 640, 196, 38, won ? '#7fe0a8' : '#ffb84d', 'center', '900');
  const stars = G.earned >= G.quota * 1.8 ? '★★★' : G.earned >= G.quota ? '★★☆' : G.earned >= G.quota * 0.55 ? '★☆☆' : '☆☆☆';
  text(stars, 640, 244, 44, '#ffd94d', 'center', '900');
  text(`Earned ${G.earned} / ${G.quota} coins`, 640, 300, 23, '#fff', 'center', '800');
  text(`Fish caught: ${G.catches} · Bestiary: ${dexPct()}% (${dexCount()}/${SPECIES.length})`, 640, 342, 19, '#cfe4ff', 'center', '600');
  text(`Best catch: ${G.bestName} (${G.bestValue} 🪙)`, 640, 380, 19, '#ff9ee8', 'center', '700');
  text(G.hasSecretRod ? '✦ You claimed the Grotto Crystal Rod!' : G.whirlpool ? 'The whirlpool still swirls... the grotto awaits.' : 'Rumor: something glitters in the deep...',
    640, 420, 16.5, '#9fc4e8', 'center', '600');
  button(490, 462, 300, 56, '↻  FISH ANOTHER DAY', () => startDay(), { bg: '#c65d3b', hover: '#ffb84d', color: '#fff7ea', size: 19 });
}

// ---------------------------------------------------------------- screenshot staging
function stageShot(name) {
  startDay();
  G.toast = ''; G.toastT = 0;
  G.feed = [
    '@mika_fishes just caught a Gilded Ember Koi (Rare)!',
    '@old_tomas just caught a Moon Eel (Rare)!',
    '@prism.pip just caught a Prismatic Glass Trout (Uncommon)!',
    '@captain_koi just caught a Sunset Minnow (Common)!',
  ];
  G.chat = [
    { name: '@mika_fishes', text: 'grotto is real!', t: 99 },
    { name: '@old_tomas', text: 'deep zone pays', t: 99 },
    { name: '@prism.pip', text: 'PERFECT!!', t: 99 },
  ];
  if (name === 'start') {
    G.screen = 'title'; G.coins = 486; G.catches = 9; G.earned = 512;
    G.rodIdx = 2; G.baitIdx = 1;
  } else if (name === 'play') {
    G.coins = 742; G.catches = 14; G.earned = 688; G.rodIdx = 2; G.baitIdx = 2; G.enchantLuck = 25;
    const sp = SPECIES.find((s) => s.id === 'koi');
    const c = { sp, cm: 48, kg: 2.64, mutation: MUTATIONS[0], value: 612, perfect: true };
    G.hook = { x: 800, y: WATER_Y + 150, vx: 0, vy: 0 };
    G.phase = 'fight';
    G.fight = { catch: c, fishPos: 0.58, fishVel: 0, target: 0.6, barPos: 0.42, barVel: 0, meter: 0.78, onTime: 4, totalTime: 4.2, dartT: 9, zone: 0 };
    G.stagedCard = { kind: 'fish', catch: c, first: true };
    G.dex = { minnow: 4, perch: 3, koi: 1, bass: 2, trout: 1 };
  } else if (name === 'grotto') {
    G.inGrotto = true; G.hasKey = true; G.whirlpool = true;
    G.coins = 1284; G.catches = 21; G.earned = 1030; G.rodIdx = 3; G.baitIdx = 2; G.enchantLuck = 25;
    G.hook = { x: 760, y: WATER_Y + 210, vx: 0, vy: 0 };
    G.phase = 'sinking'; G.biteIn = 99;
    G.card = { kind: 'item', title: 'Enchant Stone', icon: '◆', color: '#ff9ee8',
      text: 'A humming crystal from the grotto floor.', effect: 'Permanent +25% Luck · secret rod still hidden...' };
    G.phase = 'card';
    G.dex = { minnow: 4, perch: 3, koi: 2, guppy: 1, bass: 3, trout: 2, eel: 1, angler: 2, viper: 1, crystal: 1 };
  } else if (name === 'market') {
    G.coins = 964; G.catches = 18; G.earned = 845; G.rodIdx = 2; G.baitIdx = 2; G.enchantLuck = 25;
    G.market.mult = { common: 0.82, uncommon: 1.18, rare: 1.64, epic: 2.21, legendary: 2.9, secret: 3.4 };
    const mk = (id, kg, mut, value) => ({ sp: SPECIES.find((s) => s.id === id), cm: 40, kg, mutation: mut, value, perfect: false });
    G.creel = [mk('koi', 2.64, MUTATIONS[0], 612), mk('eel', 3.1, null, 196), mk('trout', 2.2, MUTATIONS[2], 340), mk('bass', 1.8, null, 34)];
    G.auction = { catch: G.creel[0], bid: 884, bidder: '@nocturne', t: 11, bidTimer: 99 };
    G.trade = { catch: G.creel[2], offer: 512, from: '@luna_casts', t: 99 };
    G.dex = { minnow: 4, perch: 3, koi: 2, guppy: 1, bass: 3, trout: 2, eel: 1, angler: 2, crystal: 1 };
    G.panel = 'market-split';
  }
}

// ---------------------------------------------------------------- main loop
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();
if (SHOT) stageShot(SHOT);
window.__gilded = G; // debug/testing handle; harmless in play

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt);
  else { G.time += dt; G.feedX += dt * 55; for (const b of G.bubbles) { b.y -= b.sp * dt; if (b.y < WATER_Y + 6) b.y = 690; } }
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#101623'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
  G.buttons = [];
  drawScene();
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }
  if (G.screen === 'title') { drawHUD(); drawTitle(); }
  else if (G.screen === 'results') { drawHUD(); drawResults(); }
  else {
    drawHUD();
    if (G.phase === 'fight') drawFightBar();
    if (G.stagedCard) drawCatchCard(G.stagedCard, 452, 372, false);
    if (G.card) drawCatchCard(G.card);
    if (G.panel === 'shop') drawShop();
    else if (G.panel === 'bestiary') drawBestiary();
    else if (G.panel === 'market') drawMarket();
    else if (G.panel === 'market-split') { drawMarket(24, 76, 760, 560); drawBestiary(800, 76, 456, 560, true); }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
