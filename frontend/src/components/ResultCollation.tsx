type Vote = { party: string; votes: number };
export type CollationUnit = { result_status: "submitted" | "awaiting"; party_totals: Vote[] };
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

export default function ResultCollation({ title, rowHeading, rows, top }: { title: string; rowHeading: string; rows: CollationRow[]; top: number }) {
  const units = rows.flatMap(row => row.units);
  const all = collate(units);
  const leaders = [...all.parties].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top);

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 className="text-2xl font-black">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">
        Unofficial · {format(all.reported)} of {format(units.length)} polling units reported
      </p>

      {!all.reported ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">
          No results have been submitted yet. Totals appear here as polling units report.
        </p>
      ) : (
        <>
          <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {leaders.map(([party, votes], index) => (
              <li key={party} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-xs font-bold text-slate-500">{index + 1}. {party}</span>
                <strong className="block text-2xl font-black tabular-nums">{format(votes)}</strong>
                <span className="text-xs text-slate-500">{all.total ? ((votes / all.total) * 100).toFixed(1) : "0.0"}% of party votes</span>
              </li>
            ))}
          </ol>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200" role="region" aria-label={title} tabIndex={0}>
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
      <p role="note" className="mt-4 text-sm font-bold text-sky-700 dark:text-sky-400">PollEye does not declare election winners; only INEC does.</p>
    </section>
  );
}
