import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { findAnomalies, type Anomaly, type AnomalyGeo } from "../constants/anomalies";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
const slug = (value: string) => value.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function get(path: string, signal: AbortSignal) {
  const response = await fetch(API + path, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Results could not be checked. Try again.");
  return response.json();
}

export default function AnomalyPanel() {
  const [flags, setFlags] = useState<Anomaly[]>([]);
  const [checked, setChecked] = useState<{ units: number; election: string; at: Date } | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [shown, setShown] = useState(20);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const overview = await get("/api/public/election-overview", controller.signal);
        if (!overview.election?.id) throw new Error("There is no active election to check.");
        const geos: AnomalyGeo[] = await Promise.all(overview.lga_results.map((row: { lga: string }) =>
          get("/api/public/lga-geography?" + new URLSearchParams({ lga: row.lga, election_id: String(overview.election.id) }), controller.signal)));
        if (controller.signal.aborted) return;
        const units = geos.flatMap(geo => geo.wards.flatMap(ward => ward.units)).filter(unit => unit.result_status === "submitted").length;
        setFlags(findAnomalies(geos));
        setChecked({ units, election: overview.election.name, at: new Date() });
        setError("");
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Results could not be checked.");
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 120000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [run]);

  const counts = [...new Set(flags.map(flag => flag.type))].map(type => ({ type, count: flags.filter(flag => flag.type === type).length, severity: flags.find(flag => flag.type === type)!.severity }));
  const list = flags.filter(flag => !filter || flag.type === filter);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><AlertTriangle size={18} className="text-amber-600" /> Result abnormalities</h2>
          <p className="mt-1 text-sm text-slate-500">{checked ? `${flags.length} flags · ${checked.units} submitted units checked · ${checked.election} · ${checked.at.toLocaleTimeString("en-NG")}` : "Checking submitted results…"}</p>
        </div>
        <button type="button" onClick={() => setRun(value => value + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold"><RefreshCw size={15} /> Check again</button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {checked && !flags.length && <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">{checked.units ? "No abnormalities found in the submitted results." : "No results have been submitted yet."}</p>}

      {flags.length > 0 && <>
        <div className="mt-4 flex flex-wrap gap-2">
          {[{ type: "", count: flags.length, severity: "all" }, ...counts].map(item => (
            <button key={item.type || "all"} type="button" aria-pressed={filter === item.type} onClick={() => { setFilter(item.type); setShown(20); }}
              className={`rounded-full border px-3 py-2 text-xs font-bold ${filter === item.type ? "border-sky-700 bg-sky-700 text-white" : item.severity === "critical" ? "border-red-200 bg-red-50 text-red-700" : "border-slate-300 bg-white text-slate-700"}`}>
              {item.type || "All"} ({item.count})
            </button>
          ))}
        </div>
        <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
          {list.slice(0, shown).map(flag => (
            <li key={flag.type + flag.unit.id} className="p-4">
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${flag.severity === "critical" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{flag.severity === "critical" ? "Critical" : "Review"} · {flag.type}</span>
              <p className="mt-2 text-sm font-semibold text-slate-900">{flag.detail}</p>
              <p className="mt-1 text-xs text-slate-500">{flag.lga} · {flag.ward} · {flag.unit.code}</p>
              <Link to={`/admin/result-submissions/lga/${slug(flag.lga)}/ward/${flag.wardId}/unit/${flag.unit.id}`} className="mt-1 inline-block text-sm font-bold text-sky-700 underline">Check {flag.unit.name}</Link>
            </li>
          ))}
        </ul>
        {list.length > shown && <button type="button" onClick={() => setShown(value => value + 20)} className="mt-3 text-sm font-bold text-sky-700 underline">Show more ({list.length - shown})</button>}
      </>}
    </section>
  );
}
