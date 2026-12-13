// Dawnlight Angler — one quiet day on a mountain lake, from first light to dusk.
// Cast with aim + power, watch the bobber, strike when a fish bites, then reel it in
// against a tension meter: hold to gain line, ease off when the fish surges, or the
// line snaps. Eight species, a catch log, a little dockside shop (bait + rods),
// a day clock that paints the sky, and a grade at sundown. Canvas 2D + WebAudio
// synthesis only: no libraries, no assets, no network. Keyboard and mouse.

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720, WATER_Y = 330;          // logical stage; waterline height
const DOCK_X = 210, ANGLER = { x: 196, y: 300 }; // dock end / angler feet

// ---------- deterministic RNG (seeded so ?shot= scenes are reproducible) ----------
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- species ----------
const SPECIES = [
  { name: 'Bluegill',      rarity: 1, wMin: 0.1, wMax: 0.6,  price: 14,  strength: 0.55, depth: [0.15, 0.45], body: '#4f9fd8', belly: '#cfe8f7', fin: '#2b6ea8', pattern: 'bars' },
  { name: 'Yellow Perch',  rarity: 1, wMin: 0.2, wMax: 0.9,  price: 18,  strength: 0.65, depth: [0.2, 0.55],  body: '#e8c84a', belly: '#f7ecc0', fin: '#d97b2f', pattern: 'bars' },
  { name: 'Rainbow Trout', rarity: 2, wMin: 0.4, wMax: 2.2,  price: 34,  strength: 0.95, depth: [0.25, 0.6],  body: '#7fb7a5', belly: '#f2d7c9', fin: '#e58aa5', pattern: 'spots' },
  { name: 'Largemouth Bass', rarity: 2, wMin: 0.6, wMax: 3.4, price: 40, strength: 1.1,  depth: [0.3, 0.65],  body: '#6d9e57', belly: '#e6efc8', fin: '#476b38', pattern: 'stripe' },
  { name: 'Channel Catfish', rarity: 3, wMin: 1.0, wMax: 5.5, price: 46, strength: 1.35, depth: [0.65, 0.92], body: '#7a8296', belly: '#d8dce6', fin: '#565e73', pattern: 'whiskers' },
  { name: 'Northern Pike', rarity: 3, wMin: 1.2, wMax: 6.0,  price: 58,  strength: 1.5,  depth: [0.35, 0.7],  body: '#5d8a6a', belly: '#e8f0d0', fin: '#3c5c46', pattern: 'spots' },
  { name: 'Golden Koi',    rarity: 4, wMin: 0.8, wMax: 3.0,  price: 160, strength: 1.25, depth: [0.2, 0.5],   body: '#f5a623', belly: '#ffe9b8', fin: '#e07b1f', pattern: 'glow' },
  { name: 'Moonlit Sturgeon', rarity: 5, wMin: 4.0, wMax: 14.0, price: 120, strength: 1.9, depth: [0.7, 0.95], body: '#8d7fb8', belly: '#e3def5', fin: '#5f5191', pattern: 'plates' },
];
const BAITS = [
  { name: 'Garden Worm', cost: 0,  lure: 1.0, rare: 0 },
  { name: 'Shiny Lure',  cost: 25, lure: 1.45, rare: 0.06 },
  { name: 'Golden Fly',  cost: 70, lure: 1.9, rare: 0.14 },
];
const RODS = [
  { name: 'Bamboo Rod', cost: 0,   line: 100, reel: 1.0 },
  { name: 'Carbon Rod', cost: 60,  line: 135, reel: 1.3 },
  { name: 'Master Rod', cost: 150, line: 180, reel: 1.65 },
];
function rollSpecies() {
  const rareBoost = BAITS[G.bait].rare;
  const weights = SPECIES.map(s => Math.pow(0.42, s.rarity - 1) * (1 + rareBoost * (s.rarity - 1) * 2.2));
  let total = weights.reduce((a, b) => a + b, 0), x = rnd() * total;
  for (let i = 0; i < SPECIES.length; i++) { x -= weights[i]; if (x <= 0) return SPECIES[i]; }
  return SPECIES[0];
}

// ---------- audio (all synthesised) ----------
let AC = null, muted = false, ambGain = null;
function audio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return AC; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    ambGain = AC.createGain(); ambGain.gain.value = muted ? 0 : 0.05;
    src.connect(f).connect(ambGain).connect(AC.destination); src.start();
  } catch (e) { AC = null; }
  return AC;
}
function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, freq, vol = 0.15, delay = 0) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + delay, len = Math.max(1, AC.sampleRate * dur);
  const buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  const g = AC.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(AC.destination); src.start(t0);
}
const sfx = {
  cast: () => noiseBurst(0.35, 1400, 0.08),
  splash: () => { noiseBurst(0.3, 700, 0.16); tone(320, 0.18, 'sine', 0.05, 140); },
  nibble: () => tone(660, 0.07, 'sine', 0.05),
  bite: () => { tone(980, 0.12, 'square', 0.06); tone(1240, 0.16, 'square', 0.06, null, 0.1); noiseBurst(0.25, 900, 0.14); },
  reel: () => tone(rr(1500, 1900), 0.03, 'square', 0.015),
  snap: () => { tone(1400, 0.2, 'sawtooth', 0.1, 200); noiseBurst(0.15, 2400, 0.1); },
  caught: (rare) => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, null, i * 0.09)); if (rare >= 4) [1318, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.09, null, 0.38 + i * 0.1)); },
  coin: () => { tone(1320, 0.09, 'square', 0.05); tone(1760, 0.16, 'square', 0.05, null, 0.07); },
  buy: () => { tone(784, 0.1, 'triangle', 0.09); tone(1046, 0.14, 'triangle', 0.09, null, 0.08); },
  deny: () => tone(220, 0.16, 'square', 0.06, 170),
  bird: () => { const f = rr(2200, 3200); tone(f, 0.09, 'sine', 0.025, f * 1.3); tone(f * 1.1, 0.08, 'sine', 0.02, f * 0.9, 0.12); },
};

