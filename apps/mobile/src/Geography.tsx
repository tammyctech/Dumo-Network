import React, { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Modal, Pressable, Share, View } from "react-native";
import { formatVoters, lgaVoters, unitVoters, wardVoters } from "../../../frontend/src/constants/registeredVoters";
import { partyColor } from "../../../frontend/src/constants/partyColors";
import { Button, Card, Hero, Input, Notice, Screen, Select, T, num, theme, type Theme } from "./ui";

export type Place = { lga: string; wardId?: number; unitId?: number };
type Party = { party: string; votes: number };
type Unit = { id: number; code: string; name: string; result_status: "submitted" | "awaiting"; submitted_at: string | null; accredited_voters: number | null; rejected_votes: number | null; party_totals: Party[] };
type Ward = { id: number; name: string; ward_number: number; total_polling_units: number; submitted_polling_units: number; units: Unit[] };
type Geography = { lga: string; total_wards: number; total_polling_units: number; submitted_polling_units: number; wards: Ward[] };
type Report = { id: number; submitted_at: string; verification_status: string; source_url: string };
type Props = { api: string; dark: boolean; electionId?: number; electionName?: string; place: Place; onChange: (place: Place | null) => void };

const when = (value: string) => new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const aggregate = (units: Unit[]): Party[] => { const totals = new Map<string, number>(); for (const unit of units) if (unit.result_status === "submitted") for (const row of unit.party_totals || []) totals.set(row.party, (totals.get(row.party) || 0) + row.votes); return [...totals].map(([party, votes]) => ({ party, votes })).sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party)); };

