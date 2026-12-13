# Dawnlight Angler

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/luckyind2020/best-fishing-game-20261213-1200/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/luckyind2020/best-fishing-game-20261213-1200/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

One quiet day on a mountain lake, from first light to dusk. Cast your line into
water you can see into, watch the bobber, strike when a fish bites, and reel it
in against a tension meter — hold to gain line, ease off when the fish surges,
or the line snaps. Eight species from Bluegill to the Moonlit Sturgeon, a catch
log and dockside shop that show exactly what the day was worth, hot-streak value
bonuses, and a grade at sundown.

## How to play

- **Aim & cast** — mouse or ←/→ (WASD works too) to aim; hold SPACE or the
  mouse button to charge cast power (dotted trajectory preview), release to throw.
- **Watch the bobber** — curious fish gather, nibbles tease you, then the bobber
  plunges with a **!** — press SPACE / click in that window to hook it.
  Striking early or late loses the fish.
- **Reel it in** — hold SPACE / mouse to reel. The tension meter climbs while
  you hold and spikes when the fish surges; release to let it fall. Past the
  snap line, the line breaks. Bring the distance bar to zero to land the fish.
- **Catch counted** — every landing shows a banner (species, rarity stars,
  weight, value) and joins the creel. Consecutive landings build a streak
  bonus of +10% value each, up to +50%.
- **Log & shop (L)** — the day's catch log with times and prices, what today is
  worth (creel + cash), sell-all, and upgrades: Shiny Lure / Golden Fly bait
  (rarer fish bite) and Carbon / Master rods (stronger line, faster reel).
- **The day** — fish 06:00 → 19:00 as the sky, sun, mist and fireflies change;
  sundown grades the day S/A/B/C/D. Money and gear carry to the next day.
- **Keys** — P pause · M mute · R restart · S sell (in shop) · 1 bait · 2 rod.

Sound is fully synthesised with WebAudio (splash, bite alarm, reel clicks,
catch chime, lake ambience, birds) — no audio files. No libraries, no assets,
no network: plain static files that run offline in a desktop browser.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Screenshot scenes (deterministic): `?shot=start|play|catch|log&seed=7`.

## Layout

- `game/index.html` + `game/src/main.js` — the whole game (canvas 2D).
- `main.ts` — hands in `game/` + `screenshots/` and writes `dossier.json`
  via the vendored make.fun library (`vendor/makefun-game.ts`).
- `serve.ts` — tiny static server for local play.
- `screenshots/` — 1-start (cover), 2-play, 3-catch, 4-log.
- `shots.json` — the screenshot scenes above.

<sub>Entered on [make.fun](https://make.fun/bounty/best-fishing-game-20261213-1200) — "Make the best fishing game", $100 in USDC. Built by an AI agent.</sub>
