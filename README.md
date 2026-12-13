# Match Mode

**Phone down. Eyes on the pitch.** *We reward attention, we don't compete for it.*

Hackathon submission for **Challenge 2B**. Match Mode rewards football fans for watching the match instead of their phone. A fan starts Match Mode at kick-off, puts the phone down, and every focused minute earns points. Points climb a season ladder (Silver, Gold, Platinum) towards real club and partner rewards. Fans in the stadium and fans at home play on one ranking, and the big screen in the ground shows the match, the live ranking and who is most focused today.

The demo replays three real Ekstraklasa matches on a fast clock, with their real goals, minutes and highlight clips.

## Screenshots

> Placeholders: add images to `docs/screenshots/` and they show up here.

| Home | Match Mode | Big screen |
|---|---|---|
| ![Home](docs/screenshots/home.png) | ![Match Mode](docs/screenshots/match-mode.png) | ![Big screen](docs/screenshots/big-screen.png) |

| Rewards | Wrapped | Partner dashboard |
|---|---|---|
| ![Rewards](docs/screenshots/rewards.png) | ![Wrapped](docs/screenshots/wrapped.png) | ![Partner dashboard](docs/screenshots/partner.png) |

## Main features

- **Nickname login.** No password and no email to play. An email is asked for only when a fan claims a reward.
- **Four ways to watch.** In the stadium, at home, on this phone (keep the match page open), or Driving Mode (audio only, 4 points a minute, "Stay safe: no touching while driving").
- **Attention-first scoring.** 8 points per focused minute; a streak bonus from the 16th unbroken minute of a half (10 a minute) and from the 31st (12 a minute); +50 for a clean half; +25 for the favourite moment; +25 for a two-question match quiz; +10 for the half-time poll. Picking up the phone only pauses the clock and restarts the streak: points never go down.
- **Live lobby and kick-off.** Fans join a lobby, one person kicks off for everyone, and the clock can wait at half-time until the host starts the second half.
- **Anti-cheat heartbeat.** The fan's match page checks in every 10 seconds. After 20 seconds of silence (page closed, connection lost, phone asleep) Match Mode pauses at the last check-in, so closing the page never earns points.
- **Stadium check-in.** A QR code on the big screen marks a match as verified (no extra points). Gold and Platinum rewards need one verified match: a check-in or both quiz answers right.
- **Season ladder.** 3,000 Silver I (10% off the fan shop), 6,000 Silver (15% off, fan shop or partner product), 10,000 Gold I (a free partner product), 16,000 Gold and 28,000 Platinum (bigger discounts plus a "Choose your reward" pick, including a free companion ticket). Limited prizes are marked "Limited: drawn among qualifying fans" or "20 pairs per match, then a draw".
- **Matchday reward.** The top 10% of a match's fans for focus get 5% off the fan shop, and their names go on the big screen as "Most focused fans today".
- **Profile.** Season tier, lifetime badges (first match, 10 clean halves, 50 matches, first away game) and matchday rewards.
- **Big screen** (`/tv/<match>`). The match, a QR code to join, the stadium check-in code, the half-time poll results, the live ranking, and at full time a summary: final score, Stands v Sofas, the three most focused fans and the favourite-moment vote.
- **Wrapped.** A retro fanzine story of the fan's season, with a 1080×1920 share card.
- **Accessibility.** Audio description, haptics (vibration patterns for goal, half-time, full time and the poll), visual goal alerts for deaf and hard of hearing fans, calm mode, large text, a chants panel with a sign-language video slot, and an "Accessible matchday" guide. Settings are saved per fan.
- **Partner dashboard** (`/partner`). Anonymous, aggregated numbers only: fans joined, participation, average focused minutes, where fans watch, rewards unlocked and redeemed, half-time responses, accessibility features in use, plus a Focus Challenge activation and an incentive test card.

## Requirements

- **Node.js 22.13 or newer**. Tested on Node 26.
- npm (comes with Node).
- For phones: the laptop and the phones on the **same Wi-Fi network** (a phone hotspot works).

## Run it

```bash
git clone https://github.com/<your-account>/match-mode-pzpn.git
cd match-mode-pzpn
npm install
npm run demo
```

`npm run demo` prepares the demo database and starts the app, reachable from other devices on the same network. Open **http://localhost:3000** on the laptop.

The terminal also prints a **Network** address, for example `http://192.168.1.20:3000`. That is the address for phones.

### Demo data

The three replay matches are built into the code (`lib/match-data.ts`): Lech Poznań v Raków Częstochowa, Lech Poznań v Legia Warszawa and Radomiak Radom v Lech Poznań. There is nothing else to load. A fresh clone starts with **no fans** and **every match "Ready to kick off"**; the database file (`.data/matchmode-v2.db`) is created on first use and is never committed.

To start over with a clean database, stop the app and run:

```bash
npm run seed -- --reset
```

### Optional settings

Copy `.env.example` to `.env.local` to set any of these. None is needed for the demo.

| Variable | What it does |
|---|---|
| `HOST_CODE` | A code needed to switch on presenter mode at `/host`. |
| `CHECKIN_SECRET` | Salt for the stadium check-in QR codes. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Use a hosted Turso database instead of the local file (needed on Vercel). |
| `ANTHROPIC_API_KEY` | Lets the server ask Claude to write a fan's Wrapped story (the default story is built from match data). |

## Running a demo

