import { GOVERNORSHIP_candidates, PRESIDENTIAL_candidates } from "../constants/electionCandidates";
import ThemeToggle from "../components/ThemeToggle";
import BrandLogo from "../components/BrandLogo";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  UploadCloud,
  Info,
  House,
  Download,
  LogIn,
  Map as MapIcon,
  MapPin,
  Menu,
  Radio,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";

const APK_URL = "/polleye.apk";
import { partyColor } from "../constants/partyColors";
import { useBranding } from "../context/branding";
import { PartyLogo } from "../constants/partyLogos";
import LandingFooter from "../components/LandingFooter";
import LandingLive3D from "../components/LandingLive3D";

const API_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "")
  : "";

const RIVERS_GEOJSON_URL = "/data/rivers-lgas.geojson";
const RIVERS_LGAS = ["Abua/Odual", "Ahoada East", "Ahoada West", "Akuku-Toru", "Andoni", "Asari-Toru", "Bonny", "Degema", "Eleme", "Emohua", "Etche", "Gokana", "Ikwerre", "Khana", "Obio/Akpor", "Ogba/Egbema/Ndoni", "Ogu/Bolo", "Okrika", "Omuma", "Opobo/Nkoro", "Oyigbo", "Port Harcourt", "Tai"];

type PartyTotal = { party: string; votes: number };
type Election = { id: number; name: string; election_date: string };
type LgaResult = {
  lga: string;
  total_polling_units: number;
  submitted_polling_units: number;
  coverage_percent: number | null;
  leader: PartyTotal | null;
  party_totals: PartyTotal[];
};
type ElectionUpdate = {
  id: number;
  submitted_at: string;
  lga: string;
  ward: string;
  polling_unit_name: string;
  polling_unit_code: string;
  leading_party: PartyTotal | null;
  is_flagged: boolean;
};
type PublicOverview = {
  state: string;
  data_type: string;
  election: Election | null;
  last_updated: string | null;
  total_polling_units: number;
  submitted_polling_units: number;
  submission_coverage_percent: number | null;
  party_totals: PartyTotal[];
  lga_results: LgaResult[];
  updates: ElectionUpdate[];
};
const EMPTY_OVERVIEW: PublicOverview = {
  state: "Rivers",
  data_type: "unofficial_agent_submitted",
  election: null,
  last_updated: null,
  total_polling_units: 0,
  submitted_polling_units: 0,
  submission_coverage_percent: null,
  party_totals: [],
  lga_results: [],
  updates: [],
};
type GeoFeature = {
  type: "Feature";
  properties: { shapeName?: string; ADM2_EN?: string };
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
};
type GeoJson = { type: "FeatureCollection"; features: GeoFeature[] };
function normalizeLga(value: string): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const aliases: Record<string, string> = {
    obiaakpor: "obioakpor",
    emuoha: "emohua",
    omumma: "omuma",
  };
  return aliases[normalized] || normalized;
}

