import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Modal, Pressable, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { showDialog } from "./dialog";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";

export type Alert = { id: number; title: string; body: string; kind: string; url: string; created_at: string };
const CLEARED_KEY = "polleye.alerts.cleared-up-to.v1";

type Props = {
  visible: boolean; dark: boolean; alerts: Alert[]; updateAvailable: boolean;
  onClose: () => void; onOpen: (alert: Alert) => void;
};

// Pill label and colours for each kind of alert: [label, text, background, dark text, dark background].
const TONES: Record<string, [string, string, string, string, string]> = {
  result: ["RESULT", "#0F6B45", "#E6F4EC", "#7FE0B4", "#163B2C"],
  community: ["COMMUNITY", "#1D4F91", "#E7F0FC", "#A9CBFA", "#17304F"],
  security: ["SECURITY", "#A8271F", "#FCE9E7", "#F8AAA4", "#42201F"],
  incident: ["INCIDENT", "#A8271F", "#FCE9E7", "#F8AAA4", "#42201F"],
  inec: ["INEC UPDATE", "#A8271F", "#FCE9E7", "#F8AAA4", "#42201F"],
  urgent: ["URGENT", "#8A5A00", "#FDF0D2", "#F5CF7A", "#3D3016"],
  court: ["COURT RULING", "#1D4F91", "#E7F0FC", "#A9CBFA", "#17304F"],
  inec_down: ["DOWN", "#A8271F", "#FCE9E7", "#F8AAA4", "#42201F"],
  inec_news: ["INEC NEWS", "#0F6B45", "#E6F4EC", "#7FE0B4", "#163B2C"],
  inec_slow: ["SLOW", "#8A5A00", "#FDF0D2", "#F5CF7A", "#3D3016"],
  inec_up: ["BACK", "#0F6B45", "#E6F4EC", "#7FE0B4", "#163B2C"],
  resolved: ["RESOLVED", "#0F6B45", "#E6F4EC", "#7FE0B4", "#163B2C"],
  announcement: ["UPDATE", "#0F6B45", "#E6F4EC", "#7FE0B4", "#163B2C"],
};

const stamp = (value: string) => {
  const date = new Date(value);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " · " + date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
};

export default function Alerts({ visible, dark, alerts, updateAvailable, onClose, onOpen }: Props) {
  const page = dark ? "#0b1220" : "#F5F6F7";
  const card = { backgroundColor: dark ? "#172235" : "#FFFFFF", borderColor: dark ? "#29384d" : "#E3E9E6" };
  const ink = { color: dark ? "#edf3fa" : "#0f1d19" };
  const muted = { color: dark ? "#aab8ca" : "#55625d" };
  // Clearing hides alerts on this phone only; newer ones still appear.
  const [clearedUpTo, setClearedUpTo] = useState(0);
  useEffect(() => {
    AsyncStorage.getItem(CLEARED_KEY).then(value => setClearedUpTo(Number(value) || 0)).catch(() => {});
  }, []);
  const shown = alerts.filter(alert => alert.id > clearedUpTo);
  const clearAll = () => showDialog("Clear All Alerts?", "This removes the current alerts from this phone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Clear All", style: "destructive", onPress: () => {
      const newest = Math.max(clearedUpTo, ...shown.map(alert => alert.id));
      setClearedUpTo(newest);
      AsyncStorage.setItem(CLEARED_KEY, String(newest)).catch(() => {});
    } },
  ]);

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={[s.page, { backgroundColor: page }]}>
      <StatusBar barStyle="light-content" />
      <View style={[s.head, { backgroundColor: dark ? page : "#132440" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={[s.back, card, !dark && { backgroundColor: "#132440", borderColor: "#33476b" }]}>
          <Feather name="chevron-left" size={24} color={dark ? ink.color : "#FFFFFF"} />
        </Pressable>
        <Text style={[s.heading, ink, !dark && { color: "#FFFFFF" }]}>Recent Alerts</Text>
        {shown.length > 0 && <Pressable accessibilityRole="button" onPress={clearAll} hitSlop={8} style={s.clear}>
          <Text style={[s.clearText, { color: dark ? ink.color : "#FFFFFF" }]}>Clear All</Text>
        </Pressable>}
      </View>
      <ScrollView contentContainerStyle={s.list}>
        {updateAvailable && <View style={[s.card, card]}>
          <Text style={[s.title, ink]}>PollEye Update Available</Text>
          <Text style={[s.body, muted]}>A new version is ready to install.</Text>
        </View>}
        {shown.map(alert => {
          const tone = TONES[alert.kind] ?? TONES.announcement;
          return <Pressable key={alert.id} accessibilityRole="button" onPress={() => onOpen(alert)} style={({ pressed }) => [s.card, card, pressed && { opacity: 0.7 }]}>
            <View style={[s.pill, { backgroundColor: dark ? tone[4] : tone[2] }]}>
              <Text style={[s.pillText, { color: dark ? tone[3] : tone[1] }]}>{tone[0]} · {stamp(alert.created_at)}</Text>
            </View>
            <Text style={[s.title, ink]}>{alert.title}</Text>
            <Text style={[s.body, muted]}>{alert.body}</Text>
          </Pressable>;
        })}
        {!shown.length && !updateAvailable && <View style={s.empty}>
          <Feather name="bell-off" size={28} color={muted.color} />
          <Text style={[s.title, ink]}>No alerts yet</Text>
          <Text style={[s.body, muted]}>New alerts will appear here.</Text>
        </View>}
      </ScrollView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  page: { flex: 1 },
  head: { paddingTop: (StatusBar.currentHeight ?? 20) + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  back: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  heading: { flex: 1, fontSize: 19, fontFamily: "RobotoBold" },
  clear: { minHeight: 42, justifyContent: "center" },
  clearText: { fontSize: 13, fontFamily: "RobotoBold" },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  card: { borderWidth: 1, borderRadius: 18, padding: 15, gap: 8 },
  pill: { alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, fontFamily: "RobotoBold" },
  title: { fontSize: 15, lineHeight: 21, fontFamily: "RobotoBold" },
  body: { fontSize: 13, lineHeight: 19 },
  empty: { alignItems: "center", gap: 8, paddingTop: 80 },
});
