import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChartNoAxesColumn, MapPin, RefreshCw, ShieldCheck } from "lucide-react";
import BrandLogo from "../components/BrandLogo";
import PublicMobileNav from "../components/PublicMobileNav";
import { partyColor } from "../constants/partyColors";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\\/$/, "") : "";
type PartyTotal = { party: string; votes: number };
type LgaResult = { lga: string; total_polling_units: number; submitted_polling_units: number; coverage_percent: number | null; party_totals?: PartyTotal[] };
type Overview = { election: { id: number; name: string; election_date: string } | null; total_polling_units: number; submitted_polling_units: number; submission_coverage_percent: number | null; party_totals: PartyTotal[]; lga_results: LgaResult[]; last_updated: string | null };
const fmt = (value: number) => value.toLocaleString("en-NG");
const slug = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function PublicResults() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(API + "/api/public/election-overview", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Live results are temporarily unavailable.");
        const next = await response.json() as Overview;
        if (!controller.signal.aborted) { setData(next); setError(""); }
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not load live results.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    const timer = window.setInterval(load, 60000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  const parties = useMemo(() => [...(data?.party_totals ?? [])].sort((a, b) => b.votes - a.votes), [data]);
  const lgas = useMemo(() => [...(data?.lga_results ?? [])].filter(item => item.lga.toLowerCase().includes(query.toLowerCase())).sort((a, b) => b.submitted_polling_units - a.submitted_polling_units), [data, query]);
  const totalVotes = parties.reduce((sum, item) => sum + item.votes, 0);
  return <div className="min-h-screen bg-[#f2f4f8] pb-24 text-[#12233d] md:pb-0">
    <header className="bg-[#0d1d36] px-5 py-5 text-white shadow-sm"><div className="mx-auto flex max-w-5xl items-center justify-between gap-3"><Link to="/public-app" aria-label="PollEye home"><BrandLogo alt="PollEye" className="h-9 w-auto max-w-[min(58vw,190px)] object-contain object-left"/></Link><span className="text-xs font-semibold text-slate-300">PUBLIC RESULTS</span></div></header>
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:px-6 sm:py-7">
      <section className="rounded-3xl bg-white p-5 shadow-sm sm:p-7"><p className="text-xs font-black uppercase tracking-widest text-[#147d72]">Live monitoring overview</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">{data?.election?.name || "Rivers State election results"}</h1><p className="mt-2 text-sm text-slate-500">Public submissions are unofficial monitoring figures. They are not an official declaration.</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3"><Metric label="Votes reported" value={fmt(totalVotes)}/><Metric label="Units reported" value={fmt(data?.submitted_polling_units ?? 0)}/><Metric label="Reporting coverage" value={`${(data?.submission_coverage_percent ?? 0).toFixed(1)}%`}/></div>
      </section>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
      {loading ? <div className="h-40 animate-pulse rounded-2xl bg-white"/> : <section className="rounded-3xl bg-white p-5 shadow-sm sm:p-7"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-black">Party vote totals</h2><p className="text-xs text-slate-500">Across available public submissions</p></div><ChartNoAxesColumn className="text-[#147d72]"/></div>
        {parties.length ? <div className="mt-5 space-y-4">{parties.map(item => <div key={item.party}><div className="flex items-center justify-between gap-3 text-sm"><strong>{item.party}</strong><span className="font-bold tabular-nums">{fmt(item.votes)} <span className="text-slate-400">({totalVotes ? (item.votes / totalVotes * 100).toFixed(1) : "0.0"}%)</span></span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${totalVotes ? item.votes / totalVotes * 100 : 0}%`, backgroundColor: partyColor(item.party) }}/></div></div>)}</div> : <div className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No party totals have been submitted yet.</div>}
      </section>}
      <section className="rounded-3xl bg-white p-5 shadow-sm sm:p-7"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-black">Results by LGA</h2><p className="text-xs text-slate-500">Open an LGA to view ward and polling-unit details.</p></div><MapPin className="text-[#147d72]"/></div>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search local government" aria-label="Search local government" className="mt-4 min-h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-[#147d72]"/>
        <div className="mt-4 space-y-2">{lgas.map(item => <Link key={item.lga} to={`/live-results/lga/${slug(item.lga)}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-4 transition hover:border-teal-200 hover:bg-teal-50/40"><div className="min-w-0"><strong className="block truncate text-sm">{item.lga}</strong><span className="mt-1 block text-xs text-slate-500">{fmt(item.submitted_polling_units)} of {fmt(item.total_polling_units)} polling units reported</span></div><span className="flex shrink-0 items-center gap-2 text-sm font-black text-[#147d72]">{(item.coverage_percent ?? 0).toFixed(0)}% <ArrowRight size={16}/></span></Link>)}
          {!lgas.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No matching local government found.</p>}
        </div>
      </section>
      <p className="flex items-start gap-2 px-2 text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#147d72]"/> Only INEC declares official election results. PollEye displays unofficial monitoring submissions and reporting coverage.</p>
    </main>
    <PublicMobileNav/>
  </div>;
}
function Metric({label,value}:{label:string;value:string}) { return <div className="rounded-2xl bg-slate-50 p-4"><strong className="block text-xl font-black tabular-nums">{value}</strong><span className="mt-1 block text-xs text-slate-500">{label}</span></div>; }
