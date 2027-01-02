import { C, SHADOW } from "./brand";
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Switch, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import { INEC_ALERTS_KEY } from "./push";
import StatusDot, { overallStatus, STATUS_COLORS, type ServiceStatus } from "./StatusDot";

type Service = { key: string; name: string; status: ServiceStatus; response_ms?: number | null };
type Status = { checked_at: string | null; services: Service[] };
type Props = { api: string; dark: boolean; visible: boolean; onClose: () => void; onAlerts: () => void };

// Four bars like phone signal: fewer as the site takes longer to answer.
const meter = ({ status, response_ms }: Service): [number, string] => {
  if (status === "down") return [0, STATUS_COLORS.down];
  if (status === "unknown") return [0, STATUS_COLORS.unknown];
  const seconds = (response_ms ?? 0) / 1000;
  if (seconds < 2) return [4, STATUS_COLORS.working];
  if (seconds < 5) return [3, STATUS_COLORS.working];
  if (seconds < 8) return [2, STATUS_COLORS.slow];
  return [1, STATUS_COLORS.down];
};

const LABELS: Record<ServiceStatus, string> = { working: "Working", slow: "Slow", down: "Not responding", unknown: "Could not check" };

export default function InecStatus({ api, dark, visible, onClose, onAlerts }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [alertMe, setAlertMe] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(INEC_ALERTS_KEY).then(value => setAlertMe(value !== "off")).catch(() => {});
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const load = () => fetch(api + "/api/public/inec-status")
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(next => { if (active) { setStatus(next); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); });
    load();
    const timer = setInterval(load, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [api, visible]);

  const toggle = (value: boolean) => {
    setAlertMe(value);
    AsyncStorage.setItem(INEC_ALERTS_KEY, value ? "on" : "off").catch(() => {});
  };

  const page = dark ? "#0b1220" : C.background;
  const card = { backgroundColor: dark ? "#172235" : "#FFFFFF", borderColor: dark ? "#29384d" : "#E3E9E6" };
  const ink = { color: dark ? "#edf3fa" : "#0f1d19" };
  const muted = { color: dark ? "#aab8ca" : "#55625d" };

  const services = status?.checked_at ? status.services : [];
  const down = services.filter(item => item.status === "down").length;
  const slow = services.filter(item => item.status === "slow").length;
  const unknown = services.filter(item => item.status === "unknown").length;
  const headline = !services.length ? "Checking" : down ? down + " down" : slow ? slow + " slow" : unknown === services.length ? "Could not check" : unknown ? "No problems found, " + unknown + " not checked" : "All working";
  const overall = overallStatus(services.map(item => item.status));
  const banner = down ? { backgroundColor: dark ? "#3a1f26" : "#FDECEA", borderColor: dark ? "#5b2d36" : "#F5C6C2" } : card;

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={[s.page, { backgroundColor: page }]}>
      <StatusBar barStyle="light-content" />
      <View style={[s.head, { backgroundColor: dark ? page : C.header }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={[s.back, card, !dark && { backgroundColor: C.header, borderColor: "#33476b" }]}>
          <Feather name="chevron-left" size={24} color={dark ? ink.color : "#FFFFFF"} />
        </Pressable>
        <Text style={[s.heading, ink, !dark && { color: "#FFFFFF" }]}>INEC Status</Text>
      </View>
      <ScrollView contentContainerStyle={s.list}>
        <View style={[s.card, s.row, banner]}>
          <View style={s.dot}><StatusDot status={overall} size={16} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[s.title, ink]}>{failed && !status ? "Status unavailable" : headline}</Text>
            <Text style={[s.sub, muted]}>{status?.checked_at ? "Checked " + new Date(status.checked_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : failed ? "Check your connection" : "First check in progress"}</Text>
          </View>
        </View>

        <View style={[s.card, s.row, card]}>
          <View style={[s.bell, { backgroundColor: dark ? "#183d35" : "#E6F4EC" }]}><Feather name="bell" size={22} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[s.name, ink]}>Alert Me</Text>
            <Text style={[s.sub, muted]}>When INEC is down, back or has news</Text>
          </View>
          <Switch accessibilityLabel="Alert me when INEC is down, back or has news" value={alertMe} onValueChange={toggle} trackColor={{ true: "#0F8A5F", false: "#9aa5b1" }} thumbColor="#FFFFFF" />
        </View>

        {!services.length ? (failed ? null : <ActivityIndicator color={C.primary} style={{ marginTop: 20 }} />)
          : <View style={[s.card, card, { paddingVertical: 2 }]}>
            {services.map((item, index) => <View key={item.key} style={[s.service, index > 0 && { borderTopWidth: 1, borderTopColor: card.borderColor }]}>
              <View style={s.dot}><StatusDot status={item.status} size={13} /></View>
              <View style={{ flex: 1 }}>
                <Text style={[s.name, ink]}>{item.name}</Text>
                <Text style={[s.state, { color: item.status === "unknown" ? muted.color : meter(item)[1] }]}>{LABELS[item.status]}{item.response_ms != null ? " · " + (item.response_ms / 1000).toFixed(1) + " s" : ""}</Text>
              </View>
              <View accessibilityLabel={meter(item)[0] + " of 4 bars"} style={s.bars}>
                {[1, 2, 3, 4].map(bar => <View key={bar} style={{ width: 5, height: 5 + bar * 4, borderRadius: 2, backgroundColor: bar <= meter(item)[0] ? meter(item)[1] : item.status === "down" ? "#F2B8B5" : card.borderColor }} />)}
              </View>
            </View>)}
          </View>}
        <Pressable accessibilityRole="button" onPress={onAlerts} style={[s.card, s.row, card]}>
          <View style={[s.bell, { backgroundColor: dark ? "#183d35" : "#E6F4EC" }]}><Feather name="bell" size={22} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[s.name, ink]}>Recent Alerts</Text>
            <Text style={[s.sub, muted]}>Read every alert again</Text>
          </View>
          <Feather name="chevron-right" size={22} color={muted.color} />
        </Pressable>
        <Text style={[s.sub, muted, { textAlign: "center" }]}>Checked from PollEye's server every 10 seconds. PollEye is not run by INEC.</Text>
      </ScrollView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  page: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: (StatusBar.currentHeight ?? 20) + 10, paddingBottom: 12 },
  back: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  heading: { fontSize: 19, fontFamily: "RobotoBold" },
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40, gap: 12 },
  card: { ...SHADOW, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  dot: { width: 40, alignItems: "center", justifyContent: "center" },
  state: { fontSize: 12, fontFamily: "RobotoBold", marginTop: 2 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3 },
  bell: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontFamily: "RobotoBold" },
  name: { fontSize: 14, fontFamily: "RobotoBold" },
  sub: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  service: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingVertical: 10 },
});
