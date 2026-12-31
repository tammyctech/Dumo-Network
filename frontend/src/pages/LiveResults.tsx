import { GOVERNORSHIP_candidates, PRESIDENTIAL_candidates } from "../constants/electionCandidates";
import ThemeToggle from "../components/ThemeToggle";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, CalendarDays, Share2, ShieldCheck, MapPin, Radio } from "lucide-react";
import LandingFooter from "../components/LandingFooter";
import { PartyLogo } from "../constants/partyLogos";
import { partyColor } from "../constants/partyColors";
import BrandLogo from "../components/BrandLogo";
import PublicMobileNav from "../components/PublicMobileNav";
import { useAuth } from "../context/AuthContext";

const riversLgaSlug = (name: string) => name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const RIVERS_LGAS = ["Abua/Odual", "Ahoada East", "Ahoada West", "Akuku-Toru", "Andoni", "Asari-Toru", "Bonny", "Degema", "Eleme", "Emohua", "Etche", "Gokana", "Ikwerre", "Khana", "Obio/Akpor", "Ogba/Egbema/Ndoni", "Ogu/Bolo", "Okrika", "Omuma", "Opobo/Nkoro", "Oyigbo", "Port Harcourt", "Tai"];

const PRESIDENTIAL_ELECTION_DAY = new Date("2027-01-16T08:30:00+01:00");
const GOVERNORSHIP_ELECTION_DAY = new Date("2027-02-06T08:30:00+01:00");


const RIVERS_MAP_URL = "/data/rivers-lgas.geojson";
import {formatVoters,lgaVoters,statewideVoters} from "../constants/registeredVoters";
type MapFeature = { properties: { shapeName: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] } };
type MapData = { features: MapFeature[] };
type PartyTotal={party:string;votes:number};

type LgaResult={lga:string;total_wards:number;total_polling_units:number;submitted_polling_units:number;coverage_percent:number|null;leader:PartyTotal|null;leader_percentage:number;party_totals:PartyTotal[]};
type Overview={election:{id:number;name:string;election_date:string}|null;total_polling_units:number;submitted_polling_units:number;submission_coverage_percent:number|null;party_totals:PartyTotal[];lga_results:LgaResult[];last_updated:string|null};
const API=import.meta.env.DEV?(import.meta.env.VITE_API_URL||"http://127.0.0.1:8000").replace(/\/$/,""):"";
const normalize=(value:string)=>{
  const normalized=value.toLowerCase().replace(/[^a-z]/g,"");
  const aliases:Record<string,string>={emuoha:"emohua",omumma:"omuma"};
  return aliases[normalized]||normalized;
};

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}

