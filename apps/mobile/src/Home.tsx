import { pretty } from "./names";
import { C } from "./brand";
import React, { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./text";
import { Feather } from "@expo/vector-icons";
import { partyColor } from "../../../frontend/src/constants/partyColors";
import { GOVERNORSHIP_candidates, PRESIDENTIAL_candidates } from "../../../frontend/src/constants/electionCandidates";
import HomeTools from "./HomeTools";
import RiversMap, { type MapLga } from "./RiversMap";
import { partyLogoUrls } from "./partyLogoUrls";
import CandidateDetail from "./CandidateDetail";
import InecStatus from "./InecStatus";
import VoterGuide from "./VoterGuide";
import StatusDot, { overallStatus, STATUS_COLORS, type ServiceStatus } from "./StatusDot";
import ElectionDay from "./ElectionDay";

type InecService = { name: string; status: ServiceStatus };

// Names the sites that have a problem, worst first.
const inecSummary = (services: InecService[] | null) => {
  if (!services) return "Checking INEC servers…";
  const named = (status: ServiceStatus) => services.filter(item => item.status === status).map(item => item.name);
  const phrase = (names: string[], what: string) => names.length ? names.join(" and ") + (names.length > 1 ? " are " : " is ") + what : "";
  const problems = [phrase(named("down"), "down"), phrase(named("slow"), "slow")].filter(Boolean).join(" · ");
  if (problems) return problems;
  return services.length && services.every(item => item.status === "working") ? "All INEC Servers Are Currently Active" : "Could not check all INEC servers";
};

function InecSummary({ api, color, muted }: { api: string; color: string; muted: string }) {
  const [services, setServices] = useState<InecService[] | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => fetch(api + "/api/public/inec-status")
      .then(response => (response.ok ? response.json() : null))
      .then(data => { if (active) setServices(data?.services ?? []); })
      .catch(() => { if (active) setServices([]); });
    load();
    const timer = setInterval(load, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [api]);
  const status = overallStatus((services ?? []).map(item => item.status));
  return <>
    <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}><StatusDot status={status} size={16} /></View>
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 15, fontFamily: "RobotoBold", color }}>INEC Status</Text>
      <Text style={{ fontSize: 12, color: status === "down" ? STATUS_COLORS.down : status === "slow" ? "#B45309" : muted }}>{inecSummary(services)}</Text>
    </View>
  </>;
}

type Party = { party: string; votes: number };
type Unit = {
  id: number; code: string; name: string; ward: string;
  result_status: "submitted" | "awaiting"; verification_status?: string | null;
  submitted_at: string | null; party_totals: Party[];
};
type Overview = {
  election: { id: number; name: string; election_date: string } | null;
  total_polling_units: number; submitted_polling_units: number; submission_coverage_percent: number | null;
  party_totals: Party[];
  lga_results: (MapLga & { coverage_percent: number | null })[];
  updates: { id: number; submitted_at: string; lga: string; ward: string; polling_unit_name: string; polling_unit_code: string; leading_party: Party | null; party_totals?: Party[]; is_flagged: boolean }[];
  last_updated: string | null;
  demo?: boolean; is_demo?: boolean; data_mode?: string;
};
type Scope = "unit" | "ward" | "lga" | "state";
type Props = {
  isAdmin?: boolean;
  onScope: (scope: Scope) => void;
  header?: React.ReactNode;
  api: string; dark: boolean; data: Overview | null; loading: boolean; error: string;
  onRetry: () => void; refreshing: boolean; onRefresh: () => void;
  onSubmit: () => void; onReport: () => void; onResults: () => void;
  onOpenLga: (lga: string) => void; onLocate: () => void; onAlerts: () => void;
};
type SavedUnit = { id: number; code: string; name: string; lga: string; ward: string };
type ReportRow = { id: number; submitted_at: string; lga: string; ward: string; polling_unit_name: string; polling_unit_code: string; leading_party: Party | null; is_flagged: boolean };

const num = (value: number) => value.toLocaleString("en-NG");
const electionDateValue = (value?: string | null) => {
  if (!value) return null;
  const dateOnly = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(value.trim());
  const parsed = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
};
const partyLabel = (party: string) => party.trim().toUpperCase() === "A" ? "Accord" : party;
const normalize = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
const submittedAgo = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Time unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " hr ago";
  return new Date(timestamp).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

