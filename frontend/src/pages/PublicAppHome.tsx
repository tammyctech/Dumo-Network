import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, ChartNoAxesColumn, Flag, Upload, ArrowRight, Clock3, ShieldCheck } from "lucide-react";
import PublicMobileNav from "../components/PublicMobileNav";
import { partyColor } from "../constants/partyColors";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type PartyTotal = { party: string; votes: number };
type LgaResult = { lga: string; total_polling_units: number; submitted_polling_units: number; coverage_percent: number | null };
type Overview = {
  election: { id: number; name: string; election_date: string } | null;
  total_polling_units: number;
  submitted_polling_units: number;
  submission_coverage_percent: number | null;
  party_totals: PartyTotal[];
  lga_results: LgaResult[];
  last_updated: string | null;
};

const number = (value: number) => value.toLocaleString("en-NG");
const percent = (value: number, total: number) => total > 0 ? Math.round(value / total * 100) : 0;

export default function PublicAppHome() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${API}/api/public/election-overview`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Could not load public results.");
        const data = await response.json() as Overview;
        if (!controller.signal.aborted) { setOverview(data); setStatus("ready"); }
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }
    void load();
    const refresh = window.setInterval(load, 60000);
    const clock = window.setInterval(() => setNow(Date.now()), 30000);
    return () => { controller.abort(); window.clearInterval(refresh); window.clearInterval(clock); };
  }, []);

  const totalVotes = overview?.party_totals.reduce((sum, item) => sum + item.votes, 0) ?? 0;
  const parties = useMemo(() => [...(overview?.party_totals ?? [])].sort((a, b) => b.votes - a.votes), [overview]);
  const lgas = useMemo(() => [...(overview?.lga_results ?? [])].sort((a, b) => b.submitted_polling_units - a.submitted_polling_units).slice(0, 3), [overview]);
  const electionTime = overview?.election?.election_date ? new Date(overview.election.election_date).getTime() : null;
  const daysLeft = electionTime && Number.isFinite(electionTime) ? Math.max(0, Math.ceil((electionTime - now) / 86400000)) : null;
  const coverage = overview?.submission_coverage_percent ?? 0;
  const gradient = parties.length && totalVotes
    ? `conic-gradient(${parties.slice(0, 6).map((item, index) => {
        const start = parties.slice(0, index).reduce((sum, party) => sum + party.votes, 0) / totalVotes * 100;
        const end = start + item.votes / totalVotes * 100;
        return `${partyColor(item.party)} ${start}% ${end}%`;
      }).join(", ")}, ${parties.slice(6).reduce((sum, item) => sum + item.votes, 0) ? `${parties.slice(0, 6).reduce((sum, item) => sum + item.votes, 0) / totalVotes * 100}% #cbd5e1 100%` : ""})`
    : "conic-gradient(#dbe2ea 0% 100%)";

  return <div className="min-h-screen bg-[#f2f4f8] pb-24 text-[#12233d] md:pb-0">
    <header className="rounded-b-[2rem] bg-[#0d1d36] px-5 pb-7 pt-7 text-white shadow-sm">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between">
          <Link to="/public-app" aria-label="PollEye home" className="inline-flex min-w-0 items-center"><img src="/logos/polleye-dark.svg" alt="PollEye" className="h-10 w-auto max-w-[min(58vw,190px)] object-contain object-left" /></Link>
          <div aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5 text-white"><Bell size={21}/></div>
        </div>
        <div className="mt-8 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-300">{overview?.election?.name || "Rivers State election"}</p>
            <h1 className="mt-1 text-xl font-extrabold sm:text-2xl">{overview?.election?.election_date ? new Date(overview.election.election_date).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }) : "Public election information"}</h1>
          </div>
          {daysLeft !== null && <div className="shrink-0 text-right"><strong className="block text-5xl font-black leading-none text-[#25b7a2]">{daysLeft}</strong><span className="mt-1 block text-sm text-slate-300">days to go</span></div>}
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:px-6 sm:py-7">
      <section className="rounded-[1.7rem] bg-[#12233d] p-5 text-slate-100 shadow-[0_8px_30px_rgba(15,23,42,.05)]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-extrabold text-[#25b7a2]"><span className="h-2.5 w-2.5 rounded-full bg-[#25b7a2]"/>Live tally</h2>
          <span className="text-xs font-semibold text-slate-400">Unofficial figures</span>
        </div>
        {status === "loading" ? <div className="mt-6 h-32 animate-pulse rounded-2xl bg-slate-100"/> : status === "error" ? <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Live figures are temporarily unavailable. Please refresh in a moment.</p> : parties.length === 0 ? <div className="py-9 text-center"><ChartNoAxesColumn className="mx-auto text-slate-300" size={34}/><p className="mt-3 font-bold">No result figures reported yet</p><p className="mt-1 text-sm text-slate-400">The tally will appear when submissions are available.</p></div> : <>
          <div className="mt-6 flex items-center gap-5">
            <div className="relative h-32 w-32 shrink-0 rounded-full" style={{ background: gradient }} aria-label="Party vote share chart">
              <div className="absolute inset-[22%] grid place-items-center rounded-full bg-[#12233d]"><span className="text-center"><strong className="block text-lg">{totalVotes > 999 ? (totalVotes / 1000).toFixed(1) + "k" : number(totalVotes)}</strong><small className="text-[10px] text-slate-400">votes</small></span></div>
            </div>
            <div className="min-w-0 flex-1 space-y-2.5">
              {parties.slice(0, 6).map(item => <div key={item.party} className="flex items-center justify-between gap-2 text-sm"><strong style={{ color: partyColor(item.party) }}>{item.party}</strong><span className="font-bold tabular-nums">{number(item.votes)} · {percent(item.votes, totalVotes)}%</span></div>)}
            </div>
          </div>
        </>}
        <div className="mt-6">
          <div className="flex items-center justify-between gap-2 text-sm text-slate-400"><span>{number(overview?.submitted_polling_units ?? 0)} of {number(overview?.total_polling_units ?? 0)} units reported</span><strong>{coverage.toFixed(coverage % 1 ? 1 : 0)}%</strong></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-[#168477] transition-all" style={{ width: `${Math.min(100, Math.max(0, coverage))}%` }}/></div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <Link to="/submit-result" className="flex min-h-32 flex-col justify-between rounded-[1.5rem] bg-[#147d72] p-5 text-white shadow-sm transition hover:bg-[#116e65]"><Upload size={25}/><span className="text-lg font-extrabold">Submit result</span></Link>
        <Link to="/report-incident" className="flex min-h-32 flex-col justify-between rounded-[1.5rem] border border-slate-700 bg-[#12233d] p-5 text-white shadow-sm transition hover:border-rose-200"><Flag size={25} className="text-[#b42318]"/><span className="text-lg font-extrabold">Report incident</span></Link>
      </section>

      <p className="px-2 text-center text-xs leading-5 text-slate-400">PollEye does not declare election winners; only INEC does. Figures shown here are unofficial monitoring submissions.</p>

      <section className="rounded-[1.5rem] bg-[#12233d] p-5 text-slate-100 shadow-[0_8px_30px_rgba(15,23,42,.04)]">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-extrabold">Reporting by LGA</h2><p className="mt-1 text-xs text-slate-400">Polling-unit submission coverage</p></div><Link to="/live-results" className="inline-flex items-center gap-1 text-xs font-bold text-[#25b7a2]">All results <ArrowRight size={14}/></Link></div>
        {lgas.length ? <div className="mt-4 space-y-3">{lgas.map(item => <div key={item.lga} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-3"><div className="min-w-0"><strong className="block truncate text-sm">{item.lga}</strong><span className="text-xs text-slate-400">{number(item.submitted_polling_units)} of {number(item.total_polling_units)} units reported</span></div><span className="shrink-0 text-sm font-extrabold text-[#25b7a2]">{(item.coverage_percent ?? 0).toFixed(0)}%</span></div>)}</div> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-400">LGA reporting progress will appear when results are submitted.</p>}
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-slate-700 bg-[#12233d] p-4 text-xs leading-5 text-slate-400"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#25b7a2]"/> Public results are unofficial and may change as reports are reviewed. Always refer to INEC for official declarations.</div>
      {overview?.last_updated && <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400"><Clock3 size={13}/> Updated {new Date(overview.last_updated).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p>}
    </main>
    <PublicMobileNav/>
  </div>;
}
