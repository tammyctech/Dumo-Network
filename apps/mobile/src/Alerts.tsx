import { C, SHADOW } from "./brand";
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { showDialog } from "./dialog";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";

export type Alert = { id: number; title: string; body: string; kind: string; url: string; created_at: string; image_url?: string };

// Uploaded photos are stored as a path on PollEye; INEC pictures are full addresses.
export const imageUri = (api: string, path: string) => path.startsWith("/") ? api + path : path;
const CLEARED_KEY = "polleye.alerts.cleared-up-to.v1";
const INEC_CLEARED_KEY = "polleye.alerts.inec-cleared-up-to.v1";

// Everything about INEC has its own tab; the rest (admin messages, community, results) is under Updates.
type Section = "updates" | "inec";
const sectionOf = (kind: string): Section => kind === "inec" || kind.startsWith("inec_") ? "inec" : "updates";

const ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  result: "bar-chart-2", community: "message-circle", security: "shield", incident: "alert-triangle",
  inec: "calendar", urgent: "alert-circle", court: "book-open", inec_down: "wifi-off", inec_news: "file-text",
  inec_slow: "clock", inec_up: "check-circle", resolved: "check-circle", announcement: "volume-2",
};

const dayOf = (value: string) => {
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "TODAY";
  today.setDate(today.getDate() - 1);
  return date.toDateString() === today.toDateString() ? "YESTERDAY" : "EARLIER";
};

type Props = {
  api: string; visible: boolean; dark: boolean; alerts: Alert[]; updateAvailable: boolean;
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
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return dayOf(value) === "EARLIER" ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " · " + time : time;
};

