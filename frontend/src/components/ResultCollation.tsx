import ResultCard from "./ResultCard";

type Vote = { party: string; votes: number };
export type Election = { name: string; election_date: string };
export type CollationUnit = { result_status: "submitted" | "awaiting"; party_totals: Vote[]; code: string; accredited_voters: number | null; rejected_votes: number | null; registered?: number };
export type CollationRow = { id: number; label: string; href: string; units: CollationUnit[] };

const format = (value: number) => value.toLocaleString("en-NG");

/** Adds up the latest submitted result of every polling unit passed in. */
export function collate(units: CollationUnit[]) {
  const parties = new Map<string, number>();
  let reported = 0;
  for (const unit of units) {
    if (unit.result_status !== "submitted") continue;
    reported += 1;
    for (const { party, votes } of unit.party_totals) parties.set(party, (parties.get(party) ?? 0) + votes);
  }
  const total = [...parties.values()].reduce((sum, votes) => sum + votes, 0);
  return { parties, total, reported };
}

// Registered and accredited figures cover reported units only, so the percentage is a fair one.
// A figure missing from any of those units makes the total unknown.
function sumReported(units: CollationUnit[], pick: (unit: CollationUnit) => number | null | undefined) {
  let sum = 0;
  for (const unit of units) {
    if (unit.result_status !== "submitted") continue;
    const value = pick(unit);
    if (value === null || value === undefined) return undefined;
    sum += value;
  }
  return sum;
}

export default function ResultCollation({ title, election, rowHeading, rows, top }: { title: string; election?: Election; rowHeading: string; rows: CollationRow[]; top: number }) {
  void top; // Keep the legacy prop compatible; the display is capped at six parties.
  const units = rows.flatMap(row => row.units);
  const all = collate(units);
  const leaders = [...all.parties].filter(([, votes]) => votes > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);

  return (
    <section className="mt-8 space-y-4">
      {!all.reported ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-2xl font-black">{title}</h2>
          <p className="mt-2 text-sm text-slate-500">No results have been submitted yet. Totals appear here as polling units report. 0 of {format(units.length)} units reported.</p>
        </div>
      ) : (
        <>
          <ResultCard
            title={title}
            date={election?.election_date}
            note={`${format(all.reported)} of ${format(units.length)} polling units reported`}
            parties={[...all.parties].map(([party, votes]) => ({ party, votes }))}
            registered={sumReported(units, unit => unit.registered)}
            accredited={sumReported(units, unit => unit.accredited_voters)}
            rejected={sumReported(units, unit => unit.rejected_votes)}
          />

          <h3 className="pt-2 text-lg font-black">Top six parties by {rowHeading.toLowerCase()}</h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white" role="region" aria-label={title} tabIndex={0}>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-xs text-slate-600">
                  <th scope="col" className="sticky left-0 bg-slate-50 px-3 py-2 text-left">{rowHeading}</th>
                  {leaders.map(([party]) => <th key={party} scope="col" className="px-3 py-2 text-right">{party}</th>)}
                  <th scope="col" className="px-3 py-2 text-right">All votes</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const sum = collate(row.units);
                  return (
                    <tr key={row.id} className="border-t border-slate-100">
                      <th scope="row" className="sticky left-0 min-w-[9rem] max-w-[11rem] bg-white px-3 py-2 text-left font-semibold">
                        <a href={row.href} className="underline decoration-slate-300 underline-offset-2">{row.label}</a>
                        {row.units.length > 1 && <small className="block font-normal text-slate-500">{sum.reported} of {row.units.length} units</small>}
                      </th>
                      {leaders.map(([party]) => <td key={party} className="px-3 py-2 text-right tabular-nums">{sum.reported ? format(sum.parties.get(party) ?? 0) : "—"}</td>)}
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{sum.reported ? format(sum.total) : "—"}</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-black">
                  <th scope="row" className="sticky left-0 bg-slate-50 px-3 py-2 text-left">Total</th>
                  {leaders.map(([party, votes]) => <td key={party} className="px-3 py-2 text-right tabular-nums">{format(votes)}</td>)}
                  <td className="px-3 py-2 text-right tabular-nums">{format(all.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