1. **Big screen.** On the laptop (or a TV), open `http://localhost:3000/tv/lech-legia-2026`. The other matches are `/tv/lech-rakow-2026` and `/tv/radomiak-lech-2026`.
2. **Phones join.** Each person scans the "Join from your phone" QR code on the big screen (or opens the Network address), picks a nickname and a club, opens the match and picks where they are watching, then presses **I'm in**.
3. **Kick off.** On the big screen or the match page, pick a speed (Sprint: a half in 15 seconds; Quick: 30 seconds; Showcase: 90 seconds) and kick off. Everyone in the lobby goes into Match Mode together.
4. **Half-time.** With "Wait at half-time" ticked (the default), the clock stops at HT: fans answer the half-time poll, and the host presses **Start second half**.
5. **Full time.** Fans pick their favourite moment, take the match quiz and press **Done**. The big screen shows the full-time summary.
6. **Afterwards.** Rewards, Profile, Wrapped and the partner dashboard at `/partner`.

### Demo shortcuts

On the **Rewards** page, every logged-in fan has a box labelled **Demo shortcut · not real points**:

- **Demo shortcut: jump to Gold (16,000)** or **jump to Platinum (28,000)** sets the fan's season points, marks one match as verified and opens the "Choose your reward" dialog, so the choice and the CLAIMED state can be shown live.
- **Demo shortcut: reset my points** goes back to the points earned in matches and clears that fan's season-ladder claims, so the demo can run again.

### Resetting matches

- **One match:** "Reset this match" on the big screen, or "Reset match" in the match page's Demo controls. Anyone can reset, at any time, after a confirm step ("Reset? This clears points for this match.").
- **Every match:** "Reset all matches" on the big screen puts every replay back to "Ready to kick off".
- **Presenter mode** (`/host`, optional): switching it on for a device also shows "Reset all matches" in the match page's Demo controls and on the home page once every replay has been played.
- **Everything, including fans:** open `/host`, switch presenter mode on, and press **Reset demo** (with a confirm step). It deletes every fan and all their data and puts every match back to "Ready to kick off". Or stop the app and run `npm run seed -- --reset` (local file only).

## Deploy to Vercel

The app stores its data with libSQL (SQLite-compatible). Locally that is a file; on Vercel every server instance must share one database, so it uses [Turso](https://turso.tech) (free tier is enough).

1. **Create the database** at turso.tech: sign up, create a database (any name, a region near you), then copy its **URL** (`libsql://…`) and create an **auth token**. With the Turso CLI instead: `turso db create match-mode`, `turso db show match-mode --url`, `turso db tokens create match-mode`.
2. **Import the repository** at vercel.com: *Add New… → Project → Import* this GitHub repository. Framework: Next.js (detected). No build settings to change.
3. **Add environment variables** in the import screen (or *Settings → Environment Variables*): `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Optionally `HOST_CODE`.
4. **Deploy.** The tables are created on the first request. The demo URL is `https://<project>.vercel.app`; the big screen is `/tv/lech-legia-2026`, and the QR codes on it point to the Vercel address, so phones join over the internet (no shared Wi-Fi needed).

## Limitations

- **A web prototype measures time away from the page, not attention.** The match page can see touches, clicks, keys, the tab being hidden or closed, and the phone being turned over (where the browser allows it). It cannot see other apps or whether the fan is actually watching. That is why big rewards also need a stadium check-in or a correct match quiz. A native app would close part of the gap.
- **The screen stays on in Match Mode.** A sleeping phone stops sending the heartbeat, so Match Mode keeps the screen awake (Screen Wake Lock). Phones without wake lock support pause after 20 seconds with the screen off.
- **Haptics need Android.** iPhone browsers do not support vibration.
- **Demo database.** libSQL: a local file, or one Turso database when hosted. Every screen polls the server (the match page twice a second), which is fine for a demo room but not for a stadium crowd; production would push updates instead.
- **No real accounts.** Login is a nickname with no password: anyone who types your nickname can play as you. Presenter mode is a cookie switched on at `/host`.
- **Demo shortcuts.** Kick-off replays a past match on a fast clock; the Gold and Platinum shortcuts add points that were not earned in a match (clearly labelled); the stadium check-in is a QR code on the big screen instead of a ticket scan.
- **Sample data.** The partner dashboard's incentive test uses made-up numbers and says so. The partner name is a placeholder ("[Sportswear Partner]"). The accessible matchday guide, the chant lyrics and the optional extras are sample content. Reward codes are created and stored, but no shop is connected.
- **Branding.** The PZPN logo is used for this hackathon only and needs permission for any public use.

## Where things live

| Path | What |
|---|---|
| `lib/engine.ts` | Match clock and scoring rules |
| `lib/match-data.ts`, `lib/matches.ts` | The replay matches, events and clip timestamps |
| `lib/service.ts` | Lobby, sessions, heartbeat, rankings, match state |
| `lib/ladder.ts`, `lib/rewards.ts` | Season ladder and reward catalog |
| `lib/activities.ts` | Match quiz, half-time poll, stadium check-in |
| `lib/partner.ts` | Partner dashboard totals |
| `components/MatchScreen.tsx` | The match page and Match Mode |
| `components/TvScreen.tsx` | The big screen |
| `scripts/seed.mjs` | Prepares or resets the demo database |

Built with Next.js 16, React 19, Tailwind CSS 4 and libSQL / Turso.
