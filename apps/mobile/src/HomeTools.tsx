import { pretty } from "./names";
import { C, SHADOW } from "./brand";
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { partyLogoUrls } from "./partyLogoUrls";

type Colors = { bg: string; surface: string; border: string; text: string; muted: string; soft: string };
type Props = {
  api: string; dark: boolean; colors: Colors; electionId?: number; shareText: string;
  unit: { id: number; name: string; lga: string; ward: string } | null;
  candidates: readonly (readonly [string, string, string])[];
  onLocate: () => void;
};
type Tool = "ready" | "ballot" | "rights" | "safety" | "help";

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
  ["Vote in Secret", "Nobody should watch or direct how you mark your ballot."],
  ["Get in Before Polls Close", "Voters already inside the polling unit at closing time can still vote. Nobody new is admitted after that."],
  ["Replace a Spoilt Ballot", "If you spoil your ballot by mistake, return it to the Presiding Officer and ask for another."],
  ["Get Help If You Need It", "A voter with a visual impairment or other disability may bring a chosen companion, after telling the Presiding Officer. Party agents and candidates cannot be that companion."],
  ["Phones", "You may bring your phone to the polling unit, but not into the voting cubicle. Do not photograph anyone voting."],
  ["See the Count", "Votes are counted and announced at the polling unit, then sent to INEC's IReV portal."],
];
const TILES = [
  { key: "ready", icon: "check-circle", title: "Am I Ready?", sub: "Your checklist" },
  { key: "ballot", icon: "list", title: "My Ballot", sub: "Parties on it" },
  { key: "rights", icon: "book-open", title: "Your Rights", sub: "At the polling unit" },
  { key: "safety", icon: "phone", title: "Safety", sub: "112 and family" },
  { key: "help", icon: "map-pin", title: "Help Nearby", sub: "Units with no result" },
  { key: "share", icon: "share", title: "Share Result", sub: "For WhatsApp status" },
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

  const readyCount = CHECKS.filter(item => done.includes(item)).length;
  const title = TILES.find(tile => tile.key === open)?.title;
  const body = { color: colors.text };
  const soft = { color: colors.muted };
  const row = [s.row, { borderColor: colors.border }];

  return <View style={s.wrap}>
    <Text style={[s.heading, { color: dark ? colors.text : C.header }]}>Election Day Tools</Text>
    <View style={s.grid}>
      {(["ready", "safety"] as const).map(key => {
        const ready = key === "ready";
        const accent = ready ? (dark ? "#25B7A2" : C.primary) : (dark ? "#FCA5A5" : "#B42318");
        return <Pressable key={key} accessibilityRole="button" onPress={() => setOpen(key)} style={({ pressed }) => [s.tile, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && { opacity: 0.8 }]}>
          <View style={[s.iconBox, { backgroundColor: ready ? (dark ? "#0F2F33" : "#E3F3F0") : (dark ? "#35171F" : "#FDECEC") }]}><Feather name={ready ? "check-circle" : "phone"} size={18} color={accent} /></View>
          <Text style={[s.tileTitle, { color: colors.text }]}>{ready ? "Am I Ready?" : "Safety"}</Text>
          <Text style={[s.tileSub, soft]}>{ready ? readyCount + " of " + CHECKS.length + " checked" : "Call 112 and family"}</Text>
        </Pressable>;
      })}
    </View>
    <View style={[s.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {TILES.filter(tile => tile.key !== "ready" && tile.key !== "safety").map((tile, index) =>
        <Pressable key={tile.key} accessibilityRole="button" onPress={() => tile.key === "share" ? share(shareText) : setOpen(tile.key as Tool)} style={({ pressed }) => [s.item, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }, pressed && { opacity: 0.7 }]}>
          <View style={[s.iconBox, { backgroundColor: dark ? "#0F2F33" : colors.soft }]}><Feather name={tile.icon} size={18} color={dark ? "#25B7A2" : C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[s.itemTitle, { color: dark ? colors.text : C.header }]}>{tile.title}</Text>
            <Text style={[s.itemSub, soft]}>{tile.sub}</Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.muted} />
        </Pressable>)}
    </View>

    <Modal visible={!!open} transparent animationType="slide" onRequestClose={() => setOpen(null)}>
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
                <Feather name={done.includes(item) ? "check-square" : "square"} size={22} color={done.includes(item) ? C.primary : colors.muted} />
                <Text style={[s.rowText, body]}>{item}</Text>
              </Pressable>)}
            </>}
            {open === "ballot" && candidates.map(([name, party, mate]) => <View key={party} style={[s.block, { borderColor: colors.border }]}>
              <View style={s.partyHead}>
                {partyLogoUrls[party] ? <Image source={{ uri: partyLogoUrls[party] }} resizeMode="contain" style={s.logo} /> : null}
                <Text style={[s.party, body]}>{party === "A" ? "Accord" : party}</Text>
              </View>
              <Text style={[s.candidate, body]}>{name}</Text>
              <Text style={[s.blockText, soft]}>Running Mate: {mate}</Text>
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
              <Pressable accessibilityRole="button" onPress={() => share(unit ? "I am at " + pretty(unit.name) + ", " + pretty(unit.ward) + ", " + unit.lga + ". Please check on me." : "I am at my polling unit. Please check on me.")} style={[s.button, { backgroundColor: C.primary }]}>
                <Feather name="send" size={18} color="#FFFFFF" /><Text style={s.buttonText}>Tell My Family Where I Am</Text>
              </Pressable>
            </>}
            {open === "help" && (!unit ? <Pressable accessibilityRole="button" onPress={() => { setOpen(null); onLocate(); }} style={[s.button, { backgroundColor: C.primary }]}><Text style={s.buttonText}>Select Polling Unit</Text></Pressable>
              : failed ? <Text style={[s.note, soft]}>Could not load your ward. Check your connection and try again.</Text>
              : !waiting ? <ActivityIndicator color={C.primary} />
              : !waiting.length ? <Text style={[s.note, soft]}>Every unit in {pretty(unit.ward)} has a reported result.</Text>
              : <>
                <Text style={[s.note, soft]}>{waiting.length} units in {pretty(unit.ward)} have no result yet.</Text>
                {waiting.map(item => <View key={item.id} style={row}>
                  <Feather name="map-pin" size={18} color={C.primary} />
                  <View style={{ flex: 1 }}><Text style={[s.rowText, body]}>{pretty(item.name)}</Text><Text style={[s.note, soft]}>{item.code}</Text></View>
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
  heading: { fontSize: 17, lineHeight: 23, fontFamily: "RobotoBold", marginBottom: 12 },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", gap: 10, marginBottom: 12 },
  tile: { ...SHADOW, flex: 1, borderRadius: 20, borderWidth: 1, padding: 14 },
  tileTitle: { fontSize: 15, fontFamily: "RobotoBold", marginTop: 10 },
  tileSub: { fontSize: 12, fontFamily: "Roboto", marginTop: 2 },
  list: { ...SHADOW, borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  item: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 14 },
  itemTitle: { fontSize: 14, fontFamily: "RobotoBold" },
  itemSub: { fontSize: 12, fontFamily: "Roboto", marginTop: 2 },
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,.55)", justifyContent: "flex-end" },
  sheet: { maxHeight: "82%", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 18 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 12 },
  sheetTitle: { fontSize: 19, fontFamily: "RobotoBold" },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 30, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, padding: 13 },
  rowText: { flex: 1, fontSize: 13, lineHeight: 19 },
  partyHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  logo: { width: 34, height: 34, borderRadius: 8, backgroundColor: "#FFFFFF" },
  party: { fontSize: 13, fontFamily: "RobotoBold" },
  candidate: { fontSize: 15, fontFamily: "RobotoBold" },
  block: { borderWidth: 1, borderRadius: 12, padding: 13 },
  blockTitle: { fontSize: 14, fontFamily: "RobotoBold" },
  blockText: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  note: { fontSize: 12, lineHeight: 17 },
  button: { minHeight: 48, borderRadius: 13, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontFamily: "RobotoBold" },
});
