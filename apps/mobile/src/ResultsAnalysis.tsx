import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./text";
import { C } from "./brand";
import { partyColor } from "./partyColors";
import { pretty } from "./names";
import Turnout from "./Turnout";

type Row = { party: string; votes: number };
type Unit = { code: string; name: string; result_status: string; accredited_voters?: number | null; valid_votes?: number | null; rejected_votes?: number | null; party_totals?: Row[] };
type Lga = { lga: string; total_polling_units: number; submitted_polling_units: number };
type Area = { lga: string; wards: { name: string; units: Unit[] }[] };

// Rivers State's three senatorial districts. Names are compared without spaces, slashes or doubled letters.
const key = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "").replace(/(.)\1/g, "$1");
const DISTRICTS: [string, string[]][] = [
  ["Rivers East", ["Emohua", "Emuoha", "Etche", "Ikwerre", "Obio/Akpor", "Ogu/Bolo", "Okrika", "Omuma", "Port Harcourt"]],
  ["Rivers South East", ["Andoni", "Eleme", "Gokana", "Khana", "Opobo/Nkoro", "Oyigbo", "Tai"]],
  ["Rivers West", ["Abua/Odual", "Ahoada East", "Ahoada West", "Akuku Toru", "Asari Toru", "Bonny", "Degema", "Ogba/Egbema/Ndoni"]],
];
const num = (value: number) => value.toLocaleString("en-NG");
const pct = (part: number, whole: number) => (whole ? (part / whole * 100).toFixed(1) : "0.0") + "%";
const total = (rows: Row[]) => rows.reduce((all, row) => all + row.votes, 0);
const tally = (units: Unit[]): Row[] => {
  const map = new Map<string, number>();
  units.forEach(unit => { if (unit.result_status === "submitted") unit.party_totals?.forEach(row => map.set(row.party, (map.get(row.party) ?? 0) + row.votes)); });
  return [...map].map(([party, votes]) => ({ party, votes })).filter(row => row.votes > 0).sort((a, b) => b.votes - a.votes);
};
// Only these parties are compared. Shares are still out of every party's votes.
const COMPARED = ["NDC", "ADC", "APC"];
const compare = (units: Unit[]): Row[] => {
  const rows = tally(units);
  return COMPARED.map(party => ({ party, votes: rows.filter(row => row.party.trim().toUpperCase() === party).reduce((n, row) => n + row.votes, 0) })).sort((a, b) => b.votes - a.votes);
};
const winner = (rows: Row[]) => rows.length && (rows.length < 2 || rows[0].votes > rows[1].votes) ? rows[0].party : "";
const led = (groups: Unit[][]) => {
  const map = new Map<string, number>();
  groups.forEach(units => { const party = winner(compare(units)); if (party) map.set(party, (map.get(party) ?? 0) + 1); });
  return [...map].sort((a, b) => b[1] - a[1]).map(([party, count]) => party + " " + count).join(", ") || "None yet";
};

