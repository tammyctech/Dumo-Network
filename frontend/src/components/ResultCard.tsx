import { partyColor } from "../constants/partyColors";

const format = (value: number) => value.toLocaleString("en-NG");

export type ResultCardProps = {
  title: string;
  date?: string;
  note: string;
  parties: { party: string; votes: number }[];
  registered?: number;
  accredited?: number;
  rejected?: number;
};

export default function ResultCard({ title, date, note, parties, registered, accredited, rejected }: ResultCardProps) {
  const ranked = [...parties].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  const total = ranked.reduce((sum, item) => sum + item.votes, 0);
  const top = ranked[0]?.votes ?? 0;
  const leaders = ranked.filter(item => item.votes === top);
  const share = (votes: number) => (total ? (votes / total) * 100 : 0);
  const stats = [
    ["Registered", registered === undefined ? "—" : format(registered)],
    ["Accredited", accredited === undefined ? "—" : format(accredited)],
    ["Accreditation", registered && accredited !== undefined ? ((accredited / registered) * 100).toFixed(1) + "%" : "—"],
  ];

  return (
    <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl font-black">{title}</h2>
        {date && <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{new Date(date).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })}</span>}
      </header>
      <p className="mt-3 inline-block rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">Unofficial · {note}</p>

      <dl className="mt-5 grid grid-cols-3 gap-3 border-b border-slate-200 pb-4">
        {stats.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-2xl font-black tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {top > 0 && (
        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-emerald-50 px-5 py-4">
          <p className="flex items-baseline gap-3">
            <span className="text-sm font-bold text-slate-600">{leaders.length > 1 ? "Tied" : "Leading"}</span>
            <strong className="text-3xl font-black">{leaders.map(item => item.party).join(" · ")}</strong>
          </p>
          <span className="font-bold text-emerald-800">{share(top).toFixed(1)}% of votes{leaders.length > 1 ? " each" : ""}</span>
        </div>
      )}

      <ul className="mt-5 space-y-4">
        {ranked.filter(item => item.votes > 0).slice(0, 6).map(item => (
          <li key={item.party} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 text-sm">
            <strong className="font-black tracking-wide">{item.party}</strong>
            <span className="relative block h-[18px] overflow-visible rounded-sm bg-slate-100" aria-hidden="true">
              <span
                className="absolute bottom-[3px] left-0 block h-3 rounded-[2px] shadow-md"
                style={{
                  width: `${top ? (item.votes / top) * 100 : 0}%`,
                  backgroundColor: partyColor(item.party),
                  boxShadow: "inset 0 2px 0 rgba(255,255,255,.38), inset 0 -2px 0 rgba(0,0,0,.2), 0 2px 3px rgba(15,23,42,.18)",
                }}
              />
              <span
                className="absolute left-0 top-0 block h-[3px] origin-bottom-left -skew-x-[35deg]"
                style={{ width: `${top ? (item.votes / top) * 100 : 0}%`, backgroundColor: partyColor(item.party), filter: "brightness(1.28)" }}
              />
              <span
                className="absolute right-0 top-[3px] block h-3 w-[5px]"
                style={{ backgroundColor: partyColor(item.party), filter: "brightness(.62)" }}
              />
            </span>
            <strong className="min-w-[3rem] text-right font-black tabular-nums">{format(item.votes)}</strong>
          </li>
        ))}
      </ul>
      {!top && <p className="mt-5 text-sm text-slate-500">No party votes were recorded.</p>}
      {rejected !== undefined && <p className="mt-4 text-xs text-slate-500">Rejected votes: {format(rejected)}</p>}

      <p role="note" className="mt-4 text-sm font-bold text-sky-700 dark:text-sky-400">PollEye does not declare election winners; only INEC does.</p>
    </article>
  );
}
