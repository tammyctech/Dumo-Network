import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import InecStatus from "./InecStatus";

type Colors = { bg: string; surface: string; border: string; text: string; muted: string; soft: string };
type Props = {
  api: string; dark: boolean; colors: Colors; electionId?: number; shareText: string;
  unit: { id: number; name: string; lga: string; ward: string } | null;
  candidates: readonly (readonly [string, string, string])[];
  onLocate: () => void;
};
type Tool = "ready" | "ballot" | "rights" | "safety" | "help" | "status";

const READY_KEY = "polleye.ready-checklist.v1";
const CHECKS = [
  "I have my Permanent Voter's Card (PVC)",
  "I know my polling unit",
  "I have checked the voting hours announced by INEC",
  "My phone is charged and has data",
  "Someone in my family knows where I will be",
];
// Electoral Act 2026 (ss. 53, 54, 59, 60) and INEC's 2026 Regulations and Guidelines.
const RIGHTS = [
  ["Vote in secret", "Nobody should watch or direct how you mark your ballot."],
  ["Get in before polls close", "Voters already inside the polling unit at closing time can still vote. Nobody new is admitted after that."],
  ["Replace a spoilt ballot", "If you spoil your ballot by mistake, return it to the Presiding Officer and ask for another."],
  ["Get help if you need it", "A voter with a visual impairment or other disability may bring a chosen companion, after telling the Presiding Officer. Party agents and candidates cannot be that companion."],
  ["Phones", "You may bring your phone to the polling unit, but not into the voting cubicle. Do not photograph anyone voting."],
  ["See the count", "Votes are counted and announced at the polling unit, then sent to INEC's IReV portal."],
];
const TILES = [
  { key: "ready", icon: "check-circle", title: "Am I ready?", sub: "Your checklist" },
  { key: "ballot", icon: "list", title: "My ballot", sub: "Parties on it" },
  { key: "rights", icon: "book-open", title: "Your rights", sub: "At the polling unit" },
  { key: "safety", icon: "phone", title: "Safety", sub: "112 and family" },
  { key: "help", icon: "map-pin", title: "Help nearby", sub: "Units with no result" },
  { key: "share", icon: "share", title: "Share result", sub: "For WhatsApp status" },
  { key: "status", icon: "activity", title: "INEC Status", sub: "Is INEC working?" },
] as const;