export default function ResultsAnalysis({ api, electionId, lgas, dark, onOpen }: { api: string; electionId?: number; lgas: Lga[]; dark: boolean; onOpen: (lga: string) => void }) {
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const wanted = lgas.filter(item => item.submitted_polling_units > 0).map(item => item.lga).join("|");
  useEffect(() => {
    let active = true;
    setFailed(false);
    Promise.all((wanted ? wanted.split("|") : []).map(lga => fetch(api + "/api/public/lga-geography?lga=" + encodeURIComponent(lga) + (electionId ? "&election_id=" + electionId : "")).then(r => { if (!r.ok) throw new Error(); return r.json(); })))
      .then(next => { if (active) setAreas(next); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [api, electionId, wanted, attempt]);

  const ink = { color: dark ? "#edf3fa" : C.header };
  const muted = { color: dark ? "#aab8ca" : "#64748b" };
  const card = { backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#e5eaf0" };
  const fact = (title: string, value: string) => <View key={title} style={[s.fact, { borderTopColor: card.borderColor }]}><Text style={[s.small, muted]}>{title}</Text><Text style={[s.value, ink]}>{value}</Text></View>;

  if (failed) return <Pressable onPress={() => setAttempt(attempt + 1)} style={[s.card, card]}><Text style={[s.value, ink]}>Analysis could not be loaded. Tap to retry.</Text></Pressable>;
  if (!areas) return <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />;

  const unitsOf = (area: Area) => area.wards.flatMap(ward => ward.units);
  const all = areas.flatMap(unitsOf);
  const sent = all.filter(unit => unit.result_status === "submitted");
  if (!sent.length) return <View style={[s.card, card]}><Text style={[s.value, ink]}>Analysis appears once results are reported.</Text></View>;
  const top = winner(compare(all));
  const contests = areas.map(area => { const rows = compare(unitsOf(area)); const votes = total(tally(unitsOf(area))); return { name: area.lga, share: votes ? (rows.find(row => row.party === top)?.votes ?? 0) / votes : 0, gap: total(rows) ? (rows[0].votes - rows[1].votes) / votes : null }; }).filter(item => item.gap !== null);
  const strongest = [...contests].sort((a, b) => b.share - a.share)[0];
  const closest = [...contests].sort((a, b) => a.gap! - b.gap!)[0];
  const counted = sent.filter(unit => unit.accredited_voters);
  const accredited = counted.reduce((n, unit) => n + unit.accredited_voters!, 0);
  const rejected = counted.reduce((n, unit) => n + (unit.rejected_votes ?? 0), 0);
  const cast = counted.reduce((n, unit) => n + (unit.valid_votes ?? 0), 0) + rejected;
  const flagged = sent.flatMap(unit => {
    const valid = unit.valid_votes ?? 0;
    const problem = unit.accredited_voters != null && valid + (unit.rejected_votes ?? 0) > unit.accredited_voters ? "more votes than accredited voters"
      : unit.party_totals?.length && total(unit.party_totals) !== valid ? "party votes do not add up to valid votes" : "";
    return problem ? [{ unit, problem }] : [];
  });

  return <>
    <Text style={[s.title, ink]}>Senatorial districts</Text>
    <Text style={[s.small, muted]}>Comparing NDC, ADC and APC. Percentages are of all votes, including other parties.</Text>
    {DISTRICTS.map(([district, names]) => {
      const keys = names.map(key);
      const listed = lgas.filter(item => keys.includes(key(item.lga)));
      const mine = areas.filter(area => keys.includes(key(area.lga)));
      const rows = compare(mine.flatMap(unitsOf));
      const votes = total(tally(mine.flatMap(unitsOf)));
      const reported = listed.reduce((n, item) => n + item.submitted_polling_units, 0);
      const units = listed.reduce((n, item) => n + item.total_polling_units, 0);
      return <View key={district} style={[s.card, card]}>
        <View style={s.line}><Text style={[s.title, ink]}>{district}</Text>{winner(rows) ? <Text style={[s.badge, { backgroundColor: partyColor(rows[0].party) }]}>{rows[0].party} leads</Text> : null}</View>
        <Text style={[s.small, muted]}>{num(reported)} of {num(units)} polling units reported ({pct(reported, units)})</Text>
        {rows.map(row => <View key={row.party} style={{ gap: 3 }}>
          <View style={s.line}><Text style={[s.small, ink]}>{row.party}</Text><Text style={[s.small, ink]}>{num(row.votes)} ({pct(row.votes, votes)})</Text></View>
          <View style={[s.track, { backgroundColor: card.borderColor }]}><View style={[s.track, { width: `${votes ? row.votes / votes * 100 : 0}%`, backgroundColor: partyColor(row.party) }]} /></View>
        </View>)}
        {total(rows) ? fact("Margin", winner(rows) ? rows[0].party + " by " + num(rows[0].votes - rows[1].votes) : "Tied") : null}
        {total(rows) ? fact("LGAs led", led(mine.map(unitsOf))) : null}
        <View style={s.chips}>{listed.map(item => <Pressable key={item.lga} accessibilityRole="button" onPress={() => onOpen(item.lga)} style={[s.chip, { borderColor: item.submitted_polling_units ? C.primary : card.borderColor }]}><Text style={[s.small, item.submitted_polling_units ? ink : muted]}>{pretty(item.lga)}</Text></Pressable>)}</View>
      </View>;
    })}
    <Text style={[s.title, ink]}>Across the state</Text>
    <View style={s.grid}>
      {([
        ["LGAs led", led(areas.map(unitsOf))],
        ["Wards led", led(areas.flatMap(area => area.wards.map(ward => ward.units)))],
        ["Polling units led", led(sent.map(unit => [unit]))],
        top && strongest ? ["Strongest LGA for " + top, pretty(strongest.name) + ", " + pct(strongest.share, 1)] : null,
        closest ? ["Closest LGA contest", pretty(closest.name) + ", " + (closest.gap! * 100).toFixed(1) + " points"] : null,
        accredited ? ["Accredited voters who voted", pct(cast, accredited)] : null,
        cast ? ["Rejected votes", pct(rejected, cast)] : null,
      ].filter(Boolean) as string[][]).map(([title, value]) => <View key={title} style={[s.tile, card]}>
        <Text style={[s.small, muted]}>{title}</Text><Text style={[s.figure, ink]}>{value}</Text>
      </View>)}
    </View>
    <Turnout dark={dark} byLga units={areas.flatMap(area => area.wards.flatMap(ward => ward.units.map(unit => ({ ...unit, lga: area.lga, ward: ward.name }))))} />
    <Text style={[s.title, ink]}>Figures to check</Text>
    <View style={[s.card, card]}>
      {!flagged.length ? <Text style={[s.small, muted]}>No arithmetic problems found in reported units. This does not verify the results.</Text>
        : flagged.slice(0, 10).map(({ unit, problem }) => fact(pretty(unit.name) + " (" + unit.code + ")", problem))}
      {flagged.length > 10 ? <Text style={[s.small, muted]}>And {num(flagged.length - 10)} more units.</Text> : null}
    </View>
  </>;
}

const s = StyleSheet.create({
  title: { fontSize: 16, fontFamily: "RobotoBold", marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  value: { fontSize: 14, fontFamily: "RobotoBold" },
  small: { fontSize: 12, lineHeight: 17 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  badge: { color: "#FFFFFF", fontSize: 11, fontFamily: "RobotoBold", borderRadius: 8, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "45%", borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  figure: { fontSize: 16, lineHeight: 22, fontFamily: "RobotoBold" },
  track: { height: 6, borderRadius: 6, overflow: "hidden" },
  fact: { borderTopWidth: 1, paddingTop: 8, gap: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
});
