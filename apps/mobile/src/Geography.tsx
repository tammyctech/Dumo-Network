import { pretty } from "./names";
import { C, SHADOW } from "./brand";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Modal, Pressable, Share, View } from "react-native";
import { formatVoters, lgaVoters, unitVoters, wardVoters } from "../../../frontend/src/constants/registeredVoters";
import { Button, Card, Input, Notice, PartyLogo, Screen, T, num, theme, type Theme } from "./ui";

export type Place = { lga: string; wardId?: number; unitId?: number };
type Party = { party: string; votes: number };
type Unit = { id: number; code: string; name: string; result_status: "submitted" | "awaiting"; submitted_at: string | null; accredited_voters: number | null; rejected_votes: number | null; party_totals: Party[] };
type Ward = { id: number; name: string; ward_number: number; total_polling_units: number; submitted_polling_units: number; units: Unit[] };
type Geography = { lga: string; total_wards: number; total_polling_units: number; submitted_polling_units: number; wards: Ward[] };
type Report = { id: number; submitted_at: string; verification_status: string; source_url: string };
type Props = { api: string; dark: boolean; electionId?: number; electionName?: string; place: Place; onChange: (place: Place | null) => void; onBack: () => void };

const when = (value: string) => new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const aggregate = (units: Unit[]): Party[] => { const totals = new Map<string, number>(); for (const unit of units) if (unit.result_status === "submitted") for (const row of unit.party_totals || []) totals.set(row.party, (totals.get(row.party) || 0) + row.votes); return [...totals].map(([party, votes]) => ({ party, votes })).sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party)); };

