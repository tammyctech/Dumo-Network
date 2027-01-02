import { pretty } from "./names";
import { C } from "./brand";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "./text";
import { partyLogoUrls } from "./partyLogoUrls";
import CandidateDetail from "./CandidateDetail";

type Party = { party: string; votes: number };
type Unit = { id: number; code: string; name: string; result_status: string; party_totals?: Party[]; evidence_ids?: number[] };
type Ward = { id: number; name: string; total_polling_units: number; submitted_polling_units: number; units: Unit[] };
type Area = { lga: string; total_polling_units: number; submitted_polling_units: number; wards: Ward[] };
type Lga = { lga: string; total_polling_units: number; submitted_polling_units: number };
type Data = { election?: { id?: number; name?: string } | null; submitted_polling_units?: number; total_polling_units?: number; last_updated?: string | null } | null;
type Scope = "state" | "lga" | "ward" | "unit";
type Props = {
  api: string; dark: boolean; data: Data; loading: boolean; error: string; parties: Party[];
  candidateRoster: readonly (readonly [string, string, string])[]; lgas: Lga[];
  query: string; setQuery: (value: string) => void; initialLga: string; onRetry: () => void;
};

const TABS: { key: Scope; label: string }[] = [{ key: "state", label: "State" }, { key: "lga", label: "LGA" }, { key: "ward", label: "Ward" }, { key: "unit", label: "Unit" }];
const TONES = ["#2DD4BF", "#F59E0B", "#818CF8", "#F472B6", "#38BDF8"];
const tone = (index: number) => TONES[index] ?? "#94A3B8";
const num = (value: number) => Number(value || 0).toLocaleString("en-NG");
const code = (party: string) => party.trim().toUpperCase();
const label = (party: string) => (code(party) === "A" ? "Accord" : party);
const sum = (units: Unit[]): Party[] => {
  const totals = new Map<string, number>();
  for (const unit of units) if (unit.result_status === "submitted") for (const row of unit.party_totals ?? []) totals.set(row.party, (totals.get(row.party) ?? 0) + Number(row.votes || 0));
  return [...totals].map(([party, votes]) => ({ party, votes }));
};

// A short line saying who is ahead in one ward or polling unit.
const leader = (units: Unit[]) => {
  const rows = sum(units).filter(row => row.votes > 0).sort((a, b) => b.votes - a.votes);
  if (!rows.length) return "";
  if (rows.length > 1 && rows[0].votes === rows[1].votes) return "Top parties tied on " + num(rows[0].votes);
  return label(rows[0].party) + " ahead with " + num(rows[0].votes) + " votes";
};

