import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { statewideVoters, lgaVoters, wardVoters, unitVoters } from "../constants/registeredVoters";
import ResultCard from "./ResultCard";
import { collate, type CollationUnit, type Election } from "./ResultCollation";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";

type Assigned = { id: number; lga: string; ward: string; code: string; name: string };
type Unit = CollationUnit & { id: number };
type Ward = { name: string; units: Unit[] };
type Data = {
  election: Election;
  state: { parties: { party: string; votes: number }[]; reported: number; total: number };
  assigned: Assigned | null;
  wards: Ward[];
};

async function get(path: string, signal: AbortSignal, headers: Record<string, string> = {}) {
  const response = await fetch(API + path, { cache: "no-store", signal, headers });
  if (!response.ok) throw new Error("Results could not be loaded.");
  return response.json();
}

// A figure missing from any reported unit leaves the total unknown.
function addUp(units: { unit: Unit; ward: string }[], pick: (item: { unit: Unit; ward: string }) => number | null | undefined) {
  let sum = 0;
  for (const item of units) {
    const value = pick(item);
    if (value === null || value === undefined) return undefined;
    sum += value;
  }
  return sum;
}

/** A monitor's view: the statewide result, then only their own LGA, ward and polling unit. */
export default function MyAreaResults() {
  const { token } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const headers: Record<string, string> = token !== "cookie-session" ? { Authorization: `Bearer ${token}` } : {};
    async function load() {
      try {
        const overview = await get("/api/public/election-overview", controller.signal);
        if (!overview.election?.id) throw new Error("There is no active election yet.");
        const assignments = await get("/api/agent/assignments", controller.signal, headers).catch(() => ({ assignments: [] }));
        const assigned: Assigned | null = assignments.assignments?.[0]?.polling_unit ?? null;
        const geography = assigned
          ? await get("/api/public/lga-geography?" + new URLSearchParams({ lga: assigned.lga, election_id: String(overview.election.id) }), controller.signal)
          : { wards: [] };
        if (controller.signal.aborted) return;
        setData({ election: overview.election, state: { parties: overview.party_totals, reported: overview.submitted_polling_units, total: overview.total_polling_units }, assigned, wards: geography.wards });
        setError("");
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Results could not be loaded.");
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [token]);

  if (!data) return <p role={error ? "alert" : "status"} className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">{error || "Loading results…"}</p>;

  const { assigned, wards, election, state } = data;
  const ward = wards.find(item => item.units.some(unit => unit.id === assigned?.id));
  const areas = assigned ? [
    { title: assigned.lga, level: "My LGA", register: lgaVoters(assigned.lga), units: wards.flatMap(w => w.units.map(unit => ({ unit, ward: w.name }))) },
    { title: ward?.name ?? assigned.ward, level: "My ward", register: wardVoters(assigned.lga, assigned.ward), units: (ward?.units ?? []).map(unit => ({ unit, ward: ward!.name })) },
    { title: assigned.name, level: "My polling unit", register: unitVoters(assigned.lga, assigned.ward, assigned.code), units: (ward?.units ?? []).filter(unit => unit.id === assigned.id).map(unit => ({ unit, ward: ward!.name })) },
  ] : [];

  const empty = (title: string, register?: number) => (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5">
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="mt-1 text-sm text-slate-500">No results submitted yet.{register !== undefined && ` ${register.toLocaleString("en-NG")} registered voters.`}</p>
    </div>
  );

  return (
    <section className="space-y-5">
      {error && <p role="alert" className="text-sm text-red-700">{error} Showing the last loaded figures.</p>}
      <div className="space-y-2">
        <p className="text-xs font-black uppercase tracking-widest text-slate-500">Statewide</p>
        {state.parties.some(item => item.votes > 0)
          ? <ResultCard title="Rivers State" date={election.election_date} note={`${state.reported.toLocaleString("en-NG")} of ${state.total.toLocaleString("en-NG")} polling units reported`} parties={state.parties} registered={statewideVoters()} />
          : empty("Rivers State", statewideVoters())}
      </div>
      {!assigned && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No polling unit is assigned to your account, so there is no local result to show.</p>}
      {areas.map(area => {
        const reported = area.units.filter(item => item.unit.result_status === "submitted");
        const tally = collate(area.units.map(item => item.unit));
        return (
          <div key={area.level} className="space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500">{area.level}</p>
            {reported.length
              ? <ResultCard title={area.title} date={election.election_date}
                  note={area.level === "My polling unit" ? "submitted result" : `${reported.length} of ${area.units.length} polling units reported`}
                  parties={[...tally.parties].map(([party, votes]) => ({ party, votes }))}
                  registered={addUp(reported, item => unitVoters(assigned!.lga, item.ward, item.unit.code))}
                  accredited={addUp(reported, item => item.unit.accredited_voters)}
                  rejected={addUp(reported, item => item.unit.rejected_votes)} />
              : empty(area.title, area.register)}
          </div>
        );
      })}
    </section>
  );
}
