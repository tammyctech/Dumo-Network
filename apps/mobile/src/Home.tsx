import React, { useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { partyColor } from "../../../frontend/src/constants/partyColors";
import RiversMap, { type MapLga } from "./RiversMap";

type Party = { party: string; votes: number };
type Overview = {
  election: { id: number; name: string; election_date: string } | null;
  total_polling_units: number; submitted_polling_units: number; submission_coverage_percent: number | null;
  party_totals: Party[];
  lga_results: (MapLga & { coverage_percent: number | null })[];
  updates: { id: number; submitted_at: string; lga: string; ward: string; polling_unit_name: string; polling_unit_code: string; leading_party: Party | null; is_flagged: boolean }[];
  last_updated: string | null;
  demo?: boolean; is_demo?: boolean; data_mode?: string;
};
type Props = {
  onScope: (scope: "unit" | "ward" | "lga" | "state") => void;
  api: string; dark: boolean; data: Overview | null; loading: boolean; error: string;
  onRetry: () => void; refreshing: boolean; onRefresh: () => void; onSubmit: () => void; onReport: () => void; onResults: () => void; onOpenLga: (lga: string) => void; onLocate: () => void;
};
const num = (value: number) => value.toLocaleString("en-NG");
const partyLabel = (party: string) => party.trim().toUpperCase() === "A" ? "Accord" : party;
const submittedAgo = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Time unavailable";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(timestamp).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

export default function Home({ api, dark, data, loading, error, onRetry, refreshing, onRefresh, onSubmit, onReport, onResults, onOpenLga, onLocate }: Props) {
  const [selectedUnit, setSelectedUnit] = useState<{id:number;code:string;name:string;lga:string;ward:string}|null>(null);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw => {
      if (active && raw) try { setSelectedUnit(JSON.parse(raw)); } catch {}
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const colors = dark
    ? { bg: "#0B1220", surface: "#172235", border: "#29384D", text: "#EDF3FA", muted: "#AAB8CA", soft: "#26364D", track: "#26384F" }
    : { bg: "#FFFFFF", surface: "#FFFFFF", border: "#E6EBEF", text: "#132440", muted: "#637184", soft: "#F2F5F7", track: "#E8EDF1" };
  const parties = useMemo(() => [...(data?.party_totals ?? [])].filter(p => p.votes > 0).sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party)), [data]);
  const totalVotes = parties.reduce((sum, p) => sum + p.votes, 0);
  const topParties = parties.slice(0, 4);
  const recentUpdates = [...(data?.updates ?? [])].sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()).slice(0, 2);
  const electionDay = new Date(2027, 1, 6);
  electionDay.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysUntil = Math.max(0, Math.ceil((electionDay.getTime() - today.getTime()) / 86400000));
  const beforeElection = today.getTime() < electionDay.getTime();
  const demoData = data?.demo === true || data?.is_demo === true || String(data?.data_mode ?? "").toLowerCase() === "demo";

  return <>
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 22 }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#127267" colors={["#127267"]} />}>
      <View style={s.hero}>
        <Text style={s.heroEyebrow}>RIVERS STATE · ELECTION MONITORING</Text>
        <Text style={s.heroTitle}>{beforeElection ? `${daysUntil} days until Rivers Decide` : `${num(data?.submitted_polling_units ?? 0)} of 6,866 units reported`}</Text>
        <Text style={s.heroUnit}>{selectedUnit ? `You are covering ${selectedUnit.name}, ${selectedUnit.ward}` : "You are covering a polling unit not selected"}</Text>
        {demoData && <View style={s.demoPill}><Text style={s.demoText}>DEMO DATA</Text></View>}
      </View>

      <View style={[s.mapPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={s.sectionHead}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>Rivers State map</Text>
          <Text style={[s.sectionMeta, { color: colors.muted }]}>Tap an LGA</Text>
        </View>
        <RiversMap api={api} results={data?.lga_results ?? []} dark={dark} onOpen={onOpenLga} />
        <View style={s.legend}>
          {parties.slice(0, 4).map(p => <View key={p.party} style={s.legendItem}><View style={[s.legendDot, { backgroundColor: partyColor(p.party) }]} /><Text style={[s.legendText, { color: colors.muted }]}>{partyLabel(p.party)}</Text></View>)}
          <View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: "#AEB7C2" }]} /><Text style={[s.legendText, { color: colors.muted }]}>No reports</Text></View>
        </View>
      </View>

      <View style={s.section}>
        <View style={s.sectionHead}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>Tally</Text>
          <Text style={s.unofficial}>UNOFFICIAL</Text>
        </View>
        {loading && !data ? <View style={s.stateRow}><ActivityIndicator color="#127267" /><Text style={[s.stateText, { color: colors.muted }]}>Loading reported totals…</Text></View>
          : error && !data ? <Pressable accessibilityRole="button" onPress={onRetry} style={s.stateRow}><Feather name="wifi-off" size={18} color="#B4303E" /><Text style={[s.stateText, { color: colors.muted }]}>Offline — unable to load tally. Tap to retry.</Text></Pressable>
          : !topParties.length ? <Text style={[s.emptyText, { color: colors.muted }]}>No party votes have been reported yet.</Text>
          : <>
            <View style={[s.stackedTrack, { backgroundColor: colors.track }]}>
              {topParties.map(p => <View key={p.party} style={{ width: `${p.votes / totalVotes * 100}%`, height: 12, backgroundColor: partyColor(p.party) }} />)}
            </View>
            <View style={s.partyList}>
              {topParties.map(p => <View key={p.party} style={s.partyLine}>
                <View style={[s.legendDot, { backgroundColor: partyColor(p.party) }]} />
                <Text numberOfLines={1} style={[s.partyName, { color: colors.text }]}>{partyLabel(p.party)}</Text>
                <Text style={[s.partyShare, { color: colors.muted }]}>{(p.votes / totalVotes * 100).toFixed(1)}%</Text>
                <Text style={[s.partyVotes, { color: colors.text }]}>{num(p.votes)}</Text>
              </View>)}
            </View>
          </>}
        <Pressable accessibilityRole="button" onPress={onResults} style={s.textLink}><Text style={s.linkText}>See all parties and results <Feather name="arrow-right" size={14} color="#127267" /></Text></Pressable>
        {!!error && !!data && <Text style={[s.offlineNote, { color: colors.muted }]}>Offline — showing the last available figures.</Text>}
      </View>

      <View style={[s.rule, { backgroundColor: colors.border }]} />
      <View style={s.section}>
        <View style={s.sectionHead}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>Latest reports</Text>
          <Pressable accessibilityRole="button" onPress={onResults} style={s.allResults}><Text style={s.linkText}>All results <Feather name="arrow-right" size={14} color="#127267" /></Text></Pressable>
        </View>
        {loading && !data ? <View style={s.stateRow}><ActivityIndicator color="#127267" /><Text style={[s.stateText, { color: colors.muted }]}>Loading latest reports…</Text></View>
          : error && !data ? <Text style={[s.emptyText, { color: colors.muted }]}>Reports are unavailable while offline.</Text>
          : recentUpdates.length ? recentUpdates.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => onOpenLga(item.lga)} style={[s.reportRow, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text numberOfLines={1} style={[s.reportUnit, { color: colors.text }]}>{item.polling_unit_name || item.polling_unit_code || "Polling unit"}</Text>
              <Text numberOfLines={1} style={[s.reportLga, { color: colors.muted }]}>{item.lga}</Text>
              <Text style={[s.reportTime, { color: colors.muted }]}>{submittedAgo(item.submitted_at)}</Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4, maxWidth: "43%" }}>
              <Text numberOfLines={1} style={[s.reportParty, { color: colors.text }]}>{item.leading_party ? partyLabel(item.leading_party.party) : "Party pending"}</Text>
              <Text style={[s.reportVotes, { color: colors.muted }]}>{item.leading_party ? `${num(item.leading_party.votes)} votes` : "Votes pending"}</Text>
              {item.is_flagged ? <Text style={s.flagged}>Under review</Text> : null}
            </View>
          </Pressable>)
          : <Text style={[s.emptyText, { color: colors.muted }]}>No reports have been submitted yet.</Text>}
      </View>
      <View style={{ height: 12 }} />
    </ScrollView>

    <View style={[s.actionBar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      <View style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: beforeElection }} disabled={beforeElection} onPress={onSubmit} style={[s.submitButton, beforeElection && s.disabledButton]}>
          <Feather name="clipboard" size={19} color="#FFFFFF" />
          <Text style={s.actionButtonText}>Submit result</Text>
        </Pressable>
        {beforeElection && <Text style={[s.opensNote, { color: colors.muted }]}>Opens 6 February</Text>}
      </View>
      <Pressable accessibilityRole="button" onPress={onReport} style={s.reportButton}>
        <Feather name="flag" size={18} color="#FFFFFF" />
        <Text style={s.actionButtonText}>Report</Text>
      </Pressable>
    </View>
  </>;
}