export default function Results({ api, dark, data, loading, error, parties, candidateRoster, lgas, query, setQuery, initialLga, onRetry }: Props) {
  const [scope, setScope] = useState<Scope>(initialLga ? "lga" : "state");
  const [lga, setLga] = useState(initialLga);
  const [wardId, setWardId] = useState(0);
  const [unitId, setUnitId] = useState(0);
  const [area, setArea] = useState<Area | null>(null);
  const [areaError, setAreaError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  // Start from the user's saved polling unit, unless an LGA was picked on the map.
  useEffect(() => {
    if (initialLga) { setLga(initialLga); setScope("lga"); setWardId(0); setUnitId(0); return; }
    AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw => {
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved?.lga) setLga(String(saved.lga));
      if (saved?.id) setUnitId(Number(saved.id));
    }).catch(() => {});
  }, [initialLga]);

  const electionId = data?.election?.id;
  useEffect(() => {
    if (scope === "state" || !lga) return;
    let active = true;
    setAreaError("");
    fetch(api + "/api/public/lga-geography?lga=" + encodeURIComponent(lga) + (electionId ? "&election_id=" + electionId : ""))
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(next => { if (active) setArea(next); })
      .catch(() => { if (active) setAreaError("Results could not be loaded. Check your connection."); });
    return () => { active = false; };
  }, [api, scope, lga, electionId]);

  const current = area && area.lga.toLowerCase() === lga.toLowerCase() ? area : null;
  const ward = current?.wards.find(item => item.id === wardId)
    ?? current?.wards.find(item => item.units.some(unit => unit.id === unitId))
    ?? current?.wards[0];
  const unit = ward?.units.find(item => item.id === unitId) ?? ward?.units[0];

  const go = (next: Scope) => { setScope(next); setQuery(""); setShowAll(false); };

  const name = scope === "state" ? "Rivers State" : scope === "lga" ? lga || "Local Government" : scope === "ward" ? pretty(ward?.name) || "Ward" : pretty(unit?.name) || "Polling Unit";
  const reported = scope === "state" ? data?.submitted_polling_units ?? 0 : scope === "lga" ? current?.submitted_polling_units ?? 0 : scope === "ward" ? ward?.submitted_polling_units ?? 0 : unit?.result_status === "submitted" ? 1 : 0;
  const total = scope === "state" ? data?.total_polling_units ?? 0 : scope === "lga" ? current?.total_polling_units ?? 0 : scope === "ward" ? ward?.total_polling_units ?? 0 : 1;
  const rows = (scope === "state" ? parties : scope === "lga" ? sum(current?.wards.flatMap(item => item.units) ?? []) : scope === "ward" ? sum(ward?.units ?? []) : sum(unit ? [unit] : []))
    .filter(row => row.votes > 0).sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  const votes = rows.reduce((all, row) => all + row.votes, 0);
  const tied = rows.length > 1 && rows[0].votes === rows[1].votes;
  const shown = showAll ? rows : rows.slice(0, 5);

  const ink = { color: dark ? "#edf3fa" : C.header };
  const muted = { color: dark ? "#aab8ca" : "#64748b" };
  const card = { backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#e5eaf0" };
  const soft = dark ? "#101a2b" : "#f1f5f7";
  const line = { borderTopWidth: 1, borderTopColor: card.borderColor };

  const match = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const list = scope === "state" ? { title: "Local Governments", items: lgas.map(item => ({ key: item.lga, name: item.lga, sub: "", done: item.submitted_polling_units, all: item.total_polling_units, open: () => { setLga(item.lga); setArea(null); setWardId(0); setUnitId(0); go("lga"); } })) }
    : scope === "lga" ? { title: "Wards", items: (current?.wards ?? []).map(item => ({ key: String(item.id), name: item.name, sub: leader(item.units), done: item.submitted_polling_units, all: item.total_polling_units, open: () => { setWardId(item.id); setUnitId(0); go("ward"); } })) }
    : scope === "ward" ? { title: "Polling Units", items: (ward?.units ?? []).map(item => ({ key: String(item.id), name: item.name, sub: [item.code, leader([item])].filter(Boolean).join("\n"), done: item.result_status === "submitted" ? 1 : 0, all: 1, open: () => { setWardId(ward!.id); setUnitId(item.id); go("unit"); } })) }
    : null;
  const items = list?.items.filter(item => match(item.name + " " + item.sub)) ?? [];

  const share = () => {
    Share.share({ message: ["PollEye (unofficial) - " + name, num(reported) + " of " + num(total) + " polling units reported", ...rows.slice(0, 6).map(row => label(row.party) + ": " + num(row.votes)), "Only INEC declares official results."].join("\n") }).catch(() => {});
  };

  const waiting = scope !== "state" && !!lga && !current;

  return <ScrollView contentContainerStyle={[s.page, { backgroundColor: dark ? "#0b1220" : C.background }]} keyboardShouldPersistTaps="handled">
    <View style={s.head}>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, ink]}>{name}</Text>
        <Text style={[s.small, muted]}>{(scope === "lga" ? "Local government · " : scope === "ward" ? "Ward in " + lga + " · " : scope === "unit" ? "Polling unit · " : "") + (data?.election?.name ?? "Rivers State Election")}</Text>
      </View>
      <View style={s.badge}><Text style={[s.badgeText, dark && { color: "#f29aa4" }]}>UNOFFICIAL</Text></View>
    </View>

    <View style={[s.tabs, { backgroundColor: dark ? soft : "#FFFFFF" }]}>
      {TABS.map(tab => <Pressable key={tab.key} accessibilityRole="tab" accessibilityState={{ selected: scope === tab.key }} onPress={() => go(tab.key)} style={[s.tab, scope === tab.key && s.tabOn]}>
        <Text style={[s.tabText, ink, scope === tab.key && { color: "#ffffff" }]}>{tab.label}</Text>
      </Pressable>)}
    </View>

    {loading && !data ? <ActivityIndicator color={C.primary} style={s.wait} />
      : error && !data ? <View style={[s.card, card]}><Text style={[s.body, muted]}>{error}</Text><Pressable onPress={onRetry} style={s.button}><Text style={s.buttonText}>Retry</Text></Pressable></View>
      : scope !== "state" && !lga ? <View style={[s.card, card]}><Text style={[s.body, muted]}>Choose a local government from the State tab.</Text></View>
      : waiting ? (areaError ? <View style={[s.card, card]}><Text style={[s.body, muted]}>{areaError}</Text></View> : <ActivityIndicator color={C.primary} style={s.wait} />)
      : <>
        <View style={[s.hero, { backgroundColor: C.header }]}>
          {scope === "unit" ? <Text style={s.heroStrong}>{reported ? "Result submitted" : "Result not submitted"}</Text> : null}
          <Text style={s.heroSmall}>Total votes reported</Text>
          <Text style={s.big}>{num(votes)}</Text>
          {votes > 0 ? <>
            <View accessibilityLabel="Share of votes by party" style={s.stack}>{rows.map((row, index) => <View key={row.party} style={{ flex: row.votes, backgroundColor: tone(index) }} />)}</View>
            <Text style={s.heroStrong}>{tied ? "The top parties are tied" : rows.length > 1 ? label(rows[0].party) + " leads " + label(rows[1].party) + " by " + num(rows[0].votes - rows[1].votes) + " votes" : label(rows[0].party) + " has all reported votes"}</Text>
          </> : null}
          {scope !== "unit" ? <View style={s.coverage}>
            <View style={s.coverageTop}><Text style={s.heroSmall}>{num(reported)} of {num(total)} {total === 1 ? "polling unit" : "polling units"} reported</Text><Text style={s.heroStrong}>{(total ? Math.min(100, reported / total * 100) : 0).toFixed(1)}%</Text></View>
            <View style={[s.track, { backgroundColor: "rgba(255,255,255,0.18)" }]}><View style={[s.fill, { width: `${total ? Math.min(100, reported / total * 100) : 0}%`, backgroundColor: "#ffffff" }]} /></View>
          </View> : null}
          {scope === "state" && data?.last_updated ? <Text style={s.heroSmall}>Updated {new Date(data.last_updated).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</Text> : null}
        </View>

        <View style={[s.card, card]}>
          <Text style={[s.section, ink]}>Party standings</Text>
          {!rows.length && <Text style={[s.body, muted]}>No votes reported yet.</Text>}
          {shown.map((row, index) => {
            const share = votes ? row.votes / votes * 100 : 0;
            const candidate = candidateRoster.find(item => code(item[1]) === code(row.party))?.[0];
            const logo = partyLogoUrls[code(row.party)];
            return <Pressable key={row.party} accessibilityRole="button" accessibilityHint="Opens candidate details" onPress={() => setPicked(row.party)} style={({ pressed }) => [s.party, index > 0 && line, pressed && { opacity: 0.6 }]}>
              <Text style={[s.rank, muted]}>{index + 1}</Text>
              {logo ? <Image source={{ uri: logo }} resizeMode="contain" style={s.logo} /> : <View style={[s.logo, { backgroundColor: soft }]} />}
              <View style={{ flex: 1, gap: 5 }}>
                <View style={s.partyTop}>
                  <Text style={[s.section, ink]}>{label(row.party)}</Text>
                </View>
                {candidate ? <Text numberOfLines={1} style={[s.small, muted]}>{candidate}</Text> : null}
                <View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: `${share}%`, backgroundColor: tone(index) }]} /></View>
              </View>
              <View style={s.figures}><Text style={[s.section, ink]}>{num(row.votes)}</Text><Text style={[s.small, muted]}>{share.toFixed(1)}%</Text></View>
              <Feather name="chevron-right" size={17} color={muted.color} />
            </Pressable>;
          })}
          {rows.length > 5 && <Pressable onPress={() => setShowAll(!showAll)} style={s.more}><Text style={s.moreText}>{showAll ? "Show Fewer" : "See All " + rows.length + " parties"}</Text></Pressable>}
        </View>

        {scope === "unit" && <View style={[s.card, card]}>
          <Text style={[s.section, ink]}>Result Sheet</Text>
          {unit?.evidence_ids?.length ? unit.evidence_ids.map(id => <Image key={id} source={{ uri: api + "/api/public/result-evidence/" + id + "/sheet" }} resizeMode="contain" style={[s.sheet, { backgroundColor: soft }]} />)
            : <Text style={[s.body, muted]}>No photo yet.</Text>}
        </View>}

        {list && <View style={[s.card, card]}>
          <Text style={[s.section, ink]}>{list.title}</Text>
          {scope !== "ward" ? <View style={s.stats}>
            {([["With results", list.items.filter(item => item.done > 0).length], ["Complete", list.items.filter(item => item.all > 0 && item.done >= item.all).length], ["Awaiting", list.items.filter(item => !item.done).length]] as const).map(([title, value]) => <View key={title} style={[s.stat, { backgroundColor: soft }]}><Text style={[s.statValue, ink]}>{num(value)}</Text><Text style={[s.small, muted]}>{title}</Text></View>)}
          </View> : null}
          <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={muted.color} style={[s.search, ink, { borderColor: card.borderColor }]} />
          {items.map((item, index) => { const percent = item.all ? Math.min(100, item.done / item.all * 100) : 0; return <Pressable key={item.key} accessibilityRole="button" onPress={item.open} style={({ pressed }) => [s.row, index > 0 && line, pressed && { opacity: 0.6 }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={s.rowTop}>
                <Text style={[s.rowName, ink, { flex: 1 }]}>{pretty(item.name)}</Text>
                <Text style={[s.rowName, item.done ? { color: C.primary } : muted]}>{scope === "ward" ? (item.done ? "Submitted" : "Awaiting") : percent.toFixed(0) + "%"}</Text>
              </View>
              {item.sub ? <Text style={[s.small, muted]}>{item.sub}</Text> : null}
              {scope !== "ward" ? <>
                <View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: `${percent}%`, backgroundColor: C.primary }]} /></View>
                <Text style={[s.small, muted]}>{num(item.done)} of {num(item.all)} polling units reported</Text>
              </> : null}
            </View>
            <Feather name="chevron-right" size={17} color={muted.color} />
          </Pressable>; })}
          {!items.length && <Text style={[s.body, muted]}>Nothing matches this search.</Text>}
        </View>}

        <Pressable accessibilityRole="button" onPress={share} style={s.button}><Feather name="share-2" size={17} color="#ffffff" /><Text style={s.buttonText}>Share Result</Text></Pressable>
        <Text style={[s.small, muted, { textAlign: "center" }]}>Only INEC declares official results.</Text>
      </>}
    <CandidateDetail api={api} dark={dark} electionId={electionId} electionName={data?.election?.name} party={picked} candidateRoster={candidateRoster} onClose={() => setPicked(null)} />
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 32, gap: 14, flexGrow: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 22, fontFamily: "RobotoBold" },
  badge: { borderWidth: 1, borderColor: "#B4303E", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontFamily: "RobotoBold", color: "#B4303E" },
  tabs: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 13 },
  tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: C.primary },
  tabText: { fontSize: 13, fontFamily: "RobotoBold" },
  wait: { marginTop: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  big: { fontSize: 38, lineHeight: 46, fontFamily: "RobotoBold", color: "#ffffff", fontVariant: ["tabular-nums"] },
  hero: { borderRadius: 20, padding: 18, gap: 8 },
  heroSmall: { fontSize: 12, lineHeight: 17, color: "#C5D1E0", flexShrink: 1 },
  heroStrong: { fontSize: 13, lineHeight: 19, color: "#ffffff", fontFamily: "RobotoBold" },
  stack: { flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden", gap: 2 },
  coverage: { gap: 6, marginTop: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.18)" },
  coverageTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  rank: { width: 16, fontSize: 13, textAlign: "center", fontFamily: "RobotoBold" },
  section: { fontSize: 15, fontFamily: "RobotoBold" },
  body: { fontSize: 13, lineHeight: 19 },
  small: { fontSize: 11, lineHeight: 16 },
  track: { height: 6, borderRadius: 6, overflow: "hidden" },
  fill: { height: 6, borderRadius: 6 },
  party: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  partyTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  logo: { width: 38, height: 38, borderRadius: 10, backgroundColor: "#ffffff" },
  figures: { alignItems: "flex-end", minWidth: 60 },
  more: { minHeight: 40, alignItems: "center", justifyContent: "center" },
  moreText: { color: C.primary, fontSize: 13, fontFamily: "RobotoBold" },
  sheet: { width: "100%", height: 360, borderRadius: 10 },
  search: { minHeight: 46, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, fontSize: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingVertical: 8 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
  statValue: { fontSize: 18, fontFamily: "RobotoBold" },
  rowName: { fontSize: 13, fontFamily: "RobotoBold" },
  button: { minHeight: 48, borderRadius: 13, backgroundColor: C.primary, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#ffffff", fontSize: 14, fontFamily: "RobotoBold" },
});