// ---------- game state ----------
const DAY_LEN = 210; // seconds of fishing per day (06:00 -> 19:00)
const G = {
  mode: 'title', t: 0, day: 1, dayT: 0, money: 30, earnedToday: 0,
  bait: 0, rod: 0, catches: [], totalCaught: 0, escaped: 0, best: null,
  aim: -0.62, power: 0, charging: false, chargeDir: 1,
  bobber: null, castAnim: 0, fish: [], particles: [], ripples: [], clouds: [], birds: [],
  hooked: null, tension: 0, distance: 0, surge: 0, surgeT: 0, biteT: 0, waitT: 0, nibbles: 0,
  banner: null, message: '', messageT: 0, paused: false, showLog: false, grade: '', streak: 0,
  mouse: { x: 800, y: 300, down: false }, keys: {}, reelClickT: 0, birdT: 4,
};
function say(msg) { G.message = msg; G.messageT = 3.2; statusEl.textContent = msg; }
function clockStr() {
  const mins = 360 + (G.dayT / DAY_LEN) * 780;
  const h = Math.floor(mins / 60), m = Math.floor(mins % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function spawnFish(n) {
  for (let i = 0; i < n; i++) {
    const sp = rollSpecies();
    G.fish.push({
      sp, x: rr(420, 1220), depth: rr(sp.depth[0], sp.depth[1]),
      dir: rnd() < 0.5 ? -1 : 1, speed: rr(14, 34), size: rr(0.8, 1.25),
      phase: rr(0, 6.28), state: 'swim', interest: 0,
    });
  }
}
function resetDay() {
  G.dayT = 0; G.catches = []; G.earnedToday = 0; G.hooked = null; G.bobber = null;
  G.fish = []; spawnFish(11); G.mode = 'aim'; G.banner = null; G.showLog = false;
  say(`Day ${G.day} — first light on the lake. Aim with mouse or arrows, hold SPACE to cast.`);
}
for (let i = 0; i < 7; i++) G.clouds.push({ x: rr(0, W), y: rr(26, 150), s: rr(0.6, 1.5), v: rr(4, 11) });

// ---------- casting / fishing logic ----------
function rodTip() {
  const bend = G.mode === 'reeling' ? clamp(G.tension / 100, 0, 1) * 0.55 : (G.charging ? G.power / 100 * 0.3 : 0);
  const a = G.aim - bend * 0.6 + (G.castAnim > 0 ? -Math.sin(G.castAnim * Math.PI) * 0.9 : 0);
  return { x: ANGLER.x + 14 + Math.cos(a) * 118, y: ANGLER.y - 62 + Math.sin(a) * 118, angle: a };
}
function cast() {
  const tip = rodTip(), sp = 240 + G.power * 6.4;
  G.bobber = { x: tip.x, y: tip.y, vx: Math.cos(G.aim) * sp, vy: Math.sin(G.aim) * sp, landed: false, dip: 0 };
  G.mode = 'casting'; G.castAnim = 1; G.power = 0; sfx.cast();
}
function landBobber() {
  G.bobber.landed = true; G.bobber.y = WATER_Y; G.mode = 'waiting';
  G.waitT = rr(1.2, 3.2) / BAITS[G.bait].lure; G.nibbles = 0;
  splash(G.bobber.x, WATER_Y, 16); ripple(G.bobber.x, 1); sfx.splash();
  // nearest few fish get curious
  const sorted = [...G.fish].sort((a, b) => Math.abs(a.x - G.bobber.x) - Math.abs(b.x - G.bobber.x));
  sorted.slice(0, 3).forEach((f, i) => { f.state = 'curious'; f.interest = 1 - i * 0.25; });
  say('Bobber down. Watch it… strike with SPACE when it plunges!');
}
function startBite() {
  const cands = G.fish.filter(f => f.state === 'curious');
  const f = cands.length ? cands[0] : pick(G.fish);
  G.hooked = f; f.state = 'biting'; G.mode = 'bite'; G.biteT = 0.85;
  G.bobber.dip = 1; splash(G.bobber.x, WATER_Y, 22); ripple(G.bobber.x, 1.6); sfx.bite();
  say('BITE! Press SPACE / click NOW to hook it!');
}
function hookFish() {
  const f = G.hooked; f.state = 'hooked';
  G.mode = 'reeling'; G.tension = 32; G.distance = clamp(Math.abs(f.x - DOCK_X) / 9, 18, 100);
  G.surge = 0; G.surgeT = rr(1.2, 2.4);
  say(`Hooked a ${f.sp.name}! Hold SPACE to reel — ease off when it surges!`);
}
function loseFish(why) {
  if (G.hooked) { G.hooked.state = 'flee'; G.hooked.dir = 1; G.hooked.speed = 130; }
  G.hooked = null; G.bobber = null; G.mode = 'aim'; G.escaped++; G.streak = 0;
  if (why === 'snap') { sfx.snap(); say('SNAP! The line broke — too much tension.'); }
  else if (why === 'early') say('Too soon — you yanked the bait away.');
  else say('It spat the hook and slipped away…');
  spawnFish(1);
}
function landFish() {
  const f = G.hooked, sp = f.sp;
  const weight = +(rr(sp.wMin, sp.wMax) * (0.85 + f.size * 0.3)).toFixed(2);
  // Hot streak: consecutive landings without a loss pay a growing bonus (cap +50%),
  // so clean technique is worth real money by sundown.
  G.streak++;
  const streakBonus = Math.min(0.5, (G.streak - 1) * 0.1);
  const value = Math.max(1, Math.round(weight * sp.price * (1 + streakBonus)));
  const rec = { name: sp.name, rarity: sp.rarity, weight, value, time: clockStr(), sp, streak: G.streak };
  G.catches.push(rec); G.totalCaught++; G.earnedToday += value;
  if (!G.best || value > G.best.value) G.best = rec;
  G.banner = { rec, t: 3.4, count: G.catches.length };
  splash(DOCK_X + 30, WATER_Y, 30); sfx.caught(sp.rarity);
  say(`Catch #${G.catches.length} counted: ${sp.name}, ${weight} kg — worth $${value}. Press L for log & shop.`);
  G.fish = G.fish.filter(x => x !== f); G.hooked = null; G.bobber = null; G.mode = 'aim';
  spawnFish(1);
}
function sellAll() {
  if (!G.catches.length) { sfx.deny(); say('Creel is empty — catch something first!'); return; }
  const sum = G.catches.reduce((a, c) => a + c.value, 0);
  G.money += sum; G.catches = []; sfx.coin();
  say(`Sold the day's catch for $${sum}. Money: $${G.money}.`);
}
function buy(kind) {
  const list = kind === 'bait' ? BAITS : RODS, cur = kind === 'bait' ? G.bait : G.rod;
  if (cur >= list.length - 1) { sfx.deny(); say(`Already using the best ${kind}.`); return; }
  const next = list[cur + 1];
  if (G.money < next.cost) { sfx.deny(); say(`Need $${next.cost} for ${next.name} — sell some fish first (S).`); return; }
  G.money -= next.cost; if (kind === 'bait') G.bait++; else G.rod++; sfx.buy();
  say(`Bought ${next.name} for $${next.cost}.`);
}
function endDay() {
  G.mode = 'dayover'; G.hooked = null; G.bobber = null;
  const e = G.earnedToday;
  G.grade = e >= 320 ? 'S — Legend of the Lake' : e >= 210 ? 'A — Master Angler' : e >= 130 ? 'B — Fine Day' : e >= 60 ? 'C — Honest Work' : 'D — The fish won today';
  say(`Sundown. Day ${G.day} grade: ${G.grade}.`);
}

// ---------- particles ----------
function splash(x, y, n) {
  for (let i = 0; i < n; i++) G.particles.push({ x: x + rr(-6, 6), y, vx: rr(-70, 70), vy: rr(-190, -40), life: rr(0.35, 0.8), r: rr(1.5, 3.6), col: 'rgba(220,242,255,' });
}
function ripple(x, s) { G.ripples.push({ x, r: 4, s, a: 0.55 }); }
function sparkle(x, y, n, col = 'rgba(255,215,110,') {
  for (let i = 0; i < n; i++) G.particles.push({ x: x + rr(-26, 26), y: y + rr(-16, 16), vx: rr(-16, 16), vy: rr(-34, -8), life: rr(0.5, 1.1), r: rr(1.4, 3), col });
}

// ---------- update ----------
function update(dt) {
  G.t += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  if (G.castAnim > 0) G.castAnim = Math.max(0, G.castAnim - dt * 2.4);
  G.clouds.forEach(c => { c.x += c.v * dt; if (c.x > W + 160) c.x = -160; });
  G.birdT -= dt;
  if (G.birdT <= 0) { G.birdT = rr(5, 13); G.birds.push({ x: -30, y: rr(50, 140), v: rr(46, 74), ph: rr(0, 6) }); if (rnd() < 0.6) sfx.bird(); }
  G.birds = G.birds.filter(b => (b.x += b.v * dt) < W + 40);
  G.particles = G.particles.filter(p => { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; return p.life > 0 && p.y < WATER_Y + 26; });
  G.ripples = G.ripples.filter(r => { r.r += 46 * r.s * dt; r.a -= dt * 0.5; return r.a > 0; });
  if (rnd() < dt * 0.5) ripple(rr(360, 1240), rr(0.4, 0.9)); // rising fish rings

  const playing = ['aim', 'casting', 'waiting', 'bite', 'reeling'].includes(G.mode);
  if (playing && !SHOT) {
    G.dayT += dt;
    if (G.dayT >= DAY_LEN) { endDay(); return; }
  }

  // fish swimming
  for (const f of G.fish) {
    if (f.state === 'held') { f.phase += dt * 6; continue; } // lifted on the line: position is fixed by the rod
    f.phase += dt * (2 + f.speed / 18);
    const homeY = WATER_Y + 26 + f.depth * (H - WATER_Y - 70);
    if (f.state === 'swim' || f.state === 'flee') {
      f.x += f.dir * f.speed * dt;
      if (f.x < 330) f.dir = 1; if (f.x > 1245) f.dir = -1;
      if (f.state === 'flee') { f.speed = Math.max(24, f.speed - 60 * dt); if (f.speed <= 26) f.state = 'swim'; }
      f.y = homeY + Math.sin(f.phase * 0.7) * 7;
    } else if (f.state === 'curious' && G.bobber) {
      const tx = G.bobber.x + (f.x < G.bobber.x ? -34 : 34), ty = WATER_Y + 30;
      f.x += clamp(tx - f.x, -1, 1) * 52 * f.interest * dt * 2.2;
      f.y = lerp(f.y ?? homeY, ty + Math.sin(f.phase) * 4, dt * 2);
      f.dir = G.bobber.x >= f.x ? 1 : -1;
    } else if (f.state === 'biting' && G.bobber) {
      f.x = lerp(f.x, G.bobber.x, dt * 9); f.y = lerp(f.y, WATER_Y + 16, dt * 9);
    } else if (f.state === 'hooked') {
      const pull = G.surge > 0 ? 1 : 0;
      f.x = DOCK_X + 40 + G.distance * 9 + Math.sin(G.t * 7) * 8;
      f.y = WATER_Y + 20 + f.depth * 120 + Math.sin(G.t * 5.3) * 16 - pull * 8;
      f.dir = -1;
      if (rnd() < dt * 6) splash(f.x, WATER_Y, 3);
    }
  }

  if (G.mode === 'aim') {
    if (G.keys.ArrowLeft || G.keys.KeyA) G.aim -= dt * 0.85;
    if (G.keys.ArrowRight || G.keys.KeyD) G.aim += dt * 0.85;
    if (G.keys.ArrowUp || G.keys.KeyW) G.aim -= dt * 0.55;
    if (G.keys.ArrowDown || G.keys.KeyS) G.aim += dt * 0.55;
    G.aim = clamp(G.aim, -1.25, -0.12);
    if (G.charging) {
      G.power += G.chargeDir * dt * 95;
      if (G.power >= 100) { G.power = 100; G.chargeDir = -1; }
      if (G.power <= 0) { G.power = 0; G.chargeDir = 1; }
    }
  } else if (G.mode === 'casting' && G.bobber) {
    const b = G.bobber;
    b.vy += 640 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y >= WATER_Y && b.vy > 0) {
      if (b.x < 300) { say('Too short — that landed by the dock. More power!'); G.bobber = null; G.mode = 'aim'; }
      else landBobber();
    }
    if (b.x > 1262) { say('Out past the buoys! Ease off the power.'); G.bobber = null; G.mode = 'aim'; }
  } else if (G.mode === 'waiting') {
    G.bobber.dip = Math.max(0, G.bobber.dip - dt * 3);
    G.waitT -= dt;
    if (G.waitT <= 0) {
      if (G.nibbles < 2 && rnd() < 0.72) {
        G.nibbles++; G.bobber.dip = 0.55; ripple(G.bobber.x, 0.7); sfx.nibble();
        G.waitT = rr(0.7, 1.8) / BAITS[G.bait].lure;
        say('A nibble… wait for the plunge…');
      } else startBite();
    }
  } else if (G.mode === 'bite') {
    G.biteT -= dt;
    if (G.biteT <= 0) loseFish('late');
  } else if (G.mode === 'reeling' && G.hooked) {
    const f = G.hooked, rod = RODS[G.rod];
    G.surgeT -= dt;
    if (G.surgeT <= 0) { G.surge = rr(0.7, 1.3); G.surgeT = rr(1.4, 2.8) / f.sp.strength; say('It surges — ease off!'); }
    if (G.surge > 0) G.surge -= dt;
    const holding = G.keys.Space || G.keys.Enter || G.mouse.down;
    const surgePush = G.surge > 0 ? 34 * f.sp.strength : 7 * f.sp.strength;
    if (holding) {
      G.distance -= dt * 13.5 * rod.reel / (0.7 + f.sp.strength * 0.45);
      G.tension += dt * (26 + surgePush);
      G.reelClickT -= dt; if (G.reelClickT <= 0) { G.reelClickT = 0.07; sfx.reel(); }
    } else {
      G.tension -= dt * 44;
      G.distance += dt * (G.surge > 0 ? 5.2 * f.sp.strength : 1.1);
    }
    G.tension = clamp(G.tension, 0, rod.line + 30);
    G.distance = clamp(G.distance, 0, 112);
    if (G.tension >= rod.line) loseFish('snap');
    else if (G.distance <= 0.5) landFish();
    else if (G.distance >= 111) loseFish('late');
  }
}

// ---------- input ----------
function pressAction() {
  audio();
  if (G.mode === 'title') { resetDay(); return; }
  if (G.mode === 'dayover') { G.day++; resetDay(); return; }
  if (G.showLog || G.paused) return;
  if (G.mode === 'aim' && !G.charging) { G.charging = true; G.power = 0; G.chargeDir = 1; }
  else if (G.mode === 'waiting') loseFish('early');
  else if (G.mode === 'bite') hookFish();
}
function releaseAction() {
  if (G.mode === 'aim' && G.charging) { G.charging = false; cast(); }
}
addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  G.keys[e.code] = true; audio();
  if (e.code === 'KeyM') { muted = !muted; if (ambGain) ambGain.gain.value = muted ? 0 : 0.05; say(muted ? 'Sound off.' : 'Sound on.'); }
  else if (e.code === 'KeyP' && G.mode !== 'title') { G.paused = !G.paused; say(G.paused ? 'Paused.' : 'Back to fishing.'); }
  else if (e.code === 'KeyR') { G.day = 1; G.money = 30; G.bait = 0; G.rod = 0; G.totalCaught = 0; G.escaped = 0; G.best = null; resetDay(); }
  else if (e.code === 'KeyL' || e.code === 'Tab') { e.preventDefault(); if (G.mode !== 'title') G.showLog = !G.showLog; }
  else if (G.showLog && e.code === 'KeyS') sellAll();
  else if (G.showLog && e.code === 'Digit1') buy('bait');
  else if (G.showLog && e.code === 'Digit2') buy('rod');
  else if (e.code === 'Space' || e.code === 'Enter') pressAction();
});
addEventListener('keyup', (e) => {
  G.keys[e.code] = false;
  if (e.code === 'Space' || e.code === 'Enter') releaseAction();
});
function toStage(e) {
  const r = cv.getBoundingClientRect();
  const s = Math.min(r.width / W, r.height / H);
  return { x: (e.clientX - r.left - (r.width - W * s) / 2) / s, y: (e.clientY - r.top - (r.height - H * s) / 2) / s };
}
cv.addEventListener('pointermove', (e) => {
  const p = toStage(e); G.mouse.x = p.x; G.mouse.y = p.y;
  if (G.mode === 'aim' && !G.charging && p.x > ANGLER.x + 30)
    G.aim = clamp(Math.atan2(p.y - (ANGLER.y - 62), p.x - ANGLER.x), -1.25, -0.12);
});
cv.addEventListener('pointerdown', (e) => {
  const p = toStage(e); G.mouse.down = true; audio();
  if (G.showLog) { shopClick(p.x, p.y); return; }
  pressAction();
});
addEventListener('pointerup', () => { G.mouse.down = false; releaseAction(); });
const SHOP_BTNS = [
  { id: 'sell', x: 842, y: 486, w: 330, h: 52 },
  { id: 'bait', x: 842, y: 548, w: 330, h: 44 },
  { id: 'rod', x: 842, y: 600, w: 330, h: 44 },
];
function shopClick(x, y) {
  for (const b of SHOP_BTNS) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
    if (b.id === 'sell') sellAll(); else buy(b.id); return;
  }
  if (x < 120 || x > 1200 || y < 90 || y > 670) G.showLog = false;
}

