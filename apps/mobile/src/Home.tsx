import React, { useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { AppIcon } from "./ui";
import { WebView } from "react-native-webview";
import { partyColor } from "../../../frontend/src/constants/partyColors";
import { GOVERNORSHIP_candidates, PRESIDENTIAL_candidates } from "../../../frontend/src/constants/electionCandidates";
import RiversMap, { type MapLga } from "./RiversMap";

type Overview = {
  election: { id: number; name: string; election_date: string } | null;
  total_polling_units: number; submitted_polling_units: number; submission_coverage_percent: number | null;
  party_totals: { party: string; votes: number }[];
  lga_results: (MapLga & { coverage_percent: number | null })[];
  updates: { id: number; submitted_at: string; lga: string; ward: string; polling_unit_name: string; polling_unit_code: string; leading_party: { party: string; votes: number } | null; is_flagged: boolean }[];
  last_updated: string | null;
};
type Props = {
  onScope: (scope: "unit" | "ward" | "lga" | "state") => void;
  api: string; dark: boolean; data: Overview | null; loading: boolean; error: string;
  onRetry: () => void; refreshing: boolean; onRefresh: () => void; onSubmit: () => void; onReport: () => void; onResults: () => void; onOpenLga: (lga: string) => void; onLocate: () => void;
};
const num = (value: number) => value.toLocaleString("en-NG");
const submittedAgo = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Submission time unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(timestamp).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

// The same home screen as the website's /public-app page.
export default function Home({ api, dark, data, loading, error, onRetry, refreshing, onRefresh, onSubmit, onReport, onResults, onOpenLga, onLocate, onScope }: Props) {
  const [selectedUnit, setSelectedUnit] = useState<{id:number;code:string;name:string;lga:string;ward:string}|null>(null);
  const [assignedUnits, setAssignedUnits] = useState<{id:number;code:string;name:string;lga:string;ward:string}[]>([]);
  useEffect(() => { let active = true; Promise.all([AsyncStorage.getItem("polleye.community.polling-unit.v1"), AsyncStorage.getItem("polleye.agent.assigned-units.v1")]).then(([raw, assignedRaw]) => { if (!active) return; try { if (raw) setSelectedUnit(JSON.parse(raw)); } catch {} try { if (assignedRaw) setAssignedUnits(JSON.parse(assignedRaw)); } catch {} }).catch(() => {}); return () => { active = false; }; }, []);
  const parties = useMemo(() => [...(data?.party_totals ?? [])].sort((a, b) => b.votes - a.votes), [data]);
  const total = parties.reduce((sum, p) => sum + p.votes, 0);
  const coverage = data?.submission_coverage_percent ?? 0;
  const candidateRoster = data?.election?.name.toLowerCase().includes("president") ? PRESIDENTIAL_candidates : GOVERNORSHIP_candidates;
  const candidateStandings = candidateRoster.map(([name, party, runningMate]) => ({ name, party, runningMate, votes: data?.party_totals?.find(p => p.party.toUpperCase() === party)?.votes ?? 0 })).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  const light = !dark;
  const colors = light ? { header: "#12233d", headerText: "#ffffff", headerMuted: "#cbd5e1", card: "#ffffff", cardBorder: "#DCE8DF", text: "#000000", muted: "#555555", track: "#E6EEE8" } : { header: "#0d1d36", headerText: "#ffffff", headerMuted: "#cbd5e1", card: "#172235", cardBorder: "#29384d", text: "#f1f5f9", muted: "#9fb0c8", track: "#263a5c" };
  const recentUpdates = [...(data?.updates ?? [])].sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()).slice(0, 3);
  const date = data?.election?.election_date ? new Date(data.election.election_date) : null;
  const days = date ? Math.max(0, Math.ceil((date.getTime() - Date.now()) / 86400000)) : null;

  // The ring is a tiny local drawing, so no extra native module is needed.
  const donut = useMemo(() => {
    let start = 0;
    const slices = total ? parties.slice(0, 6).map(p => { const end = start + p.votes / total * 100; const slice = `${partyColor(p.party)} ${start}% ${end}%`; start = end; return slice; }).join(",") + (parties.slice(6).reduce((sum, p) => sum + p.votes, 0) ? `, #cbd5e1 ${(parties.slice(0, 6).reduce((sum, p) => sum + p.votes, 0) / total * 100)}% 100%` : "") : "#33445f 0% 100%";
    const centre = total > 999 ? `${(total / 1000).toFixed(1)}k` : num(total);
    const centreBackground = light ? "#ffffff" : "#12233d";
    const centreText = light ? "#12233d" : "#ffffff";
    const centreMuted = light ? "#64748b" : "#9fb0c8";
    const pageBackground = light ? "#ffffff" : "#12233d";
    return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:${pageBackground};font-family:sans-serif"><div style="width:128px;height:128px;border-radius:64px;background:conic-gradient(${slices});position:relative"><div style="position:absolute;inset:28px;border-radius:50%;background:${centreBackground};display:flex;flex-direction:column;align-items:center;justify-content:center;color:${centreText}"><b style="font-size:18px">${centre}</b><span style="font-size:11px;color:${centreMuted}">votes</span></div></div></body>`;
  }, [parties, total, light]);

  return <ScrollView style={{ backgroundColor: dark ? "#0b1220" : "#F2F7F4" }} contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#008751" colors={["#008751"]} />} >
    <View style={{ padding: 16, paddingBottom: 10, gap: 14 }}>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: light ? 1 : 0 }]}>
        <View style={s.between}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><View style={s.live} /><Text style={[s.heading, { color: colors.text }]}>Live tally</Text></View>
          <Text style={[s.muted, { color: colors.muted }]}>Unofficial figures</Text>
        </View>
        {loading ? <ActivityIndicator color="#25b7a2" style={{ marginVertical: 40 }} />
          : error ? <Pressable onPress={onRetry}><Text style={[s.muted, { marginVertical: 20 }]}>{error} Tap to try again.</Text></Pressable>
          : !parties.length ? <Text style={[s.muted, { marginVertical: 20 }]}>No party has reported votes yet.</Text>
          : <View style={{ flexDirection: "row", alignItems: "center", gap: 20, marginTop: 20 }}>
              <View style={{ width: 128, height: 128 }} pointerEvents="none"><WebView originWhitelist={["*"]} source={{ html: donut }} scrollEnabled={false} style={{ backgroundColor: colors.card }} /></View>
              <View style={{ flex: 1, height: 210, maxHeight: 210, position: "relative" }}>
                <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 11, paddingVertical: 10 }}>
                  {parties.map((p, i) => <View key={p.party} style={{ gap: 5 }}>
                    <View style={s.between}><View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}><Text style={[s.rank, { color: colors.muted }]}>{i + 1}</Text><View style={[s.partyDot, { backgroundColor: partyColor(p.party) }]} /><Text numberOfLines={1} style={{ fontFamily: "RobotoBold", fontWeight: "normal", color: colors.text, flex: 1 }}>{p.party}</Text></View><Text style={[s.value, { color: colors.text }]}>{num(p.votes)} · {total ? (p.votes / total * 100).toFixed(1) : "0.0"}%</Text></View>
                    <View style={[s.partyTrack, { backgroundColor: colors.track }]}><View style={{ height: 5, width: `${total ? p.votes / total * 100 : 0}%`, backgroundColor: partyColor(p.party), borderRadius: 4 }} /></View>
                  </View>)}
                </ScrollView>
                <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 9, backgroundColor: colors.card, opacity: 0.72 }} />
                <View pointerEvents="none" style={{ position: "absolute", top: 9, left: 0, right: 0, height: 5, backgroundColor: colors.card, opacity: 0.38 }} />
                <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 9, backgroundColor: colors.card, opacity: 0.72 }} />
                <View pointerEvents="none" style={{ position: "absolute", bottom: 9, left: 0, right: 0, height: 5, backgroundColor: colors.card, opacity: 0.38 }} />
              </View>
            </View>}
        <View style={[s.between, { marginTop: 22 }]}>
          <Text style={s.muted}>{num(data?.submitted_polling_units ?? 0)} of {num(data?.total_polling_units ?? 0)} units reported</Text>
          <Text style={s.value}>{coverage.toFixed(coverage % 1 ? 1 : 0)}%</Text>
        </View>
        <View style={[s.track, { backgroundColor: colors.track }]}><View style={[s.fill, { width: `${Math.min(100, Math.max(0, coverage))}%` }]} /></View>
      </View>

      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1, gap: 12 }]}>
        <View style={s.between}><Text style={[s.heading, { color: colors.text }]}>Candidate standings</Text><Text style={[s.muted, { color: colors.muted }]}>Ranked by votes</Text></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={236} decelerationRate="fast" contentContainerStyle={{ gap: 10 }}>
          {candidateStandings.map((candidate, i) => <View key={candidate.party} style={[s.candidateCard, { backgroundColor: dark ? "#0f1a2c" : "#f7f9fb", borderColor: colors.cardBorder }]}>
            <View style={s.between}><Text style={[s.candidateRank, { color: colors.muted }]}>#{i + 1}</Text><Text style={[s.candidateParty, { color: partyColor(candidate.party) }]}>{candidate.party}</Text></View>
            <View style={{ gap: 3 }}>
              <Text numberOfLines={2} style={[s.candidateName, { color: colors.text }]}>{candidate.name}</Text>
              <Text numberOfLines={2} style={{ fontFamily: "Roboto", fontSize: 11, lineHeight: 15, color: colors.muted }}>Running mate: {candidate.runningMate}</Text>
            </View>
            <Text style={[s.candidateVotes, { color: colors.text }]}>{num(candidate.votes)} votes</Text>
            <Text style={[s.candidateShare, { color: colors.muted }]}>{total ? (candidate.votes / total * 100).toFixed(1) : "0.0"}% of reported votes</Text>
          </View>)}
        </ScrollView>
        <Text style={[s.muted, { color: colors.muted }]}>Unofficial standings based on submitted vote totals; ties are shown alphabetically. INEC declares official results.</Text>
      </View>

      <View style={s.electionCountdown}>
        <Text style={s.countdownLabel}>Nigeria 2027 General Elections</Text>
        <Text style={s.countdownTitle}>{data?.election?.name || "Rivers State Governorship Election"}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.countdownDate}>{date ? date.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }) : "Election date to be confirmed"}</Text>
            <Text style={s.countdownCaption}>Countdown to election day</Text>
          </View>
          {days !== null && <View style={{ alignItems: "center", minWidth: 72 }}>
            <Text style={s.countdownDays}>{days}</Text>
            <Text style={s.countdownCaption}>days to go</Text>
          </View>}
        </View>
      </View>

      {assignedUnits.length > 0 && <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1, gap: 10 }]}>
        <View style={s.between}><Text style={[s.heading, { color: colors.text }]}>Your assigned polling units</Text><Text style={[s.muted, { color: colors.muted }]}>{assignedUnits.length} assigned</Text></View>
        {assignedUnits.map(unit => <View key={unit.id} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.cardBorder, gap: 4 }}>
          <Text style={[s.scopeTitle, { color: colors.text }]}>{unit.name}</Text>
          <Text style={[s.scopeSub, { color: colors.muted }]}>{unit.code} · {unit.ward} · {unit.lga}</Text>
        </View>)}
      </View>}

      <View style={s.scopeGrid}>
        {[
          { title: "My Unit", sub: "Polling-unit results", icon: "map-pin" as const, scope: "unit" as const },
          { title: "My Ward", sub: "Ward-wide results", icon: "map" as const, scope: "ward" as const },
          { title: "My LGA", sub: "Local government results", icon: "layers" as const, scope: "lga" as const },
          { title: "StateWide", sub: "Rivers State overview", icon: "globe" as const, scope: "state" as const },
        ].map(item => <Pressable key={item.title} onPress={() => item.scope === "state" ? onScope("state") : selectedUnit ? onScope(item.scope) : onLocate()} style={[s.scopeCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
          <View style={s.scopeIcon}><AppIcon name={item.icon} size={19} color={dark ? "#25b7a2" : "#000000"} /></View>
          <Text style={[s.scopeTitle, { color: colors.text }]}>{item.title}</Text>
          <Text style={[s.scopeSub, { color: colors.muted }]}>{item.sub}</Text>
        </Pressable>)}
      </View>

      <Pressable onPress={onLocate} style={[s.locator, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}><View style={s.locatorIcon}><AppIcon name="map-pin" size={20} color="#147d72" /></View><View style={{ flex: 1, gap: 3 }}><Text style={[s.scopeTitle, { color: colors.text }]}>{selectedUnit?.name || "Find My Polling Unit"}</Text><Text style={[s.scopeSub, { color: colors.muted }]}>{selectedUnit ? `${selectedUnit.ward} · ${selectedUnit.lga} · ${selectedUnit.code}` : "Use GPS or search by LGA, ward and unit"}</Text></View><AppIcon name="chevron-right" color={dark ? "#25b7a2" : "#000000"} size={20}/></Pressable>

      <View style={{ flexDirection: "row", gap: 12 }}>
        <Pressable onPress={onSubmit} style={[s.tile, { backgroundColor: "#147d72" }]}><Feather name="upload" size={26} color="#ffffff" /><Text style={s.tileText}>Submit Result</Text></Pressable>
        <Pressable onPress={onReport} style={[s.tile, { backgroundColor: "#ef6b73" }]}><Feather name="flag" size={26} color="#ffffff" /><Text style={s.tileText}>Report incident</Text></Pressable>
      </View>

      

      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1 }]}>
        <View style={s.between}>
          <View><Text style={[s.heading, { color: colors.text }]}>Recent Submitted Results</Text><Text style={[s.muted, { color: colors.muted }]}>Latest 3 submissions</Text></View>
          <Pressable onPress={onResults} style={{ minHeight: 44, justifyContent: "center" }}><Text style={s.value}>All results →</Text></Pressable>
        </View>
        {recentUpdates.length ? recentUpdates.map(item => <Pressable key={item.id} onPress={() => onOpenLga(item.lga)} style={[s.recentRow, { borderBottomColor: colors.cardBorder }]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[s.value, { color: colors.text }]}>{item.polling_unit_name || item.polling_unit_code || "Polling unit"}</Text>
            <Text style={[s.muted, { color: colors.muted }]}>{item.lga} · {item.ward}</Text>
            <Text style={[s.recentTime, { color: colors.muted }]}>{submittedAgo(item.submitted_at)}</Text>
          </View>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            {item.leading_party ? <><Text style={[s.recentParty, { color: colors.text }]}>{item.leading_party.party}</Text><Text style={[s.muted, { color: colors.muted }]}>{num(item.leading_party.votes)} votes</Text></> : <Text style={[s.muted, { color: colors.muted }]}>Votes pending</Text>}
            {item.is_flagged ? <Text style={s.flagged}>Flagged for review</Text> : null}
          </View>
        </Pressable>) : <Text style={[s.muted, { marginTop: 12 }]}>No submissions have been received yet.</Text>}
      </View>

      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1 }]}>
        <Text style={[s.heading, { color: colors.text }]}>Rivers State map</Text>
        <RiversMap api={api} results={data?.lga_results ?? []} dark={dark} onOpen={onOpenLga} />
      </View>

      <View style={[s.card, { flexDirection: "row", gap: 10 }]}><AppIcon name="shield" size={18} color="#25b7a2" /><Text style={[s.muted, { flex: 1 }]}>Public results are unofficial and may change as reports are reviewed. Always refer to INEC for official declarations.</Text></View>
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  electionCountdown: { backgroundColor: "#12233d", borderRadius: 20, padding: 18 },
  countdownLabel: { color: "#8edbd0", fontSize: 10, fontFamily: "Roboto", fontWeight: "normal", letterSpacing: 1.3 },
  countdownTitle: { color: "#ffffff", fontSize: 18, fontFamily: "RobotoBold", fontWeight: "normal", marginTop: 7 },
  countdownDate: { color: "#ffffff", fontSize: 13, fontFamily: "RobotoBold", fontWeight: "normal" },
  countdownCaption: { color: "#cbd5e1", fontSize: 10, marginTop: 3 },
  countdownDays: { color: "#8edbd0", fontSize: 38, lineHeight: 44, fontFamily: "RobotoBold", fontWeight: "normal" },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  election: { color: "#cbd5e1", fontSize: 14 },
  date: { color: "#fff", fontSize: 20, fontFamily: "RobotoBold", fontWeight: "normal", marginTop: 4 },
  days: { color: "#25b7a2", fontSize: 50, lineHeight: 56, fontFamily: "RobotoBold", fontWeight: "normal" },
  card: { backgroundColor: "#ffffff", borderRadius: 26, padding: 20 },
  live: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#25b7a2" },
  heading: { color: "#000000", fontSize: 16, fontFamily: "RobotoBold", fontWeight: "normal" },
  value: { color: "#263b38", fontFamily: "RobotoBold", fontWeight: "normal", fontSize: 13 },
  muted: { color: "#555555", fontSize: 12, lineHeight: 18 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#e3ece9", marginTop: 8, overflow: "hidden" },
  fill: { height: 8, backgroundColor: "#25b7a2" },
  tile: { flex: 1, height: 120, borderRadius: 24, padding: 18, justifyContent: "space-between" },
  scopeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  locator: { minHeight: 76, borderRadius: 18, borderWidth: 1, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  locatorIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#eaf5f3", alignItems: "center", justifyContent: "center" },
  scopeCard: { width: "48%", minHeight: 124, borderRadius: 18, borderWidth: 1, padding: 13, gap: 5 },
  scopeIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: "#eaf5f3", alignItems: "center", justifyContent: "center", marginBottom: 3 },
  scopeTitle: { fontSize: 14, fontFamily: "RobotoBold", fontWeight: "normal" },
  scopeSub: { fontSize: 10, lineHeight: 14 },
  tileText: { color: "#fff", fontSize: 16, fontFamily: "RobotoBold", fontWeight: "normal" },
  disclaimer: { color: "#555555", fontSize: 12, lineHeight: 19, textAlign: "center", paddingHorizontal: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: "rgba(255,255,255,.05)" },
  rank: { width: 16, fontSize: 10, fontFamily: "RobotoBold", fontWeight: "normal" },
  partyDot: { width: 9, height: 9, borderRadius: 5 },
  partyTrack: { height: 5, borderRadius: 4, overflow: "hidden", marginLeft: 24 },
  candidateCard: { width: 226, minHeight: 142, borderRadius: 16, borderWidth: 1, padding: 13, justifyContent: "space-between", gap: 8 },
  candidateRank: { fontSize: 11, fontFamily: "RobotoBold", fontWeight: "normal" },
  candidateParty: { fontSize: 11, fontFamily: "RobotoBold", fontWeight: "normal" },
  candidateName: { fontSize: 14, lineHeight: 19, fontFamily: "RobotoBold", fontWeight: "normal", minHeight: 38 },
  candidateVotes: { fontSize: 18, fontFamily: "RobotoBold", fontWeight: "normal" },
  candidateShare: { fontSize: 10 },
  recentRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  recentTime: { fontSize: 10, marginTop: 2 },
  recentParty: { fontSize: 12, fontFamily: "RobotoBold", fontWeight: "normal" },
  flagged: { fontSize: 9, fontFamily: "RobotoBold", fontWeight: "normal", color: "#c47a23" },
});
