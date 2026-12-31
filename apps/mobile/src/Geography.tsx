import React, { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Modal, Pressable, Share, View } from "react-native";
import { formatVoters, lgaVoters, unitVoters, wardVoters } from "../../../frontend/src/constants/registeredVoters";
import { partyColor } from "../../../frontend/src/constants/partyColors";
import { Button, Card, Input, Notice, PartyLogo, Screen, T, num, theme, type Theme } from "./ui";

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
  const base = theme(dark);
  const t: Theme = { ...base, page: dark ? "#0b1220" : "#ffffff", green: dark ? "#25b7a2" : "#127267" };
  const [data, setData] = useState<Geography | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const up = () => onChange(place.unitId ? { lga: place.lga, wardId: place.wardId } : place.wardId ? { lga: place.lga } : null);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { up(); return true; });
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
  const trail: { label: string; to: Place | null }[] = [{ label: "Rivers State", to: null }, { label: place.lga, to: { lga: place.lga } }];
  if (place.wardId) trail.push({ label: ward?.name ?? "Ward", to: { lga: place.lga, wardId: place.wardId } });
  if (place.unitId) trail.push({ label: unit?.code ?? "Unit", to: place });
  const back = <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>{trail.map((item, index) => {
    const last = index === trail.length - 1;
    return <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Pressable disabled={last} hitSlop={8} onPress={() => onChange(item.to)}><T t={t} size={12} bold={last} color={last ? t.text : t.green}>{item.label}</T></Pressable>
      {!last && <T t={t} size={12} muted>›</T>}
    </View>;
  })}</View>;

  if (!current) return <Screen t={t}>{back}{error ? <><Notice t={t} tone="error">{error}</Notice><Button t={t} title="Try again" onPress={() => setAttempt(n => n + 1)} /></> : <ActivityIndicator color={t.green} />}</Screen>;

  if (place.unitId) return <Screen t={t}>{back}
    {!unit || !ward ? <Notice t={t} tone="warn">This polling unit could not be found in the current ward register.</Notice> : <>
      <Summary t={t} eyebrow="Polling unit" title={unit.name} sub={`${unit.code} · ${unit.result_status === "submitted" ? "Result submitted" : "Awaiting result submission"}`} />
      {unit.result_status === "submitted" ? <>
        <ResultCard t={t} title={electionName || "Submitted result"} note={unit.submitted_at ? `submitted ${when(unit.submitted_at)}` : "latest submission"} parties={unit.party_totals} registered={unitVoters(place.lga, ward.name, unit.code)} accredited={unit.accredited_voters ?? undefined} rejected={unit.rejected_votes ?? undefined} />
        <Evidence t={t} api={api} electionId={electionId} unitId={unit.id} />
        <Button t={t} outline title="Share this result" onPress={() => void Share.share({ message: `PollEye (unofficial): ${unit.name}, ${unit.code}\n${unit.party_totals.filter(p => p.votes > 0).map(p => `${p.party} ${num(p.votes)}`).join(", ")}` })} />
      </> : <Card t={t}><T t={t} muted>No result has been submitted for this polling unit yet. Registered voters: {formatVoters(unitVoters(place.lga, ward.name, unit.code))}</T></Card>}
    </>}
  </Screen>;

  if (place.wardId) {
    if (!ward) return <Screen t={t}>{back}<Notice t={t} tone="warn">This ward could not be found.</Notice></Screen>;
    const units = ward.units.filter(u => `${u.name} ${u.code}`.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => (b.submitted_at ? new Date(b.submitted_at).getTime() : 0) - (a.submitted_at ? new Date(a.submitted_at).getTime() : 0) || a.code.localeCompare(b.code));
    return <Screen t={t}>{back}
      <Summary t={t} eyebrow="Ward" title={ward.name} sub="Polling-unit register and live reporting status" stats={[["Registered voters", formatVoters(wardVoters(place.lga, ward.name))], ["Polling units", num(ward.total_polling_units)], ["Results submitted", num(ward.submitted_polling_units)], ["Awaiting", num(ward.total_polling_units - ward.submitted_polling_units)]]} />
      <ResultCard t={t} title={`${ward.name} · Collated ward results`} note={`combined from ${ward.submitted_polling_units} submitted polling units`} parties={aggregate(ward.units)} registered={wardVoters(place.lga, ward.name)} />
      <Input t={t} value={search} onChangeText={setSearch} placeholder="Find a polling unit" />
      {units.map(u => <Row key={u.id} t={t} title={u.name} sub={`${u.code} · ${formatVoters(unitVoters(place.lga, ward.name, u.code))} registered`} badge={u.result_status === "submitted" ? "Submitted" : "Awaiting"} good={u.result_status === "submitted"} onPress={() => onChange({ ...place, unitId: u.id })} />)}
      {!units.length && <T t={t} muted>No polling units match this search.</T>}
    </Screen>;
  }

  const latestWardSubmission = (w: Ward) => Math.max(0, ...w.units.map(u => u.submitted_at ? new Date(u.submitted_at).getTime() : 0));
  const wards = current.wards.filter(w => `${w.name} ${w.ward_number}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => latestWardSubmission(b) - latestWardSubmission(a) || a.ward_number - b.ward_number);
  return <Screen t={t}>{back}
    <Summary t={t} eyebrow="Local government area" title={place.lga} sub="Wards and polling units" stats={[["Registered voters", formatVoters(lgaVoters(place.lga))], ["Wards", num(current.total_wards)], ["Polling units", num(current.total_polling_units)], ["Submitted", num(current.submitted_polling_units)], ["Awaiting", num(current.total_polling_units - current.submitted_polling_units)]]} />
    <ResultCard t={t} title={`${place.lga} · Collated LGA results`} note={`combined from ${current.submitted_polling_units} submitted polling units`} parties={aggregate(current.wards.flatMap(w => w.units))} registered={lgaVoters(place.lga)} />
    <Input t={t} value={search} onChangeText={setSearch} placeholder="Find a ward" />
    {wards.map(w => <Row key={w.id} t={t} title={w.name} sub={`Ward ${String(w.ward_number).padStart(2, "0")} · ${formatVoters(wardVoters(place.lga, w.name))} registered`} badge={`${w.submitted_polling_units}/${w.total_polling_units}`} good={w.submitted_polling_units > 0} progress={w.total_polling_units ? w.submitted_polling_units / w.total_polling_units : 0} onPress={() => onChange({ lga: place.lga, wardId: w.id })} />)}
    {!wards.length && <T t={t} muted>No wards match this search.</T>}
  </Screen>;
}

// Title block with the key figures, on a plain bordered card.
function Summary({ t, eyebrow, title, sub, stats }: { t: Theme; eyebrow: string; title: string; sub: string; stats?: [string, string][] }) {
  return <View style={{ gap: 12 }}>
    <View>
      <T t={t} size={11} bold color={t.green}>{eyebrow.toUpperCase()}</T>
      <T t={t} size={22} bold style={{ marginTop: 3 }}>{title}</T>
      <T t={t} size={12} muted style={{ marginTop: 3 }}>{sub}</T>
    </View>
    {stats ? <View style={{ flexDirection: "row", flexWrap: "wrap", borderWidth: 1, borderColor: t.border, borderRadius: 16, backgroundColor: t.card, paddingVertical: 4 }}>
      {stats.map(([label, value]) => <View key={label} style={{ width: "33.33%", paddingHorizontal: 12, paddingVertical: 10 }}><T t={t} size={17} bold>{value}</T><T t={t} size={11} muted>{label}</T></View>)}
    </View> : null}
  </View>;
}

function Row({ t, title, sub, badge, good, progress, onPress }: { t: Theme; title: string; sub: string; badge: string; good: boolean; progress?: number; onPress: () => void }) {
  return <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, opacity: pressed ? 0.7 : 1 })}>
    <View style={{ flex: 1 }}>
      <T t={t} bold>{title}</T>
      <T t={t} size={12} muted>{sub}</T>
      {progress === undefined ? null : <View style={{ height: 4, borderRadius: 4, backgroundColor: t.soft, marginTop: 8, overflow: "hidden" }}><View style={{ height: 4, width: `${Math.min(100, progress * 100)}%`, backgroundColor: t.green }} /></View>}
    </View>
    <View style={{ borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: good ? t.greenSoft : t.soft }}><T t={t} size={11} bold color={good ? t.green : t.muted}>{badge}</T></View>
    <T t={t} muted size={20}>›</T>
  </Pressable>;
}

function ResultCard({ t, title, note, parties, registered, accredited, rejected }: { t: Theme; title: string; note: string; parties: Party[]; registered?: number; accredited?: number; rejected?: number }) {
  const ranked = [...parties].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  const total = ranked.reduce((sum, p) => sum + p.votes, 0);
  const top = ranked[0]?.votes ?? 0;
  const tied = top > 0 && ranked.filter(p => p.votes === top).length > 1;
  const stats: [string, string][] = [["Registered", formatVoters(registered)], ["Accredited", accredited === undefined ? "—" : num(accredited)], ["Turnout", registered && accredited !== undefined ? `${(accredited / registered * 100).toFixed(1)}%` : "—"]];
  return <Card t={t}>
    <T t={t} size={16} bold>{title}</T>
    <T t={t} size={12} muted>Unofficial · {note}</T>
    <View style={{ flexDirection: "row", gap: 8, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: t.soft }}>{stats.map(([label, value]) => <View key={label} style={{ flex: 1 }}><T t={t} size={15} bold>{value}</T><T t={t} size={11} muted>{label}</T></View>)}</View>
    {tied && <T t={t} size={12} bold muted style={{ marginTop: 12 }}>The top parties are tied.</T>}
    {ranked.filter(p => p.votes > 0).slice(0, 6).map(p => <View key={p.party} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: t.border }}>
      <PartyLogo party={p.party} size={36} />
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T t={t} bold>{p.party}</T>
          {!tied && p.votes === top && <View style={{ borderRadius: 8, paddingHorizontal: 7, backgroundColor: t.greenSoft }}><T t={t} size={11} bold color={t.green}>Leading</T></View>}
        </View>
        <View style={{ height: 6, borderRadius: 6, backgroundColor: t.soft, overflow: "hidden" }}><View style={{ height: 6, borderRadius: 6, width: `${total ? p.votes / total * 100 : 0}%`, backgroundColor: partyColor(p.party) }} /></View>
      </View>
      <View style={{ alignItems: "flex-end", minWidth: 54 }}><T t={t} bold>{num(p.votes)}</T><T t={t} size={11} muted>{total ? (p.votes / total * 100).toFixed(1) : "0.0"}%</T></View>
    </View>)}
    {!top && <T t={t} muted style={{ marginTop: 14 }}>No party votes were recorded.</T>}
    {rejected !== undefined && <T t={t} size={12} muted style={{ marginTop: 12 }}>Rejected votes: {num(rejected)}</T>}
    <T t={t} size={12} muted style={{ marginTop: 12 }}>PollEye does not declare election winners; only INEC does.</T>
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
