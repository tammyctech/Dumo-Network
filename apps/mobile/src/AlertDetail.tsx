import { C, SHADOW } from "./brand";
import React, { useEffect, useState } from "react";
import { Image, Linking, Modal, Pressable, ScrollView, Share, StatusBar, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { imageUri, type Alert } from "./Alerts";
import type { ServiceStatus } from "./StatusDot";

export const INEC_KINDS = ["inec_down", "inec_up", "inec_news", "inec_slow"];
const INEC_SITE = "https://www.inecnigeria.org/";

type Service = { key: string; name: string; status: ServiceStatus; response_ms?: number | null };
type Props = { api: string; dark: boolean; alert: Alert | null; alerts: Alert[]; onClose: () => void };

const LABELS: Record<ServiceStatus, string> = { working: "Working", slow: "Slow", down: "Not Responding", unknown: "Could Not Check" };
const COLORS: Record<ServiceStatus, string> = { working: C.primary, slow: "#A16207", down: "#B42318", unknown: "#5B6B73" };

const stamp = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function AlertDetail({ api, dark, alert, alerts, onClose }: Props) {
  const [services, setServices] = useState<Service[]>([]);
  const news = alert?.kind === "inec_news";
  // INEC server alerts show how the servers are doing; other alerts are just read.
  const status = !!alert && alert.kind.startsWith("inec_") && !news;
  const photo = alert?.image_url ? imageUri(api, alert.image_url) : "";
  const [ratio, setRatio] = useState(1.6);
  useEffect(() => {
    setRatio(1.6);
    if (photo) Image.getSize(photo, (width, height) => { if (width && height) setRatio(width / height); }, () => {});
  }, [photo]);

  useEffect(() => {
    setServices([]);
    if (!alert || !alert.kind.startsWith("inec_") || alert.kind === "inec_news") return;
    let active = true;
    fetch(api + "/api/public/inec-status")
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(next => { if (active) setServices(next.services ?? []); })
      .catch(() => {});
    return () => { active = false; };
  }, [api, alert]);

  if (!alert) return null;
  const down = alert.kind === "inec_down";
  const slow = alert.kind === "inec_slow";
  // The server words these "... is down" and "... is back", so a later "back" alert closes a "down" one.
  const fixed = down ? alerts.find(item => item.kind === "inec_up" && item.created_at > alert.created_at
    && item.title === alert.title.replace(/ is down$/, " is back")) : undefined;
  const meaning = !status ? null : down
    ? "Results or news from this service may not open for now. Wait a while and try again. We will tell you when it is back."
    : slow ? "Pages from this service may take longer to open. Give them time before trying again."
    : "The service is loading again. You can try it now.";
  const link = alert.url.startsWith("https://") ? alert.url : "";

  const page = dark ? "#0b1220" : C.background;
  const card = { backgroundColor: dark ? "#172235" : "#FFFFFF", borderColor: dark ? "#29384d" : "#E6EBEF" };
  const ink = { color: dark ? "#edf3fa" : C.header };
  const muted = { color: dark ? "#aab8ca" : "#5B6B73" };
  const pill = news ? ["INEC NEWS", C.primary] : !status ? ["UPDATE", C.primary] : down ? ["DOWN", "#B42318"] : slow ? ["SLOW", "#A16207"] : ["BACK", C.primary];

  const share = () => {
    Share.share({ message: [alert.title, alert.body, link, "Shared from PollEye. PollEye is not INEC."].filter(Boolean).join("\n") }).catch(() => {});
  };

  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: page }}>
      <StatusBar barStyle="light-content" />
      <View style={[s.head, { backgroundColor: dark ? page : C.header }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.back}>
          <Feather name="chevron-left" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={s.heading}>{news ? "INEC News" : status ? "INEC Status Alert" : "Notification"}</Text>
      </View>
      <ScrollView contentContainerStyle={s.list}>
        {photo ? <Image source={{ uri: photo }} style={[s.photo, { aspectRatio: ratio }]} resizeMode="contain" accessibilityLabel={alert.title} /> : null}
        <View style={[s.card, card]}>
          <View style={[s.pill, { backgroundColor: pill[1] }]}><Text style={s.pillText}>{pill[0]} · {stamp(alert.created_at)}</Text></View>
          <Text style={[s.title, ink]}>{alert.title}</Text>
          {news ? <Text style={[s.note, muted, { textAlign: "left" }]}>Posted by INEC</Text> : null}
          <Text style={[s.body, muted]}>{alert.body}</Text>
        </View>

        {fixed ? <View style={[s.card, { backgroundColor: dark ? "#163B2C" : "#E6F4EC", borderColor: dark ? "#163B2C" : "#E6F4EC" }]}>
          <Text style={[s.label, { color: dark ? "#7FE0B4" : "#0F6B45" }]}>FIXED · {stamp(fixed.created_at)}</Text>
        </View> : null}

        {services.length ? <View style={[s.card, card]}>
          <Text style={[s.label, muted]}>RIGHT NOW</Text>
          {services.map(service => <View key={service.key} style={s.row}>
            <Text style={[s.name, ink]}>{service.name}</Text>
            <Text style={[s.value, { color: dark && service.status === "working" ? "#25B7A2" : COLORS[service.status] }]}>
              {LABELS[service.status]}{service.response_ms ? " · " + (service.response_ms / 1000).toFixed(1) + " s" : ""}
            </Text>
          </View>)}
        </View> : null}

        {meaning ? <View style={[s.card, card]}>
          <Text style={[s.label, muted]}>WHAT IT MEANS FOR YOU</Text>
          <Text style={[s.body, ink]}>{meaning}</Text>
        </View> : null}

        {link ? <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(link)} style={s.primary}>
          <Text style={s.primaryText}>{link.includes("inecnigeria.org") || link.includes("inecnews.com") ? "Read It on INEC's Website" : "Open the Source Link"}</Text>
        </Pressable> : null}
        <Pressable accessibilityRole="button" onPress={share} style={[s.secondary, card, { borderColor: C.primary }]}>
          <Text style={[s.secondaryText, { color: dark ? "#25B7A2" : C.primary }]}>Share</Text>
        </Pressable>
        {news || status ? <Text style={[s.note, muted]}>{news ? "PollEye is not INEC. This is from INEC's website." : "Checked by PollEye, not INEC. A failed check does not prove it is down for everyone."}</Text> : null}
      </ScrollView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  head: { paddingTop: (StatusBar.currentHeight ?? 20) + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
  back: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: "#33476b", alignItems: "center", justifyContent: "center" },
  heading: { flex: 1, color: "#FFFFFF", fontSize: 19, fontFamily: "RobotoBold" },
  list: { padding: 16, paddingBottom: 32, gap: 12 },
  photo: { width: "100%", borderRadius: 16 },
  card: { ...SHADOW, borderWidth: 1, borderRadius: 16, padding: 15, gap: 8 },
  pill: { alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { color: "#FFFFFF", fontSize: 11, fontFamily: "RobotoBold" },
  title: { fontSize: 19, lineHeight: 26, fontFamily: "RobotoBold" },
  body: { fontSize: 14, lineHeight: 21 },
  label: { fontSize: 12, fontFamily: "RobotoBold", letterSpacing: 0.6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 30 },
  name: { flex: 1, fontSize: 13, fontFamily: "RobotoBold" },
  value: { fontSize: 13, fontFamily: "RobotoBold" },
  primary: { minHeight: 48, borderRadius: 13, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#FFFFFF", fontSize: 14, fontFamily: "RobotoBold" },
  secondary: { minHeight: 48, borderRadius: 13, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 14, fontFamily: "RobotoBold" },
  note: { fontSize: 12, lineHeight: 18, textAlign: "center" },
});
