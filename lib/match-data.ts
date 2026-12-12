import type { MatchData } from "./matches";

// Real Lech Poznań matches from the 2025/26 Ekstraklasa season, replayed on the demo clock.
//
// Facts (date, venue, scorers, minutes) were cross-checked against 90minut.pl and at least one
// other match report. Clips are slices of the official highlights on the "Ekstraklasa TV"
// YouTube channel, played through YouTube's embedded player; nothing is downloaded or re-hosted.
// Clip boundaries were found by sampling frames and are good to about 3 seconds; the ones
// marked "approximate" below may be a little looser.
//
// To add a match: copy an entry, set `youtubeId` to an embeddable video, and give each
// event the second where its clip starts and ends.
export const MATCH_DATA: MatchData[] = [
  {
    id: "lech-rakow-2026",
    competition: "Ekstraklasa 2025/26 · Round 23",
    date: "2026-03-01",
    venue: "Enea Stadion, Poznań",
    homeId: "lech",
    awayId: "rakow",
    finalScore: [4, 3],
    note: "Won in stoppage time",
    extraTime: false,
    video: {
      youtubeId: "Y1SQJLH5Jx8",
      channel: "Ekstraklasa TV",
      title: "Lech - Raków | Skrót | Ekstraklasa 2025/26",
    },
    // Source: 90minut.pl/mecz.php?id_mecz=2022933
    events: [
      { id: "brunes-8", minute: 8, type: "penalty_goal", teamId: "rakow", player: "Jonatan Braut Brunes", scoreAfter: [0, 1], clipStart: 34, clipEnd: 55 },
      { id: "ishak-19", minute: 19, type: "penalty_goal", teamId: "lech", player: "Mikael Ishak", scoreAfter: [1, 1], clipStart: 80, clipEnd: 101 },
      // approximate: the shot itself was not seen frame by frame
      { id: "silva-37", minute: 37, type: "goal", teamId: "rakow", player: "Jean Carlos Silva", scoreAfter: [1, 2], clipStart: 102, clipEnd: 123 },
      { id: "palma-45", minute: 45, type: "goal", teamId: "lech", player: "Luis Palma", scoreAfter: [2, 2], clipStart: 125, clipEnd: 147 },
      { id: "milic-55", minute: 55, type: "goal", teamId: "lech", player: "Antonio Milić", scoreAfter: [3, 2], clipStart: 165, clipEnd: 190 },
      { id: "lopez-73", minute: 73, type: "goal", teamId: "rakow", player: "Ivi López", scoreAfter: [3, 3], clipStart: 200, clipEnd: 219 },
      // 90minut lists 90'; other reports give 90+1.
      { id: "agnero-90", minute: 90, added: 1, type: "goal", teamId: "lech", player: "Yannick Agnero", scoreAfter: [4, 3], clipStart: 235, clipEnd: 262 },
    ],
  },
  {
    id: "lech-legia-2026",
    competition: "Ekstraklasa 2025/26 · Round 30",
    date: "2026-04-26",
    venue: "Enea Stadion, Poznań",
    homeId: "lech",
    awayId: "legia",
    finalScore: [4, 0],
    note: "All four goals came before half-time",
    extraTime: false,
    video: {
      youtubeId: "VFq9Ozw07UI",
      channel: "Ekstraklasa TV",
      title: "Lech - Legia | Skrót | Ekstraklasa 2025/26",
    },
    // Source: 90minut.pl/mecz.php?id_mecz=2022994
    events: [
      { id: "gholizadeh-3", minute: 3, type: "goal", teamId: "lech", player: "Ali Gholizadeh", scoreAfter: [1, 0], clipStart: 13, clipEnd: 38 },
      // approximate start. The card was later annulled by the league's disciplinary committee.
      { id: "augustyniak-red-21", minute: 21, type: "red_card", teamId: "legia", player: "Rafał Augustyniak", scoreAfter: [1, 0], clipStart: 61, clipEnd: 90 },
      { id: "ishak-31", minute: 31, type: "goal", teamId: "lech", player: "Mikael Ishak", scoreAfter: [2, 0], clipStart: 92, clipEnd: 118 },
      { id: "gurgul-38", minute: 38, type: "goal", teamId: "lech", player: "Michał Gurgul", scoreAfter: [3, 0], clipStart: 121, clipEnd: 140 },
      { id: "ishak-42", minute: 42, type: "goal", teamId: "lech", player: "Mikael Ishak", scoreAfter: [4, 0], clipStart: 141, clipEnd: 168 },
    ],
  },
  {
    id: "radomiak-lech-2026",
    competition: "Ekstraklasa 2025/26 · Round 33",
    date: "2026-05-16",
    venue: "Stadion im. Braci Czachorów, Radom",
    homeId: "radomiak",
    awayId: "lech",
    finalScore: [1, 3],
    note: "The win that made Lech champions",
    extraTime: false,
    video: {
      youtubeId: "Tm63Pifozm8",
      channel: "Ekstraklasa TV",
      title: "Radomiak - Lech | Skrót | Ekstraklasa 2025/26",
    },
    // Source: 90minut.pl/mecz.php?id_mecz=2023024
    events: [
      // approximate end
      { id: "grzesik-8", minute: 8, type: "goal", teamId: "radomiak", player: "Jan Grzesik", scoreAfter: [1, 0], clipStart: 21, clipEnd: 48 },
      { id: "ishak-16", minute: 16, type: "goal", teamId: "lech", player: "Mikael Ishak", scoreAfter: [1, 1], clipStart: 63, clipEnd: 82 },
      { id: "palma-22", minute: 22, type: "goal", teamId: "lech", player: "Luis Palma", scoreAfter: [1, 2], clipStart: 82, clipEnd: 103 },
      // approximate: the build-up was not seen frame by frame
      { id: "walemark-58", minute: 58, type: "goal", teamId: "lech", player: "Patrik Wålemark", scoreAfter: [1, 3], clipStart: 164, clipEnd: 188 },
    ],
  },
];