function PartyEmblem({ party, dark, size = 34 }: { party: string; dark: boolean; size?: number }) {
  const [failed, setFailed] = useState(false);
  const code = party.trim().toUpperCase();
  const uri = partyLogoUrls[code];
  if (uri && !failed) {
    return <Image source={{ uri }} onError={() => setFailed(true)} resizeMode="contain" style={{ width: size, height: size, borderRadius: 9, borderWidth: 1, borderColor: dark ? "#40516a" : "#E3E8ED", backgroundColor: "#FFFFFF" }} />;
  }
  return <View style={{ width: size, height: size, borderRadius: 9, borderWidth: 1, borderColor: dark ? "#40516a" : "#E3E8ED", backgroundColor: dark ? "#26364D" : "#F2F5F7", alignItems: "center", justifyContent: "center" }}><Text style={{ color: dark ? "#EDF3FA" : C.header, fontSize: 10, fontFamily: "RobotoBold" }}>{code}</Text></View>;
}

export default function Home({ isAdmin, api, dark, data, loading, error, onRetry, refreshing, onRefresh, onSubmit, onReport, onResults, onOpenLga, onLocate, onAlerts, header }: Props) {
  const [selectedUnit, setSelectedUnit] = useState<SavedUnit | null>(null);
  const [selectedScope, setSelectedScope] = useState<Scope>("unit");
  const [scopeUnits, setScopeUnits] = useState<Unit[] | null>(null);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState("");
  const [scopeAttempt, setScopeAttempt] = useState(0);
  const [showZeroVoteParties, setShowZeroVoteParties] = useState(false);
  const [inecOpen, setInecOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [pickedCandidate, setPickedCandidate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw => {
      if (!active) return;
      if (raw) {
        try {
          const unit = JSON.parse(raw) as SavedUnit;
          if (unit?.id) { setSelectedUnit(unit); setSelectedScope("unit"); return; }
        } catch {}
      }
      setSelectedScope("state");
    }).catch(() => { if (active) setSelectedScope("state"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedUnit?.id || !selectedUnit.lga) {
      setScopeUnits([]);
      setScopeLoading(false);
      setScopeError("");
      return () => { active = false; };
    }
    const loadScope = async () => {
      setScopeLoading(true);
      setScopeError("");
      try {
        const query = "lga=" + encodeURIComponent(selectedUnit.lga) + (data?.election?.id ? "&election_id=" + data.election.id : "");
        const response = await fetch(api + "/api/public/lga-geography?" + query, { headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error("Area results could not be loaded.");
        const payload = await response.json();
        const units: Unit[] = (Array.isArray(payload.wards) ? payload.wards : []).flatMap((ward: any) =>
          (Array.isArray(ward.units) ? ward.units : []).map((unit: any) => ({
            ...unit,
            ward: ward.name,
            party_totals: Array.isArray(unit.party_totals) ? unit.party_totals : [],
          }))
        );
        if (active) setScopeUnits(units);
      } catch {
        if (active) {
          setScopeUnits([]);
          setScopeError("Area results are unavailable. Check your connection and try again.");
        }
      } finally {
        if (active) setScopeLoading(false);
      }
    };
    setScopeUnits(null);
    void loadScope();
    const timer = setInterval(() => void loadScope(), 60000);
    return () => { active = false; clearInterval(timer); };
  }, [api, selectedUnit, data?.election?.id, scopeAttempt]);

  const colors = dark
    ? { bg: "#0B1220", surface: "#172235", border: "#29384D", text: "#EDF3FA", muted: "#AAB8CA", soft: "#26364D", track: "#26384F" }
    : { bg: C.background, surface: "#FFFFFF", border: "#E6EBEF", text: C.header, muted: "#637184", soft: "#F2F5F7", track: "#E8EDF1" };

  const relevantUnits = useMemo(() => {
    const units = scopeUnits ?? [];
    if (selectedScope === "unit") return units.filter(unit => unit.id === selectedUnit?.id || (!!selectedUnit?.code && normalize(unit.code) === normalize(selectedUnit.code)));
    if (selectedScope === "ward") return units.filter(unit => normalize(unit.ward) === normalize(selectedUnit?.ward ?? ""));
    return units;
  }, [scopeUnits, selectedScope, selectedUnit]);

  const scopedParties = useMemo(() => {
    if (selectedScope === "state") return data?.party_totals ?? [];
    const totals = new Map<string, number>();
    relevantUnits.filter(unit => unit.result_status === "submitted" && unit.verification_status !== "rejected").forEach(unit => {
      unit.party_totals.forEach(row => totals.set(row.party, (totals.get(row.party) ?? 0) + Number(row.votes || 0)));
    });
    return [...totals].map(([party, votes]) => ({ party, votes })).sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  }, [data, relevantUnits, selectedScope]);

  const isPresidential = !!data?.election?.name?.toLowerCase().includes("president");
  const candidateRoster = isPresidential ? PRESIDENTIAL_candidates : GOVERNORSHIP_candidates;
  const candidateFor = (party: string) => candidateRoster.find(candidate => candidate[1] === party)?.[0] ?? "Candidate details unavailable";
  const rosterParties = candidateRoster.map(candidate => candidate[1]);
  const allParties = useMemo(() => {
    const totals = new Map(scopedParties.map(row => [row.party.trim().toUpperCase(), row.votes]));
    const codes = [...new Set([...rosterParties, ...scopedParties.map(row => row.party.trim().toUpperCase())])];
    return codes.map(party => ({ party, votes: totals.get(party) ?? 0 })).sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  }, [scopedParties, rosterParties.join("|")]);
  const positiveParties = allParties.filter(row => row.votes > 0);
  const zeroParties = allParties.filter(row => row.votes === 0);
  const totalVotes = positiveParties.reduce((sum, row) => sum + row.votes, 0);
  const topVotes = positiveParties[0]?.votes ?? 0;
  const tiedParties = topVotes > 0 ? positiveParties.filter(row => row.votes === topVotes) : [];
  const isTie = tiedParties.length > 1;
  const otherParties = positiveParties.filter(row => row.votes < topVotes);
  // Admins, and anyone without a polling unit, see the newest uploads from the whole state.
  const statewide = isAdmin || !selectedUnit;
  const stateReports: ReportRow[] = useMemo(() => {
    const seen = new Set<string>();
    return (data?.updates ?? [])
      .filter(item => (item as { verification_status?: string }).verification_status !== "rejected")
      // The list is newest first, so this keeps each unit's latest upload only.
      .filter(item => !seen.has(item.polling_unit_code) && !!seen.add(item.polling_unit_code))
      .slice(0, 3);
  }, [data]);
  // Everyone else sees their own LGA, whichever tally tab is open.
  const lgaReports: ReportRow[] = useMemo(() => (scopeUnits ?? [])
    .filter(unit => unit.result_status === "submitted" && unit.verification_status !== "rejected" && !!unit.submitted_at)
    .map(unit => {
      const ranked = [...unit.party_totals].sort((a, b) => b.votes - a.votes);
      const leading = ranked[0] && ranked.filter(row => row.votes === ranked[0].votes).length === 1 ? ranked[0] : null;
      return { id: unit.id, submitted_at: unit.submitted_at as string, lga: selectedUnit?.lga ?? "", ward: unit.ward, polling_unit_name: unit.name, polling_unit_code: unit.code, leading_party: leading, is_flagged: false };
    })
    .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime())
    .slice(0, 3), [scopeUnits, selectedUnit]);
  const latestReports = statewide ? stateReports : lgaReports;

  // The countdown names the same election as the results shown below it.
  // Until results load, it counts down to the governorship election.
  const validElectionDay = isPresidential ? new Date(2027, 0, 16) : new Date(2027, 1, 6);
  validElectionDay.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysUntil = Math.max(0, Math.ceil((validElectionDay.getTime() - today.getTime()) / 86400000));
  const beforeElection = today.getTime() < validElectionDay.getTime();
  const activeElectionName = isPresidential ? "Nigerian Presidential Election" : "Rivers Governorship Election";
  const demoData = data?.demo === true || data?.is_demo === true || String(data?.data_mode ?? "").toLowerCase() === "demo";
  const scopeTitle = selectedScope === "state" ? "Rivers State" : selectedScope === "lga" ? (selectedUnit?.lga ?? "LGA") : selectedScope === "ward" ? pretty(selectedUnit?.ward ?? "Ward") : pretty(selectedUnit?.name ?? "My Unit");
  const tallyLoading = selectedScope === "state" ? loading && !data : scopeLoading || (scopeUnits === null && !!selectedUnit);
  const tallyError = selectedScope === "state" ? error && !data : !!scopeError;
  const hasAssignedUnit = !!selectedUnit?.id;

  const coverage = data?.total_polling_units ? Math.min(100, data.submitted_polling_units / data.total_polling_units * 100) : 0;
  const lgasReporting = (data?.lga_results ?? []).filter(item => item.submitted_polling_units > 0).length;
  const reportedVotes = (data?.party_totals ?? []).reduce((sum, row) => sum + Number(row.votes || 0), 0);

  const renderPartyRow = (row: Party) => {
    const share = totalVotes ? row.votes / totalVotes * 100 : 0;
    const color = "#5CC8BB";
    const barWidth = (Math.max(0, Math.min(100, share)) + "%") as `${number}%`;
    return <Pressable key={row.party} accessibilityRole="button" accessibilityHint="Opens candidate details" onPress={() => setPickedCandidate(row.party)} style={[s.partyRow, { borderBottomColor: colors.border }]}>
      <PartyEmblem party={row.party} dark={dark} size={34} />
      <View style={s.partyInfo}>
        <Text style={[s.partyName, { color: colors.text }]}>{partyLabel(row.party)}</Text>
        <Text numberOfLines={1} style={[s.candidateName, { color: colors.muted }]}>{candidateFor(row.party)}</Text>
        <View style={[s.barTrack, { backgroundColor: colors.track }]}><View style={[s.barFill, { width: barWidth, backgroundColor: color }]} /></View>
      </View>
      <View style={s.partyNumbers}>
        <Text style={[s.partyVotes, { color: colors.text }]}>{num(row.votes)}</Text>
        <Text style={[s.partyShare, { color: colors.muted }]}>{share.toFixed(1)}%</Text>
      </View>
    </Pressable>;
  };

  return <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 20 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}>
      {header}
      <View style={s.hero}>
        {!beforeElection || preview ? <ElectionDay api={api} electionId={data?.election?.id} over={today.getTime() > validElectionDay.getTime()} reported={data?.submitted_polling_units} total={data?.total_polling_units} unit={selectedUnit} onSubmit={onSubmit} onReport={onReport} onLocate={onLocate} /> : <View style={s.countRow}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.heroEyebrow}>COUNTDOWN</Text>
            <Text style={s.heroTitle}>{activeElectionName}</Text>
            <Text style={s.heroDate}>{validElectionDay.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</Text>
          </View>
          <View style={s.dayBox}>
            <Text style={s.heroDays}>{daysUntil}</Text>
            <Text style={s.heroDaysLabel}>{daysUntil === 1 ? "DAY" : "DAYS"}</Text>
          </View>
        </View>}
        {isAdmin && beforeElection && <Pressable accessibilityRole="button" onPress={() => setPreview(value => !value)} style={{ minHeight: 36, justifyContent: "center" }}><Text style={{ color: "#5CC8BB", fontSize: 12 }}>{preview ? "Close Preview" : "Preview Election Day (admin only)"}</Text></Pressable>}
        {hasAssignedUnit && beforeElection && !preview && <Pressable accessibilityRole="button" onPress={onLocate} style={({ pressed }) => [s.unitChip, pressed && { opacity: 0.8 }]}>
          <View style={s.unitIcon}><Feather name="map-pin" size={16} color="#FFFFFF" /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.unitLabel}>YOUR POLLING UNIT</Text>
            <Text numberOfLines={2} style={s.unitName}>{pretty(selectedUnit?.name)}</Text>
            <Text numberOfLines={1} style={s.heroUnit}>{pretty(selectedUnit?.ward)} Ward{selectedUnit?.code ? " · " + selectedUnit.code : ""}</Text>
          </View>
          <Feather name="chevron-right" size={18} color="#8FA3BA" />
        </Pressable>}
        {demoData && <View style={s.demoPill}><Text style={s.demoText}>DEMO DATA</Text></View>}
      </View>

      <View style={[s.coverage, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={s.coverageHead}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>Results Coverage</Text>
          <Text style={s.unofficial}>UNOFFICIAL</Text>
        </View>
        {!data ? <View style={s.stateRow}>{loading ? <ActivityIndicator color={C.primary} /> : <Feather name="wifi-off" size={18} color="#B4303E" />}<Text style={[s.stateText, { color: colors.muted }]}>{loading ? "Loading coverage…" : "Coverage is unavailable. Pull down to retry."}</Text></View> : <>
          <View style={s.coverageStats}>
            <View style={{ flex: 2 }}>
              <View style={s.coverageLine}>
                <Text style={[s.coverageValue, { color: colors.text }]}><Text style={[s.coverageBig, { color: dark ? "#25B7A2" : C.primary }]}>{num(data.submitted_polling_units)}</Text> of {num(data.total_polling_units)}</Text>
                <Text style={[s.coverageLabel, s.coverageBeside, { color: colors.muted }]}>Polling units reported</Text>
              </View>
              <View style={[s.coverageTrack, { backgroundColor: colors.track }]}><View style={[s.coverageFill, { width: (coverage + "%") as `${number}%`, backgroundColor: dark ? "#25B7A2" : C.primary }]} /></View>
              <Text style={[s.coveragePercent, { color: colors.muted }]}>{coverage === 0 ? "0%" : coverage < 0.1 ? "Under 0.1%" : coverage.toFixed(1) + "%"} covered</Text>
            </View>
            <View style={[s.coverageDivider, { backgroundColor: colors.border }]} />
            <View style={{ flex: 1 }}>
              <Text adjustsFontSizeToFit numberOfLines={1} style={[s.coverageBig, { color: colors.text }]}>{num(reportedVotes)}</Text>
              <Text style={[s.coverageLabel, { color: colors.muted }]}>Votes reported</Text>
            </View>
          </View>
        </>}
      </View>

      <View style={[s.mapPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={s.mapHead}>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[s.sectionTitle, { color: colors.text }]}>Rivers State Map</Text>
            <Text style={[s.sectionMeta, { color: colors.muted }]}>Leading party by local government</Text>
          </View>
          {!!data && <View style={[s.lgaBadge, { backgroundColor: dark ? "#0F2F33" : colors.soft }]}>
            <Text style={[s.lgaCount, { color: dark ? "#25B7A2" : C.primary }]}>{lgasReporting} of {data.lga_results.length || 23}</Text>
            <Text style={[s.lgaLabel, { color: colors.muted }]}>LGAs reported</Text>
          </View>}
        </View>
        <RiversMap api={api} results={data?.lga_results ?? []} dark={dark} onOpen={onOpenLga} />
        <View style={[s.legend, { borderTopColor: colors.border }]}>
          {(data?.party_totals ?? []).filter(row => row.votes > 0).slice(0, 4).map(row => <View key={row.party} style={s.legendItem}><View style={[s.legendDot, { backgroundColor: partyColor(row.party) }]} /><Text style={[s.legendText, { color: colors.muted }]}>{partyLabel(row.party)}</Text></View>)}
          <View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: "#64748b" }]} /><Text style={[s.legendText, { color: colors.muted }]}>Tied</Text></View><View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: dark ? "#33445C" : "#D5DCE4" }]} /><Text style={[s.legendText, { color: colors.muted }]}>No reports</Text></View>
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: colors.text }]}>Result Overview</Text>
        <View style={[s.segmentWrap, { backgroundColor: colors.soft, borderColor: colors.border }]}>
          {(hasAssignedUnit ? ([{ key: "unit", label: "My Unit" }, { key: "ward", label: "Ward" }, { key: "lga", label: "LGA" }, { key: "state", label: "Statewide" }] as const) : ([{ key: "state", label: "Statewide" }] as const)).map(item => {
            const active = selectedScope === item.key;
            return <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { setSelectedScope(item.key); setShowZeroVoteParties(false); }} style={[s.segment, active && s.segmentActive]}>
              <Text numberOfLines={1} style={[s.segmentText, { color: active ? "#FFFFFF" : colors.text }]}>{item.label}</Text>
            </Pressable>;
          })}
        </View>
        <View style={[s.tallyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={s.tallyHeading}>
          <Text style={[s.tallyTitle, { color: colors.text }]}>{scopeTitle}</Text>
          <Text style={s.unofficial}>UNOFFICIAL</Text>
        </View>
        {demoData && <Text style={s.demoInline}>Demo Data</Text>}
        {tallyLoading ? <View style={s.stateRow}><ActivityIndicator color={C.primary} /><Text style={[s.stateText, { color: colors.muted }]}>Loading {scopeTitle.toLowerCase()} results…</Text></View>
          : tallyError ? <Pressable accessibilityRole="button" onPress={() => { if (selectedScope === "state") onRetry(); else setScopeAttempt(value => value + 1); }} style={s.stateRow}><Feather name="wifi-off" size={18} color="#B4303E" /><Text style={[s.stateText, { color: colors.muted }]}>Offline — area results unavailable. Pull down to retry.</Text></Pressable>
          : selectedScope !== "state" && !hasAssignedUnit ? <View style={s.emptyState}><Text style={[s.emptyText, { color: colors.muted }]}>Choose a polling unit to view your unit, ward and LGA tallies.</Text><Pressable onPress={onLocate} style={s.locateButton}><Text style={s.locateButtonText}>Select Polling Unit</Text></Pressable></View>
          : !positiveParties.length ? <Text style={[s.emptyText, { color: colors.muted }]}>No party votes have been reported for this area yet.</Text>
          : <>
            {tiedParties.length > 0 && <View style={[s.leaderBlock, { backgroundColor: isTie ? colors.soft : dark ? C.primary : C.background }, !dark && !isTie && { borderWidth: 1, borderColor: colors.border }]}>
              <Text style={[s.leaderEyebrow, { color: isTie || !dark ? colors.muted : "#FFFFFF" }]}>{isTie ? "TIED STANDINGS" : "LEADING CANDIDATE · UNOFFICIAL"}</Text>
              {isTie ? <View style={s.tieList}>{tiedParties.map(row => <Pressable key={row.party} accessibilityRole="button" onPress={() => setPickedCandidate(row.party)} style={s.tieItem}><PartyEmblem party={row.party} dark={dark} size={38} /><View style={{ flex: 1 }}><Text style={[s.leaderParty, { color: colors.text }]}>{partyLabel(row.party)}</Text><Text style={[s.leaderCandidate, { color: colors.muted }]}>{candidateFor(row.party)}</Text></View><Text style={[s.leaderVotes, { color: colors.text }]}>{num(row.votes)}</Text></Pressable>)}</View>
                : <Pressable accessibilityRole="button" accessibilityHint="Opens candidate details" onPress={() => setPickedCandidate(tiedParties[0].party)} style={s.leaderContent}><PartyEmblem party={tiedParties[0].party} dark={false} size={48} /><View style={{ flex: 1 }}><Text style={[s.leaderParty, !dark && { color: colors.text }]}>{partyLabel(tiedParties[0].party)}</Text><Text style={[s.leaderCandidate, !dark && { color: colors.text }]}>{candidateFor(tiedParties[0].party)}</Text><Text style={[s.leaderShare, !dark && { color: colors.muted }]}>{(tiedParties[0].votes / totalVotes * 100).toFixed(1)}% of reported votes</Text></View><Text style={[s.leaderVotes, !dark && { color: colors.text }]}>{num(tiedParties[0].votes)}</Text></Pressable>}
            </View>}
            <View style={s.partyList}>{otherParties.map(renderPartyRow)}</View>
          </>}
        {zeroParties.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showZeroVoteParties }} onPress={() => setShowZeroVoteParties(value => !value)} style={s.seeAll}><Text style={s.linkText}>{showZeroVoteParties ? "Hide Zero-vote Parties" : "See All Parties (" + zeroParties.length + ")"}</Text><Feather name={showZeroVoteParties ? "chevron-up" : "chevron-down"} size={16} color={C.primary} /></Pressable>}
        {showZeroVoteParties && <View style={s.partyList}>{zeroParties.map(renderPartyRow)}</View>}
        <Pressable accessibilityRole="button" onPress={onResults} style={s.textLink}><Text style={s.linkText}>Open Full Candidate Standings <Feather name="arrow-right" size={14} color={C.primary} /></Text></Pressable>
        {!!error && !!data && selectedScope === "state" && <Text style={[s.offlineNote, { color: colors.muted }]}>Offline — showing the last available figures.</Text>}
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="INEC Status" onPress={() => setInecOpen(true)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: colors.surface, borderColor: colors.border }, pressed && { opacity: 0.8 }]}>
          <InecSummary api={api} color={colors.text} muted={colors.muted} />
          <Feather name="chevron-right" size={22} color={colors.muted} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 16, marginTop: 10 }}>
        <Pressable accessibilityRole="button" onPress={() => setGuideOpen(true)} style={({ pressed }) => [s.guide, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && { opacity: 0.7 }]}>
          <Feather name="book-open" size={20} color={dark ? "#25B7A2" : C.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[s.guideTitle, { color: colors.text }]}>Read Voter's Guide</Text>
            <Text style={[s.coverageLabel, { color: colors.muted }]}>Before, during and after voting</Text>
          </View>
          <Feather name="chevron-right" size={20} color={colors.muted} />
        </Pressable>
      </View>
      <VoterGuide api={api} dark={dark} visible={guideOpen} onClose={() => setGuideOpen(false)} />
      <InecStatus api={api} dark={dark} visible={inecOpen} onClose={() => setInecOpen(false)} onAlerts={() => { setInecOpen(false); onAlerts(); }} />
      {/* Shown to everyone: statewide for the admin and for people without a polling unit. */}
      <View style={s.section}>
        <View style={[s.reportsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={s.sectionHead}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>{statewide ? "Latest Across The State" : "Latest In " + selectedUnit.lga}</Text>
          <Pressable accessibilityRole="button" onPress={onResults} style={s.allResults}><Text style={s.linkText}>All Results <Feather name="arrow-right" size={14} color={C.primary} /></Text></Pressable>
        </View>
        {(statewide ? !data && loading : scopeUnits === null || (scopeLoading && !latestReports.length)) ? <View style={s.stateRow}><ActivityIndicator color={C.primary} /><Text style={[s.stateText, { color: colors.muted }]}>Loading latest reports…</Text></View>
          : (statewide ? !data && !!error : !!scopeError && !latestReports.length) ? <Text style={[s.emptyText, { color: colors.muted }]}>Reports are unavailable while offline.</Text>
          : latestReports.length ? latestReports.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => onOpenLga(item.lga)} style={[s.reportRow, { borderColor: colors.border }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text numberOfLines={1} style={[s.reportUnit, { color: colors.text }]}>{pretty(item.polling_unit_name) || item.polling_unit_code || "Polling unit"}</Text>
              <Text numberOfLines={1} style={[s.reportLga, { color: colors.muted }]}>{item.lga} · {pretty(item.ward)}</Text>
              <Text style={[s.reportTime, { color: colors.muted }]}>{submittedAgo(item.submitted_at)}</Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4, maxWidth: "43%" }}>
              <Text numberOfLines={1} style={[s.reportParty, { color: colors.text }]}>{item.leading_party ? partyLabel(item.leading_party.party) : "Tied / pending"}</Text>
              <Text style={[s.reportVotes, { color: colors.muted }]}>{item.leading_party ? num(item.leading_party.votes) + " votes" : "No clear leading party"}</Text>
              {item.is_flagged ? <Text style={s.flagged}>Under Review</Text> : null}
            </View>
          </Pressable>)
          : <Text style={[s.emptyText, { color: colors.muted }]}>{statewide ? "No results have been uploaded in the state yet." : "No reports have been submitted in your LGA yet."}</Text>}
        </View>
      </View>
      <HomeTools api={api} dark={dark} colors={colors} electionId={data?.election?.id} unit={selectedUnit} candidates={candidateRoster} onLocate={onLocate}
        shareText={["PollEye (unofficial) - " + scopeTitle, ...positiveParties.slice(0, 5).map(row => partyLabel(row.party) + ": " + num(row.votes)), positiveParties.length ? "Only INEC declares official results." : "No results reported yet. Only INEC declares official results."].join("\n")} />
      <View style={{ height: 12 }} />
      <CandidateDetail api={api} dark={dark} electionId={data?.election?.id} electionName={data?.election?.name} party={pickedCandidate} candidateRoster={candidateRoster} onClose={() => setPickedCandidate(null)} />
    </ScrollView>

  </View>;
}