const s = StyleSheet.create({
  hero: { backgroundColor: "#132440", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 38, gap: 8 },
  heroEyebrow: { color: "#9FB8C9", fontSize: 10, fontFamily: "RobotoBold", letterSpacing: 1.1 },
  heroTitle: { color: "#FFFFFF", fontSize: 29, lineHeight: 35, fontFamily: "RobotoBold", fontWeight: "700", maxWidth: 330 },
  heroUnit: { color: "#D8E3EC", fontSize: 13, lineHeight: 19, fontFamily: "Roboto", marginTop: 2 },
  demoPill: { alignSelf: "flex-start", backgroundColor: "#F3DDAA", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, marginTop: 3 },
  demoText: { color: "#614916", fontSize: 10, fontFamily: "RobotoBold", letterSpacing: .6 },
  mapPanel: { marginTop: -22, marginHorizontal: 14, borderRadius: 20, borderWidth: 1, padding: 13, elevation: 5, shadowColor: "#132440", shadowOpacity: .12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  section: { paddingHorizontal: 20, paddingTop: 23, paddingBottom: 5 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontFamily: "RobotoBold", fontWeight: "700", color: "#132440" },
  sectionMeta: { fontSize: 11, fontFamily: "Roboto" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingTop: 7 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 10, fontFamily: "Roboto" },
  unofficial: { color: "#B4303E", fontSize: 10, fontFamily: "RobotoBold", letterSpacing: .8 },
  stackedTrack: { height: 12, flexDirection: "row", overflow: "hidden", borderRadius: 8, marginTop: 17 },
  partyList: { marginTop: 10, gap: 1 },
  partyLine: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8 },
  partyName: { flex: 1, fontSize: 12, fontFamily: "RobotoBold" },
  partyShare: { width: 48, textAlign: "right", fontSize: 11, fontFamily: "Roboto" },
  partyVotes: { width: 70, textAlign: "right", fontSize: 12, fontFamily: "RobotoBold" },
  textLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  linkText: { color: "#127267", fontSize: 12, fontFamily: "RobotoBold" },
  emptyText: { fontSize: 13, lineHeight: 20, marginTop: 14 },
  stateRow: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 10 },
  stateText: { flex: 1, fontSize: 12, lineHeight: 18 },
  offlineNote: { fontSize: 11, marginTop: 5 },
  rule: { height: 1, marginHorizontal: 20, marginTop: 8 },
  allResults: { minHeight: 44, justifyContent: "center" },
  reportRow: { minHeight: 84, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  reportUnit: { fontSize: 13, fontFamily: "RobotoBold" },
  reportLga: { fontSize: 11 },
  reportTime: { fontSize: 10 },
  reportParty: { fontSize: 12, fontFamily: "RobotoBold" },
  reportVotes: { fontSize: 11 },
  flagged: { fontSize: 10, color: "#B4303E", fontFamily: "RobotoBold" },
  actionBar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, borderTopWidth: 1 },
  submitButton: { minHeight: 48, borderRadius: 13, backgroundColor: "#127267", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 14 },
  disabledButton: { backgroundColor: "#839A9A" },
  opensNote: { fontSize: 10, textAlign: "center", marginTop: 3, fontFamily: "RobotoBold" },
  reportButton: { width: 112, minHeight: 48, borderRadius: 13, backgroundColor: "#B4303E", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  actionButtonText: { color: "#FFFFFF", fontSize: 13, fontFamily: "RobotoBold" },
});