// ---------- drawing helpers ----------
function skyPalette() {
  const f = clamp(G.dayT / DAY_LEN, 0, 1); // 0 dawn -> .5 noon -> 1 dusk
  const dawn = ['#2e4a7a', '#e88ca0', '#ffd9a0'], noon = ['#3a7bd5', '#7ec8e3', '#dff4fb'], dusk = ['#2b2a55', '#c65d7b', '#ffb36b'];
  const mix = (a, b, t) => a.map((c, i) => {
    const pa = [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16)), pb = [1, 3, 5].map(k => parseInt(b[i].slice(k, k + 2), 16));
    return `rgb(${pa.map((v, k) => Math.round(lerp(v, pb[k], t))).join(',')})`;
  });
  return f < 0.5 ? mix(dawn, noon, f * 2) : mix(noon, dusk, (f - 0.5) * 2);
}
function rr2(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function panel(x, y, w, h, alpha = 0.88) {
  ctx.fillStyle = `rgba(10,26,40,${alpha})`; rr2(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.55)'; ctx.lineWidth = 2; ctx.stroke();
}
function text(str, x, y, size = 20, col = '#fff', align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = col; ctx.fillText(str, x, y);
}

function drawFish(f, scale = 1) {
  const sp = f.sp, L = (34 + f.size * 26 + sp.rarity * 5) * scale, Hh = L * 0.42;
  ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.dir, 1);
  ctx.rotate(Math.sin(f.phase) * 0.06);
  const wag = Math.sin(f.phase * 2.2) * 0.35;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath(); ctx.moveTo(-L * 0.42, 0);
  ctx.lineTo(-L * 0.72, -Hh * 0.62 + wag * 10); ctx.lineTo(-L * 0.62, 0); ctx.lineTo(-L * 0.72, Hh * 0.62 + wag * 10);
  ctx.closePath(); ctx.fill();
  // body
  const g = ctx.createLinearGradient(0, -Hh / 2, 0, Hh / 2);
  g.addColorStop(0, sp.body); g.addColorStop(0.62, sp.body); g.addColorStop(1, sp.belly);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, L / 2, Hh / 2, 0, 0, 6.29); ctx.fill();
  // patterns
  ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, L / 2, Hh / 2, 0, 0, 6.29); ctx.clip();
  if (sp.pattern === 'bars') { ctx.fillStyle = 'rgba(20,40,60,0.35)'; for (let i = -2; i < 3; i++) ctx.fillRect(i * L * 0.17 - 3, -Hh / 2, 6, Hh); }
  if (sp.pattern === 'stripe') { ctx.fillStyle = 'rgba(30,50,25,0.5)'; ctx.fillRect(-L / 2, -3, L, 7); }
  if (sp.pattern === 'spots') { ctx.fillStyle = 'rgba(30,40,50,0.45)'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(-L * 0.35 + (i % 5) * L * 0.16, -Hh * 0.22 + Math.floor(i / 5) * Hh * 0.4, 2.6, 0, 6.29); ctx.fill(); } }
  if (sp.pattern === 'plates') { ctx.strokeStyle = 'rgba(240,235,255,0.65)'; ctx.lineWidth = 2; for (let i = -2; i < 3; i++) { ctx.beginPath(); ctx.moveTo(i * L * 0.16, -Hh * 0.42); ctx.lineTo(i * L * 0.16 + 6, 0); ctx.lineTo(i * L * 0.16, Hh * 0.42); ctx.stroke(); } }
  if (sp.pattern === 'glow') { ctx.fillStyle = 'rgba(255,240,190,0.5)'; ctx.beginPath(); ctx.ellipse(0, -Hh * 0.12, L * 0.42, Hh * 0.3, 0, 0, 6.29); ctx.fill(); }
  ctx.restore();
  // dorsal + pectoral fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath(); ctx.moveTo(-L * 0.18, -Hh * 0.4); ctx.quadraticCurveTo(0, -Hh * 0.85, L * 0.22, -Hh * 0.38); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(L * 0.08, Hh * 0.28, L * 0.14, Hh * 0.16, 0.7 + wag * 0.4, 0, 6.29); ctx.fill();
  // gill + eye + mouth
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(L * 0.24, 0, Hh * 0.34, -1.1, 1.1); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.34, -Hh * 0.14, 4.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#12222e'; ctx.beginPath(); ctx.arc(L * 0.36, -Hh * 0.14, 2.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(L * 0.46, Hh * 0.08, 4, 0.4, 2.4); ctx.stroke();
  if (sp.pattern === 'whiskers') {
    ctx.strokeStyle = 'rgba(230,235,245,0.8)'; ctx.lineWidth = 1.6;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(L * 0.44, Hh * 0.1 * s); ctx.quadraticCurveTo(L * 0.62, Hh * 0.3 * s, L * 0.7, Hh * 0.12 * s); ctx.stroke(); }
  }
  ctx.restore();
}