export default function LiveResults() {
  const { isAuthenticated, isLoading } = useAuth();
  const openLga = (name: string) => { window.location.assign("/live-results/lga/" + riversLgaSlug(name)); };
  const [race,setRace]=useState<"governorship"|"presidential">("governorship");
  const [overviewStatus, setOverviewStatus] = useState<"loading" | "ready" | "error">("loading");
  const [overview,setOverview]=useState<Overview>({election:null,total_polling_units:0,submitted_polling_units:0,submission_coverage_percent:0,party_totals:[],lga_results:[],last_updated:null});
  const [mapData, setMapData] = useState<MapData | null>(null);
  const [mapError, setMapError] = useState("");
  const [now, setNow] = useState(()=>new Date());
  useEffect(() => { const controller = new AbortController(); void fetch(RIVERS_MAP_URL, {signal:controller.signal}).then(response => response.ok ? response.json() : Promise.reject(new Error("Map boundaries could not be loaded."))).then(setMapData).catch(error=>{if(!controller.signal.aborted)setMapError(error instanceof Error?error.message:"Map boundaries could not be loaded.");}); return ()=>controller.abort(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${API}/api/public/election-overview`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Results could not be loaded.");
        const data: Overview = await response.json();
        if (controller.signal.aborted) return;
        setOverview(data);
        setRace(data.election?.name.toLowerCase().includes("president") ? "presidential" : "governorship");
        setOverviewStatus("ready");
      } catch {
        if (!controller.signal.aborted) setOverviewStatus("error");
      }
    }
    void load();
    const timer = window.setInterval(load, 60000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  useEffect(() => { const timer=window.setInterval(()=>setNow(new Date()),1000); return ()=>window.clearInterval(timer); }, []);
  const visibleStates = useMemo(
    () => [...RIVERS_LGAS].sort((a,b)=>(lgaVoters(b)??-1)-(lgaVoters(a)??-1)||a.localeCompare(b)),
    [],
  );
  const lgaByName=useMemo(()=>new Map(overview.lga_results.map(row=>[normalize(row.lga),row])),[overview.lga_results]);
  const totalVotes=overview.party_totals.reduce((sum,row)=>sum+row.votes,0);
  const electionDay=overview.election?.election_date?new Date(overview.election.election_date):(race==="governorship"?GOVERNORSHIP_ELECTION_DAY:PRESIDENTIAL_ELECTION_DAY);
  const hasKnownRoster = overview.election
    ? /president|governor/i.test(overview.election.name) && electionDay.getUTCFullYear() === 2027
    : true;
  const candidatePriority:Record<string,number>={NDC:0,ADC:1,APC:2};
  const candidates=(hasKnownRoster ? [...(race==="governorship"?GOVERNORSHIP_candidates:PRESIDENTIAL_candidates)] : [])
    .sort((left,right)=>{const voteDiff=(overview.party_totals.find(row=>row.party===right[1])?.votes??0)-(overview.party_totals.find(row=>row.party===left[1])?.votes??0);return voteDiff||((candidatePriority[left[1]]??99)-(candidatePriority[right[1]]??99));});
  const remaining=Math.max(0,electionDay.getTime()-now.getTime());
  const countdown={days:Math.floor(remaining/86400000),hours:Math.floor(remaining/3600000)%24,mins:Math.floor(remaining/60000)%60,secs:Math.floor(remaining/1000)%60};

  return <div className="min-h-screen bg-slate-50 pb-24 text-slate-950 md:pb-0">
    <header className="border-b border-slate-200/80 bg-white/95 pt-8 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[4.5rem] max-w-[1120px] items-center justify-between gap-3 px-4 pb-5 sm:px-6">
        <Link to="/" className="inline-flex min-w-0 items-center">
          <BrandLogo alt="PollEye Election Monitoring" className="h-9 w-auto max-w-[180px] object-contain object-left"/>
        </Link>
        <div className="flex items-center gap-2 sm:gap-3"><Link to="/" className="inline-flex whitespace-nowrap text-xs font-medium text-slate-600 transition hover:text-slate-950 sm:text-sm">Back to public site <ArrowUpRight size={15} className="ml-1 inline"/></Link><ThemeToggle /><span className="hidden items-center gap-2 live-results-badge rounded-full border border-emerald-500 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 md:inline-flex"><span aria-hidden="true" className="relative inline-flex h-2 w-2 shrink-0"><span className="absolute inset-0 rounded-full bg-emerald-500 motion-safe:animate-ping" /><span className="relative h-full w-full rounded-full bg-emerald-500" /></span>Live</span><time className="hidden text-xs font-bold tabular-nums text-slate-500 lg:block">{now.toLocaleTimeString("en-NG",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",second:"2-digit"})} WAT</time><button onClick={()=>void navigator.share?.({title:"2027 Presidential Election",url:window.location.href})} className="hidden rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 sm:block" aria-label="Share election page"><Share2 size={17}/></button>{!isLoading && <Link to={isAuthenticated ? "/dashboard" : "/login"} className="hidden rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 sm:inline-flex">{isAuthenticated ? "Go to Dashboard" : "Sign in"}</Link>}</div>
      </div>
    </header>

    <main>
      <section className="live-results-countdown border-b border-slate-200 bg-sky-50 py-12">
        <div className="mx-auto grid max-w-7xl gap-6 px-5 lg:grid-cols-[.8fr_1.2fr] lg:px-8"><div><p className="live-results-countdown-label text-xs font-black uppercase tracking-[.18em]">Until election day</p><h2 className="live-results-countdown-heading mt-2 text-3xl font-black">Time remaining before polling opens</h2><span className="live-results-countdown-badge mt-4 inline-flex rounded-full border px-3 py-1.5 text-xs font-bold">Pre-election</span></div><div className="grid grid-cols-4 gap-2 sm:gap-3">{Object.entries(countdown).map(([label,value])=><div key={label} className="live-results-countdown-card rounded-2xl border p-3 text-center shadow-sm sm:p-5"><strong className="live-results-countdown-value block text-2xl font-black tabular-nums sm:text-4xl">{String(value).padStart(2,"0")}</strong><span className="live-results-countdown-unit mt-1 block text-xs capitalize">{label}</span></div>)}</div></div>
      </section>

      <section id="rivers-state-map" className="scroll-mt-4 py-12 sm:py-16">
        <div className="mx-auto max-w-[96rem] px-3 sm:px-5 lg:px-8">
          <div className="rounded-3xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-950/5 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.16em] text-sky-700">Rivers State map</p><h2 className="mt-2 text-2xl font-black">Select an LGA</h2></div><span className="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800">23 LGAs</span></div>
            <div className="mt-5 rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white p-1 sm:p-2">
              {mapData?<NigeriaMap data={mapData} resultsByLga={lgaByName} onSelect={openLga}/>:<div className="mb-7 flex h-[300px] items-center justify-center rounded-xl border border-dashed border-sky-200 bg-white px-6 text-center text-sm font-semibold text-slate-500 sm:h-[390px]">{mapError||"Loading Rivers State map…"}</div>}
              <p className="mb-4 text-sm text-slate-600">Colors show the leading party from submitted results. Gray means no party has recorded votes yet.</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">{visibleStates.map(state=>{const row=lgaByName.get(normalize(state));return <a key={state} href={"/live-results/lga/"+riversLgaSlug(state)} className={`block min-h-14 rounded-xl border px-3 py-2 text-left text-sm font-bold transition ${false?"border-sky-700 bg-sky-700 text-white shadow-lg shadow-sky-900/15":"border-slate-200 bg-white text-slate-700 hover:-translate-y-0.5 hover:border-sky-300 hover:text-sky-800"}`}>{state}<small className="mt-1 block font-medium opacity-70">{row?.total_wards??0} wards · {row?.total_polling_units??0} units</small><small className="block font-medium opacity-70">{formatVoters(lgaVoters(state))} voters</small></a>})}</div>
            </div>
          </div>

        </div>
      </section>


      <section id="spread-analysis" className="scroll-mt-24 border-y border-slate-200 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[.75fr_1.25fr] lg:items-end"><div><p className="text-sm font-black uppercase tracking-[.18em] text-sky-700">Unofficial results</p><h2 className="mt-3 text-4xl font-black tracking-[-.04em] sm:text-5xl">{candidates.length ? "Statewide candidate results" : "Statewide party results"}</h2></div><p className="rounded-2xl border border-sky-100 bg-sky-50 p-5 leading-7 text-slate-700">Vote totals and percentages update automatically from submitted polling-unit reports across Rivers State.</p></div>
          <div className="mt-8 flex gap-3"><span className="rounded-full bg-slate-950 px-4 py-2 text-sm font-bold text-white">{overview.submitted_polling_units} units reporting</span>{candidates.length > 0 && <span className="rounded-full border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">{candidates.length} candidates</span>}</div>
          {candidates.length > 0 && <CandidateCarousel candidates={candidates} totals={overview.party_totals} totalVotes={totalVotes} lgaResults={overview.lga_results} label="Statewide candidate scores" />}
          <section aria-labelledby="unofficial-party-totals" className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
            <h2 id="unofficial-party-totals" className="text-xl font-bold">Unofficial Party Vote Totals</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Aggregated votes from agent-submitted polling-unit results. These are not official election totals.
            </p>
            <PartyVoteChart totals={overview.party_totals} />
          </section>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white py-10 sm:py-14">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm font-black uppercase tracking-[.18em] text-sky-700">Election desk</p><div className="flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full bg-slate-100 px-3 py-2">Election day <strong className="ml-1">{electionDay.toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Lagos"})}</strong></span><span className="rounded-full bg-sky-50 px-3 py-2 text-sky-800">Candidate lists <strong className="ml-1">Published</strong></span><span className="rounded-full bg-slate-100 px-3 py-2">Statewide Registered Voters : <strong className="ml-1">{formatVoters(statewideVoters())}</strong></span></div></div>
          {overviewStatus === "error" && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {overview.election ? "Could not refresh. Showing last loaded results." : "Public results could not be loaded."}
            </p>
          )}
          <div className="mt-8 grid gap-8 xl:grid-cols-[1.15fr_.85fr]">
            <div><span className="text-xs font-black uppercase tracking-[.18em] text-slate-500">South South</span><h1 className="mt-2 text-5xl font-black tracking-[-.055em] sm:text-7xl">Rivers State</h1><p className="mt-2 text-xl font-semibold text-slate-500">{race==="governorship"?"Governorship election":"Presidential election · Rivers State result"}</p><div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat value="23" label="LGAs"/><Stat value={String(overview.lga_results.reduce((sum,row)=>sum+row.total_wards,0))} label="Wards"/><Stat value={overview.total_polling_units.toLocaleString()} label="Polling units"/><Stat value={`${overview.submission_coverage_percent??0}%`} label="Reporting"/></div><div className="mt-7 flex flex-wrap items-center gap-3"><span className="rounded-full bg-sky-50 px-4 py-2 text-sm font-black text-sky-800">Live collation</span><span className="text-sm text-slate-500">Unofficial agent-submitted results</span></div></div>
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 shadow-xl shadow-slate-950/5"><div className="border-b border-slate-200 bg-white px-6 py-4"><p className="font-black">Rivers election centre</p></div><div className="grid grid-cols-2 gap-px bg-slate-200"><DeskMetric label="Current stage" value="Collation" note="Live field reports" icon={<ShieldCheck size={17}/>}/><DeskMetric label="LGAs covered" value={`${overview.lga_results.filter(row=>row.submitted_polling_units>0).length} / 23`} note="Local governments" icon={<MapPin size={17}/>}/><DeskMetric label="Units reporting" value={overview.submitted_polling_units.toLocaleString()} note="Polling units" icon={<Radio size={17}/>}/><DeskMetric label="Last update" value={overview.last_updated?new Date(overview.last_updated).toLocaleTimeString("en-NG",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit"}):"—"} note="West Africa Time" icon={<CalendarDays size={17}/>}/></div></div>
          </div>
        </div>
      </section>



      <section className="border-b border-slate-200 bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="max-w-4xl"><p className="text-sm font-black uppercase tracking-[.2em] text-sky-700">Explore Rivers State</p><h2 className="mt-4 text-4xl font-black tracking-[-.05em] sm:text-6xl">Open any LGA result</h2><p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">Select one of the 23 local government areas to see its wards, polling units, live score and leading candidate percentage.</p></div>
        </div>
      </section>

    <p role="note" className="mt-4 text-sm font-bold text-sky-700 dark:text-sky-400 mx-auto mb-6 max-w-6xl">PollEye does not declare election winners; only INEC does.</p></main>
    <LandingFooter />
    <PublicMobileNav />
  </div>;
}
function CandidateCarousel({ candidates, totals, totalVotes, lgaResults, label }: {
  candidates: readonly (readonly [string, string, string])[];
  totals: PartyTotal[];
  totalVotes?: number;
  lgaResults?: LgaResult[];
  label: string;
}) {
  const track = useRef<HTMLDivElement>(null);

  function move(direction: number) {
    const element = track.current;
    if (!element) return;
    const firstCard = element.firstElementChild;
    if (!firstCard) return;
    const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
    const step = firstCard.getBoundingClientRect().width + gap;
    const cardsPerPage = Math.max(1, Math.floor((element.clientWidth + gap) / step + 0.01));
    element.scrollBy({
      left: direction * step * cardsPerPage,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <div className="mt-6">
      <div className="mb-3 flex justify-end gap-2">
        <button type="button" onClick={() => move(-1)} aria-label={`Previous ${label.toLowerCase()}`} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold hover:border-sky-500">Previous</button>
        <button type="button" onClick={() => move(1)} aria-label={`Next ${label.toLowerCase()}`} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold hover:border-sky-500">Next</button>
      </div>
      <div ref={track} role="region" aria-label={label} tabIndex={0} className="grid snap-x snap-mandatory auto-cols-[85%] grid-flow-col gap-3 overflow-x-auto pb-3 sm:auto-cols-[calc((100%-0.75rem)/2)] lg:auto-cols-[calc((100%-2.25rem)/4)] xl:auto-cols-[calc((100%-3rem)/5)]">
        {candidates.map(([name, party, deputy], index) => {
          const votes = totals.find(row => row.party === party)?.votes ?? 0;
          const share = totalVotes ? (votes / totalVotes) * 100 : 0;
          return (
            <article key={party} className="flex min-w-0 snap-start flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-black text-slate-400">{String(index + 1).padStart(2, "0")}</span>
              <div className="mt-4 flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-xs font-black">{initials(name)}</span>
                <PartyLogo party={party} className="h-14 w-14" />
              </div>
              <h3 className="mt-4 break-words font-black leading-snug">{name}</h3>
              <p className="mt-1 text-sm font-bold text-sky-700">{party}</p>\n              {deputy && <p className="mt-2 text-xs leading-5 text-slate-600">Deputy candidate: <strong className="font-bold text-slate-800">{deputy}</strong></p>}
              <div className="mt-auto pt-4">
                <p className="border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
                  Live score: <strong className="text-slate-700">{votes.toLocaleString()} votes</strong>
                  {totalVotes !== undefined && <span> ({share.toFixed(1)}%)</span>}
                </p>
                {totalVotes !== undefined && (
                  <progress aria-label={`${party} share of recorded votes`} value={share} max={100} className="mt-2 block h-2 w-full accent-sky-600" />
                )}
                {lgaResults && <CandidateLgaBreakdown party={party} results={lgaResults} />}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function CandidateLgaBreakdown({ party, results }: { party: string; results: LgaResult[] }) {
  const reportingAreas = results.filter(row => row.submitted_polling_units > 0);

  return (
    <section className="mt-3 border-t border-slate-200 pt-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-800">LGA breakdown</h4>
        <span className="text-xs text-slate-500">{reportingAreas.length} reporting</span>
      </div>
      {reportingAreas.length === 0 ? (
        <p className="pb-2 text-sm text-slate-500">No polling-unit reports are available for an LGA breakdown yet.</p>
      ) : (
        <ul className="space-y-2">
          {reportingAreas.map(row => {
            const votes = row.party_totals.find(result => result.party === party)?.votes;
            const lgaVotes = row.party_totals.reduce((sum, result) => sum + result.votes, 0);
            const share = votes !== undefined && lgaVotes > 0 ? (votes / lgaVotes) * 100 : null;
            return (
              <li key={row.lga}>
                <Link to={"/live-results/lga/" + riversLgaSlug(row.lga)} className="block rounded-xl bg-slate-50 p-3 text-sm transition hover:bg-sky-50 hover:ring-1 hover:ring-sky-200">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900">{row.lga}</p>
                    <span className="text-xs font-bold text-sky-700">Open LGA <span aria-hidden="true">→</span></span>
                  </div>
                  <p className="mt-1 text-slate-700">
                    {votes === undefined ? "No party tally reported" : `${votes.toLocaleString()} votes`}
                    {share !== null && ` · ${share.toFixed(1)}% of recorded LGA votes`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.submitted_polling_units.toLocaleString()} of {row.total_polling_units.toLocaleString()} polling units reporting
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Stat({value,label}:{value:string;label:string}) {
  return <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><strong className="block text-2xl font-black tracking-tight">{value}</strong><span className="mt-1 block text-xs font-bold uppercase tracking-[.08em] text-slate-500">{label}</span></div>;
}

function DeskMetric({label,value,note,icon}:{label:string;value:string;note:string;icon:ReactNode}) {
  return <div className="bg-white p-5"><span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.08em] text-slate-500">{icon}{label}</span><strong className="mt-3 block text-xl">{value}</strong><small className="mt-1 block text-slate-500">{note}</small></div>;
}



function rankPartyTotals(totals: PartyTotal[]) {
  return [...totals].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
}

function VotePrism({ x = 0, y = 0, width = 0, height = 0, fill = "#008751" }: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  const depth = Math.min(9, Math.max(4, width * 0.22));
  const top = depth;
  return <g>
    <polygon points={String(x) + "," + y + " " + (x + depth) + "," + (y - top) + " " + (x + width + depth) + "," + (y - top) + " " + (x + width) + "," + y} fill={fill} opacity={0.72}/>
    <polygon points={(x + width) + "," + y + " " + (x + width + depth) + "," + (y - top) + " " + (x + width + depth) + "," + (y + height - top) + " " + (x + width) + "," + (y + height)} fill={fill} opacity={0.48}/>
    <rect x={x} y={y} width={width} height={height} rx={2} fill={fill}/>
    <path d={"M" + (x + 3) + " " + (y + 3) + " V" + (y + height - 3)} stroke="#ffffff" strokeOpacity={0.2} strokeWidth={2}/>
  </g>;
}

function PartyVoteChart({ totals }: { totals: PartyTotal[] }) {
  const data = useMemo(() => rankPartyTotals(totals).slice(0,5), [totals]);
  if (!data.length) return <p className="mt-4 text-sm text-slate-600">No party totals reported yet.</p>;
  return (
    <div className="mt-5 overflow-x-auto">
      <div className="h-80" style={{ minWidth: 90 + data.length * 52 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} accessibilityLayer margin={{ top: 18, right: 18, bottom: 12, left: 0 }}>
            <CartesianGrid stroke="var(--chart-grid, #dce3e8)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="party" interval={0} tickLine={false} tick={{ fontSize: 12, fontWeight: 700, fill: "#334155" }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={72} tick={{ fontSize: 11, fontWeight: 700, fill: "#475569" }} tickFormatter={value => Number(value).toLocaleString("en-NG")} />
            <Tooltip formatter={value => [Number(value).toLocaleString("en-NG"), "Votes"]} />
            <Bar dataKey="votes" name="Reported votes" shape={<VotePrism />} maxBarSize={42} isAnimationActive={false}>
              {data.map(({ party }) => <Cell key={party} fill={partyColor(party)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function NigeriaMap({data,resultsByLga,onSelect}:{data:MapData;resultsByLga:Map<string,LgaResult>;onSelect:(state:string)=>void}) {
  const riversFeatures=useMemo(()=>{const wanted=new Set(RIVERS_LGAS.map(normalize));return data.features.filter(feature=>wanted.has(normalize(feature.properties.shapeName)));},[data]);
  const projection = useMemo(() => {
    const points = riversFeatures.flatMap(feature =>
      feature.geometry.type === "Polygon"
        ? (feature.geometry.coordinates as number[][][]).flat(1)
        : (feature.geometry.coordinates as number[][][][]).flat(2)
    );
    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const width = 450;
    const height = 440;
    const padding = 8;
    const scale = Math.min(
      (width - padding * 2) / (maxX - minX),
      (height - padding * 2) / (maxY - minY)
    );
    const offsetX = (width - (maxX - minX) * scale) / 2;
    const offsetY = (height - (maxY - minY) * scale) / 2;
    return {
      width,
      height,
      project: ([x, y]: number[]) => [
        offsetX + (x - minX) * scale,
        height - (offsetY + (y - minY) * scale),
      ],
    };
  }, [riversFeatures]);
  function stateName(raw:string){return raw==="Abuja Federal Capital Territory"?"FCT":raw;}
  function path(feature:MapFeature){const polygons=feature.geometry.type==="Polygon"?[feature.geometry.coordinates as number[][][]]:feature.geometry.coordinates as number[][][][];return polygons.flatMap(polygon=>polygon.map(ring=>ring.map((point,index)=>{const [x,y]=projection.project(point);return `${index?"L":"M"}${x.toFixed(1)},${y.toFixed(1)}`;}).join(" ")+" Z")).join(" ");}
  const partyLegend = [...new Set(
    [...resultsByLga.values()]
      .filter(result => result.leader && result.leader.votes > 0)
      .map(result => result.leader!.party)
  )]
    .map(party => ({
      party,
      lgaCount: [...resultsByLga.values()].filter(
        result => result.leader?.votes && result.leader.party === party
      ).length,
    }))
    .sort((a, b) => b.lgaCount - a.lgaCount || a.party.localeCompare(b.party))
    .slice(0, 4);

  return (
    <div className="w-full">
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-4 shadow-sm">
        <span className="mr-1 text-[11px] font-black uppercase tracking-[.16em] text-slate-500">LGA leading party</span>
        {partyLegend.map(({ party, lgaCount }) => (
          <span key={party} title={`${lgaCount} LGAs currently led`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-bold text-slate-700">
            <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: partyColor(party) }} />
            <PartyLogo party={party} className="h-6 w-6 shrink-0" />
            <span>{party}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500">
          <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 rounded-full bg-[var(--map-idle,#d5dde7)] ring-1 ring-black/10" />
          No reported leader
        </span>
      </div>
      <svg viewBox={`0 0 ${projection.width} ${projection.height}`} role="group"
      aria-label="Rivers State map. Select an LGA to open its result" className="mb-4 block h-[540px] w-full sm:h-[590px] lg:h-[640px]" preserveAspectRatio="xMidYMid meet">
      {riversFeatures.map(feature => {
        const mapName = stateName(feature.properties.shapeName);
        const key = normalize(mapName);
        const result = resultsByLga.get(key);
        const name = RIVERS_LGAS.find(lga => normalize(lga) === key) ?? mapName;
        const leader = result?.leader && result.leader.votes > 0 ? result.leader : null;
        const label = `${name}: ${result?.submitted_polling_units ?? 0} polling units reporting${leader ? `, ${leader.party} leads` : ""}`;
        return (
          <path key={key} d={path(feature)} onClick={() => onSelect(name)} tabIndex={0}
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(name);
              }
            }}
            role="button" aria-label={label}
            fill={leader ? partyColor(leader.party) : "var(--map-idle, #d5dde7)"}
            stroke="var(--map-border, #75859a)"
            strokeWidth={1.75} className="cursor-pointer">
            <title>{label}</title>
          </path>
        );
      })}
      </svg>
    </div>
  );
}
