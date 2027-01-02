import { pretty } from "./names";
import { C, SHADOW } from "./brand";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { showDialog } from "./dialog";
import { Text } from "./text";
import { Feather } from "@expo/vector-icons";
import { ChatThread } from "./DirectChat";

type Props = { api: string; dark: boolean; token?: string | null; onBack: () => void; onSignOut: () => void; onSubmit: () => void; onReport: () => void; onCommunity: () => void; onResults: () => void; startChat?: boolean; onChatClosed?: () => void; onUnlink?: () => Promise<void> };
type Agent = { id: number; full_name: string; email: string; phone_number?: string | null; role: string; is_active: boolean; must_change_password?: boolean };
type Assignment = { election: { id: number; name: string; election_date: string }; polling_unit: { id: number; code: string; name: string; lga: string; ward: string; state?: string } };
type AssignmentsResponse = { assignments?: Assignment[]; active_election?: { id: number; name: string; election_date: string } | null };

type Icon = keyof typeof Feather.glyphMap;
const RED = "#B4303E";
// Polling day as "in 3 days", "today" or nothing once it has passed.
const daysLeft = (value: string) => {
  const day = new Date(value.slice(0, 10) + "T00:00:00");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((day.getTime() - today.getTime()) / 86400000);
  return Number.isNaN(days) || days < 0 ? "" : days === 0 ? " · Today" : days === 1 ? " · Tomorrow" : " · In " + days + " days";
};
const niceDate = (value: string) => {
  const day = new Date(value.slice(0, 10) + "T00:00:00");
  return Number.isNaN(day.getTime()) ? value : day.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
};
const greeting = () => { const hour = new Date().getHours(); return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"; };

export default function AgentProfile({ api, dark, token, onBack, onSignOut, onSubmit, onReport, onCommunity, onResults, startChat, onChatClosed, onUnlink }: Props) {
  const [chat, setChat] = useState(!!startChat);
  const [unread, setUnread] = useState(0);
  // A tapped alert can arrive while the dashboard is already open.
  useEffect(() => { if (startChat) setChat(true); }, [startChat]);
  const closeChat = useCallback(() => { setChat(false); onChatClosed?.(); }, [onChatClosed]);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [activeElection, setActiveElection] = useState<AssignmentsResponse["active_election"]>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // null while unknown, so an offline phone never claims that nothing was sent.
  const [result, setResult] = useState<{ sent: boolean; status?: string } | null>(null);
  const colors = dark
    ? { page: "#0b1220", card: "#172235", border: "#29384d", text: "#edf3fa", muted: "#aab8ca", soft: "#1c3b32" }
    : { page: C.background, card: "#ffffff", border: "#E6EBEF", text: C.header, muted: "#64748b", soft: "#E7F3F1" };
  // Read the key through a ref so renewing it does not reload the screen.
  const key = useRef(token);
  key.current = token;

  const load = useCallback(async () => {
    setError("");
    const headers = key.current ? { Authorization: "Bearer " + key.current } : undefined;
    try {
      const [profileResponse, assignmentResponse] = await Promise.all([
        fetch(api + "/api/auth/me", { credentials: "include", headers }),
        fetch(api + "/api/agent/assignments", { credentials: "include", headers }),
      ]);
      if (!profileResponse.ok) throw new Error(profileResponse.status === 401 ? "Your session has expired. Please sign in again." : "Unable to load your agent profile.");
      const profile = await profileResponse.json() as Agent;
      if (profile.role !== "agent") throw new Error("This mobile workspace is for agent accounts.");
      setAgent(profile);
      if (assignmentResponse.ok) {
        const data = await assignmentResponse.json() as AssignmentsResponse;
        setAssignments(data.assignments || []);
        setActiveElection(data.active_election || null);
      } else {
        setAssignments([]);
        setActiveElection(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your agent details. Check your connection.");
    } finally { setLoading(false); }
  // The key can arrive a moment after the screen opens from an alert.
  }, [api, !!token]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (chat) return;
    const check = () => void fetch(api + "/api/messages/unread", { headers: { Authorization: "Bearer " + key.current } })
      .then(r => r.ok ? r.json() : null).then(d => { if (d) setUnread(d.count || 0); }).catch(() => {});
    check();
    const timer = setInterval(check, 20000);
    return () => clearInterval(timer);
  }, [api, chat, !!token]);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { if (chat) closeChat(); else onBack(); return true; });
    return () => back.remove();
  }, [onBack, chat, closeChat]);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    // While the key still works, stop chat alerts to this phone.
    await onUnlink?.();
    try { await fetch(api + "/api/auth/logout", { method: "POST", credentials: "include", headers: key.current ? { Authorization: "Bearer " + key.current } : undefined }); } catch {}
    onSignOut();
  };

  const uniqueUnits = [...new Map(assignments.map(item => [item.polling_unit.id, item.polling_unit])).values()];
  const unit = uniqueUnits.length === 1 ? uniqueUnits[0] : null;

  const electionId = activeElection?.id;
  const unitId = unit?.id;
  // Has anything reached PollEye for this unit: the agent's own record, or a sheet sent from the app.
  const checkResult = useCallback(async () => {
    if (!electionId || !unitId) return;
    try {
      const [own, sheets] = await Promise.all([
        fetch(api + "/api/result-details?election_id=" + electionId + "&polling_unit_id=" + unitId, { headers: { Authorization: "Bearer " + key.current } }),
        fetch(api + "/api/public-result-reports/submitted-units?election_id=" + electionId),
      ]);
      if (!own.ok || !sheets.ok) return;
      const mine = (await own.json()).submissions?.[0];
      const ids = (await sheets.json()).polling_unit_ids;
      setResult({ sent: !!mine || (Array.isArray(ids) && ids.includes(unitId)), status: mine?.verification_status });
    } catch {/* Offline: leave it unknown. */}
  }, [api, electionId, unitId]);
  useEffect(() => { setResult(null); void checkResult(); }, [checkResult]);
  const refresh = async () => { setRefreshing(true); await Promise.all([load(), checkResult()]); setRefreshing(false); };

  const card = [s.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const heading = (label: string) => <Text style={[s.section, { color: colors.muted }]}>{label}</Text>;
  const line = (label: string, value: string, index: number) => <View key={label} style={[s.line, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
    <Text style={[s.small, { color: colors.muted }]}>{label}</Text>
    <Text style={[s.value, { color: colors.text }]}>{value || "Not provided"}</Text>
  </View>;
  const action = (icon: Icon, label: string, note: string, onPress: () => void, index: number) =>
    <Pressable key={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.menuRow, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }, pressed && s.pressed]}>
      <View style={[s.iconBox, { backgroundColor: colors.soft }]}><Feather name={icon} size={17} color={C.primary} /></View>
      <View style={{ flex: 1 }}><Text style={[s.menuLabel, { color: colors.text }]}>{label}</Text><Text style={[s.small, { color: colors.muted }]}>{note}</Text></View>
      <Feather name="chevron-right" size={18} color={colors.muted} />
    </Pressable>;

  return <View style={{ flex: 1, backgroundColor: colors.page }}>
    <StatusBar barStyle="light-content" backgroundColor={C.header} />
    <View style={[s.header, { backgroundColor: C.header, paddingTop: (StatusBar.currentHeight ?? 20) + 10 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to app" onPress={chat ? closeChat : onBack} hitSlop={8} style={s.back}><Feather name="arrow-left" size={21} color="#FFFFFF" /></Pressable>
      <View style={{ flex: 1 }}><Text style={s.eyebrow}>POLLEYE AGENT</Text><Text style={s.title}>{chat ? "Message Admin" : "My Dashboard"}</Text></View>
    </View>
    {chat ? <ChatThread api={api} token={token} dark={dark} path="/mine" asAdmin={false} /> : <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} colors={[C.primary]} onRefresh={() => void refresh()} />}>
      {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text><Pressable accessibilityRole="button" onPress={() => { setLoading(true); void load(); }}><Text style={s.retry}>Try Again</Text></Pressable></View> : null}
      {loading ? <ActivityIndicator color={C.primary} style={{ padding: 40 }} /> : agent ? <>
        <View>
          <Text style={[s.greeting, { color: colors.text }]}>{greeting()}, {agent.full_name.split(" ")[0]}</Text>
          <Text style={[s.small, { color: colors.muted }]}>{agent.is_active ? "Active polling unit agent" : "Inactive account"}</Text>
        </View>
        <View style={[s.banner, { backgroundColor: C.primary }]}>
          <Text style={s.bannerEyebrow}>ACTIVE ELECTION</Text>
          <Text style={s.bannerTitle}>{activeElection?.name || "No Active Election"}</Text>
          {activeElection ? <Text style={s.bannerMeta}>{niceDate(activeElection.election_date) + daysLeft(activeElection.election_date)}</Text> : null}
        </View>

        {heading("MY POLLING UNIT")}
        <View style={card}>
          {unit ? <>
            <Text style={[s.unitName, { color: colors.text }]}>{pretty(unit.name)}</Text>
            <Text style={[s.small, { color: colors.muted }]}>{unit.code} · {pretty(unit.ward)}, {unit.lga}</Text>
            {activeElection ? <View style={[s.state, { backgroundColor: !result ? colors.soft : result.sent ? "#E7F3F1" : "#FFF4DD" }]}>
              <Feather name={result?.sent ? "check-circle" : "clock"} size={16} color={result && !result.sent ? "#8A5A00" : C.primary} />
              <Text style={[s.stateText, { color: !result ? colors.muted : result.sent ? "#0F766E" : "#8A5A00" }]}>{!result ? "Checking result status…" : !result.sent ? "No result sent yet" : result.status ? "Result sent · " + result.status.replace(/_/g, " ") : "Result received"}</Text>
            </View> : null}
            {activeElection && result && !result.sent ? <Pressable accessibilityRole="button" onPress={onSubmit} style={[s.primary, { backgroundColor: C.primary }]}><Feather name="upload" size={17} color="#FFFFFF" /><Text style={s.primaryText}>Send Result Sheet</Text></Pressable> : null}
          </> : <Text style={[s.empty, { color: colors.muted }]}>{uniqueUnits.length > 1 ? "More than one polling unit is linked to this account. Please contact an administrator to confirm your assignment." : "No polling unit has been assigned to this account yet. Please contact an administrator."}</Text>}
        </View>

        {heading("QUICK ACTIONS")}
        <View style={[card, s.menu]}>
          {([
            ["message-circle", "Message Admin", unread ? unread + (unread === 1 ? " new message" : " new messages") : "Private chat with the administrator", () => setChat(true)],
            ["plus-circle", "Submit Result", "Send your unit's result sheet", onSubmit],
            ["flag", "Report Incident", "Tell us about a problem at your unit", onReport],
            ["users", "Community", "Talk with people in your area", onCommunity],
            ["bar-chart-2", "Election Results", "Follow results as they come in", onResults],
          ] as const).map(([icon, label, note, onPress], index) => action(icon, label, note, onPress, index))}
        </View>

        {heading("MY ACCOUNT")}
        <View style={[card, s.menu]}>
          {([["Full Name", agent.full_name], ["Email", agent.email], ["Phone", agent.phone_number || ""], ["Agent ID", String(agent.id)]] as const).map(([label, value], index) => line(label, value, index))}
        </View>
        {agent.must_change_password ? <View style={s.notice}><Feather name="alert-circle" size={18} color="#9a6700" /><Text style={s.noticeText}>Your account requires a password update. Please contact your administrator for the approved password-change process.</Text></View> : null}

        <Pressable accessibilityRole="button" onPress={() => void Linking.openURL("tel:112")} style={[card, s.row]}>
          <Feather name="phone-call" size={17} color={RED} /><Text style={s.redText}>In Danger? Call 112</Text>
        </Pressable>
      </> : null}
      <Pressable accessibilityRole="button" disabled={signingOut} onPress={() => showDialog("Sign Out?", "You will need your password to sign in again.", [{ text: "Cancel", style: "cancel" }, { text: "Sign Out", style: "destructive", onPress: () => void signOut() }])} style={[card, s.row, signingOut && { opacity: 0.6 }]}>
        {signingOut ? <ActivityIndicator color={RED} /> : <><Feather name="log-out" size={17} color={RED} /><Text style={s.redText}>Sign Out</Text></>}
      </Pressable>
    </ScrollView>}
  </View>;
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  back: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  eyebrow: { color: "#5CC8BB", fontSize: 10, fontWeight: "700", letterSpacing: 1.8 },
  title: { color: "#FFFFFF", fontSize: 19, fontWeight: "700", marginTop: 1 },
  page: { padding: 16, paddingBottom: 40, gap: 12 },
  greeting: { fontSize: 20, fontWeight: "700" },
  small: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  banner: { ...SHADOW, borderRadius: 14, padding: 18 },
  bannerEyebrow: { color: "#CDEDE8", fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  bannerTitle: { color: "#FFFFFF", fontSize: 17, lineHeight: 23, fontWeight: "700", marginTop: 6 },
  bannerMeta: { color: "#E2F4F1", fontSize: 12, marginTop: 3 },
  section: { fontSize: 11, fontWeight: "700", letterSpacing: 1.5, marginTop: 8, marginLeft: 4 },
  card: { ...SHADOW, borderRadius: 14, borderWidth: 1, padding: 16 },
  unitName: { fontSize: 16, lineHeight: 22, fontWeight: "700" },
  state: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, padding: 12, marginTop: 12 },
  stateText: { flex: 1, fontSize: 13, fontWeight: "700" },
  primary: { minHeight: 50, borderRadius: 12, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginTop: 12 },
  primaryText: { color: "#FFFFFF", fontWeight: "700" },
  empty: { fontSize: 13, lineHeight: 20 },
  menu: { paddingVertical: 2 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 66, paddingVertical: 12 },
  menuLabel: { fontSize: 14, fontWeight: "700" },
  iconBox: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  line: { paddingVertical: 12 },
  value: { fontSize: 14, fontWeight: "700", marginTop: 2 },
  notice: { flexDirection: "row", gap: 10, backgroundColor: "#fff7df", padding: 13, borderRadius: 12 },
  noticeText: { flex: 1, color: "#775500", fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  redText: { color: RED, fontWeight: "700" },
  errorBox: { backgroundColor: "#fff1f2", padding: 12, borderRadius: 12 },
  errorText: { color: "#9f1239", fontSize: 12, lineHeight: 18 },
  retry: { color: "#9f1239", fontWeight: "700", fontSize: 12, marginTop: 8 },
});
