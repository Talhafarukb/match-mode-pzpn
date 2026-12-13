"use client";

import { team } from "@/lib/teams";

/*
  Two match-page panels for accessibility: the chants (lyrics, with a sign-language video slot) and the
  accessible matchday guide. Both use sample content until the club supplies its own.
*/

/** Original sample chants, written for the demo. The club's own chants replace them in the full version. */
function chantsFor(homeId: string) {
  const t = team(homeId);
  return [
    {
      title: `${t.short} on our feet`,
      lines: [`${t.name}, ${t.name}, we're on our feet,`, "every pass and every beat.", "Phones are down and hearts are high,", `${t.short}! ${t.short}! Hear the cry!`],
    },
    {
      title: "Eyes on the pitch",
      lines: ["Eyes on the pitch, the whole way through,", "ninety minutes, we're with you.", "Rain or shine, we never stray,", `this is how ${t.name} play!`],
    },
  ];
}

export function ChantsPanel({ homeId }: { homeId: string }) {
  const chants = chantsFor(homeId);
  return (
    <details className="card group p-0 lg:p-0">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-5 py-4 lg:px-6">
        <span>
          <span className="eyebrow block">Chants</span>
          <span className="display mt-1 block text-2xl">Sing along</span>
        </span>
        <span className="text-sm text-mute">Lyrics and sign language</span>
      </summary>
      <div className="flex flex-col gap-5 border-t border-line px-5 pb-5 pt-5 lg:px-6">
        {chants.map((c) => (
          <section key={c.title} aria-label={`Chant: ${c.title}`}>
            <h3 className="font-bold">{c.title}</h3>
            <p className="mt-2 whitespace-pre-line text-lg leading-relaxed">{c.lines.join("\n")}</p>
          </section>
        ))}
        <div
          role="img"
          aria-label="Sign language video placeholder: the club's signed version of the chants goes here"
          className="grid aspect-video w-full max-w-md place-items-center rounded-inset border-2 border-dashed border-white/30 bg-turf p-4 text-center"
        >
          <span>
            <span className="eyebrow block">Sign language video</span>
            <span className="mt-1 block text-sm text-mute">Placeholder: the club&apos;s signed version of the chants</span>
          </span>
        </div>
        <p className="text-xs text-dim">Sample lyrics written for this demo. The club&apos;s own chants in the full version.</p>
      </div>
    </details>
  );
}

const ACCESS: { label: string; value: string }[] = [
  { label: "Accessible stand", value: "Sector A2: level access, 40 wheelchair spaces with companion seats" },
  { label: "Entrance gate", value: "Gate 3: step-free, with a priority lane" },
  { label: "Lift", value: "Lifts at Gates 3 and 7 to the upper concourse" },
  { label: "Accessible toilets", value: "Beside Sectors A2 and C4, and in the family stand" },
  { label: "Parking", value: "Blue-badge parking in car park P2, 150 m from Gate 3. Book ahead" },
  { label: "Sensory room", value: "Quiet room by Gate 5, 10 places, book through the club" },
  { label: "Companion ticket", value: "One free companion ticket for each disabled fan with a valid certificate" },
];

export function AccessibleMatchday({ venue }: { venue: string }) {
  return (
    <details className="card p-0 lg:p-0">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-5 py-4 lg:px-6">
        <span>
          <span className="eyebrow block">Accessible matchday</span>
          <span className="display mt-1 block text-2xl">{venue}</span>
        </span>
        <span className="text-sm text-mute">Access, gates, facilities</span>
      </summary>
      <div className="border-t border-line px-5 pb-5 pt-4 lg:px-6">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {ACCESS.map((a) => (
            <div key={a.label}>
              <dt className="eyebrow">{a.label}</dt>
              <dd className="mt-0.5">{a.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 rounded-inset border border-dashed border-white/25 px-3 py-2 text-xs text-mute">
          Sample info, provided by the club in the full version.
        </p>
      </div>
    </details>
  );
}