function drawScene() {
  const pal = skyPalette(), f = clamp(G.dayT / DAY_LEN, 0, 1);
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, pal[0]); sky.addColorStop(0.62, pal[1]); sky.addColorStop(1, pal[2]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, WATER_Y + 2);
  // sun on its arc + glow
  const sunX = lerp(180, 1100, f), sunY = WATER_Y - 40 - Math.sin(f * Math.PI) * 215;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  glow.addColorStop(0, 'rgba(255,236,180,0.95)'); glow.addColorStop(0.25, 'rgba(255,205,120,0.45)'); glow.addColorStop(1, 'rgba(255,205,120,0)');
  ctx.fillStyle = glow; ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, 6.29); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  for (const c of G.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 52 * c.s, 17 * c.s, 0, 0, 6.29);
    ctx.ellipse(c.x - 34 * c.s, c.y + 6 * c.s, 34 * c.s, 13 * c.s, 0, 0, 6.29);
    ctx.ellipse(c.x + 36 * c.s, c.y + 5 * c.s, 38 * c.s, 14 * c.s, 0, 0, 6.29);
    ctx.fill();
  }
  // birds
  ctx.strokeStyle = 'rgba(30,45,70,0.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of G.birds) {
    const flap = Math.sin(G.t * 9 + b.ph) * 6;
    ctx.beginPath(); ctx.moveTo(b.x - 13, b.y + flap); ctx.quadraticCurveTo(b.x - 4, b.y - 5, b.x, b.y);
    ctx.quadraticCurveTo(b.x + 4, b.y - 5, b.x + 13, b.y + flap); ctx.stroke();
  }
  // far mountains + snow caps
  ctx.fillStyle = 'rgba(70,95,140,0.75)';
  ctx.beginPath(); ctx.moveTo(0, WATER_Y);
  [[140, 168], [300, 250], [470, 138], [640, 242], [820, 158], [990, 252], [1150, 176], [1280, 240]].forEach(p => ctx.lineTo(p[0], p[1]));
  ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [mx, my] of [[140, 168], [470, 138], [820, 158], [1150, 176]]) {
    ctx.beginPath(); ctx.moveTo(mx - 26, my + 30); ctx.lineTo(mx, my); ctx.lineTo(mx + 26, my + 30);
    ctx.lineTo(mx + 10, my + 20); ctx.lineTo(mx, my + 28); ctx.lineTo(mx - 12, my + 19); ctx.closePath(); ctx.fill();
  }
  // pine treeline
  ctx.fillStyle = '#1e4d3a';
  ctx.beginPath(); ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 26) {
    const hgt = 34 + ((x * 7919) % 37);
    ctx.lineTo(x + 13, WATER_Y - hgt); ctx.lineTo(x + 26, WATER_Y - 6);
  }
  ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,170,0.16)'; ctx.fillRect(0, WATER_Y - 8, W, 8);

  // dawn mist hugging the water, fireflies gathering as dusk falls
  const mist = clamp(1 - f * 3.2, 0, 1);
  if (mist > 0) {
    ctx.fillStyle = `rgba(240,248,255,${0.16 * mist})`;
    for (let i = 0; i < 4; i++) {
      const my = WATER_Y - 14 - i * 17, mx = 640 + Math.sin(G.t * 0.16 + i * 1.9) * 130;
      ctx.beginPath(); ctx.ellipse(mx, my, 430 - i * 46, 13, 0, 0, 6.29); ctx.fill();
    }
  }
  const dusk = clamp((f - 0.78) / 0.22, 0, 1);
  if (dusk > 0) {
    for (let i = 0; i < 26; i++) {
      const fx = 90 + ((i * 211) % 1120) + Math.sin(G.t * 0.7 + i * 2.4) * 26;
      const fy = WATER_Y - 26 - ((i * 67) % 130) + Math.cos(G.t * 0.9 + i * 1.7) * 13;
      const blink = Math.max(0, Math.sin(G.t * 2.1 + i * 2.9));
      ctx.fillStyle = `rgba(255,240,160,${0.75 * dusk * blink})`;
      ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 6.29); ctx.fill();
      ctx.fillStyle = `rgba(255,240,160,${0.16 * dusk * blink})`;
      ctx.beginPath(); ctx.arc(fx, fy, 8, 0, 6.29); ctx.fill();
    }
  }
  // water body (cross-section: the lake below the surface is visible)
  const wat = ctx.createLinearGradient(0, WATER_Y, 0, H);
  wat.addColorStop(0, '#2e7fa8'); wat.addColorStop(0.35, '#1d5f88'); wat.addColorStop(1, '#0d3555');
  ctx.fillStyle = wat; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
  // sun glitter path
  ctx.fillStyle = 'rgba(255,230,170,0.11)';
  for (let i = 0; i < 22; i++) {
    const yy = WATER_Y + 10 + i * 15, ww = 18 + i * 3.4 + Math.sin(G.t * 2.4 + i * 1.7) * 13;
    const jitter = Math.sin(i * 12.9898) * 34; // broken glitter, not a ladder
    ctx.fillRect(sunX - ww / 2 + jitter + Math.sin(G.t * 1.6 + i) * 8, yy, ww, 2.6);
  }
  // light rays + drifting motes underwater
  ctx.fillStyle = 'rgba(190,230,255,0.05)';
  for (let i = 0; i < 5; i++) {
    const rx = 380 + i * 190 + Math.sin(G.t * 0.3 + i) * 24;
    ctx.beginPath(); ctx.moveTo(rx, WATER_Y); ctx.lineTo(rx + 54, WATER_Y); ctx.lineTo(rx + 130, H); ctx.lineTo(rx + 30, H); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(220,245,255,0.5)';
  for (let i = 0; i < 34; i++) {
    const mx = (i * 173 + G.t * (6 + i % 5)) % W, my = WATER_Y + 24 + ((i * 97) % (H - WATER_Y - 50)) + Math.sin(G.t + i) * 4;
    ctx.beginPath(); ctx.arc(mx, my, 1.6, 0, 6.29); ctx.fill();
  }
  // lake bed: sand, rocks, weed
  ctx.fillStyle = '#8a7a55'; ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 64) ctx.lineTo(x, H - 16 - ((x * 31) % 13));
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d6a72';
  for (const [rx, rw] of [[420, 54], [760, 70], [1080, 48], [600, 36], [940, 40]]) {
    ctx.beginPath(); ctx.ellipse(rx, H - 18, rw / 2, 15, 0, 3.14, 6.29); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(64,160,110,0.75)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const wx = 300 + i * 62 + ((i * 53) % 30), sway = Math.sin(G.t * 1.4 + i * 1.3) * 9;
    ctx.beginPath(); ctx.moveTo(wx, H - 14);
    ctx.quadraticCurveTo(wx + sway, H - 52, wx + sway * 1.7, H - 84 - (i % 4) * 13); ctx.stroke();
  }
  // fish (underwater, behind surface shine)
  for (const fsh of G.fish) if (fsh.y !== undefined && fsh.state !== 'held') drawFish(fsh);
  // surface waves
  ctx.strokeStyle = 'rgba(235,250,255,0.75)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = WATER_Y + Math.sin(x * 0.035 + G.t * 2.6) * 2.6 + Math.sin(x * 0.011 - G.t * 1.4) * 2;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,230,250,0.35)'; ctx.lineWidth = 2;
  for (let row = 0; row < 3; row++) {
    ctx.beginPath();
    for (let x = 240; x <= W; x += 14) {
      const y = WATER_Y + 14 + row * 17 + Math.sin(x * 0.03 + G.t * 2 + row * 2) * 2.2;
      x === 240 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // ripples
  for (const r of G.ripples) {
    ctx.strokeStyle = `rgba(230,248,255,${r.a})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, WATER_Y + 3, r.r, r.r * 0.24, 0, 0, 6.29); ctx.stroke();
  }
  // lily pads + reeds near shore
  for (const [lx, s] of [[352, 1], [1188, 1.2], [1052, 0.8]]) {
    ctx.fillStyle = '#2f8f5b';
    ctx.beginPath(); ctx.ellipse(lx, WATER_Y + 5, 30 * s, 8 * s, 0, 0.35, 5.9); ctx.fill();
    ctx.fillStyle = '#f7a8c4'; ctx.beginPath(); ctx.arc(lx + 8 * s, WATER_Y - 2, 5.5 * s, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(lx + 8 * s, WATER_Y - 2, 2.4 * s, 0, 6.29); ctx.fill();
  }
  // shore + dock
  ctx.fillStyle = '#3f7a4d'; ctx.beginPath(); ctx.moveTo(0, WATER_Y + 4);
  ctx.quadraticCurveTo(120, WATER_Y - 26, 250, WATER_Y + 2); ctx.lineTo(250, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2c5c3a'; ctx.fillRect(0, WATER_Y + 90, 190, H - WATER_Y);
  for (let i = 0; i < 26; i++) { // grass tufts
    const gx = (i * 47) % 240, gy = WATER_Y - 2 - ((i * 29) % 18);
    ctx.strokeStyle = '#57a86b'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 11); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 6, gy - 12); ctx.stroke();
  }
  // big pine on the shore
  ctx.fillStyle = '#5a4030'; ctx.fillRect(52, WATER_Y - 118, 13, 118);
  ctx.fillStyle = '#17573a';
  for (let i = 0; i < 4; i++) {
    const ty = WATER_Y - 96 - i * 44, tw = 96 - i * 19;
    ctx.beginPath(); ctx.moveTo(58 - tw / 2, ty); ctx.lineTo(58, ty - 58); ctx.lineTo(58 + tw / 2, ty); ctx.closePath(); ctx.fill();
  }
  // dock planks + posts
  ctx.fillStyle = '#8a6238'; ctx.fillRect(96, ANGLER.y + 2, 168, 12);
  ctx.fillStyle = '#a5764a';
  for (let x = 100; x < 260; x += 24) ctx.fillRect(x, ANGLER.y + 2, 20, 5);
  ctx.fillStyle = '#6e4c2a';
  ctx.fillRect(112, ANGLER.y + 12, 11, 96); ctx.fillRect(238, ANGLER.y + 12, 11, 110);
  // bucket + tackle box on dock
  ctx.fillStyle = '#c94f4f'; ctx.beginPath(); ctx.moveTo(128, ANGLER.y - 22); ctx.lineTo(156, ANGLER.y - 22); ctx.lineTo(151, ANGLER.y + 2); ctx.lineTo(133, ANGLER.y + 2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8f3535'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(142, ANGLER.y - 22, 13, 3.14, 6.29); ctx.stroke();
  ctx.fillStyle = '#2f6f8f'; rr2(160, ANGLER.y - 14, 30, 16, 3); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.fillRect(171, ANGLER.y - 14, 7, 6);

  drawAngler();
  drawLine();
  // particles
  for (const p of G.particles) {
    ctx.fillStyle = p.col + clamp(p.life, 0, 1) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
}

function drawAngler() {
  const { x, y } = ANGLER, bob = Math.sin(G.t * 1.8) * 1.4;
  ctx.save(); ctx.translate(x, y + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(2, 4 - bob, 26, 6, 0, 0, 6.29); ctx.fill();
  // legs + boots
  ctx.strokeStyle = '#3c4a63'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -44); ctx.lineTo(-9, -4); ctx.moveTo(0, -44); ctx.lineTo(13, -4); ctx.stroke();
  ctx.fillStyle = '#333'; ctx.fillRect(-19, -8, 17, 7); ctx.fillRect(6, -8, 18, 7);
  // jacket body
  ctx.fillStyle = '#d96f32';
  ctx.beginPath(); ctx.moveTo(-15, -44); ctx.quadraticCurveTo(-19, -86, -8, -96);
  ctx.lineTo(12, -96); ctx.quadraticCurveTo(20, -70, 15, -44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b9551f'; ctx.fillRect(-15, -52, 31, 7); // belt
  ctx.fillStyle = '#f2c14e'; ctx.fillRect(-3, -52, 8, 7);
  // head + hat
  ctx.fillStyle = '#f0c297'; ctx.beginPath(); ctx.arc(3, -108, 13, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#7a4a21'; ctx.beginPath(); ctx.ellipse(3, -117, 24, 6.5, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -118, 13.5, 3.14, 6.29); ctx.fill();
  ctx.fillStyle = '#c94f4f'; ctx.fillRect(-10, -121, 27, 5);
  ctx.fillStyle = '#26313d'; ctx.beginPath(); ctx.arc(10, -107, 2, 0, 6.29); ctx.fill(); // eye
  ctx.strokeStyle = '#a9704a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(9, -101, 4.5, 0.3, 2.2); ctx.stroke(); // smile
  // arms to rod handle
  const tip = rodTip(), hx = 14, hy = -62;
  ctx.strokeStyle = '#d96f32'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(6, -88); ctx.quadraticCurveTo(20, -74, hx + 8, hy + 4); ctx.stroke();
  ctx.strokeStyle = '#c05f27';
  ctx.beginPath(); ctx.moveTo(2, -84); ctx.quadraticCurveTo(12, -70, hx - 2, hy + 12); ctx.stroke();
  ctx.fillStyle = '#f0c297';
  ctx.beginPath(); ctx.arc(hx + 8, hy + 4, 5.5, 0, 6.29); ctx.arc(hx - 2, hy + 12, 5.5, 0, 6.29); ctx.fill();
  ctx.restore();
  // rod (bent by tension / charge)
  const bend = G.mode === 'reeling' ? clamp(G.tension / 100, 0, 1) * 46 : (G.charging ? G.power * 0.32 : 4);
  const bx = ANGLER.x + 14, by = ANGLER.y - 62 + bob;
  ctx.strokeStyle = G.rod === 2 ? '#8a5cf6' : G.rod === 1 ? '#37424e' : '#9a6b3f';
  ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx - 16, by + 14);
  ctx.quadraticCurveTo(bx + (tip.x - bx) * 0.55, by + (tip.y - by) * 0.55 - bend * 0.4, tip.x, tip.y + bend * 0.55);
  ctx.stroke();
  ctx.fillStyle = '#c0c8d0'; ctx.beginPath(); ctx.arc(bx + 2, by + 10, 7, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5a6672'; ctx.beginPath(); ctx.arc(bx + 2, by + 10, 3.4, 0, 6.29); ctx.fill();
}

function drawLine() {
  const tip = rodTip();
  const bend = G.mode === 'reeling' ? clamp(G.tension / 100, 0, 1) * 46 : (G.charging ? G.power * 0.32 : 4);
  const tx = tip.x, ty = tip.y + bend * 0.55;
  ctx.strokeStyle = 'rgba(245,250,255,0.9)'; ctx.lineWidth = 1.8;
  if (G.mode === 'aim') {
    // dangling lure + dotted trajectory preview while charging
    const sway = Math.sin(G.t * 2.2) * 7;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + sway, ty + 34, tx + sway * 1.4, ty + 62); ctx.stroke();
    ctx.fillStyle = '#e33f4e'; ctx.beginPath(); ctx.arc(tx + sway * 1.4, ty + 66, 6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(tx + sway * 1.4, ty + 62, 5.4, 3.14, 6.29); ctx.fill();
    if (G.charging) {
      const sp = 240 + G.power * 6.4;
      let px = tx, py = ty, vx = Math.cos(G.aim) * sp, vy = Math.sin(G.aim) * sp;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 30; i++) {
        vy += 640 * 0.055; px += vx * 0.055; py += vy * 0.055;
        if (py > WATER_Y) break;
        if (i % 2 === 0) { ctx.beginPath(); ctx.arc(px, py, 3, 0, 6.29); ctx.fill(); }
      }
    }
  } else if (G.bobber) {
    const b = G.bobber;
    const by = b.landed ? WATER_Y + Math.sin(G.t * 2.6 + b.x * 0.03) * 2.6 + b.dip * 13 : b.y;
    ctx.beginPath(); ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo((tx + b.x) / 2, Math.max(ty, by) + (G.mode === 'reeling' ? 6 : 42), b.x, by);
    ctx.stroke();
    if (G.mode === 'reeling' && G.hooked) { // line continues to the fish
      ctx.beginPath(); ctx.moveTo(b.x, by); ctx.lineTo(G.hooked.x + 18, G.hooked.y); ctx.stroke();
    }
    // bobber
    ctx.fillStyle = '#e33f4e'; ctx.beginPath(); ctx.arc(b.x, by, 8, 0, 3.14); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(b.x, by, 8, 3.14, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.fillRect(b.x - 1.6, by - 17, 3.2, 10);
    if (G.mode === 'bite') {
      const s = 1 + Math.sin(G.t * 18) * 0.16;
      ctx.save(); ctx.translate(b.x, by - 52); ctx.scale(s, s);
      ctx.fillStyle = '#ffcf3f'; ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 0, 21, 0, 6.29); ctx.fill(); ctx.stroke();
      text('!', 0, 2, 34, '#7a3b00', 'center', '900');
      ctx.restore();
    }
  }
}

// ---------- HUD / overlays ----------
function drawHUD() {
  panel(14, 12, 1252, 54, 0.78);
  text(`DAY ${G.day}`, 34, 40, 24, '#ffd9a0');
  // clock + day progress
  text(clockStr(), 150, 40, 24, '#ffffff');
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; rr2(232, 31, 150, 16, 8); ctx.fill();
  const dg = ctx.createLinearGradient(232, 0, 382, 0);
  dg.addColorStop(0, '#ffb36b'); dg.addColorStop(0.5, '#ffe9a0'); dg.addColorStop(1, '#c65d7b');
  ctx.fillStyle = dg; rr2(232, 31, Math.max(10, 150 * clamp(G.dayT / DAY_LEN, 0, 1)), 16, 8); ctx.fill();
  text(`🎣 Caught: ${G.catches.length}`, 420, 40, 23, '#bfe8ff');
  text(`💰 $${G.money}`, 620, 40, 23, '#ffe9a0');
  text(`Creel value: $${G.catches.reduce((a, c) => a + c.value, 0)}`, 740, 40, 21, '#c8f2c8');
  text(`${BAITS[G.bait].name} · ${RODS[G.rod].name}`, 1250, 40, 19, '#d8e6f2', 'right', '600');

  if (G.mode === 'aim' && G.charging) {
    panel(440, 596, 400, 58, 0.85);
    text('CAST POWER', 640, 612, 17, '#ffd9a0', 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; rr2(466, 626, 348, 17, 8); ctx.fill();
    const pg = ctx.createLinearGradient(466, 0, 814, 0);
    pg.addColorStop(0, '#57d977'); pg.addColorStop(0.65, '#ffd166'); pg.addColorStop(1, '#ef476f');
    ctx.fillStyle = pg; rr2(466, 626, Math.max(8, 348 * G.power / 100), 17, 8); ctx.fill();
  }
  if (G.mode === 'reeling' && G.hooked) {
    const rod = RODS[G.rod], frac = clamp(G.tension / rod.line, 0, 1);
    panel(390, 566, 500, 92, 0.88);
    text(`LINE TENSION — ${G.hooked.sp.name}`, 640, 586, 18, G.surge > 0 ? '#ff9d9d' : '#ffd9a0', 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; rr2(424, 600, 432, 18, 9); ctx.fill();
    const tg = ctx.createLinearGradient(424, 0, 856, 0);
    tg.addColorStop(0, '#57d977'); tg.addColorStop(0.6, '#ffd166'); tg.addColorStop(0.85, '#ff8c42'); tg.addColorStop(1, '#ef233c');
    ctx.fillStyle = tg; rr2(424, 600, Math.max(9, 432 * frac), 18, 9); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(424 + 432 * 0.86, 597, 3, 24);
    text('snap!', 424 + 432 * 0.86 + 8, 610, 14, '#ff9d9d');
    text('Fish distance', 424, 640, 16, '#bfe8ff');
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; rr2(540, 632, 316, 14, 7); ctx.fill();
    ctx.fillStyle = '#4cc9f0'; rr2(540, 632, Math.max(8, 316 * (1 - clamp(G.distance / 100, 0, 1))), 14, 7); ctx.fill();
    text(G.surge > 0 ? '⚠ SURGE — release!' : 'Hold SPACE / mouse to reel', 640, 552, 20, G.surge > 0 ? '#ff9d9d' : '#ffffff', 'center');
  }
  if (G.messageT > 0 && G.mode !== 'title') {
    ctx.font = '700 21px "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(G.message).width + 44;
    panel(640 - w / 2, 82, w, 42, 0.82);
    text(G.message, 640, 104, 21, '#ffffff', 'center');
  }
  // bottom hint bar
  panel(14, 676, 1252, 34, 0.66);
  const hints = {
    aim: 'Mouse / ←→ aim · HOLD Space or mouse = charge cast · release = throw · L log & shop · P pause · M mute · R restart',
    casting: 'Away it goes…', waiting: 'Wait for the bobber to plunge — striking early scares it off!',
    bite: 'STRIKE! Space / click NOW!', reeling: 'Hold to reel · release during surges · watch the tension!',
  };
  text(hints[G.mode] || '', 640, 694, 17, '#d8e6f2', 'center', '600');

  if (G.banner) {
    const r = G.banner.rec, pop = clamp((3.4 - G.banner.t) * 4, 0, 1);
    ctx.save(); ctx.translate(716, 238); ctx.scale(0.7 + pop * 0.3, 0.7 + pop * 0.3);
    panel(-300, -92, 600, 190, 0.93);
    text(`✓ CATCH #${G.banner.count} COUNTED`, 0, -58, 22, '#8bf0a4', 'center', '900');
    const demo = { sp: r.sp, x: -196, y: 12, dir: 1, size: 1.15, phase: G.t * 3 };
    drawFish(demo, 1.5);
    text(r.name, -96, -16, 34, '#ffffff', 'left', '900');
    text('★'.repeat(r.rarity) + '☆'.repeat(5 - r.rarity), -96, 18, 24, '#ffd166');
    text(`${r.weight.toFixed(2)} kg · worth $${r.value}`, -96, 52, 23, '#bfe8ff');
    if (r.streak >= 2) text(`🔥 ${r.streak}-fish streak — +${Math.min(50, (r.streak - 1) * 10)}% value bonus`, -96, 78, 17, '#ffb36b');
    ctx.restore();
    if (r.rarity >= 4 && rnd() < 0.5) sparkle(716 + rr(-260, 260), 220 + rr(-60, 60), 2);
  }
  if (G.paused) {
    ctx.fillStyle = 'rgba(6,16,28,0.62)'; ctx.fillRect(0, 0, W, H);
    text('PAUSED', 640, 330, 54, '#ffffff', 'center', '900');
    text('Press P to keep fishing', 640, 384, 22, '#d8e6f2', 'center', '600');
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(6,16,28,0.34)'; ctx.fillRect(0, 0, W, H);
  panel(238, 92, 804, 452, 0.9);
  text('🌅 DAWNLIGHT ANGLER', 640, 152, 52, '#ffd9a0', 'center', '900');
  text('One quiet day on a mountain lake — how much is it worth?', 640, 198, 21, '#bfe8ff', 'center', '600');
  const lines = [
    ['🎯 Aim & cast', 'Mouse / arrows aim · hold SPACE · release to throw'],
    ['👀 Watch the bobber', 'Nibbles tease — strike only when it plunges with a !'],
    ['🎣 Reel it in', 'Hold to gain line, ease off on surges, or SNAP!'],
    ['🐟 8 species', 'Bluegill to Moonlit Sturgeon — rarity, weight, price'],
    ['🛒 Log & shop (L)', 'Sell your creel, buy better bait and stronger rods'],
    ['🌇 Sundown grade', 'Fish 06:00 → 19:00 as the sky turns gold, then rose'],
  ];
  lines.forEach(([a, b], i) => {
    text(a, 282, 250 + i * 40, 20, '#ffe9a0');
    text(b, 540, 250 + i * 40, 18, '#eaf4fb', 'left', '600');
  });
  const pulse = 1 + Math.sin(G.t * 3.4) * 0.03;
  ctx.save(); ctx.translate(640, 502); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#2f9e63'; rr2(-196, -26, 392, 52, 26); ctx.fill();
  ctx.strokeStyle = '#b8f2cc'; ctx.lineWidth = 2.5; ctx.stroke();
  text('▶  PRESS SPACE / CLICK TO FISH', 0, 1, 23, '#ffffff', 'center', '900');
  ctx.restore();
}

function drawLog() {
  ctx.fillStyle = 'rgba(6,16,28,0.66)'; ctx.fillRect(0, 0, W, H);
  panel(108, 84, 1064, 560, 0.95);
  text('📒 CATCH LOG & DOCKSIDE SHOP', 640, 122, 32, '#ffd9a0', 'center', '900');
  text(`Day ${G.day} · ${clockStr()} · Money $${G.money} · Caught today: ${G.catches.length} · Escaped: ${G.escaped}`, 640, 158, 20, '#bfe8ff', 'center', '600');
  // log list (left)
  ctx.fillStyle = 'rgba(255,255,255,0.07)'; rr2(140, 182, 668, 300, 12); ctx.fill();
  if (!G.catches.length) text('Creel is empty — the lake is waiting…', 474, 330, 22, '#9fb8cc', 'center', '600');
  G.catches.slice(-8).forEach((c, i) => {
    const y = 214 + i * 34;
    const demo = { sp: c.sp, x: 196, y, dir: 1, size: 0.62, phase: i * 1.7 };
    drawFish(demo, 0.85);
    text(`${c.time}  ${c.name}`, 248, y, 20, '#ffffff');
    text('★'.repeat(c.rarity), 540, y, 18, '#ffd166');
    text(`${c.weight.toFixed(2)} kg`, 640, y, 20, '#bfe8ff');
    text(`$${c.value}`, 786, y, 20, '#8bf0a4', 'right', '900');
  });
  const total = G.catches.reduce((a, c) => a + c.value, 0);
  text(`Today is worth: $${total} in creel + $${G.money} cash = $${total + G.money}`, 474, 514, 21, '#ffe9a0', 'center', '900');
  if (G.best) text(`Best catch ever: ${G.best.name} — $${G.best.value}`, 474, 550, 19, '#d8e6f2', 'center', '600');
  text('L / click outside to close · S sell · 1 bait · 2 rod', 474, 612, 17, '#9fb8cc', 'center', '600');
  // shop (right)
  text('🛒 SHOP', 1007, 202, 26, '#ffd9a0', 'center', '900');
  text(`Bait: ${BAITS[G.bait].name}`, 1007, 240, 20, '#eaf4fb', 'center', '600');
  text(`Rod: ${RODS[G.rod].name} (line ${RODS[G.rod].line})`, 1007, 270, 20, '#eaf4fb', 'center', '600');
  const btn = (b, label, sub, enabled) => {
    ctx.fillStyle = enabled ? '#2f9e63' : 'rgba(255,255,255,0.14)';
    rr2(b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = enabled ? '#b8f2cc' : 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2; ctx.stroke();
    text(label, b.x + b.w / 2, b.y + (sub ? 17 : b.h / 2), 20, enabled ? '#fff' : '#9fb8cc', 'center', '900');
    if (sub) text(sub, b.x + b.w / 2, b.y + 38, 15, enabled ? '#dff7e6' : '#7e97ab', 'center', '600');
  };
  btn(SHOP_BTNS[0], `SELL ALL FISH  +$${total}`, 'key S', total > 0);
  const nb = BAITS[G.bait + 1], nr = RODS[G.rod + 1];
  btn(SHOP_BTNS[1], nb ? `Buy ${nb.name} — $${nb.cost}` : 'Best bait owned', 'key 1 · rarer fish bite', !!nb && G.money >= nb.cost);
  btn(SHOP_BTNS[2], nr ? `Buy ${nr.name} — $${nr.cost}` : 'Best rod owned', 'key 2 · stronger line, faster reel', !!nr && G.money >= nr.cost);
  text('Tip: deeper casts + Golden Fly', 1007, 330, 17, '#9fb8cc', 'center', '600');
  text('tempt the Moonlit Sturgeon.', 1007, 354, 17, '#9fb8cc', 'center', '600');
  text('Dusk fish bite hardest!', 1007, 392, 17, '#ffd9a0', 'center', '700');
}

function drawDayOver() {
  ctx.fillStyle = 'rgba(10,10,34,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(320, 128, 640, 440, 0.94);
  text('🌇 SUNDOWN', 640, 182, 44, '#ffb36b', 'center', '900');
  text(`Day ${G.day} is done. The lake keeps its secrets.`, 640, 226, 20, '#bfe8ff', 'center', '600');
  const rows = [
    ['Fish caught today', `${G.catches.length}`],
    ['Value in creel', `$${G.catches.reduce((a, c) => a + c.value, 0)}`],
    ['Money in pocket', `$${G.money}`],
    ['Lifetime catches', `${G.totalCaught}  (escaped: ${G.escaped})`],
    ['Best catch ever', G.best ? `${G.best.name} — $${G.best.value}` : '—'],
  ];
  rows.forEach(([a, b], i) => {
    text(a, 400, 282 + i * 38, 21, '#d8e6f2');
    text(b, 880, 282 + i * 38, 21, '#ffffff', 'right', '900');
  });
  text(`GRADE: ${G.grade}`, 640, 492, 28, '#ffd166', 'center', '900');
  text('SPACE / click — fish another day (money & gear kept) · L sell first', 640, 538, 18, '#9fb8cc', 'center', '600');
}

// ---------- deterministic screenshot scenes ----------
function setupShot(kind) {
  G.day = 1; G.money = 86; G.bait = 1; G.rod = 1;
  G.fish = []; spawnFish(11);
  G.fish.forEach(f => { f.y = WATER_Y + 26 + f.depth * (H - WATER_Y - 70); });
  const demoCatches = [
    [SPECIES[1], 0.62, '07:12'], [SPECIES[2], 1.48, '08:03'], [SPECIES[3], 2.31, '09:47'],
    [SPECIES[6], 1.86, '11:20'], [SPECIES[4], 3.42, '13:05'],
  ];
  const fillCreel = (n) => {
    G.catches = demoCatches.slice(0, n).map(([sp, w, time]) => ({ name: sp.name, rarity: sp.rarity, weight: w, value: Math.round(w * sp.price), time, sp }));
    G.totalCaught = n; G.best = [...G.catches].sort((a, b) => b.value - a.value)[0];
    G.earnedToday = G.catches.reduce((a, c) => a + c.value, 0);
  };
  if (kind === 'start') { G.mode = 'title'; G.dayT = 8; }
  else if (kind === 'play') {
    G.mode = 'reeling'; G.dayT = 74; fillCreel(3);
    const f = { sp: SPECIES[2], x: 838, y: WATER_Y + 54, dir: -1, size: 1.2, phase: 2.1, state: 'hooked', depth: 0.4, speed: 20, interest: 1 };
    G.fish.push(f); G.hooked = f; G.tension = 94; G.distance = 62; G.surge = 0.8; G.surgeT = 99;
    G.bobber = { x: 856, y: WATER_Y, landed: true, dip: 0.7 };
    G.message = 'Hooked a Rainbow Trout! Hold SPACE to reel — ease off when it surges!'; G.messageT = 99;
    splash(838, WATER_Y, 14); ripple(838, 1.5); ripple(856, 1.1);
  } else if (kind === 'catch') {
    G.mode = 'aim'; G.dayT = 118; fillCreel(4);
    const rec = G.catches[3];
    G.banner = { rec, t: 3.0, count: 4 };
    // the golden koi still on the line, lifted clear of the water by the dock
    const f = { sp: SPECIES[6], x: 322, y: WATER_Y - 108, dir: -1, size: 1.25, phase: 4.4, state: 'held', depth: 0.3, speed: 0, interest: 0 };
    G.fish.push(f); G.heldFish = f; G.streak = 4; G.catches[3].streak = 4;
    G.message = 'Catch #4 counted: Golden Koi, 1.86 kg — worth $298. Press L for log & shop.'; G.messageT = 99;
    sparkle(352, WATER_Y - 96, 16); splash(352, WATER_Y, 18); ripple(352, 1.6);
  } else if (kind === 'log') {
    G.mode = 'aim'; G.dayT = 150; fillCreel(5); G.escaped = 2; G.showLog = true;
  }
  G.t = 12.5;
}
if (SHOT) setupShot(SHOT);
else spawnFish(11);

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const r = cv.getBoundingClientRect();
  if (cv.width !== Math.round(r.width) || cv.height !== Math.round(r.height)) {
    cv.width = Math.round(r.width); cv.height = Math.round(r.height);
  }
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (SHOT) dt = 0.0001; // frozen, reproducible scenes
  if (!G.paused && !G.showLog) update(dt);
  else G.t += dt * 0.25;
  const s = Math.min(cv.width / W, cv.height / H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d1b2a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(s, 0, 0, s, (cv.width - W * s) / 2, (cv.height - H * s) / 2);
  drawScene();
  if (G.heldFish) { // fish lifted on the line (catch scene / banner moment)
    const tip = rodTip();
    ctx.strokeStyle = 'rgba(245,250,255,0.95)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y + 2); ctx.lineTo(G.heldFish.x + 26, G.heldFish.y - 8); ctx.stroke();
    drawFish(G.heldFish, 1.35);
  }
  if (G.mode === 'title') drawTitle();
  else {
    drawHUD();
    if (G.mode === 'dayover') drawDayOver();
  }
  if (G.showLog) drawLog();
}
requestAnimationFrame(frame);
