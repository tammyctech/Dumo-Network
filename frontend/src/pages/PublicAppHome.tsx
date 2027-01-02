import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Download, Flag, LogIn, Upload } from "lucide-react";
import PublicMobileNav from "../components/PublicMobileNav";
import { partyColor } from "../constants/partyColors";
import { PartyLogo } from "../constants/partyLogos";

// Mirrors the order and colours of the mobile app's home screen.
const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Party = { party: string; votes: number };
type Overview = {
  election: { name: string; election_date: string } | null;
  total_polling_units: number; submitted_polling_units: number; submission_coverage_percent: number | null;
  party_totals: Party[];
  lga_results: { lga: string; submitted_polling_units: number; total_polling_units: number; leader?: Party | null }[];
  updates?: { id: number; lga: string; ward: string; polling_unit_name: string; leading_party: Party | null; is_flagged: boolean }[];
};
type Service = { name: string; status: "working" | "slow" | "down" | "unknown" };

const number = (value: number) => value.toLocaleString("en-NG");
const DOT = { working: "#16A34A", slow: "#D97706", down: "#DC2626", unknown: "#94A3B8" };

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="font-black text-slate-900">{title}</h2>
      {note && <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{note}</span>}
    </div>
    {children}
  </section>;
}

export default function PublicAppHome() {
  const [data, setData] = useState<Overview | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch(`${API}/api/public/election-overview`, { cache: "no-store" })
        .then(r => { if (!r.ok) throw new Error(); return r.json(); })
        .then(next => { if (active) { setData(next); setFailed(false); } })
        .catch(() => { if (active) setFailed(true); });
      fetch(`${API}/api/public/inec-status`)
        .then(r => (r.ok ? r.json() : null))
        .then(next => { if (active) setServices(next?.services ?? []); })
        .catch(() => { if (active) setServices([]); });
    };
    load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const election = data?.election;
  const date = election ? new Date(election.election_date) : null;
  const days = date ? Math.ceil((date.getTime() - Date.now()) / 86400000) : null;
  const parties = [...(data?.party_totals ?? [])].sort((a, b) => b.votes - a.votes);
  const votes = parties.reduce((sum, item) => sum + item.votes, 0);
  const lgas = data?.lga_results ?? [];
  const figure = (value: string, label: string) => <div className="rounded-xl bg-slate-50 p-3">
    <strong className="block text-2xl font-black tabular-nums text-slate-900">{value}</strong>
    <span className="text-xs text-slate-500">{label}</span>
  </div>;

  return <div className="min-h-screen bg-[#F2F4F5] pb-24 text-[#132440]">
    <header className="bg-[#132440] px-4 py-4 text-white">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
        <img src="/logos/polleye-dark.svg" alt="PollEye" className="h-9 w-auto max-w-[45vw]" />
        <div className="flex items-center gap-2">
          <Link to="/login" className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-2 text-sm font-bold text-white"><LogIn size={16} /> Login</Link>
          <a href="/polleye.apk" aria-label="Download Android app" className="rounded-lg border border-white/20 p-2.5 text-white"><Download size={16} /></a>
          <Link to="/public-results" aria-label="Result updates" className="rounded-lg border border-white/20 p-2.5 text-white"><Bell size={16} /></Link>
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-2xl space-y-3 px-4 py-4">
      {failed && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">Could not load the latest results. Trying again shortly.</p>}

      <Card title={election?.name ?? "Rivers State election"} note="Countdown">
        <p className="text-4xl font-black text-[#0F766E]">{days === null ? "—" : days > 0 ? days : days === 0 ? "Today" : "Ended"}</p>
        <p className="text-sm text-slate-500">{days !== null && days > 0 ? "days to go · " : ""}{date?.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}</p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/submit-result" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0F766E] font-bold text-white"><Upload size={18} /> Submit Result</Link>
        <Link to="/report-incident" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#0F766E] bg-white font-bold text-[#0F766E]"><Flag size={18} /> Report Incident</Link>
      </div>

      <Card title="Results Coverage" note="Unofficial">
        <div className="grid grid-cols-2 gap-3">
          {figure(data ? `${number(data.submitted_polling_units)}/${number(data.total_polling_units)}` : "—", "Polling units reported")}
          {figure(data ? number(votes) : "—", "Votes reported")}
        </div>
        <progress aria-label="Reporting coverage" className="mt-3 h-2 w-full accent-[#0F766E]" max={100} value={data?.submission_coverage_percent ?? 0} />
      </Card>

      <Card title="Rivers State LGAs" note={`${lgas.filter(l => l.submitted_polling_units > 0).length} reported`}>
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
          {lgas.map(l => <li key={l.lga} className="flex items-center justify-between gap-3 py-2 text-sm">
            <Link to="/public-results" className="font-semibold text-slate-800">{l.lga}</Link>
            <span className="flex items-center gap-2 text-slate-500">
              {l.leader && <span className="h-2.5 w-2.5 rounded-full" style={{ background: partyColor(l.leader.party) }} />}
              {l.leader?.party ?? "No reports"}
            </span>
          </li>)}
        </ul>
      </Card>

      <Card title="Result Overview" note="Unofficial">
        {parties.length ? parties.slice(0, 6).map(p => <div key={p.party} className="flex items-center gap-3 py-2">
          <PartyLogo party={p.party} className="h-8 w-8" />
          <strong className="text-sm">{p.party}</strong>
          <span className="ml-auto text-sm tabular-nums text-slate-600">{number(p.votes)} · {votes ? Math.round(p.votes / votes * 100) : 0}%</span>
        </div>) : <p className="text-sm text-slate-500">No votes reported yet.</p>}
      </Card>

      <Card title="INEC Status">
        {services.length ? services.map(s => <p key={s.name} className="flex items-center gap-2 py-1 text-sm">
          <span className="h-3 w-3 rounded-full" style={{ background: DOT[s.status] }} />{s.name}
          <span className="ml-auto capitalize text-slate-500">{s.status}</span>
        </p>) : <p className="text-sm text-slate-500">INEC server status is not available.</p>}
      </Card>

      <Card title="Latest Reports">
        {data?.updates?.length ? data.updates.slice(0, 5).map(u => <div key={u.id} className="border-b border-slate-100 py-2 text-sm last:border-0">
          <p className="font-semibold">{u.polling_unit_name}</p>
          <p className="text-slate-500">{u.ward}, {u.lga} · {u.leading_party?.party ?? "Pending totals"}{u.is_flagged ? " · Under Review" : ""}</p>
        </div>) : <p className="text-sm text-slate-500">No reports yet.</p>}
      </Card>

      <p className="text-center text-xs text-slate-500">PollEye does not declare election winners. Only INEC declares winners. · <Link to="/privacy" className="underline">Privacy</Link></p>
    </main>
    <PublicMobileNav />
  </div>;
}
