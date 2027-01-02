import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "./text";
import { C } from "./brand";
import { partyColor } from "./partyColors";
import { formatVoters, unitVoters } from "../../../frontend/src/constants/registeredVoters";

export type TurnoutUnit = { lga: string; ward: string; code: string; result_status: string; accredited_voters?: number | null; valid_votes?: number | null; rejected_votes?: number | null; party_totals?: { party: string; votes: number }[] };

const add = (units: TurnoutUnit[]) => {
  let registered = 0, accredited = 0, cast = 0, counted = 0, overAccredited = 0, overVoted = 0;
  units.forEach(unit => {
    const register = unitVoters(unit.lga, unit.ward, unit.code);
    // Only reported units with all three figures are compared, so an early count is not read as low turnout.
    if (unit.result_status !== "submitted" || !register || unit.accredited_voters == null || unit.valid_votes == null) return;
    const votes = unit.valid_votes + (unit.rejected_votes ?? 0);
    counted++; registered += register; accredited += unit.accredited_voters; cast += votes;
    if (unit.accredited_voters > register) overAccredited++;
    if (votes > unit.accredited_voters) overVoted++;
  });
  return { registered, accredited, cast, counted, overAccredited, overVoted };
};
const pct = (part: number, whole: number) => (whole ? (part / whole * 100).toFixed(1) : "0.0") + "%";

export default function Turnout({ units, dark, parties }: { units: TurnoutUnit[]; dark: boolean; parties?: boolean }) {
  const ink = { color: dark ? "#edf3fa" : C.header };
  const muted = { color: dark ? "#aab8ca" : "#64748b" };
  const card = { backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#e5eaf0" };
  const all = add(units);
  // NDC, ADC and APC compared, with shares out of every party's votes.
  const rows = units.filter(unit => unit.result_status === "submitted").flatMap(unit => unit.party_totals ?? []);
  const votes = rows.reduce((sum, row) => sum + row.votes, 0);
  const compared = ["NDC", "ADC", "APC"].map(party => ({ party, votes: rows.filter(row => row.party.trim().toUpperCase() === party).reduce((sum, row) => sum + row.votes, 0) })).sort((a, b) => b.votes - a.votes);
  const bar = (title: string, value: number, of: string, whole: number) => <View style={{ gap: 5 }}>
    <View style={s.line}><Text style={[s.small, ink]}>{title}</Text><Text style={[s.value, ink]}>{formatVoters(value)}</Text></View>
    <View style={[s.track, { backgroundColor: card.borderColor }]}><View style={[s.track, { width: `${Math.min(100, whole ? value / whole * 100 : 0)}%`, backgroundColor: C.primary }]} /></View>
    {of ? <Text style={[s.small, muted]}>{pct(value, whole)} of {of}</Text> : null}
  </View>;

  return <>
    {parties && votes ? <View style={[s.card, card]}>
      <Text style={[s.title, ink]}>NDC, ADC and APC</Text>
      {compared.map(row => <View key={row.party} style={{ gap: 5 }}>
        <View style={s.line}><Text style={[s.small, ink]}>{row.party}</Text><Text style={[s.value, ink]}>{formatVoters(row.votes)} ({pct(row.votes, votes)})</Text></View>
        <View style={[s.track, { backgroundColor: card.borderColor }]}><View style={[s.track, { width: `${row.votes / votes * 100}%`, backgroundColor: partyColor(row.party) }]} /></View>
      </View>)}
      <Text style={[s.small, muted]}>{compared[0].votes > compared[1].votes ? compared[0].party + " ahead of " + compared[1].party + " by " + formatVoters(compared[0].votes - compared[1].votes) : compared[0].votes ? "Tied at the top" : "No votes for these three yet"}</Text>
    </View> : null}
    <View style={[s.card, card]}>
    <Text style={[s.title, ink]}>Registered, accredited and votes</Text>
    {!all.counted ? <Text style={[s.small, muted]}>No reported unit has enough figures to compare yet.</Text> : <>
      <Text style={[s.small, muted]}>From {formatVoters(all.counted)} reported polling {all.counted === 1 ? "unit" : "units"} with complete figures.</Text>
      {bar("Registered voters", all.registered, "", all.registered)}
      {bar("Accredited voters", all.accredited, "registered", all.registered)}
      {bar("Votes cast", all.cast, "accredited", all.accredited)}
      <Text style={[s.small, muted]}>Votes cast are {pct(all.cast, all.registered)} of registered voters.</Text>
      {all.overAccredited ? <Text style={s.warn}>Accredited voters exceed registered voters in {all.overAccredited} {all.overAccredited === 1 ? "unit" : "units"}.</Text> : null}
      {all.overVoted ? <Text style={s.warn}>Votes cast exceed accredited voters in {all.overVoted} {all.overVoted === 1 ? "unit" : "units"}.</Text> : null}
    </>}
    </View>
  </>;
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  title: { fontSize: 15, fontFamily: "RobotoBold" },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  value: { fontSize: 14, fontFamily: "RobotoBold" },
  small: { fontSize: 12, lineHeight: 17 },
  track: { height: 7, borderRadius: 6, overflow: "hidden" },
  warn: { fontSize: 12, lineHeight: 17, color: "#B4303E", fontFamily: "RobotoBold" },
});
