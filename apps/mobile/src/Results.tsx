import { pretty } from "./names";
import { C } from "./brand";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "./text";
import { partyLogoUrls } from "./partyLogoUrls";
import CandidateDetail from "./CandidateDetail";
import { shareAsImage } from "./shareImage";
import { partyColor } from "./partyColors";
import Turnout from "./Turnout";
import ResultsAnalysis from "./ResultsAnalysis";

type Party = { party: string; votes: number };
type Unit = { accredited_voters?: number | null; rejected_votes?: number | null; id: number; code: string; name: string; result_status: string; party_totals?: Party[]; evidence_ids?: number[] };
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
  const [view, setView] = useState<"Overview" | "Areas" | "Analysis">(initialLga ? "Areas" : "Overview");
  const picture = useRef<View>(null);
  const [sheet, setSheet] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  // Start from the user's saved polling unit, unless an LGA was picked on the map.
  useEffect(() => {
    if (initialLga) { setView("Areas"); setLga(initialLga); setScope("lga"); setWardId(0); setUnitId(0); return; }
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

  // The statewide list has no vote counts, so load them for the local governments that have reported.
  const [leaders, setLeaders] = useState<Record<string, Party>>({});
  const reporting = lgas.filter(item => item.submitted_polling_units > 0).map(item => item.lga).join("|");
  useEffect(() => {
    if (view !== "Areas" || scope !== "state" || !reporting) return;
    let active = true;
    reporting.split("|").forEach(next => {
      fetch(api + "/api/public/lga-geography?lga=" + encodeURIComponent(next) + (electionId ? "&election_id=" + electionId : ""))
        .then(response => { if (!response.ok) throw new Error(); return response.json(); })
        .then((found: Area) => {
          const ranked = sum(found.wards.flatMap(item => item.units)).filter(row => row.votes > 0).sort((a, b) => b.votes - a.votes);
          const top = ranked.length && (ranked.length < 2 || ranked[0].votes > ranked[1].votes) ? ranked[0] : { party: "", votes: ranked[0]?.votes ?? 0 };
          if (active) setLeaders(old => ({ ...old, [next]: top }));
        })
        .catch(() => {});
    });
    return () => { active = false; };
  }, [api, view, scope, reporting, electionId, data?.last_updated]);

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

  const share = async () => {
    if (await shareAsImage(picture.current, "Share result")) return;
    Share.share({ message: ["PollEye (unofficial) - " + name, num(reported) + " of " + num(total) + " polling units reported", ...rows.slice(0, 6).map(row => label(row.party) + ": " + num(row.votes)), "Only INEC declares official results."].join("\n") }).catch(() => {});
  };

  const waiting = scope !== "state" && !!lga && !current;

  return <ScrollView contentContainerStyle={[s.page, { backgroundColor: dark ? "#0b1220" : C.background }]} keyboardShouldPersistTaps="handled">
    <View style={s.head}>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, ink]}>{name}</Text>
        <Text style={[s.small, muted]}>{(scope === "lga" ? "Local government · " : scope === "ward" ? "Ward in " + lga + " · " : scope === "unit" ? "Polling unit · " : "") + (data?.election?.name ?? "Rivers State Election")}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Share result" onPress={share} style={s.shareIcon}><Feather name="share-2" size={19} color={ink.color} /></Pressable>
      <View style={s.badge}><Text style={[s.badgeText, dark && { color: "#f29aa4" }]}>UNOFFICIAL</Text></View>
    </View>

    <View style={[s.tabs, { backgroundColor: dark ? soft : "#FFFFFF" }]}>
      {([["state", "Statewide"], ["lga", "LGA"], ["ward", "Ward"], ["unit", "Unit"]] as const).map(([key, title]) => {
        const on = key === "state" ? view === "Overview" : view === "Areas" && (key === "lga" ? scope === "state" || scope === "lga" : scope === key);
        return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => {
          setView(key === "state" ? "Overview" : "Areas");
          // Ward and unit need a local government: start with one that has results.
          if ((key === "ward" || key === "unit") && !lga) setLga((lgas.find(item => item.submitted_polling_units > 0) ?? lgas[0])?.lga ?? "");
          go(key === "ward" || key === "unit" ? key : "state");
        }} style={[s.tab, on && s.tabOn]}>
          <Text style={[s.tabText, ink, on && { color: "#ffffff" }]}>{title}</Text>
        </Pressable>;
      })}
    </View>

    {view === "Areas" && (scope === "ward" || scope === "unit") ? <View style={{ gap: 8 }}>
      {([
        ["Local government", lgas.map(item => ({ key: item.lga, name: item.lga, on: item.lga.toLowerCase() === lga.toLowerCase(), pick: () => { setLga(item.lga); setArea(null); setWardId(0); setUnitId(0); } }))],
        ["Ward", (current?.wards ?? []).map(item => ({ key: String(item.id), name: pretty(item.name), on: item.id === ward?.id, pick: () => { setWardId(item.id); setUnitId(0); } }))],
        ["Polling unit", scope === "unit" ? (ward?.units ?? []).map(item => ({ key: String(item.id), name: pretty(item.name), on: item.id === unit?.id, pick: () => { setWardId(ward!.id); setUnitId(item.id); } })) : []],
      ] as const).map(([title, options]) => options.length ? <View key={title} style={{ gap: 4 }}>
        <Text style={[s.small, muted]}>{title}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {[...options].sort((a, b) => Number(b.on) - Number(a.on)).map(option => <Pressable key={option.key} accessibilityRole="button" accessibilityState={{ selected: option.on }} onPress={option.pick} style={[card, { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 36, justifyContent: "center" }, option.on && { backgroundColor: C.primary, borderColor: C.primary }]}>
            <Text style={[s.small, ink, option.on && { color: "#FFFFFF", fontFamily: "RobotoBold" }]}>{option.name}</Text>
          </Pressable>)}
        </ScrollView>
      </View> : null)}
    </View> : null}

    {loading && !data ? <ActivityIndicator color={C.primary} style={s.wait} />
      : error && !data ? <View style={[s.card, card]}><Text style={[s.body, muted]}>{error}</Text><Pressable onPress={onRetry} style={s.button}><Text style={s.buttonText}>Retry</Text></Pressable></View>
      : scope !== "state" && !lga ? <View style={[s.card, card]}><Text style={[s.body, muted]}>Choose a local government from the LGA tab.</Text></View>
      : waiting ? (areaError ? <View style={[s.card, card]}><Text style={[s.body, muted]}>{areaError}</Text></View> : <ActivityIndicator color={C.primary} style={s.wait} />)
      : view === "Overview" ? <>
        {(() => {
          const details = (party: string) => ({ candidate: candidateRoster.find(item => code(item[1]) === code(party))?.[0], logo: partyLogoUrls[code(party)], share: votes ? (rows.find(row => row.party === party)?.votes ?? 0) / votes * 100 : 0 });
          const first = rows[0];
          const ahead = first && !tied ? details(first.party) : null;
          const others = ahead ? rows.slice(1) : rows;
          const early = total > 0 && reported / total < 0.5;
          return <>
            {ahead ? <Pressable accessibilityRole="button" accessibilityHint="Opens candidate details" onPress={() => setPicked(first.party)} style={[s.card, card]}>
              <Text style={[s.small, muted]}>Leading</Text>
              <View style={s.leaderTop}>
                {ahead.logo ? <Image source={{ uri: ahead.logo }} resizeMode="contain" style={s.logo} /> : null}
                <View style={{ flex: 1 }}><Text style={[s.leaderName, ink]}>{ahead.candidate ?? label(first.party)}</Text><Text style={[s.small, muted]}>{label(first.party)}</Text></View>
              </View>
              <View style={s.coverageLine}><Text style={[s.big, ink]}>{num(first.votes)}</Text><Text style={[s.leaderName, ink]}>{ahead.share.toFixed(1)}%</Text></View>
              <View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: `${ahead.share}%`, backgroundColor: partyColor(first.party) }]} /></View>
              <Text style={[s.small, muted]}>{rows.length > 1 ? num(first.votes - rows[1].votes) + " votes ahead of " + label(rows[1].party) : "No votes reported for other parties"}</Text>
            </Pressable> : null}
            <View style={s.warn}><Text style={s.warnText}>{(early ? "Early count: " : "") + num(reported) + " of " + num(total) + " polling units reported." + (reported < total ? " The lead can change." : "")}</Text></View>
            <View style={[s.card, card]}>
              {!rows.length ? <Text style={[s.body, muted]}>No votes reported yet.</Text> : null}
              {tied ? <Text style={[s.section, ink]}>The top parties are tied</Text> : null}
              {others.map((row, index) => { const info = details(row.party); return <Pressable key={row.party} accessibilityRole="button" accessibilityHint="Opens candidate details" onPress={() => setPicked(row.party)} style={[s.party, index > 0 && line]}>
                {info.logo ? <Image source={{ uri: info.logo }} resizeMode="contain" style={s.logo} /> : <View style={[s.logo, { backgroundColor: soft }]} />}
                <View style={{ flex: 1, gap: 4 }}><Text style={[s.section, ink]}>{label(row.party)}</Text>{info.candidate ? <Text numberOfLines={1} style={[s.small, muted]}>{info.candidate}</Text> : null}<View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: `${info.share}%`, backgroundColor: partyColor(row.party) }]} /></View></View>
                <View style={s.figures}><Text style={[s.section, ink]}>{num(row.votes)}</Text><Text style={[s.small, muted]}>{info.share.toFixed(1)}%</Text></View>
              </Pressable>; })}
            </View>
            <Text style={[s.small, muted, { textAlign: "center" }]}>{num(votes)} votes reported{data?.last_updated ? " · updated " + new Date(data.last_updated).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : ""}</Text>
          </>;
        })()}
        <Text style={[s.small, muted, { textAlign: "center" }]}>Unofficial. Only INEC declares official results.</Text>
        <ResultsAnalysis api={api} electionId={electionId} lgas={lgas} dark={dark} onOpen={next => { setLga(next); setArea(null); setWardId(0); setUnitId(0); setView("Areas"); go("lga"); }} />
      </>
      : view === "Areas" && scope === "state" ? <>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search local governments" placeholderTextColor={muted.color} style={[s.search, ink, card]} />
        {items.some(item => item.done) ? <>
          <Text style={[s.section, ink]}>With results</Text>
          {items.filter(item => item.done).map(item => { const top = leaders[item.key]; return <Pressable key={item.key} accessibilityRole="button" onPress={item.open} style={[s.card, card, s.result]}>
            <View style={[s.stripe, { backgroundColor: top?.party ? partyColor(top.party) : card.borderColor }]} />
            <View style={{ flex: 1 }}>
              <Text style={[s.rowName, ink]}>{pretty(item.name)}</Text>
              {top?.votes ? <Text style={[s.small, muted]}>{top.party ? label(top.party) + " ahead with " + num(top.votes) + " votes" : "Top parties tied"}</Text> : null}
              <Text style={[s.small, muted]}>{num(item.done)} of {num(item.all)} units reported</Text>
            </View>
            <Feather name="chevron-right" size={17} color={muted.color} />
          </Pressable>; })}
        </> : null}
        {items.some(item => !item.done) ? <>
          <Text style={[s.section, ink]}>Awaiting results</Text>
          <View style={s.grid}>{items.filter(item => !item.done).map(item => <Pressable key={item.key} accessibilityRole="button" onPress={item.open} style={[s.tile, card]}>
            <Text style={[s.rowName, ink]}>{pretty(item.name)}</Text>
            <Text style={[s.small, muted]}>{num(item.all)} units</Text>
          </Pressable>)}</View>
        </> : null}
        {!items.length ? <Text style={[s.body, muted]}>Nothing matches this search.</Text> : null}
        <Text style={[s.small, muted, { textAlign: "center" }]}>Unofficial. Only INEC declares official results.</Text>
      </>
      : view === "Areas" && (scope === "lga" || scope === "ward") ? <>
        <Pressable accessibilityRole="button" onPress={() => go(scope === "ward" ? "lga" : "state")} style={s.backRow}><Feather name="chevron-left" size={18} color={C.primary} /><Text style={s.moreText}>{scope === "ward" ? "Wards" : "All local governments"}</Text></Pressable>
        <View style={[s.card, card]}>
          {rows.length ? <>
            <Pressable accessibilityRole="button" accessibilityHint="Opens candidate details" disabled={tied} onPress={() => setPicked(rows[0].party)} style={s.coverageLine}>
              <View style={{ flex: 1 }}><Text style={[s.small, muted]}>{tied ? "Top parties" : "Leading"}</Text><Text style={[s.leaderName, ink]}>{tied ? "Tied" : label(rows[0].party)}</Text></View>
              <View style={s.figures}><Text style={[s.leaderName, ink]}>{num(rows[0].votes)}</Text><Text style={[s.small, muted]}>{(rows[0].votes / votes * 100).toFixed(1)}%</Text></View>
            </Pressable>
            <View style={s.shares}>{rows.map((row, index) => <View key={row.party} style={{ flex: row.votes, backgroundColor: partyColor(row.party) }} />)}</View>
            <View style={s.legend}>{rows.map((row, index) => <Pressable key={row.party} accessibilityRole="button" onPress={() => setPicked(row.party)} style={s.legendItem}><View style={[s.dot, { backgroundColor: partyColor(row.party) }]} /><Text style={[s.small, ink]}>{label(row.party)} {num(row.votes)}</Text></Pressable>)}</View>
          </> : <Text style={[s.body, muted]}>No votes reported yet.</Text>}
          <Text style={[s.small, muted]}>{(total && reported / total < 0.5 ? "Early count: " : "") + num(reported) + " of " + num(total) + " polling units reported"}</Text>
        </View>
        {current ? <Turnout parties dark={dark} units={current.wards.filter(item => (scope as string) === "lga" || item.id === ward?.id).flatMap(item => item.units.filter(one => (scope as string) !== "unit" || one.id === unit?.id).map(one => ({ ...one, lga, ward: item.name })))} /> : null}
        <TextInput value={query} onChangeText={setQuery} placeholder={scope === "lga" ? "Search wards" : "Search polling units"} placeholderTextColor={muted.color} style={[s.search, ink, card]} />
        {items.some(item => item.done) ? <>
          <Text style={[s.section, ink]}>{scope === "lga" ? "Wards with results" : "Polling units with results"}</Text>
          {items.filter(item => item.done).map(item => <Pressable key={item.key} accessibilityRole="button" onPress={item.open} style={[s.card, card, s.result]}>
            <View style={{ flex: 1 }}><Text style={[s.rowName, ink]}>{pretty(item.name)}</Text><Text style={[s.small, muted]}>{item.sub}</Text></View>
            {scope === "lga" ? <Text style={[s.small, { color: C.primary }]}>{num(item.done)} of {num(item.all)}</Text> : null}
            <Feather name="chevron-right" size={17} color={muted.color} />
          </Pressable>)}
        </> : null}
        {items.some(item => !item.done) ? <>
          <Text style={[s.section, ink]}>Awaiting results</Text>
          <View style={s.grid}>{items.filter(item => !item.done).map(item => <Pressable key={item.key} accessibilityRole="button" onPress={item.open} style={[s.tile, card]}>
            <Text style={[s.rowName, ink]}>{pretty(item.name)}</Text>
            <Text style={[s.small, muted]}>{scope === "lga" ? num(item.all) + " units" : item.sub}</Text>
          </Pressable>)}</View>
        </> : null}
        {!items.length ? <Text style={[s.body, muted]}>Nothing matches this search.</Text> : null}
        <Text style={[s.small, muted, { textAlign: "center" }]}>Unofficial. Only INEC declares official results.</Text>
      </>
      : view === "Areas" && scope === "unit" ? <>
        <Pressable accessibilityRole="button" onPress={() => go("ward")} style={s.backRow}><Feather name="chevron-left" size={18} color={C.primary} /><Text style={s.moreText}>Polling units</Text></Pressable>
        <Text style={[s.small, muted]}>{[unit?.code, pretty(ward?.name), lga].filter(Boolean).join(" · ")}</Text>
        <View style={[s.card, card]}>
          <View style={s.coverageLine}><Text style={[s.section, ink]}>{num(votes)} votes</Text><Text style={[s.small, muted]}>{reported ? "Submitted, unofficial" : "Not submitted"}</Text></View>
          {rows.map((row, index) => <Pressable key={row.party} accessibilityRole="button" accessibilityHint="Opens candidate details" onPress={() => setPicked(row.party)} style={[{ gap: 6, paddingVertical: 8 }, line]}>
            <View style={s.coverageLine}><Text style={[s.section, ink]}>{label(row.party) + (index === 0 && !tied ? " · leading" : "")}</Text><Text style={[s.section, ink]}>{num(row.votes)} · {(row.votes / votes * 100).toFixed(1)}%</Text></View>
            <View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: `${row.votes / votes * 100}%`, backgroundColor: partyColor(row.party) }]} /></View>
          </Pressable>)}
        </View>
        <View style={s.grid}>{([["Accredited voters", unit?.accredited_voters], ["Rejected votes", unit?.rejected_votes]] as const).map(([title, value]) => <View key={title} style={[s.tile, card]}><Text style={[s.small, muted]}>{title}</Text><Text style={[s.leaderName, ink]}>{value == null ? "—" : num(value)}</Text></View>)}</View>
        {current ? <Turnout parties dark={dark} units={current.wards.filter(item => (scope as string) === "lga" || item.id === ward?.id).flatMap(item => item.units.filter(one => (scope as string) !== "unit" || one.id === unit?.id).map(one => ({ ...one, lga, ward: item.name })))} /> : null}
        {unit?.evidence_ids?.length ? unit.evidence_ids.map(id => <Pressable key={id} accessibilityRole="imagebutton" accessibilityLabel="Enlarge result sheet" onPress={() => setSheet(id)}><Image source={{ uri: api + "/api/public/result-evidence/" + id + "/sheet" }} resizeMode="contain" style={[s.sheet, { backgroundColor: soft }]} /></Pressable>)
          : <View style={s.warn}><Text style={s.warnText}>No result sheet photo yet, so these figures can’t be checked against the sheet.</Text></View>}
        <Modal visible={sheet !== null} transparent onRequestClose={() => setSheet(null)}>
          <Pressable accessibilityLabel="Close result sheet" onPress={() => setSheet(null)} style={s.viewer}>{sheet !== null ? <Image source={{ uri: api + "/api/public/result-evidence/" + sheet + "/sheet" }} resizeMode="contain" style={{ width: "100%", height: "100%" }} /> : null}</Pressable>
        </Modal>
        <Text style={[s.small, muted, { textAlign: "center" }]}>Only INEC declares official results.</Text>
      </>
      : <>
        {view === "Areas" && scope !== "state" ? <Pressable accessibilityRole="button" onPress={() => go(scope === "unit" ? "ward" : scope === "ward" ? "lga" : "state")} style={s.more}><Text style={s.moreText}>{"Back to " + (scope === "unit" ? "polling units" : scope === "ward" ? "wards" : "all local governments")}</Text></Pressable> : null}
        {view === "Areas" && scope === "state" ? null : <View style={[s.card, card]}>
          {scope === "unit" ? <Text style={[s.section, ink]}>{reported ? "Result submitted" : "Result not submitted"}</Text> : null}
          <Text style={[s.small, muted]}>Total votes reported</Text>
          <Text style={[s.big, ink]}>{num(votes)}</Text>
          {scope !== "unit" ? <Text style={[s.section, ink]}>{num(reported)} of {num(total)} polling {total === 1 ? "unit" : "units"} reported</Text> : null}
          {scope === "state" && data?.last_updated ? <Text style={[s.small, muted]}>Updated {new Date(data.last_updated).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</Text> : null}
        </View>}

        {(() => {
          const standings = <>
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
                <View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: `${share}%`, backgroundColor: partyColor(row.party) }]} /></View>
              </View>
              <View style={s.figures}><Text style={[s.section, ink]}>{num(row.votes)}</Text><Text style={[s.small, muted]}>{share.toFixed(1)}%</Text></View>
              <Feather name="chevron-right" size={17} color={muted.color} />
            </Pressable>;
          })}
          {rows.length > 5 && <Pressable onPress={() => setShowAll(!showAll)} style={s.more}><Text style={s.moreText}>{showAll ? "Show Fewer" : "See All " + rows.length + " parties"}</Text></Pressable>}
        </View>

          </>;
          const detail = <>
        {scope === "unit" && <View style={[s.card, card]}>
          <Text style={[s.section, ink]}>Result Sheet</Text>
          {unit?.evidence_ids?.length ? unit.evidence_ids.map(id => <Image key={id} source={{ uri: api + "/api/public/result-evidence/" + id + "/sheet" }} resizeMode="contain" style={[s.sheet, { backgroundColor: soft }]} />)
            : <Text style={[s.body, muted]}>No photo yet.</Text>}
        </View>}

        {list && <View style={[s.card, card]}>
          <View style={s.coverageLine}><Text style={[s.section, ink]}>{list.title}</Text><Text style={[s.small, muted]}>{num(list.items.filter(item => item.done).length)} of {num(list.items.length)} reporting</Text></View>
          <TextInput value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={muted.color} style={[s.search, ink, { borderColor: card.borderColor }]} />
          {items.map((item, index) => <Pressable key={item.key} accessibilityRole="button" onPress={item.open} style={({ pressed }) => [index > 0 && line, { paddingVertical: 12, gap: 8 }, pressed && { opacity: 0.6 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}><Text style={[s.rowName, ink, { fontSize: 14 }]}>{pretty(item.name)}</Text>{item.sub ? <Text style={[s.small, muted]}>{item.sub}</Text> : null}</View>
              <Text style={[s.small, item.done ? { color: C.primary, fontFamily: "RobotoBold" } : muted]}>{scope === "ward" ? (item.done ? "Submitted" : "Awaiting") : num(item.done) + " of " + num(item.all) + " units"}</Text>
              <Feather name="chevron-right" size={17} color={muted.color} />
            </View>
            {scope !== "ward" ? <View style={[s.track, { backgroundColor: soft }]}><View style={[s.fill, { width: item.done ? `${Math.max(2, item.done / item.all * 100)}%` : 0, backgroundColor: C.primary }]} /></View> : null}
          </Pressable>)}
          {!items.length && <Text style={[s.body, muted]}>Nothing matches this search.</Text>}
        </View>}

          </>;
          return scope === "state" ? detail : <>{detail}{standings}</>;
        })()}

        <Text style={[s.small, muted, { textAlign: "center" }]}>Only INEC declares official results.</Text>
      </>}
    {/* Drawn off screen, and only used to make the shared picture. */}
    <View ref={picture} collapsable={false} style={s.picture}>
      <Text style={s.pictureBrand}>PollEye · Unofficial result</Text>
      <Text style={s.pictureTitle}>{name}</Text>
      <Text style={s.pictureSmall}>{data?.election?.name ?? "Rivers State Election"}</Text>
      {!rows.length ? <Text style={s.pictureParty}>No votes reported yet.</Text> : null}
      {rows.slice(0, 6).map((row, index) => <View key={row.party} style={{ gap: 4 }}>
        <View style={s.coverageLine}><Text style={s.pictureParty}>{label(row.party)}</Text><Text style={s.pictureParty}>{num(row.votes)} ({(row.votes / votes * 100).toFixed(1)}%)</Text></View>
        <View style={[s.track, { backgroundColor: "#E5EAF0" }]}><View style={[s.fill, { width: `${row.votes / votes * 100}%`, backgroundColor: partyColor(row.party) }]} /></View>
      </View>)}
      <Text style={s.pictureSmall}>{num(votes)} votes · {num(reported)} of {num(total)} polling units reported</Text>
      <Text style={s.pictureSmall}>As of {new Date().toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}. Only INEC declares official results.</Text>
    </View>
    <CandidateDetail api={api} dark={dark} electionId={electionId} electionName={data?.election?.name} party={picked} candidateRoster={candidateRoster} onClose={() => setPicked(null)} />
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 72, gap: 14, flexGrow: 1 },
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
  big: { fontSize: 38, lineHeight: 46, fontFamily: "RobotoBold", fontVariant: ["tabular-nums"] },
  shareIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  leaderTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  leaderName: { fontSize: 19, lineHeight: 25, fontFamily: "RobotoBold" },
  coverageLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  warn: { backgroundColor: "#FEF3C7", borderRadius: 12, padding: 12 },
  warnText: { color: "#7C4A03", fontSize: 13, lineHeight: 19 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36 },
  shares: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", gap: 2 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  result: { flexDirection: "row", alignItems: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  tile: { width: "48.5%", borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  picture: { position: "absolute", left: -10000, top: 0, width: 360, padding: 20, gap: 12, backgroundColor: "#ffffff" },
  pictureBrand: { fontSize: 13, fontFamily: "RobotoBold", color: "#B4303E" },
  pictureTitle: { fontSize: 24, lineHeight: 30, fontFamily: "RobotoBold", color: "#132440" },
  pictureParty: { fontSize: 15, fontFamily: "RobotoBold", color: "#132440" },
  pictureSmall: { fontSize: 12, lineHeight: 17, color: "#475569" },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", padding: 12 },
  stripe: { width: 5, alignSelf: "stretch", borderRadius: 3 },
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
  rowName: { fontSize: 13, fontFamily: "RobotoBold" },
  button: { minHeight: 48, borderRadius: 13, backgroundColor: C.primary, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#ffffff", fontSize: 14, fontFamily: "RobotoBold" },
});