// LGA, ward and polling-unit screens, laid out like the website's pages.
export default function GeographyScreens({ api, dark, electionId, electionName, place, onChange }: Props) {
  const t = theme(dark);
  const [data, setData] = useState<Geography | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("voters");
  const up = () => onChange(place.unitId ? { lga: place.lga, wardId: place.wardId } : place.wardId ? { lga: place.lga } : null);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { up(); return true; });
    return () => back.remove();
  }, [place]);
  useEffect(() => { setSearch(""); setSort("voters"); }, [place.lga, place.wardId]);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const query = `lga=${encodeURIComponent(place.lga)}${electionId ? `&election_id=${electionId}` : ""}`;
        const response = await fetch(`${api}/api/public/lga-geography?${query}`);
        if (!response.ok) throw new Error();
        const next: Geography = await response.json();
        if (active) { setData(next); setError(""); }
      } catch { if (active) setError("Results could not be loaded. Check your internet connection."); }
    };
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => { active = false; clearInterval(timer); };
  }, [api, place.lga, electionId, attempt]);

  const current = data?.lga === place.lga ? data : null;
  const ward = current?.wards.find(w => w.id === place.wardId);
  const unit = ward?.units.find(u => u.id === place.unitId);
  const back = <Pressable onPress={up} style={{ minHeight: 44, justifyContent: "center" }}><T t={t} bold color={t.green}>{place.unitId ? `‹ Back to ${ward?.name ?? "ward"}` : place.wardId ? `‹ All wards in ${place.lga}` : "‹ Back to Rivers State"}</T></Pressable>;

  if (!current) return <Screen t={t}>{back}{error ? <><Notice t={t} tone="error">{error}</Notice><Button t={t} title="Try again" onPress={() => setAttempt(n => n + 1)} /></> : <ActivityIndicator color={t.green} />}</Screen>;

  if (place.unitId) return <Screen t={t}>{back}
    {!unit || !ward ? <Notice t={t} tone="warn">This polling unit could not be found in the current ward register.</Notice> : <>
      <Hero eyebrow={`${place.lga} · ${ward.name}`} title={unit.name} sub={`${unit.code} · ${unit.result_status === "submitted" ? "Result submitted" : "Awaiting result submission"}`} />
      {unit.result_status === "submitted" ? <>
        <ResultCard t={t} title={electionName || "Submitted result"} note={unit.submitted_at ? `submitted ${when(unit.submitted_at)}` : "latest submission"} parties={unit.party_totals} registered={unitVoters(place.lga, ward.name, unit.code)} accredited={unit.accredited_voters ?? undefined} rejected={unit.rejected_votes ?? undefined} />
        <Evidence t={t} api={api} electionId={electionId} unitId={unit.id} />
        <Button t={t} outline title="Share this result" onPress={() => void Share.share({ message: `PollEye (unofficial): ${unit.name}, ${unit.code}\n${unit.party_totals.filter(p => p.votes > 0).map(p => `${p.party} ${num(p.votes)}`).join(", ")}` })} />
      </> : <Card t={t}><T t={t} muted>No result has been submitted for this polling unit yet. Registered voters: {formatVoters(unitVoters(place.lga, ward.name, unit.code))}</T></Card>}
    </>}
  </Screen>;

  if (place.wardId) {
    if (!ward) return <Screen t={t}>{back}<Notice t={t} tone="warn">This ward could not be found.</Notice></Screen>;
    const registered = (u: Unit) => unitVoters(place.lga, ward.name, u.code) ?? -1;
    const units = ward.units.filter(u => `${u.name} ${u.code}`.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => sort === "voters" ? registered(b) - registered(a) || a.code.localeCompare(b.code) : sort === "status" ? a.result_status.localeCompare(b.result_status) : a.name.localeCompare(b.name));
    return <Screen t={t}>{back}
      <Hero eyebrow={`${place.lga} · Rivers State`} title={ward.name} sub="Polling-unit register and live reporting status" stats={[["Registered voters", formatVoters(wardVoters(place.lga, ward.name))], ["Polling units", num(ward.total_polling_units)], ["Results submitted", num(ward.submitted_polling_units)], ["Awaiting", num(ward.total_polling_units - ward.submitted_polling_units)]]} />
      <ResultCard t={t} title={`${ward.name} · Collated ward results`} note={`combined from ${ward.submitted_polling_units} submitted polling units`} parties={aggregate(ward.units)} registered={wardVoters(place.lga, ward.name)} />
      <Input t={t} value={search} onChangeText={setSearch} placeholder="Find a polling unit" />
      <Select t={t} label="Sort by" value={sort} onChange={setSort} options={[{ id: "voters", label: "Most registered voters" }, { id: "unit", label: "Polling unit A–Z" }, { id: "status", label: "Submission status" }]} />
      {units.map(u => <Row key={u.id} t={t} title={u.name} sub={`${u.code} · ${formatVoters(unitVoters(place.lga, ward.name, u.code))} registered`} badge={u.result_status === "submitted" ? "Submitted" : "Awaiting"} good={u.result_status === "submitted"} onPress={() => onChange({ ...place, unitId: u.id })} />)}
      {!units.length && <T t={t} muted>No polling units match this search.</T>}
    </Screen>;
  }

  const registered = (w: Ward) => wardVoters(place.lga, w.name) ?? -1;
  const wards = current.wards.filter(w => `${w.name} ${w.ward_number}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sort === "voters" ? registered(b) - registered(a) || a.ward_number - b.ward_number : sort === "units" ? b.total_polling_units - a.total_polling_units : sort === "submitted" ? b.submitted_polling_units - a.submitted_polling_units : a.ward_number - b.ward_number);
  return <Screen t={t}>{back}
    <Hero eyebrow="Rivers State · Local government area" title={place.lga} sub="Wards and polling units" stats={[["Registered voters", formatVoters(lgaVoters(place.lga))], ["Wards", num(current.total_wards)], ["Polling units", num(current.total_polling_units)], ["Submitted", num(current.submitted_polling_units)], ["Awaiting", num(current.total_polling_units - current.submitted_polling_units)]]} />
    <ResultCard t={t} title={`${place.lga} · Collated LGA results`} note={`combined from ${current.submitted_polling_units} submitted polling units`} parties={aggregate(current.wards.flatMap(w => w.units))} registered={lgaVoters(place.lga)} />
    <Input t={t} value={search} onChangeText={setSearch} placeholder="Find a ward" />
    <Select t={t} label="Sort by" value={sort} onChange={setSort} options={[{ id: "voters", label: "Most registered voters" }, { id: "ward", label: "Ward number" }, { id: "units", label: "Most polling units" }, { id: "submitted", label: "Most submitted results" }]} />
    {wards.map(w => <Row key={w.id} t={t} title={w.name} sub={`Ward ${String(w.ward_number).padStart(2, "0")} · ${formatVoters(wardVoters(place.lga, w.name))} registered`} badge={`${w.submitted_polling_units}/${w.total_polling_units}`} good={w.submitted_polling_units > 0} onPress={() => onChange({ lga: place.lga, wardId: w.id })} />)}
    {!wards.length && <T t={t} muted>No wards match this search.</T>}
  </Screen>;
}

function Row({ t, title, sub, badge, good, onPress }: { t: Theme; title: string; sub: string; badge: string; good: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }}>
    <View style={{ flex: 1 }}><T t={t} bold>{title}</T><T t={t} size={12} muted>{sub}</T></View>
    <View style={{ borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: good ? t.greenSoft : t.soft }}><T t={t} size={12} bold color={good ? t.green : t.muted}>{badge}</T></View>
    <T t={t} muted size={20}>›</T>
  </Pressable>;
}

function ResultCard({ t, title, note, parties, registered, accredited, rejected }: { t: Theme; title: string; note: string; parties: Party[]; registered?: number; accredited?: number; rejected?: number }) {
  const ranked = [...parties].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  const total = ranked.reduce((sum, p) => sum + p.votes, 0);
  const top = ranked[0]?.votes ?? 0;
  const leaders = ranked.filter(p => p.votes === top);
  const stats: [string, string][] = [["Registered", formatVoters(registered)], ["Accredited", accredited === undefined ? "—" : num(accredited)], ["Accreditation", registered && accredited !== undefined ? `${(accredited / registered * 100).toFixed(1)}%` : "—"]];
  return <Card t={t}>
    <T t={t} size={20} bold>{title}</T>
    <Notice t={t} tone="warn">Unofficial · {note}</Notice>
    <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>{stats.map(([label, value]) => <View key={label} style={{ flex: 1 }}><T t={t} size={19} bold>{value}</T><T t={t} size={11} muted>{label}</T></View>)}</View>
    {top > 0 && <View style={{ marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: t.greenSoft }}><T t={t} size={12} bold muted>{leaders.length > 1 ? "Tied" : "Leading"}</T><T t={t} size={26} bold>{leaders.map(p => p.party).join(" · ")}</T><T t={t} bold color={t.green}>{total ? (top / total * 100).toFixed(1) : "0.0"}% of votes</T></View>}
    {ranked.filter(p => p.votes > 0).slice(0, 6).map(p => {
      const barWidth = `${top ? p.votes / top * 100 : 0}%` as `${number}%`;
      const color = partyColor(p.party);
      return <View key={p.party} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
        <T t={t} bold style={{ width: 52, fontFamily: "RobotoBold" }}>{p.party}</T>
        <View style={{ flex: 1, height: 22, justifyContent: "flex-end", overflow: "visible" }}>
          <View style={{ width: barWidth, height: 14, position: "relative", overflow: "visible" }}>
            <View style={{ position: "absolute", left: 0, right: 0, top: -4, height: 4, backgroundColor: color, opacity: 0.82, transform: [{ skewX: "-35deg" }] }} />
            <View style={{ position: "absolute", right: -6, top: -4, width: 6, height: 18, backgroundColor: color, opacity: 0.58 }} />
            <View style={{ width: "100%", height: 14, minWidth: 4, backgroundColor: color, borderTopWidth: 2, borderTopColor: "rgba(255,255,255,0.48)", borderBottomWidth: 2, borderBottomColor: "rgba(0,0,0,0.24)", borderRadius: 2, shadowColor: "#000000", shadowOpacity: 0.24, shadowRadius: 4, shadowOffset: { width: 1, height: 2 }, elevation: 4 }} />
          </View>
        </View>
        <T t={t} bold style={{ fontFamily: "RobotoBold" }}>{num(p.votes)}</T>
      </View>;
    })}
    {!top && <T t={t} muted style={{ marginTop: 14 }}>No party votes were recorded.</T>}
    {rejected !== undefined && <T t={t} size={12} muted style={{ marginTop: 12 }}>Rejected votes: {num(rejected)}</T>}
    <T t={t} size={13} bold style={{ marginTop: 12 }}>PollEye does not declare election winners; only INEC does.</T>
  </Card>;
}

function Evidence({ t, api, electionId, unitId }: { t: Theme; api: string; electionId?: number; unitId: number }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [viewing, setViewing] = useState("");
  useEffect(() => {
    if (!electionId) return;
    let active = true;
    fetch(`${api}/api/public-result-reports?election_id=${electionId}&polling_unit_id=${unitId}`)
      .then(r => (r.ok ? r.json() : Promise.reject())).then(d => { if (active) setReports(d.reports || []); }).catch(() => { if (active) setReports([]); });
    return () => { active = false; };
  }, [api, electionId, unitId]);
  return <Card t={t}>
    <T t={t} bold>Original result-sheet evidence</T>
    {reports.map(report => <Button key={report.id} t={t} outline title={`Open sheet · ${when(report.submitted_at)}`} onPress={() => setViewing(api + report.source_url)} />)}
    {!reports.length && <T t={t} muted style={{ marginTop: 6 }}>No public result-sheet image has been submitted for this polling unit yet.</T>}
    <Modal visible={!!viewing} transparent onRequestClose={() => setViewing("")}>
      <View style={{ flex: 1, backgroundColor: "#06101f", padding: 16, justifyContent: "center" }}>
        {viewing ? <Image source={{ uri: viewing }} resizeMode="contain" style={{ flex: 1 }} /> : null}
        <Button t={t} title="Close" onPress={() => setViewing("")} />
      </View>
    </Modal>
  </Card>;
}
