import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { partyLogoUrls } from "./partyLogoUrls";
import { partyColor } from "../../../frontend/src/constants/partyColors";

type Count = { leading: number; reported: number; total: number };
type Standing = {
  votes: number; share_percent: number; position: number | null; tied: boolean; parties_with_votes: number;
  polling_units: Count; wards: Count; lgas: Count & { with_25_percent: number };
};
type Props = {
  api: string; dark: boolean; electionId?: number; electionName?: string; party: string | null;
  candidateRoster: readonly (readonly [string, string, string])[]; onClose: () => void;
};

const PARTY_NAMES: Record<string, string> = {
  A: "Accord", AA: "Action Alliance", AAC: "African Action Congress", ADC: "African Democratic Congress",
  ADP: "Action Democratic Party", APC: "All Progressives Congress", APGA: "All Progressives Grand Alliance",
  APM: "Allied Peoples Movement", APP: "Action Peoples Party", BP: "Boot Party", DLA: "Democratic Leadership Alliance",
  LP: "Labour Party", NDC: "Nigeria Democratic Congress", NDP: "National Democratic Party",
  NNPP: "New Nigeria Peoples Party", NRM: "National Rescue Movement", PDP: "Peoples Democratic Party",
  PRP: "Peoples Redemption Party", SDP: "Social Democratic Party", YP: "Youth Party",
  YPP: "Young Progressives Party", ZLP: "Zenith Labour Party",
};

const num = (value: number) => Number(value || 0).toLocaleString("en-NG");
const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");

export default function CandidateDetail({ api, dark, electionId, electionName, party, candidateRoster, onClose }: Props) {
  const [standing, setStanding] = useState<Standing | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const code = party?.trim().toUpperCase() ?? "";

  useEffect(() => {
    setStanding(null);
    setFailed(false);
    if (!code || !electionId) return;
    let active = true;
    fetch(api + "/api/public/candidate-standing?election_id=" + electionId + "&party=" + encodeURIComponent(code))
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(next => { if (active) setStanding(next); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [api, code, electionId, attempt]);

  if (!party) return null;

  const entry = candidateRoster.find(item => item[1].toUpperCase() === code);
  const partyName = code === "A" ? "Accord" : PARTY_NAMES[code] ? PARTY_NAMES[code] + " (" + code + ")" : code;
  const logo = partyLogoUrls[code];
  const presidential = !!electionName?.toLowerCase().includes("president");
  const ink = { color: dark ? "#edf3fa" : "#132440" };
  const muted = { color: dark ? "#aab8ca" : "#64748b" };
  const card = { backgroundColor: dark ? "#172235" : "#ffffff", borderColor: dark ? "#29384d" : "#e5eaf0" };
  const page = dark ? "#0b1220" : "#ffffff";

  const fact = (title: string, value: string, note: string) => <View style={[s.fact, card]}>
    <Text style={[s.small, muted]}>{title}</Text>
    <Text style={[s.value, ink]}>{value}</Text>
    <Text style={[s.small, muted]}>{note}</Text>
  </View>;

  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <ScrollView style={{ backgroundColor: page }} contentContainerStyle={s.page}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onClose} style={[s.back, card]}><Feather name="arrow-left" size={20} color={ink.color} /></Pressable>

      <View style={[s.profile, card]}>
        {logo ? <Image source={{ uri: logo }} resizeMode="contain" style={s.logo} /> : null}
        <Text style={[s.name, ink]}>{entry?.[0] ?? "Candidate details unavailable"}</Text>
        <View style={[s.chip, { borderColor: partyColor(code) }]}><View style={[s.dot, { backgroundColor: partyColor(code) }]} /><Text style={[s.chipText, ink, { flexShrink: 1 }]}>{partyName}</Text></View>
        <Text style={[s.small, muted]}>{electionName ?? "Rivers State election"}</Text>
      </View>

      <View style={[s.mate, card]}>
        <Text style={[s.small, muted]}>Running mate</Text>
        <Text style={[s.section, ink]}>{entry?.[2] ?? "Not available"}</Text>
      </View>

      {failed ? <View style={[s.mate, card]}>
        <Text style={[s.body, muted]}>The standing could not be loaded. Check your connection.</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={s.button}><Text style={s.buttonText}>Retry</Text></Pressable>
      </View>
        : !electionId ? <View style={[s.mate, card]}><Text style={[s.body, muted]}>No results are available yet.</Text></View>
        : !standing ? <ActivityIndicator color="#127267" style={s.wait} />
        : <>
          <View style={[s.mate, card]}>
            <Text style={[s.small, muted]}>Current position</Text>
            <Text style={[s.big, ink]}>{standing.position ? (standing.tied ? "Joint " : "") + ordinal(standing.position) : "No votes yet"}</Text>
            <Text style={[s.body, muted]}>{num(standing.votes)} votes · {standing.share_percent.toFixed(1)}% of reported votes</Text>
          </View>
          <View style={s.grid}>
            {fact("Polling units leading", num(standing.polling_units.leading), "of " + num(standing.polling_units.reported) + " reported (" + num(standing.polling_units.total) + " total)")}
            {fact("Wards leading", num(standing.wards.leading), "of " + num(standing.wards.reported) + " reporting (" + num(standing.wards.total) + " total)")}
            {fact("LGAs leading", num(standing.lgas.leading), "of " + num(standing.lgas.reported) + " reporting (" + num(standing.lgas.total) + " total)")}
            {fact("LGAs with 25% or more", num(standing.lgas.with_25_percent), presidential ? "of " + num(standing.lgas.total) + " in Rivers State" : num(Math.ceil(standing.lgas.total * 2 / 3)) + " needed (two-thirds)")}
          </View>
        </>}

      <Text style={[s.small, muted, { textAlign: "center" }]}>Unofficial figures from submitted results. Only INEC declares official results.</Text>
    </ScrollView>
  </Modal>;
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 40, gap: 14 },
  back: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  profile: { borderWidth: 1, borderRadius: 16, padding: 18, gap: 10, alignItems: "center" },
  logo: { width: 88, height: 88, borderRadius: 18, backgroundColor: "#ffffff" },
  name: { fontSize: 20, lineHeight: 27, fontFamily: "RobotoBold", textAlign: "center" },
  chip: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5 },
  dot: { width: 9, height: 9, borderRadius: 9 },
  chipText: { fontSize: 13, fontFamily: "RobotoBold" },
  mate: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  fact: { width: "47%", flexGrow: 1, borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  value: { fontSize: 24, fontFamily: "RobotoBold" },
  big: { fontSize: 30, fontFamily: "RobotoBold" },
  section: { fontSize: 15, fontFamily: "RobotoBold" },
  body: { fontSize: 13, lineHeight: 19 },
  small: { fontSize: 11, lineHeight: 16 },
  wait: { marginTop: 30 },
  button: { minHeight: 44, borderRadius: 12, backgroundColor: "#127267", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#ffffff", fontSize: 14, fontFamily: "RobotoBold" },
});