export default function HomeTools({ api, dark, colors, electionId, shareText, unit, candidates, onLocate }: Props) {
  const [open, setOpen] = useState<Tool | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [waiting, setWaiting] = useState<{ id: number; name: string; code: string }[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(READY_KEY).then(raw => { if (raw) setDone(JSON.parse(raw)); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (open !== "help" || !unit) return;
    let active = true;
    setWaiting(null);
    setFailed(false);
    const query = "lga=" + encodeURIComponent(unit.lga) + (electionId ? "&election_id=" + electionId : "");
    fetch(api + "/api/public/lga-geography?" + query)
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(payload => {
        const clean = (value: string) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const ward = (payload.wards ?? []).find((item: any) => clean(item.name) === clean(unit.ward));
        if (!ward) throw new Error();
        if (active) setWaiting((ward.units ?? []).filter((item: any) => item.result_status !== "submitted"));
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, api, unit?.id, electionId]);

  const toggle = (item: string) => {
    const next = done.includes(item) ? done.filter(value => value !== item) : [...done, item];
    setDone(next);
    AsyncStorage.setItem(READY_KEY, JSON.stringify(next)).catch(() => {});
  };
  const share = (message: string) => { Share.share({ message }).catch(() => {}); };

  const title = TILES.find(tile => tile.key === open)?.title;
  const body = { color: colors.text };
  const soft = { color: colors.muted };
  const row = [s.row, { borderColor: colors.border }];

  return <View style={s.wrap}>
    <Text style={[s.heading, soft]}>BEFORE AND ON ELECTION DAY</Text>
    <View style={s.grid}>
      {TILES.map(tile => {
        const danger = tile.key === "safety";
        return <Pressable key={tile.key} accessibilityRole="button" onPress={() => tile.key === "share" ? share(shareText) : setOpen(tile.key)} style={({ pressed }) => [s.tile, tile.key === "status" && { width: "100%" }, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && { opacity: 0.7 }]}>
          <View style={[s.icon, { backgroundColor: danger ? (dark ? "#3a1f26" : "#FDECEC") : (dark ? "#183d35" : "#E6F4EC") }]}>
            <Feather name={tile.icon} size={21} color={danger ? "#C0353F" : "#127267"} />
          </View>
          <Text style={[s.tileTitle, body]}>{tile.title}</Text>
          <Text style={[s.tileSub, soft]}>{tile.sub}</Text>
        </Pressable>;
      })}
    </View>

    <InecStatus api={api} dark={dark} visible={open === "status"} onClose={() => setOpen(null)} />

    <Modal visible={!!open && open !== "status"} transparent animationType="slide" onRequestClose={() => setOpen(null)}>
      <View style={s.shade}>
        <View style={[s.sheet, { backgroundColor: colors.surface }]}>
          <View style={s.sheetHead}>
            <Text style={[s.sheetTitle, body]}>{title}</Text>
            <Pressable accessibilityLabel="Close" hitSlop={10} onPress={() => setOpen(null)}><Feather name="x" size={22} color={colors.text} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={s.sheetBody}>
            {open === "ready" && <>
              <Text style={[s.note, soft]}>{CHECKS.filter(item => done.includes(item)).length} of {CHECKS.length} ready</Text>
              {CHECKS.map(item => <Pressable key={item} accessibilityRole="checkbox" accessibilityState={{ checked: done.includes(item) }} onPress={() => toggle(item)} style={row}>
                <Feather name={done.includes(item) ? "check-square" : "square"} size={22} color={done.includes(item) ? "#127267" : colors.muted} />
                <Text style={[s.rowText, body]}>{item}</Text>
              </Pressable>)}
            </>}
            {open === "ballot" && candidates.map(([name, party]) => <View key={party} style={row}>
              <Text style={[s.party, body]}>{party === "A" ? "Accord" : party}</Text>
              <Text style={[s.rowText, soft]}>{name}</Text>
            </View>)}
            {open === "rights" && <>
              {RIGHTS.map(([head, text]) => <View key={head} style={[s.block, { borderColor: colors.border }]}>
                <Text style={[s.blockTitle, body]}>{head}</Text>
                <Text style={[s.blockText, soft]}>{text}</Text>
              </View>)}
              <Text style={[s.note, soft]}>Summary of the Electoral Act 2026 and INEC's 2026 guidelines. It is not legal advice.</Text>
            </>}
            {open === "safety" && <>
              <Text style={[s.note, soft]}>If you are in danger, leave the area first.</Text>
              <Pressable accessibilityRole="button" onPress={() => { Linking.openURL("tel:112").catch(() => {}); }} style={[s.button, { backgroundColor: "#B4303E" }]}>
                <Feather name="phone" size={18} color="#FFFFFF" /><Text style={s.buttonText}>Call 112</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => share(unit ? "I am at " + unit.name + ", " + unit.ward + ", " + unit.lga + ". Please check on me." : "I am at my polling unit. Please check on me.")} style={[s.button, { backgroundColor: "#127267" }]}>
                <Feather name="send" size={18} color="#FFFFFF" /><Text style={s.buttonText}>Tell my family where I am</Text>
              </Pressable>
            </>}
            {open === "help" && (!unit ? <Pressable accessibilityRole="button" onPress={() => { setOpen(null); onLocate(); }} style={[s.button, { backgroundColor: "#127267" }]}><Text style={s.buttonText}>Select polling unit</Text></Pressable>
              : failed ? <Text style={[s.note, soft]}>Could not load your ward. Check your connection and try again.</Text>
              : !waiting ? <ActivityIndicator color="#127267" />
              : !waiting.length ? <Text style={[s.note, soft]}>Every unit in {unit.ward} has a reported result.</Text>
              : <>
                <Text style={[s.note, soft]}>{waiting.length} units in {unit.ward} have no result yet.</Text>
                {waiting.map(item => <View key={item.id} style={row}>
                  <Feather name="map-pin" size={18} color="#127267" />
                  <View style={{ flex: 1 }}><Text style={[s.rowText, body]}>{item.name}</Text><Text style={[s.note, soft]}>{item.code}</Text></View>
                </View>)}
              </>)}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  heading: { fontSize: 12, fontFamily: "RobotoBold", letterSpacing: 0.8, marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  tile: { width: "48%", borderWidth: 1, borderRadius: 18, padding: 14 },
  icon: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  tileTitle: { fontSize: 15, fontFamily: "RobotoBold" },
  tileSub: { fontSize: 12, marginTop: 5 },
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,.55)", justifyContent: "flex-end" },
  sheet: { maxHeight: "82%", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 18 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 12 },
  sheetTitle: { fontSize: 19, fontFamily: "RobotoBold" },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 30, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, padding: 13 },
  rowText: { flex: 1, fontSize: 13, lineHeight: 19 },
  party: { width: 64, fontSize: 13, fontFamily: "RobotoBold" },
  block: { borderWidth: 1, borderRadius: 12, padding: 13 },
  blockTitle: { fontSize: 14, fontFamily: "RobotoBold" },
  blockText: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  note: { fontSize: 12, lineHeight: 17 },
  button: { minHeight: 48, borderRadius: 13, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontFamily: "RobotoBold" },
});
