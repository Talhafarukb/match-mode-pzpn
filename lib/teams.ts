// Kit colours are approximations for the demo, not official club assets.
export type Team = {
  id: string;
  name: string;
  short: string;
  shirt: string;
  trim: string;
  ink: string; // readable text colour on top of `shirt`
};

export const TEAMS: Team[] = [
  // Lech first: the demo is centred on Lech Poznań.
  { id: "lech", name: "Lech Poznań", short: "LPO", shirt: "#1d4fa3", trim: "#ffffff", ink: "#ffffff" },
  { id: "legia", name: "Legia Warszawa", short: "LEG", shirt: "#f3f4ee", trim: "#0a7d3c", ink: "#10160f" },
  { id: "rakow", name: "Raków Częstochowa", short: "RCZ", shirt: "#d3202f", trim: "#1b3f8f", ink: "#ffffff" },
  { id: "jagiellonia", name: "Jagiellonia Białystok", short: "JAG", shirt: "#f6c915", trim: "#d3202f", ink: "#10160f" },
  { id: "pogon", name: "Pogoń Szczecin", short: "POG", shirt: "#12305e", trim: "#a3243a", ink: "#ffffff" },
  { id: "wisla", name: "Wisła Kraków", short: "WIS", shirt: "#d81e2c", trim: "#1d4fa3", ink: "#ffffff" },
  { id: "gornik", name: "Górnik Zabrze", short: "GOR", shirt: "#f3f4ee", trim: "#1d4fa3", ink: "#10160f" },
  { id: "widzew", name: "Widzew Łódź", short: "WID", shirt: "#d81e2c", trim: "#ffffff", ink: "#ffffff" },
  { id: "cracovia", name: "Cracovia", short: "CRA", shirt: "#f3f4ee", trim: "#d81e2c", ink: "#10160f" },
  { id: "slask", name: "Śląsk Wrocław", short: "SLA", shirt: "#0d8a45", trim: "#ffffff", ink: "#ffffff" },
  { id: "lechia", name: "Lechia Gdańsk", short: "LGD", shirt: "#0b7a43", trim: "#f3f4ee", ink: "#ffffff" },
  { id: "zaglebie", name: "Zagłębie Lubin", short: "ZAG", shirt: "#f26a1b", trim: "#10160f", ink: "#10160f" },
  { id: "radomiak", name: "Radomiak Radom", short: "RAD", shirt: "#0d8a45", trim: "#f3f4ee", ink: "#ffffff" },
];

const BY_ID = new Map(TEAMS.map((t) => [t.id, t]));

export function team(id: string): Team {
  return BY_ID.get(id) ?? { id, name: id, short: id.slice(0, 3).toUpperCase(), shirt: "#8fa398", trim: "#10160f", ink: "#10160f" };
}