const s = StyleSheet.create({
  hero: { backgroundColor: C.header, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 16, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  heroEyebrow: { color: "#5CC8BB", fontSize: 11, fontFamily: "RobotoBold", letterSpacing: 2 },
  heroDate: { color: "#8FA3BA", fontSize: 13, lineHeight: 18, fontFamily: "Roboto" },
  heroTitle: { color: "#FFFFFF", fontSize: 20, lineHeight: 26, fontFamily: "RobotoBold" },
  countRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  dayBox: { minWidth: 92, alignItems: "center", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.07)" },
  heroDays: { color: "#FFFFFF", fontSize: 40, lineHeight: 46, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  heroDaysLabel: { color: "#5CC8BB", fontSize: 11, letterSpacing: 2, fontFamily: "RobotoBold" },
  unitIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: C.primary },
  unitLabel: { color: "#8FA3BA", fontSize: 10, fontFamily: "RobotoBold", letterSpacing: 1.4 },
  unitName: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontFamily: "RobotoBold" },
  coverage: { marginTop: -28, marginHorizontal: 16, padding: 16, borderRadius: 20, borderWidth: 1, elevation: 4, shadowColor: "#0F172A", shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  coverageHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  coverageBig: { fontSize: 26, lineHeight: 32, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  coverageTrack: { height: 8, borderRadius: 4, overflow: "hidden", marginTop: 8 },
  coverageFill: { height: 8, borderRadius: 4 },
  coveragePercent: { fontSize: 11, fontFamily: "Roboto", marginTop: 6 },
  coverageStats: { flexDirection: "row", gap: 14, marginTop: 10 },
  coverageDivider: { width: 1 },
  coverageLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  coverageBeside: { flex: 1, marginTop: 0 },
  coverageValue: { fontSize: 14, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  coverageLabel: { fontSize: 12, fontFamily: "Roboto", marginTop: 2 },
  guide: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 },
  guideTitle: { fontSize: 14, fontFamily: "RobotoBold" },
  unitChip: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.06)" },
  heroUnit: { color: "#C9D5E3", fontSize: 12, lineHeight: 17, fontFamily: "Roboto" },
  demoPill: { alignSelf: "flex-start", backgroundColor: "#F3DDAA", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, marginTop: 3 },
  demoText: { color: "#614916", fontSize: 11, fontFamily: "RobotoBold", letterSpacing: .6 },
  mapPanel: { marginTop: 16, marginHorizontal: 16, borderRadius: 20, borderWidth: 1, padding: 14, elevation: 4, shadowColor: C.header, shadowOpacity: .1, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } },
  section: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 5 },
  mapHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  lgaBadge: { alignItems: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  lgaCount: { fontSize: 14, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  lgaLabel: { fontSize: 10, fontFamily: "Roboto" },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionTitle: { fontSize: 17, lineHeight: 23, fontFamily: "RobotoBold", fontWeight: "700", color: C.header },
  sectionMeta: { fontSize: 11, fontFamily: "Roboto" },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 14, rowGap: 4, paddingTop: 10, marginTop: 10, borderTopWidth: 1 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 22 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 11, fontFamily: "RobotoBold" },
  segmentWrap: { flexDirection: "row", padding: 3, borderRadius: 12, borderWidth: 1, marginTop: 12, gap: 2 },
  segment: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, borderRadius: 9 },
  segmentActive: { backgroundColor: C.primary },
  segmentText: { fontSize: 11, fontFamily: "RobotoBold", textAlign: "center" },
  reportsCard: { elevation: 1, shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14 },
  tallyCard: { elevation: 1, shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingBottom: 14, marginTop: 14 },
  tallyHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 14 },
  tallyTitle: { fontSize: 18, fontFamily: "RobotoBold", flex: 1 },
  unofficial: { color: "#B4303E", fontSize: 11, fontFamily: "RobotoBold", letterSpacing: .8 },
  demoInline: { color: "#9B6B13", fontSize: 11, fontFamily: "RobotoBold", marginTop: 4 },
  leaderBlock: { borderRadius: 16, padding: 14, marginTop: 12 },
  leaderEyebrow: { fontSize: 10, fontFamily: "RobotoBold", letterSpacing: .8 },
  leaderContent: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  leaderParty: { color: "#FFFFFF", fontSize: 20, fontFamily: "RobotoBold" },
  leaderCandidate: { color: "#FFFFFF", fontSize: 12, fontFamily: "RobotoBold", marginTop: 2 },
  leaderShare: { color: "#F0F5F8", fontSize: 11, fontFamily: "Roboto", marginTop: 4 },
  leaderVotes: { color: "#FFFFFF", fontSize: 17, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  tieList: { marginTop: 7, gap: 10 },
  tieItem: { flexDirection: "row", alignItems: "center", gap: 9 },
  partyList: { marginTop: 8 },
  partyRow: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 68, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  partyInfo: { flex: 1, minWidth: 0, gap: 2 },
  partyName: { fontSize: 12, fontFamily: "RobotoBold" },
  candidateName: { fontSize: 11, fontFamily: "Roboto", lineHeight: 14 },
  partyNumbers: { width: 62, alignItems: "flex-end", gap: 2 },
  partyVotes: { fontSize: 12, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  partyShare: { fontSize: 11, fontFamily: "RobotoBold" },
  barTrack: { height: 5, borderRadius: 5, overflow: "hidden", marginTop: 3 },
  barFill: { height: 5, borderRadius: 5 },
  seeAll: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  textLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  linkText: { color: C.primary, fontSize: 12, fontFamily: "RobotoBold" },
  emptyText: { fontSize: 13, lineHeight: 20, marginTop: 14 },
  emptyState: { paddingVertical: 8 },
  locateButton: { minHeight: 44, borderRadius: 10, backgroundColor: C.primary, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", marginTop: 10 },
  locateButtonText: { color: "#FFFFFF", fontSize: 12, fontFamily: "RobotoBold" },
  stateRow: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 10 },
  stateText: { flex: 1, fontSize: 12, lineHeight: 18 },
  offlineNote: { fontSize: 11, marginTop: 5 },
  rule: { height: 1, marginHorizontal: 16, marginTop: 8 },
  allResults: { minHeight: 44, justifyContent: "center" },
  reportRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 10 },
  reportUnit: { fontSize: 12, fontFamily: "RobotoBold" },
  reportLga: { fontSize: 11, fontFamily: "Roboto" },
  reportTime: { fontSize: 11, fontFamily: "Roboto" },
  reportParty: { fontSize: 11, fontFamily: "RobotoBold" },
  reportVotes: { fontSize: 11, fontFamily: "Roboto" },
  flagged: { fontSize: 11, color: "#B4303E", fontFamily: "RobotoBold" },
  actionDock: { minHeight: 78, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, borderTopWidth: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  submitButton: { flex: 1, minHeight: 54, borderRadius: 13, backgroundColor: C.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 8 },
  submitDisabled: { backgroundColor: "#849B9A", flexDirection: "column", gap: 0, paddingVertical: 4 },
  submitText: { color: "#FFFFFF", fontSize: 13, fontFamily: "RobotoBold" },
  opensText: { color: "#FFFFFF", fontSize: 10, fontFamily: "RobotoBold", marginTop: 1 },
  reportButton: { width: 104, minHeight: 54, borderRadius: 13, backgroundColor: "#B4303E", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
});
