# Match Mode

Put your phone down, watch the match, and earn real football rewards.

A hackathon demo: fans start Match Mode at kick-off, every minute the phone stays untouched earns points, stadium and home fans share one ranking, and points unlock shirts, balls and tickets. At full time the fan picks a favourite moment; Claude turns those into a personal Wrapped.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. For a room of people, everyone joins the same Wi-Fi and opens the address the dev server prints as "Network" (for example `http://192.168.1.20:3000`).

## Logging in

A fan logs in with an email address and nothing else. A new email asks for a name and a team; a known email goes straight in. There is no password and no email is sent: this is a hackathon demo, and anyone who types your email becomes you.

## Playing together

1. Everyone logs in and opens the same match.
2. Each fan picks stadium or home and presses "I'm in". The lobby shows who is ready.
3. One person presses Kick off. Every fan in the lobby goes into Match Mode by itself; hands off from the first whistle.
4. A click or a key during play is a pick-up and costs points. At the default speed a half takes 15 seconds (`lib/demo.ts` holds the speeds).
5. At full time each fan picks a favourite moment, then opens Ranking, Rewards and Wrapped.

While a match is being played only the fan who kicked it off can restart or reset it. Everyone on the ranking is a real fan who logged in.

## AI Wrapped

Wrapped always shows a story built from the fan's match data (`lib/wrapped-default.ts`). Claude can rewrite it (`lib/wrapped.ts`); that needs credentials: create `.env.local` with

```
ANTHROPIC_API_KEY=...
```

and restart the dev server. Everything else works without it.

## What is real and what is not

- Real: the matches, their goals and minutes, and the clips, which are slices of official highlights played through YouTube's embedded player. Every fan, every point and the whole ranking. Reward codes are created and stored.
- Demo shortcuts: kick-off is a button that replays a past match on a fast clock, login has no password, and no shop is connected to the reward codes.
- Web limits: a web page can see clicks, keys and the tab being reopened, but not which other apps are open. A native app integration would close that gap.

## Where things live

- `lib/engine.ts`: match clock and scoring rules
- `lib/match-data.ts`: matches, events and clip timestamps
- `lib/service.ts`: sessions, leaderboards, match state
- `lib/rewards.ts`: reward tiers and thresholds
- `components/MatchScreen.tsx`: the Match Mode screen and pick-up detection
- `.data/matchmode-v2.db`: local SQLite database (stop the server and delete it to start clean)