function formatNumber(value: number | null | undefined): string {
  return value == null ? "—" : value.toLocaleString("en-NG");
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "Awaiting first report";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Awaiting first report";
  return date.toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ElectionCountdown({ election }: { election: Election | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!election) return null;
  const date = new Date(election.election_date);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = (value: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const dayNumber = (value: Date) => {
    const p = parts(value);
    const get = (key: string) => Number(p.find((item) => item.type === key)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"));
  };
  const days = Math.round((dayNumber(date) - dayNumber(new Date(now))) / 86400000);
  const label = days > 0 ? (days === 1 ? "day to go" : "days to go") : days === 0 ? "Election Day" : "Election concluded";
  return (
    <aside aria-label="Active election countdown" className="mt-8 flex max-w-xl flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
      <div className="border-r border-slate-200 pr-5">
        <span className="block text-3xl font-black tabular-nums text-sky-700">{days > 0 ? days : days === 0 ? "Today" : "Ended"}</span>
        <span className="text-xs font-bold text-slate-600">{label}</span>
      </div>
      <div>
        <p className="text-sm font-bold text-slate-900">{election.name}</p>
        <p className="text-xs text-slate-600">Election day · {new Intl.DateTimeFormat("en-NG", {timeZone:"Africa/Lagos", day:"numeric", month:"long", year:"numeric"}).format(date)}</p>
        {days >= 0 && <p className="mt-1 text-xs text-slate-500">Bring your PVC and your phone.</p>}
      </div>
    </aside>
  );
}

function geometryPoints(feature: GeoFeature): number[][] {
  const coordinates = feature.geometry.coordinates;
  return feature.geometry.type === "Polygon"
    ? (coordinates as number[][][]).flat(1)
    : (coordinates as number[][][][]).flat(2);
}

function MapPanel({
  geoJson,
  lgaResults,
  mapLoading,
  mapError,
  onRetry,
}: {
  geoJson: GeoJson | null;
  lgaResults: LgaResult[];
  mapLoading: boolean;
  mapError: string;
  onRetry: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const results = useMemo(
    () => new Map(lgaResults.map((item) => [normalizeLga(item.lga), item])),
    [lgaResults]
  );

  const projection = useMemo(() => {
    if (!geoJson?.features.length) return null;
    const points = geoJson.features.flatMap(geometryPoints);
    const longitudes = points.map((point) => point[0]);
    const latitudes = points.map((point) => point[1]);
    const minX = Math.min(...longitudes);
    const maxX = Math.max(...longitudes);
    const minY = Math.min(...latitudes);
    const maxY = Math.max(...latitudes);
    const width = 450;
    const height = 500;
    const padding = 14;
    const scale = Math.min(
      (width - padding * 2) / (maxX - minX),
      (height - padding * 2) / (maxY - minY)
    );
    const offsetX = (width - (maxX - minX) * scale) / 2;
    const offsetY = (height - (maxY - minY) * scale) / 2;
    const project = ([longitude, latitude]: number[]) => [
      offsetX + (longitude - minX) * scale,
      height - (offsetY + (latitude - minY) * scale),
    ];
    return { width, height, project };
  }, [geoJson]);

  function featurePath(feature: GeoFeature): string {
    if (!projection) return "";
    const polygons =
      feature.geometry.type === "Polygon"
        ? [feature.geometry.coordinates as number[][][]]
        : (feature.geometry.coordinates as number[][][][]);
    return polygons
      .flatMap((polygon) =>
        polygon.map((ring) =>
          ring
            .map((point, index) => {
              const [x, y] = projection.project(point);
              return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(" ") + " Z"
        )
      )
      .join(" ");
  }

  const selectedResult = selected
    ? results.get(normalizeLga(selected))
    : null;

  const partyLegend = [...new Set(
    lgaResults
      .map((item) => item.leader?.party)
      .filter((party): party is string => Boolean(party))
  )]
    .map((party) => ({
      party,
      lgaCount: lgaResults.filter((item) => item.leader?.party === party).length,
    }))
    .sort((a, b) => b.lgaCount - a.lgaCount || a.party.localeCompare(b.party));

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.55fr)]">
      <div className="relative min-h-[420px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-1 shadow-sm sm:rounded-3xl sm:p-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(14,165,233,0.10),transparent_55%)]" />
        <div className="relative z-10 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-3 shadow-sm sm:mb-4 sm:px-4">
          <span className="mr-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">LGA leading party</span>
          {partyLegend.map(({ party, lgaCount }) => (
            <span key={party} className="inline-flex items-center gap-2 text-xs font-bold text-slate-700" title={`${lgaCount} LGAs`}>
              <span aria-hidden="true" className="h-3 w-3 rounded-sm ring-1 ring-black/10" style={{ backgroundColor: partyColor(party) }} />
              {party}
            </span>
          ))}
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span aria-hidden="true" className="h-3 w-3 rounded-sm bg-[var(--map-idle,#d5dde7)] ring-1 ring-black/10" />
            No reported leader
          </span>
        </div>
        {geoJson && projection ? (
          <svg
            viewBox={`0 0 ${projection.width} ${projection.height}`}
            role="img"
            aria-label="Rivers State election leaders by local government area"
            className="relative block h-[400px] w-full drop-shadow-2xl sm:h-[500px] xl:h-[620px]"
          >
            {geoJson.features.map((feature) => {
              const name = feature.properties.shapeName || feature.properties.ADM2_EN || "Unknown LGA";
              const result = results.get(normalizeLga(name));
              const active = selected === name;
              return (
                <path
                  key={name}
                  d={featurePath(feature)}
                  fill={result?.leader ? partyColor(result.leader.party) : "var(--map-idle, #d5dde7)"}
                  stroke={active ? "var(--map-active, #0c4a6e)" : "var(--map-border, #75859a)"}
                  strokeWidth={active ? 3 : 1.75}
                  className="cursor-pointer outline-none transition focus-visible:[stroke-width:3]"
                  onMouseEnter={() => setSelected(name)}
                  onFocus={() => setSelected(name)}
                  onClick={() => setSelected(name)}
                  tabIndex={0}
                  aria-label={`${name}: ${result?.leader?.party || "no result yet"}`}
                />
              );
            })}
          </svg>
        ) : mapLoading ? (
          <div className="flex min-h-[390px] items-center justify-center text-sky-700">
            <RefreshCw size={24} className="mr-3 animate-spin" />
            Loading Rivers State map…
          </div>
        ) : (
          <div className="flex min-h-[390px] flex-col items-center justify-center px-6 text-center text-sky-700">
            <MapIcon size={30} />
            <p className="mt-3 font-semibold text-slate-900">
              {mapError || "Map boundaries are temporarily unavailable"}
            </p>
            <p className="mt-1 max-w-sm text-sm">
              Statewide totals and election updates remain available below. Try again to reload the map.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-200 bg-white px-3 text-sm font-semibold text-sky-800"
            >
              <RefreshCw size={15} />
              Retry map
            </button>
          </div>
        )}
      </div>

      <aside className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700">
          LGA snapshot
        </p>
        {selectedResult ? (
          <div className="mt-5">
            <h3 className="text-2xl font-black text-slate-950">
              {selectedResult.lga}
            </h3>
            <div className="mt-5 rounded-2xl border border-sky-100 bg-sky-50/70 p-5">
              <p className="text-xs uppercase tracking-widest text-slate-500">
                Current leader
              </p>
              <div className="mt-2 flex items-center gap-3">
                <PartyLogo party={selectedResult.leader?.party} className="h-9 w-9" />
                <span className="text-2xl font-black text-slate-900">
                  {selectedResult.leader?.party || "No report"}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {formatNumber(selectedResult.leader?.votes)} reported votes
              </p>
            </div>
            <div className="mt-5 space-y-3">
              {[...selectedResult.party_totals].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party)).slice(0, 5).map((party) => (
                <div key={party.party} className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <PartyLogo party={party.party} className="h-7 w-7" />
                    {party.party}
                  </span>
                  <span className="text-sm font-bold text-slate-950">
                    {formatNumber(party.votes)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-6 border-t border-slate-200 pt-5">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Reporting coverage</span>
                <strong className="text-slate-900">
                  {selectedResult.coverage_percent?.toFixed(1) || "0.0"}%
                </strong>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-sky-500"
                  style={{
                    width: `${Math.min(
                      selectedResult.coverage_percent || 0,
                      100
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <MapPin className="mx-auto text-sky-600" />
            <p className="mt-3 font-semibold text-slate-800">
              Explore the map
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Hover over or select an LGA to inspect its reported leader and
              coverage.
            </p>
          </div>
        )}
        <p className="mt-6 text-xs leading-5 text-slate-500">
          Grey LGAs have no submitted party totals. A colored LGA shows the
          party currently leading from reports received—not a declared winner.
        </p>
      </aside>
    </div>
  );
}

export default function LandingPage() {
  const branding = useBranding();
  // Saved text colors are chosen for white pages; follow the theme for the standard ones.
  const lt = (key: string) => {
    const item = branding.landing_text[key];
    const themed: Record<string, string> = { "#12233d": "var(--ui-text)", "#64748b": "var(--ui-muted)", "#25b7a2": "var(--ui-link)", "#ffffff": "var(--ui-on-dark)" };
    return { ...item, color: themed[item.color.toLowerCase()] || item.color };
  };
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [geoJson, setGeoJson] = useState<GeoJson | null>(null);
  const [loading, setLoading] = useState(true);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState("");
  const [error, setError] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Restore the requested landing section after the initial render.
  useEffect(() => {
    const sectionId = window.location.hash.slice(1);
    if (!sectionId) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(sectionId)?.scrollIntoView();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>(
      ".landing-page main > section:not(:first-child), .landing-page main article"
    );
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      elements.forEach((element) => element.classList.add("is-visible"));
      return;
    }
    elements.forEach((element) => element.classList.add("motion-reveal"));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8%", threshold: 0.08 }
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [overview]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setMapLoading(true);
      setMapError("");
      setError("");
      void fetch(RIVERS_GEOJSON_URL, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Map service returned HTTP ${response.status}.`);
          }
          const boundaries = (await response.json()) as GeoJson;
          if (!Array.isArray(boundaries.features) || boundaries.features.length === 0) {
            throw new Error("The map service returned no Rivers State boundaries.");
          }
          const riversNames = new Set(RIVERS_LGAS.map(normalizeLga));
          const riversBoundaries = {
            ...boundaries,
            features: boundaries.features.filter((feature) => {
              const name = feature.properties.shapeName || feature.properties.ADM2_EN || "";
              return riversNames.has(normalizeLga(name));
            }),
          };
          if (riversBoundaries.features.length === 0) {
            throw new Error("The map source returned no Rivers State LGA boundaries.");
          }
          if (!controller.signal.aborted) setGeoJson(riversBoundaries);
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setMapError(
            caught instanceof Error
              ? caught.message
              : "Map boundaries could not be loaded."
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setMapLoading(false);
        });
      try {
        const overviewResponse = await fetch(
          `${API_URL}/api/public/election-overview`,
          { signal: controller.signal }
        );
        if (!overviewResponse.ok) {
          throw new Error("Live election data is temporarily unavailable.");
        }
        const overviewData = (await overviewResponse.json()) as PublicOverview;
        setOverview(overviewData);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to load live election information."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setMapLoading(false);
        }
      }
    }
    void load();
    const poll = window.setInterval(() => {
      if (!controller.signal.aborted) void fetch(`${API_URL}/api/public/election-overview`, { signal: controller.signal })
        .then((response) => { if (!response.ok) throw new Error("Unavailable"); return response.json() as Promise<PublicOverview>; })
        .then((data) => { if (!controller.signal.aborted) setOverview(data); })
        .catch(() => undefined);
    }, 30000);
    return () => { controller.abort(); window.clearInterval(poll); };
  }, [refreshKey]);

  const displayOverview = overview ?? EMPTY_OVERVIEW;
  const topParties = [...displayOverview.party_totals].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party)).slice(0, 5);
  const electionName = displayOverview.election?.name ?? "";
  const electionYear = displayOverview.election ? new Date(displayOverview.election.election_date).getUTCFullYear() : 2027;
  // Before an election is selected, show the presidential list, which is the next race.
  const race = electionYear !== 2027 ? null : /governor/i.test(electionName) ? "Governorship" : !electionName || /president/i.test(electionName) ? "Presidential" : null;
  const candidateRoster = race === "Governorship" ? GOVERNORSHIP_candidates : race === "Presidential" ? PRESIDENTIAL_candidates : [];
  const votesByParty = new Map(displayOverview.party_totals.map(item => [item.party, item.votes]));
  const byVotes = (a: PartyTotal, b: PartyTotal) => b.votes - a.votes || a.party.localeCompare(b.party);
  const fallbackRoster = candidateRoster.length ? candidateRoster : PRESIDENTIAL_candidates;
  const allParties = [...new Set([...fallbackRoster.map(([, code]) => code), ...votesByParty.keys()])]
    .map(party => ({ party, votes: votesByParty.get(party) ?? 0 }))
    .sort(byVotes);
  // Who is Leading lists the governorship race. Presidential votes are never counted against these names.
  const countsForGovernor = electionYear === 2027 && !/president/i.test(electionName);
  const governorVotes = countsForGovernor ? votesByParty : new Map<string, number>();
  const candidates = [...new Set([...GOVERNORSHIP_candidates.map(([, code]) => code as string), ...governorVotes.keys()])]
    .map(party => ({ party, votes: governorVotes.get(party) ?? 0, candidate: GOVERNORSHIP_candidates.find(([, code]) => code === party)?.[0] as string | undefined, deputy: GOVERNORSHIP_candidates.find(([, code]) => code === party)?.[2] as string | undefined }))
    .sort(byVotes);
  const governorTotal = candidates.reduce((sum, item) => sum + item.votes, 0);
  const totalVotes =
    displayOverview.party_totals.reduce(
      (sum, party) => sum + party.votes,
      0
    );

  return (
    <div className="landing-page flex min-h-screen min-h-[100dvh] w-full flex-col bg-slate-100 text-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 text-slate-950 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex h-[4.5rem] w-full items-center justify-between px-3 sm:px-5 lg:px-8">
          <Link to="/" className="flex items-center gap-3 text-slate-950">
            <BrandLogo alt="PollEye Election Monitoring" className="h-12 w-56 max-w-[55vw] object-contain object-left" />
          </Link>

          <nav className="hidden items-center gap-7 md:flex">
            <Link to="/public-app" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:border-[#147d72] hover:text-[#147d72]"><House size={16}/> App Home</Link>
            <Link to="/live-results" className="inline-flex items-center gap-2 rounded-xl border border-sky-950/20 bg-white px-3.5 py-2 text-sm font-bold text-sky-950 shadow-sm transition hover:border-sky-950 hover:text-sky-950">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#25B7A2] opacity-75"/><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#25B7A2]"/></span>
              Live Results
            </Link>
            <Link to="/submit-result" className="inline-flex items-center gap-1 rounded-xl bg-sky-700 px-3.5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-sky-800"><UploadCloud size={16}/> Submit Result</Link>
            <a href="#report-incident" className="landing-report-link rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 transition">Report incident</a>
            <Link to="/login" className="inline-flex items-center gap-2 rounded-xl border border-sky-700 bg-white px-4 py-2 text-sm font-bold text-sky-800 shadow-sm transition hover:bg-sky-50"><LogIn size={16} /> Login</Link>
          </nav>

          <div className="flex items-center gap-2 md:ml-3">
          <ThemeToggle />
          <button
            type="button"
            aria-label="Toggle navigation"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileMenuOpen((value) => !value)}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:text-sky-700 md:hidden"
          >
            {mobileMenuOpen ? <X /> : <Menu />}
          </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav id="mobile-navigation" aria-label="Mobile navigation" className="landing-side-nav md:hidden">
            <div className="landing-side-nav-heading">
              <div>
                <p className="landing-side-nav-eyebrow">NAVIGATION</p>
                <p className="landing-side-nav-title">Explore PollEye</p>
              </div>
              <button type="button" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-close"><X size={18} /></button>
            </div>
            <div className="landing-side-nav-links">
              <Link to="/public-app" onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-link"><span className="landing-side-nav-icon"><House size={19}/></span><span><strong>PollEye App Home</strong><small>Open the mobile-first public dashboard</small></span><ArrowRight size={16} className="landing-side-nav-arrow"/></Link>
              <Link to="/live-results" onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-link landing-side-nav-live">
                <span className="landing-side-nav-icon"><Radio size={19} /></span>
                <span><strong>Live Results</strong><small>Follow reported election figures</small></span>
                <ArrowRight size={16} className="landing-side-nav-arrow" />
              </Link>
              <Link to="/submit-result" onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-link">
                <span className="landing-side-nav-icon"><UploadCloud size={19} /></span>
                <span><strong>Submit Result</strong><small>Upload a polling-unit result</small></span>
                <ArrowRight size={16} className="landing-side-nav-arrow" />
              </Link>
              <Link to="/report-incident" onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-link">
                <span className="landing-side-nav-icon"><ShieldCheck size={19} /></span>
                <span><strong>Report Incident</strong><small>Share an election incident</small></span>
                <ArrowRight size={16} className="landing-side-nav-arrow" />
              </Link>
              <Link to="/login" onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-link">
                <span className="landing-side-nav-icon"><LogIn size={19} /></span>
                <span><strong>Login</strong><small>Access your PollEye account</small></span>
                <ArrowRight size={16} className="landing-side-nav-arrow" />
              </Link>
              <a href={APK_URL} onClick={() => setMobileMenuOpen(false)} className="landing-side-nav-link">
                <span className="landing-side-nav-icon"><Download size={19} /></span>
                <span><strong>Download app</strong><small>PollEye for Android</small></span>
                <ArrowRight size={16} className="landing-side-nav-arrow" />
              </a>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <section className="landing-hero relative isolate overflow-hidden border-b border-slate-200 bg-slate-50 pb-12 pt-12 text-slate-950 sm:pb-20 sm:pt-20">
          <div aria-hidden="true" className="landing-hero-orb landing-hero-orb-one" />
          <div aria-hidden="true" className="landing-hero-orb landing-hero-orb-two" />
          <div className="relative mx-auto grid w-full max-w-screen-2xl gap-8 px-5 md:grid-cols-2 md:items-center md:gap-6 lg:gap-12 lg:px-8 xl:gap-16">
            <div>
              <div className="landing-hero-enter inline-flex items-center gap-2.5 rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.15em] text-sky-800 shadow-sm">
                <span className={`relative flex h-2 w-2 ${loading ? "animate-pulse" : ""}`}>
                  <span className="absolute inline-flex h-full w-full rounded-full bg-sky-600 opacity-40" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-600" />
                </span>
                {loading ? "Loading public results · Rivers State" : "Public results · Rivers State"}
              </div>
              <h1 className="landing-hero-enter landing-delay-1 mt-7 max-w-2xl text-[2.8rem] font-semibold leading-[1.04] tracking-[-0.055em] text-slate-950 sm:text-6xl lg:text-[4.2rem]">
                <span className="landing-hero-eyes-on block font-bold leading-tight tracking-[-0.03em]">Eyes On</span>
                <span className="landing-hero-every-unit block font-black leading-[1.04] tracking-[-0.055em]">Every Polling Unit</span>
              </h1>
              <div className="landing-hero-enter landing-delay-2 mt-6 flex max-w-xl items-start gap-3 border-l-2 border-yellow-700 pl-4 text-sm font-semibold leading-5 text-yellow-700 dark:border-yellow-400 dark:text-yellow-400">
                <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                <p className="text-[14px]">PollEye does not declare election winners. Only INEC declares winners.</p>
              </div>
              <div className="landing-hero-enter landing-delay-3 mt-8 flex flex-wrap gap-3">
                <Link
                  to="/submit-result"
                  className="landing-hero-cta landing-hero-cta-primary group inline-flex min-h-12 items-center gap-2 rounded-lg bg-sky-700 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-sky-800"
                >
                  <UploadCloud size={18} />
                  <span>Submit Result</span>
                </Link>
                <Link
                  to="/live-results"
                  className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-sky-700 bg-white px-5 py-3 text-sm font-bold text-sky-800 transition hover:bg-sky-50"
                >
                  <Radio size={18} />
                  <span>See Live Results</span>
                </Link>
                <a
                  href={APK_URL}
                  className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-[#25B7A2] px-5 py-3 text-sm font-bold text-[#12233D] shadow-md transition hover:brightness-95"
                >
                  <Download size={18} />
                  <span>Download Android app</span>
                </a>
              </div>
              <div className="landing-hero-enter landing-delay-4"><ElectionCountdown election={displayOverview.election} /></div>
            </div>

            <div className="landing-hero-enter landing-delay-3 min-w-0"><LandingLive3D parties={topParties} totalVotes={totalVotes} reports={displayOverview.submitted_polling_units} coverage={displayOverview.submission_coverage_percent}/></div>
          </div>
        </section>

        <section aria-label="How PollEye works" className="border-b border-slate-200 bg-white py-10 sm:py-12">
          <ol className="mx-auto grid max-w-7xl gap-4 px-5 sm:grid-cols-3 sm:px-6 lg:px-8">
            {([
              [UploadCloud, "Submit", "Send a polling-unit result from the field."],
              [MapIcon, "Explore", "See reported figures by local government area."],
              [ShieldCheck, "Report", "Tell the monitoring team about an election incident."],
            ] as const).map(([Icon, title, text]) => (
              <li key={title} className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#25B7A2]/15 text-[#147d72]"><Icon size={20} aria-hidden="true" /></span>
                <div><h2 className="font-black text-slate-950">{title}</h2><p className="mt-1 text-sm leading-6 text-slate-600">{text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section id="results" className="scroll-mt-24 bg-slate-100 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.2em]" style={{color:lt("map_eyebrow").color}}>
                  {lt("map_eyebrow").text}
                </p>
                <h2 className="landing-heading-accent mt-3 max-w-3xl text-4xl font-black tracking-[-0.035em] sm:text-5xl">
                  {lt("map_heading").text}
                </h2>
              </div>
              <div className="flex max-w-xl items-start gap-3 rounded-2xl border border-sky-200 bg-white p-4 text-base leading-7 text-slate-800 shadow-sm">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-800">
                  <Info size={18} aria-hidden="true" />
                </span>
                <p style={{color:lt("map_description").color}}>{lt("map_description").text}</p>
              </div>
            </div>

            {error && (
              <div role="alert" className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">
                {error}
              </div>
            )}

            <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-1 shadow-[0_20px_60px_-30px_rgba(15,23,42,0.25)] sm:mt-10 sm:rounded-[1.75rem] sm:p-5">
              <MapPanel
                geoJson={geoJson}
                lgaResults={displayOverview.lga_results}
                mapLoading={mapLoading}
                mapError={mapError}
                onRetry={() => setRefreshKey((value) => value + 1)}
              />
            </div>

            <div key={allParties.map(item => item.party).join()} role="region" aria-label="All parties and reported votes" tabIndex={0} className="mt-8 grid snap-x snap-mandatory auto-cols-[calc((100%-1.5rem)/4)] grid-flow-col gap-2 overflow-x-auto pb-3 sm:auto-cols-[calc((100%-2.5rem)/6)] lg:auto-cols-[calc((100%-3.5rem)/8)]">
              {allParties.map((party) => (
                <div key={party.party} className="flex min-w-0 snap-start flex-col items-center gap-1 rounded-2xl border border-slate-200 bg-white px-1 py-3 text-sm shadow-sm">
                  <PartyLogo party={party.party} className="h-9 w-9" />
                  <span className="flex items-center gap-1">
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: partyColor(party.party) }} />
                    <strong>{party.party}</strong>
                  </span>
                  <span className="max-w-full truncate text-xs text-slate-500">{formatNumber(party.votes)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-slate-200/70 bg-white py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
              <div className="lg:sticky lg:top-28 lg:self-start">
                <p className="landing-brand-blue-text flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em]"><BarChart3 size={15} /> {lt("totals_eyebrow").text}</p>
                <h2 className="mt-4 text-4xl font-black leading-[1.08] tracking-[-0.045em] sm:text-5xl" style={{color:lt("totals_heading").color}}>Who is Leading</h2>
                <p className="mt-5 max-w-md text-sm leading-7" style={{color:lt("totals_description").color}}>
                  See every candidate and party, ranked by reported polling-unit results across Rivers State.
                </p>

              </div>
              <div className="min-w-0 rounded-3xl border border-slate-200 bg-slate-50/70 p-5 sm:p-8">
                <div className="mb-7 flex items-center justify-between border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Governorship candidates</p>
                    <p className="mt-1 text-xs text-slate-500">{candidates.length} candidates · {candidates.filter(item => item.votes > 0).length} with reported votes</p>
                  </div>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800">Unofficial</span>
                </div>

                <div key={candidates.map(item => item.party).join()} role="region" aria-label="All statewide candidates" tabIndex={0} className="grid snap-x snap-mandatory auto-cols-[85%] grid-flow-col gap-3 overflow-x-auto pb-3 sm:auto-cols-[calc((100%-0.75rem)/2)]">
                  {candidates.map((party,index)=>{
                    const share=governorTotal>0?(party.votes/governorTotal)*100:0;
                    const name=party.candidate||party.party;
                    return <article key={party.party} className="flex min-w-0 snap-start flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                      <span className="text-xs font-black text-slate-400">{index === 0 && party.votes > 0 ? "01 - Leading" : String(index+1).padStart(2,"0")}</span>
                      <div className="mt-4 flex items-center gap-3"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-xs font-black">{name.split(/\s+/).slice(0,2).map(part=>part[0]).join("")}</span><PartyLogo party={party.party} className="h-14 w-14"/></div>
                      <h3 className="mt-4 break-words font-black leading-snug">{name}</h3><p className="mt-1 text-sm font-bold text-sky-700">{party.party}</p>{party.deputy && <p className="mt-2 text-xs leading-5 text-slate-600">Deputy candidate: <strong className="font-bold text-slate-800">{party.deputy}</strong></p>}
                      <div className="mt-auto pt-4"><p className="border-t border-slate-100 pt-3 text-xs text-slate-500">Live score: <strong className="text-slate-700">{formatNumber(party.votes)} votes</strong> ({share.toFixed(1)}%)</p><progress aria-label={party.party+" share of recorded votes"} value={share} max={100} className="mt-2 block h-2 w-full" style={{accentColor:partyColor(party.party)}}/></div>
                    </article>;
                  })}
                  {!candidates.length&&<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><p className="font-semibold">No candidate leads yet</p><p className="mt-1 text-sm text-slate-500">Leading candidates will appear after the first result submission.</p></div>}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="updates" className="scroll-mt-24 border-y border-slate-200/80 bg-slate-50 py-20 text-slate-950 sm:py-24">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em]" style={{color:lt("updates_eyebrow").color}}><Radio size={14} /> {lt("updates_eyebrow").text}</p>
                <h2 className="landing-brand-blue-text mt-3 text-4xl font-bold tracking-[-0.045em] sm:text-5xl">{lt("updates_heading").text}</h2>
              </div>
              <p className="max-w-lg text-sm leading-6" style={{color:lt("updates_description").color}}>{lt("updates_description").text}</p>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {displayOverview.updates.slice(0, 9).map((update) => (
                <article key={update.id} className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] transition duration-200 hover:-translate-y-1 hover:border-sky-300 hover:shadow-lg hover:shadow-sky-950/[0.06]">
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                    <span className="rounded-full bg-sky-50 px-2.5 py-1 font-bold text-sky-800">{update.lga}</span>
                    <time>{formatDate(update.submitted_at)}</time>
                  </div>
                  <h3 className="mt-5 text-lg font-bold leading-snug text-slate-900">Result received from {update.polling_unit_name}</h3>
                  <p className="mt-2 text-sm text-slate-600">{update.ward} ward · {update.polling_unit_code}</p>
                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xs text-slate-500">Reported leader</span>
                    <span className="flex items-center gap-2 font-bold text-slate-800">
                      <PartyLogo party={update.leading_party?.party} className="h-7 w-7" />
                      {update.leading_party?.party || "Pending totals"}
                    </span>
                  </div>
                </article>
              ))}
              {!displayOverview.updates.length && (
                <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center">
                  <Radio className="mx-auto text-slate-400" size={25} aria-hidden="true" />
                  <p className="mt-4 font-semibold text-slate-800">No field reports yet</p>
                  <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">New polling-unit submissions will appear here when reporting begins.</p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="border-y border-sky-100 bg-sky-50 py-12">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-5 px-5 sm:flex-row sm:items-center lg:px-8">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-sky-700">Community reporting</p>
              <h2 className="mt-2 text-2xl font-black text-slate-950 sm:text-3xl">Witnessed an election incident?</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Send a confidential report to the PollEye monitoring team. Reports are not published automatically.</p>
            </div>
            <Link to="/report-incident" className="landing-action inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-700 px-5 py-3 font-bold text-white">
              Report an incident <ArrowRight size={18} />
            </Link>
          </div>
        </section>
      </main>

      <LandingFooter />



    </div>
  );
}