export default function Alerts({ api, visible, dark, alerts, updateAvailable, onClose, onOpen }: Props) {
  const page = dark ? "#0b1220" : C.background;
  const card = { backgroundColor: dark ? "#172235" : "#FFFFFF", borderColor: dark ? "#29384d" : "#E3E9E6" };
  const ink = { color: dark ? "#edf3fa" : "#0f1d19" };
  const muted = { color: dark ? "#aab8ca" : "#55625d" };
  // Clearing hides alerts on this phone only; newer ones still appear. Each tab is cleared on its own.
  const [cleared, setCleared] = useState<Record<Section, number>>({ updates: 0, inec: 0 });
  const [section, setSection] = useState<Section>("updates");
  const [expanded, setExpanded] = useState<number[]>([]);
  useEffect(() => {
    AsyncStorage.multiGet([CLEARED_KEY, INEC_CLEARED_KEY]).then(([updates, inec]) =>
      setCleared({ updates: Number(updates[1]) || 0, inec: Number(inec[1] ?? updates[1]) || 0 })).catch(() => {});
  }, []);
  const current = alerts.filter(alert => alert.id > cleared[sectionOf(alert.kind)]);
  const shown = current.filter(alert => sectionOf(alert.kind) === section);
  const clearAll = () => showDialog(section === "inec" ? "Clear INEC Alerts?" : "Clear Updates?", "This removes these alerts from this phone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Clear All", style: "destructive", onPress: () => {
      const newest = Math.max(cleared[section], ...shown.map(alert => alert.id));
      const next = { ...cleared, [section]: newest };
      setCleared(next);
      AsyncStorage.multiSet([[CLEARED_KEY, String(next.updates)], [INEC_CLEARED_KEY, String(next.inec)]]).catch(() => {});
    } },
  ]);

  const row = (alert: Alert) => {
    const tone = TONES[alert.kind] ?? TONES.announcement;
    const accent = dark ? tone[3] : tone[1];
    const long = alert.body.length > 140 || alert.body.split("\n").length > 3;
    const open = expanded.includes(alert.id);
    // Alerts that lead somewhere open it; other long messages unfold where they are.
    const leadsSomewhere = (alert.kind.startsWith("inec_")) || !!alert.url || !!alert.image_url;
    const press = () => {
      if (leadsSomewhere) onOpen(alert);
      else if (long) setExpanded(ids => open ? ids.filter(id => id !== alert.id) : [...ids, alert.id]);
    };
    return <Pressable key={alert.id} accessibilityRole="button" onPress={press} style={({ pressed }) => [s.card, s.row, card, pressed && { opacity: 0.7 }]}>
      <View style={[s.icon, { backgroundColor: dark ? tone[4] : tone[2] }]}>
        <Feather name={ICONS[alert.kind] ?? ICONS.announcement} size={19} color={accent} />
      </View>
      <View style={s.content}>
        <View style={s.meta}>
          <Text style={[s.kind, { color: accent }]}>{tone[0]}</Text>
          <Text style={[s.time, muted]}>{stamp(alert.created_at)}</Text>
        </View>
        <Text style={[s.title, ink]}>{alert.title}</Text>
        <Text numberOfLines={open ? undefined : 3} style={[s.body, muted]}>{alert.body}</Text>
        {alert.image_url ? <Image source={{ uri: imageUri(api, alert.image_url) }} style={s.photo} resizeMode="cover" /> : null}
        {long && !leadsSomewhere ? <Text style={s.more}>{open ? "Show Less" : "Read More"}</Text> : null}
      </View>
    </Pressable>;
  };

  const tab = (key: Section, label: string) => {
    const active = section === key;
    const count = current.filter(alert => sectionOf(alert.kind) === key).length;
    return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => setSection(key)} style={[s.tab, active && { backgroundColor: C.primary }]}>
      <Text style={[s.tabText, { color: active ? "#FFFFFF" : muted.color }]}>{label}{count ? "  " + count : ""}</Text>
    </Pressable>;
  };

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={[s.page, { backgroundColor: page }]}>
      <StatusBar barStyle="light-content" />
      <View style={[s.head, { backgroundColor: dark ? page : C.header }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={[s.back, card, !dark && { backgroundColor: C.header, borderColor: "#33476b" }]}>
          <Feather name="chevron-left" size={24} color={dark ? ink.color : "#FFFFFF"} />
        </Pressable>
        <Text style={[s.heading, ink, !dark && { color: "#FFFFFF" }]}>Recent Alerts</Text>
        {shown.length > 0 && <Pressable accessibilityRole="button" onPress={clearAll} hitSlop={8} style={s.clear}>
          <Text style={[s.clearText, { color: dark ? ink.color : "#FFFFFF" }]}>Clear All</Text>
        </Pressable>}
      </View>
      <View style={[s.tabs, card]}>{tab("updates", "Updates")}{tab("inec", "INEC")}</View>
      <ScrollView key={section} contentContainerStyle={s.list}>
        {updateAvailable && section === "updates" && <View style={[s.card, card]}>
          <Text style={[s.title, ink]}>PollEye Update Available</Text>
          <Text style={[s.body, muted]}>A new version is ready to install.</Text>
        </View>}
        {["TODAY", "YESTERDAY", "EARLIER"].map(day => {
          const items = shown.filter(alert => dayOf(alert.created_at) === day);
          return items.length ? <View key={day} style={{ gap: 10 }}>
            <Text style={[s.day, muted]}>{day}</Text>
            {items.map(row)}
          </View> : null;
        })}
        {!shown.length && !(updateAvailable && section === "updates") && <View style={s.empty}>
          <Feather name="bell-off" size={28} color={muted.color} />
          <Text style={[s.title, ink]}>{section === "inec" ? "No INEC alerts yet" : "No updates yet"}</Text>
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
  tabs: { flexDirection: "row", gap: 4, marginHorizontal: 16, marginTop: 14, padding: 4, borderWidth: 1, borderRadius: 16 },
  tab: { flex: 1, minHeight: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: 14, fontFamily: "RobotoBold" },
  list: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 32, gap: 16 },
  day: { fontSize: 11, letterSpacing: 1.2, fontFamily: "RobotoBold", marginLeft: 4 },
  card: { ...SHADOW, borderWidth: 1, borderRadius: 16, padding: 15, gap: 8 },
  row: { flexDirection: "row", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  content: { flex: 1, gap: 4 },
  meta: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  kind: { fontSize: 11, letterSpacing: 0.6, fontFamily: "RobotoBold" },
  time: { fontSize: 11 },
  photo: { width: "100%", height: 150, borderRadius: 12, marginTop: 6 },
  more: { fontSize: 13, color: C.primary, fontFamily: "RobotoBold", marginTop: 2 },
  title: { fontSize: 15, lineHeight: 21, fontFamily: "RobotoBold" },
  body: { fontSize: 13, lineHeight: 19 },
  empty: { alignItems: "center", gap: 8, paddingTop: 80 },
});