// LGA, ward and polling-unit screens, laid out like the website's pages.
export default function GeographyScreens({ api, dark, electionId, electionName, place, onChange, onBack }: Props) {
  const base = theme(dark);
  const t: Theme = { ...base, page: dark ? "#0b1220" : C.background, green: dark ? "#25b7a2" : C.primary };
  const [data, setData] = useState<Geography | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { onBack(); return true; });
    return () => back.remove();
  }, [place]);
  useEffect(() => { setSearch(""); }, [place.lga, place.wardId]);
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


  if (!current) return <Screen t={t}>{error ? <><Notice t={t} tone="error">{error}</Notice><Button t={t} title="Try Again" onPress={() => setAttempt(n => n + 1)} /></> : <ActivityIndicator color={t.green} />}</Screen>;

  if (place.unitId) return <Screen t={t}>
    {!unit || !ward ? <Notice t={t} tone="warn">This polling unit could not be found in the current ward register.</Notice> : <>
      <Summary t={t} eyebrow="Polling Unit" title={pretty(unit.name)} sub={unit.code} reported={unit.result_status === "submitted" ? 1 : 0} total={1} votes={unit.party_totals.reduce((sum, p) => sum + p.votes, 0)} />
      {unit.result_status === "submitted" ? <>
        <ResultCard t={t} parties={unit.party_totals} registered={unitVoters(place.lga, ward.name, unit.code)} accredited={unit.accredited_voters ?? undefined} rejected={unit.rejected_votes ?? undefined} />
        <Evidence t={t} api={api} electionId={electionId} unitId={unit.id} />
        <Button t={t} outline title="Share This Result" onPress={() => void Share.share({ message: `PollEye (unofficial): ${pretty(unit.name)}, ${unit.code}\n${unit.party_totals.filter(p => p.votes > 0).map(p => `${p.party} ${num(p.votes)}`).join(", ")}` })} />
      </> : <Card t={t}><T t={t} muted>No result yet. Registered voters: {formatVoters(unitVoters(place.lga, ward.name, unit.code))}</T></Card>}
    </>}
  </Screen>;

  if (place.wardId) {
    if (!ward) return <Screen t={t}><Notice t={t} tone="warn">This ward could not be found.</Notice></Screen>;
    const units = ward.units.filter(u => `${u.name} ${u.code}`.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => (b.submitted_at ? new Date(b.submitted_at).getTime() : 0) - (a.submitted_at ? new Date(a.submitted_at).getTime() : 0) || a.code.localeCompare(b.code));
    return <Screen t={t}>
      <Summary t={t} eyebrow="Ward" title={pretty(ward.name)} sub={place.lga} reported={ward.submitted_polling_units} total={ward.total_polling_units} registered={wardVoters(place.lga, ward.name)} />
      <ResultCard t={t} parties={aggregate(ward.units)} />
      <Input t={t} value={search} onChangeText={setSearch} placeholder="Find a Polling Unit" />
      {units.map(u => <Row key={u.id} t={t} title={pretty(u.name)} sub={u.code} badge={u.result_status === "submitted" ? "In" : "Awaiting"} good={u.result_status === "submitted"} onPress={() => onChange({ ...place, unitId: u.id })} />)}
      {!units.length && <T t={t} muted>No polling units match this search.</T>}
    </Screen>;
  }

  const latestWardSubmission = (w: Ward) => Math.max(0, ...w.units.map(u => u.submitted_at ? new Date(u.submitted_at).getTime() : 0));
  const wards = current.wards.filter(w => `${w.name} ${w.ward_number}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => latestWardSubmission(b) - latestWardSubmission(a) || a.ward_number - b.ward_number);
  return <Screen t={t}>
    <Summary t={t} eyebrow="Local Government Area" title={place.lga} reported={current.submitted_polling_units} total={current.total_polling_units} registered={lgaVoters(place.lga)} />
    <ResultCard t={t} parties={aggregate(current.wards.flatMap(w => w.units))} />
    <Input t={t} value={search} onChangeText={setSearch} placeholder="Find a Ward" />
    {wards.map(w => <Row key={w.id} t={t} title={w.name}  badge={`${w.submitted_polling_units}/${w.total_polling_units}`} good={w.submitted_polling_units > 0} progress={w.total_polling_units ? w.submitted_polling_units / w.total_polling_units : 0} onPress={() => onChange({ lga: place.lga, wardId: w.id })} />)}
    {!wards.length && <T t={t} muted>No wards match this search.</T>}
  </Screen>;
}

// Title block with the key figures, on a plain bordered card.
function Summary({ t, eyebrow, title, sub, reported, total, registered, votes }: { t: Theme; eyebrow: string; title: string; sub?: string; reported: number; total: number; registered?: number; votes?: number }) {
  return <View style={{ gap: 12 }}>
    <View>
      <T t={t} size={11} bold color={t.green}>{eyebrow.toUpperCase()}</T>
      <T t={t} size={22} bold style={{ marginTop: 3 }}>{title}</T>
      {sub ? <T t={t} size={12} muted style={{ marginTop: 3 }}>{sub}</T> : null}
    </View>
    <View style={{ ...SHADOW, borderWidth: 1, borderColor: t.border, borderRadius: 16, backgroundColor: t.card, padding: 14, gap: 10 }}>
      {votes !== undefined ? <>
        <T t={t} size={18} bold color={reported ? t.green : undefined}>{reported ? "Result Submitted" : "Result Not Submitted"}</T>
        {reported ? <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <T t={t} size={13} muted>Total Votes</T>
          <T t={t} size={24} bold>{num(votes)}</T>
        </View> : null}
      </> : <>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 6 }}>
          <T t={t} size={24} bold>{num(reported)}</T>
          <T t={t} size={13} muted>of</T>
          <T t={t} size={16} bold>{num(total)}</T>
          <T t={t} size={13} muted>{total === 1 ? "polling unit reported" : "polling units reported"}</T>
        </View>
        <View style={{ height: 6, borderRadius: 6, backgroundColor: t.soft, overflow: "hidden" }}><View style={{ height: 6, width: `${total ? Math.min(100, reported / total * 100) : 0}%`, backgroundColor: "#5CC8BB" }} /></View>
      </>}
      {registered === undefined ? null : <T t={t} size={12} muted>Registered voters: {formatVoters(registered)}</T>}
    </View>
  </View>;
}

function Row({ t, title, sub, badge, good, progress, onPress }: { t: Theme; title: string; sub?: string; badge: string; good: boolean; progress?: number; onPress: () => void }) {
  return <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, opacity: pressed ? 0.7 : 1 })}>
    <View style={{ flex: 1 }}>
      <T t={t} bold>{title}</T>
      {sub ? <T t={t} size={12} muted>{sub}</T> : null}
      {progress === undefined ? null : <View style={{ height: 4, borderRadius: 4, backgroundColor: t.soft, marginTop: 8, overflow: "hidden" }}><View style={{ height: 4, width: `${Math.min(100, progress * 100)}%`, backgroundColor: "#5CC8BB" }} /></View>}
    </View>
    <View style={{ borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: good ? t.greenSoft : t.soft }}><T t={t} size={11} bold color={good ? t.green : t.muted}>{badge}</T></View>
    <T t={t} muted size={20}>›</T>
  </Pressable>;
}

function ResultCard({ t, parties, registered, accredited, rejected }: { t: Theme; parties: Party[]; registered?: number; accredited?: number; rejected?: number }) {
  const ranked = [...parties].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  const total = ranked.reduce((sum, p) => sum + p.votes, 0);
  const top = ranked[0]?.votes ?? 0;
  const tied = top > 0 && ranked.filter(p => p.votes === top).length > 1;
  const stats: [string, string][] = [["Registered", formatVoters(registered)], ["Accredited", accredited === undefined ? "—" : num(accredited)], ["Turnout", registered && accredited !== undefined ? `${(accredited / registered * 100).toFixed(1)}%` : "—"]];
  return <Card t={t}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <T t={t} size={16} bold>Results</T>
      <T t={t} size={11} bold color={t.redText}>UNOFFICIAL</T>
    </View>
    {accredited !== undefined && <View style={{ flexDirection: "row", gap: 8, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: t.soft }}>{stats.map(([label, value]) => <View key={label} style={{ flex: 1 }}><T t={t} size={15} bold>{value}</T><T t={t} size={11} muted>{label}</T></View>)}</View>}
    {tied && <T t={t} size={12} bold muted style={{ marginTop: 12 }}>Tied</T>}
    {ranked.filter(p => p.votes > 0).slice(0, 6).map(p => <View key={p.party} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: t.border }}>
      <PartyLogo party={p.party} size={36} />
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T t={t} bold>{p.party}</T>
          {!tied && p.votes === top && <View style={{ borderRadius: 8, paddingHorizontal: 7, backgroundColor: t.greenSoft }}><T t={t} size={11} bold color={t.green}>Leading</T></View>}
        </View>
        <View style={{ height: 6, borderRadius: 6, backgroundColor: t.soft, overflow: "hidden" }}><View style={{ height: 6, borderRadius: 6, width: `${total ? p.votes / total * 100 : 0}%`, backgroundColor: C.primary }} /></View>
      </View>
      <View style={{ alignItems: "flex-end", minWidth: 54 }}><T t={t} bold>{num(p.votes)}</T><T t={t} size={11} muted>{total ? (p.votes / total * 100).toFixed(1) : "0.0"}%</T></View>
    </View>)}
    {!top && <T t={t} muted style={{ marginTop: 14 }}>No votes yet.</T>}
    {rejected !== undefined && <T t={t} size={12} muted style={{ marginTop: 12 }}>Rejected votes: {num(rejected)}</T>}
    <T t={t} size={12} muted style={{ marginTop: 12 }}>Only INEC declares official results.</T>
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
    <T t={t} bold>Result Sheet</T>
    {reports.map(report => <Button key={report.id} t={t} outline title={`View photo · ${when(report.submitted_at)}`} onPress={() => setViewing(api + report.source_url)} />)}
    {!reports.length && <T t={t} muted style={{ marginTop: 6 }}>No photo yet.</T>}
    <Modal visible={!!viewing} transparent onRequestClose={() => setViewing("")}>
      <View style={{ flex: 1, backgroundColor: "#06101f", padding: 16, justifyContent: "center" }}>
        {viewing ? <Image source={{ uri: viewing }} resizeMode="contain" style={{ flex: 1 }} /> : null}
        <Button t={t} title="Close" onPress={() => setViewing("")} />
      </View>
    </Modal>
  </Card>;
}
