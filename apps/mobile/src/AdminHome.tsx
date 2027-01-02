import { pretty } from "./names";
import { C } from "./brand";
import React, { useCallback, useEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { showDialog } from "./dialog";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "./text";
import AdminAppearance from "./AdminAppearance";
import AdminSections, { AdminSection } from "./AdminSections";
import { AdminChat } from "./DirectChat";
import AdminReporting from "./AdminReporting";
import AdminIrev from "./AdminIrev";

type Props = { api: string; token: string; dark: boolean; start?: AdminSection | "activity" | "chat" | "irev" | "reporting" | null; onBack: () => void; onSignOut: () => void };
type Activity = { polling_unit_id: number; polling_unit_name: string; polling_unit_code: string; lga: string; ward: string; active_devices: number };
type Announcement = { id: number; title: string; scope: string; read_count: number };
type Screen = "home" | "messages" | "activity" | AdminSection | "appearance" | "chat" | "irev" | "reporting";
type Channel = "push" | "sms" | "email";
type Summary = {
  election: { name: string; election_date: string } | null;
  results: string; incidents: string; applications: string;
};
type Icon = keyof typeof Feather.glyphMap;

const TEAL = C.primary;
const NAVY = C.header;
const RED = "#B4303E";
const TITLES: Record<Screen, string> = { home: "Control Centre", submit: "Submit Result", elections: "Elections", news: "INEC News", link: "Push a Link", results: "Results", incidents: "Incident Reports", agents: "Agents", coverage: "Coverage", accounts: "Accounts", messages: "Messages", activity: "Unit Activity", appearance: "Appearance & Guide", chat: "Agent Chat", reporting: "Not Yet Reporting", irev: "IReV Checks" };
const MENU: { key: Screen; icon: Icon; label: string; note: string }[] = [
  { key: "submit", icon: "plus-circle", label: "Submit Result", note: "File a result for any polling unit" },
  { key: "elections", icon: "calendar", label: "Elections", note: "Choose the election users see" },
  { key: "news", icon: "file-text", label: "INEC News", note: "Choose releases to send to users" },
  { key: "link", icon: "link", label: "Push a Link", note: "Paste a news or social link" },
  { key: "results", icon: "bar-chart-2", label: "Results", note: "Review and verify submissions" },
  { key: "incidents", icon: "flag", label: "Incident Reports", note: "Follow up on reported problems" },
  { key: "reporting", icon: "user-x", label: "Not Yet Reporting", note: "Agents to call or message" },
  { key: "coverage", icon: "map", label: "Coverage", note: "Units with results and agents" },
  { key: "agents", icon: "users", label: "Agents", note: "Applications, assignments and links" },
  { key: "accounts", icon: "shield", label: "Accounts", note: "Deactivate agents, add administrators" },
  { key: "irev", icon: "clock", label: "IReV Checks", note: "Page loading times, every 5 minutes" },
  { key: "chat", icon: "message-circle", label: "Agent Chat", note: "Private messages with your agents" },
  { key: "messages", icon: "send", label: "Messages", note: "Push notifications, SMS and email" },
  { key: "appearance", icon: "sliders", label: "Appearance & Guide", note: "Colours, fonts and guide videos" },
  { key: "activity", icon: "activity", label: "Unit Activity", note: "Where the app is in use now" },
];
const niceDate = (value: string) => {
  // A plain date is read as local time; a full timestamp is already complete.
  const date = new Date(value.length === 10 ? value + "T00:00:00" : value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
};

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
};
// Whole calendar days until polling day. Nothing is shown once it has passed.
const countdown = (value: string) => {
  const day = new Date(value.slice(0, 10) + "T00:00:00").getTime();
  const days = Math.round((day - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return days > 1 ? ` · ${days} days to go` : days === 1 ? " · Tomorrow" : days === 0 ? " · Today" : "";
};

export default function AdminHome({ api, token, dark, start, onBack, onSignOut }: Props) {
  const [screen, setScreen] = useState<Screen>(start || "home");
  // A tapped alert can arrive while the dashboard is already open.
  useEffect(() => { if (start) setScreen(start); }, [start]);
  const [channel, setChannel] = useState<Channel>("push");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [unread, setUnread] = useState(0);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [history, setHistory] = useState<Announcement[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow PollEye to open your photos to add one."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.5 });
    if (!result.canceled) setPhoto(result.assets[0]);
  };
  const [subject, setSubject] = useState("");

  // Read the key through a ref so renewing it does not restart the refresh timer.
  const key = useRef(token);
  key.current = token;
  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(api + path, { ...init, headers: { Authorization: "Bearer " + key.current, "Content-Type": "application/json", Accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail
      // Form errors arrive as a list: name the field and what is wrong with it.
      : Array.isArray(data.detail) && data.detail[0] ? String(data.detail[0].loc?.slice(-1)[0] ?? "Field") + ": " + data.detail[0].msg
      : "Request failed. Please try again.");
    return data;
  }, [api]);

  const load = useCallback(async () => {
    void request("/api/messages/unread").then(d => setUnread(d.count || 0)).catch(() => {});
    const elections = await request("/api/admin/elections").then(d => d.elections).catch(() => null);
    const active = elections?.find((item: { is_active: boolean }) => item.is_active) || null;
    // Each figure is fetched on its own, so one failure leaves a dash and not an empty screen.
    const [results, incidents, applications, presence, sent] = await Promise.allSettled([
      request("/api/result-details" + (active ? "?election_id=" + active.id : "")),
      request("/api/operations/incidents"),
      request("/api/admin/agent-applications?status=pending"),
      request("/api/community/admin/presence"),
      request("/api/notifications/admin/history"),
    ]);
    const waiting = results.status === "fulfilled" ? results.value.submissions.filter((item: { verification_status: string }) => !["verified", "disputed"].includes(item.verification_status)).length : null;
    setSummary({
      election: active,
      results: results.status === "fulfilled" ? waiting + (results.value.has_more ? "+" : "") : "–",
      incidents: incidents.status === "fulfilled" ? String(incidents.value.incidents.filter((item: { status: string }) => item.status === "open").length) : "–",
      applications: applications.status === "fulfilled" ? String(applications.value.length) : "–",
    });
    if (presence.status === "fulfilled") setActivity(presence.value.activity || []);
    if (sent.status === "fulfilled") setHistory(sent.value.notifications || []);
    const failed = [results, incidents, applications, presence, sent].some(item => item.status === "rejected") || !elections;
    setError(failed ? "Some figures could not be loaded. Pull down to try again." : "");
  }, [request]);

  // Refresh on returning to the overview, and every half minute while it is open.
  useEffect(() => {
    if (screen !== "home" && screen !== "activity" && screen !== "messages") return;
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => clearInterval(timer);
  }, [screen, load]);

  const open = (next: Screen) => { setMessage(""); setError(""); setScreen(next); };
  const leave = useRef(onBack);
  leave.current = onBack;
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (screen !== "home") open("home"); else leave.current();
      return true;
    });
    return () => back.remove();
  }, [screen]);

  const ready = !!body.trim() && (channel !== "push" || !!title.trim()) && (channel !== "email" || !!subject.trim());
  const deliver = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      if (channel === "push") {
        let image_url = "";
        if (photo) {
          const form = new FormData();
          const type = photo.mimeType || "image/jpeg";
          form.append("file", { uri: photo.uri, name: type === "image/png" ? "photo.png" : "photo.jpg", type } as unknown as Blob);
          const response = await fetch(api + "/api/notifications/admin/media", { method: "POST", headers: { Authorization: "Bearer " + key.current, Accept: "application/json" }, body: form });
          const uploaded = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(typeof uploaded.detail === "string" ? uploaded.detail : "Could not upload the photo.");
          image_url = uploaded.image_url;
        }
        const { push } = await request("/api/notifications/admin", { method: "POST", body: JSON.stringify({ title, body, image_url, scope: "everyone", kind: "announcement" }) });
        setPhoto(null);
        if (!push) setMessage("Push notification published.");
        else if (push.problem) setError("Saved, but phones did not all get it (" + push.accepted + " of " + push.phones + "). " + push.problem);
        else if (!push.phones) setError("Saved, but no phone is registered for notifications yet.");
        else setMessage("Sent to " + push.accepted + " of " + push.phones + " phones.");
        setTitle("");
        await load();
      } else if (channel === "sms") {
        const result = await request("/api/admin/sms/send", { method: "POST", body: JSON.stringify({ message: body, send_to_all: true }) });
        setMessage(result.message || "SMS request accepted.");
      } else {
        const result = await request("/api/admin/email/send-all", { method: "POST", body: JSON.stringify({ subject, body }) });
        setMessage("Email processed: " + result.sent + " sent, " + result.failed + " failed, " + result.skipped + " skipped."); setSubject("");
      }
      setBody("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the message.");
    } finally { setBusy(false); }
  };
  const send = () => showDialog(
    channel === "push" ? "Publish Notification?" : channel === "sms" ? "Send SMS?" : "Send Email?",
    channel === "push" ? "Everyone using PollEye will receive it." : channel === "sms" ? "All registered accounts with a valid phone number will receive it. SMS costs money." : "All registered admins and agents with an email address will receive it.",
    [{ text: "Cancel", style: "cancel" }, { text: "Send", onPress: () => void deliver() }],
  );

  const colors = dark
    ? { page: "#0b1220", card: "#172235", ink: "#edf3fa", muted: "#aab8ca", line: "#29384d", tint: "#12332f" }
    : { page: C.background, card: "#FFFFFF", ink: NAVY, muted: "#64748b", line: "#D6DDE4", tint: "#E7F3F1" };
  const card = [s.card, { backgroundColor: colors.card, borderColor: colors.line }];
  const field = [s.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.page }];
  const units = activity.filter(item => (item.polling_unit_name + " " + item.polling_unit_code + " " + item.ward + " " + item.lga).toLowerCase().includes(search.trim().toLowerCase()));
  const devices = activity.reduce((total, item) => total + item.active_devices, 0);

  const stat = (label: string, value: string, icon: Icon, target: Screen, alert?: boolean) => {
    const urgent = alert && value !== "0" && value !== "–";
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label + ": " + value} onPress={() => open(target)} style={({ pressed }) => [card, s.stat, urgent && { borderColor: RED }, pressed && s.pressed]}>
      <View style={s.statTop}><View style={[s.iconBox, { backgroundColor: colors.tint }]}><Feather name={icon} size={17} color={TEAL} /></View>{urgent ? <View style={s.dot} /> : null}</View>
      <Text style={[s.statValue, { color: colors.ink }]}>{value}</Text>
      <Text style={[s.statLabel, { color: colors.muted }]}>{label}</Text>
    </Pressable>;
  };

  return <KeyboardAvoidingView behavior="height" style={[s.root, { backgroundColor: colors.page }]}>
    <StatusBar barStyle="light-content" backgroundColor={NAVY} />
    <View style={[s.header, { paddingTop: (StatusBar.currentHeight ?? 20) + 10 }]}>
      <Pressable onPress={() => screen === "home" ? onBack() : open("home")} accessibilityRole="button" accessibilityLabel={screen === "home" ? "Back to app" : "Back to overview"} hitSlop={8} style={s.back}><Feather name="arrow-left" size={21} color="#FFFFFF" /></Pressable>
      <View style={{ flex: 1 }}><Text style={s.eyebrow}>POLLEYE ADMIN</Text><Text style={s.heading}>{TITLES[screen]}</Text></View>
    </View>
    {screen === "submit" ? <AdminSections api={api} token={token} dark={dark} section="submit" /> : screen === "chat" ? <AdminChat api={api} token={token} dark={dark} /> : <ScrollView key={screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
      refreshControl={screen === "home" || screen === "activity" ? <RefreshControl refreshing={refreshing} colors={[TEAL]} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} /> : undefined}>
      {error ? <View style={s.error}><Text style={s.errorText}>{error}</Text></View> : null}
      {message ? <View style={s.success}><Text style={s.successText}>{message}</Text></View> : null}

      {MENU.filter(item => item.key === screen && screen !== "accounts").map(item => <View key={item.key} style={s.intro}>
        <View style={[s.iconBox, { backgroundColor: colors.tint }]}><Feather name={item.icon} size={18} color={TEAL} /></View>
        <Text style={[s.small, { color: colors.muted, flex: 1 }]}>{item.note}</Text>
      </View>)}
      {screen === "home" ? !summary ? <ActivityIndicator color={TEAL} style={{ padding: 40 }} /> : <>
        <View>
          <Text style={{ color: colors.ink, fontSize: 20, fontWeight: "700" }}>{greeting()}</Text>
          <Text style={[s.small, { color: colors.muted }]}>{niceDate(new Date().toISOString())}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => open("elections")} style={({ pressed }) => [s.banner, pressed && s.pressed]}>
          <View style={{ flex: 1 }}>
            <Text style={s.bannerEyebrow}>ACTIVE ELECTION</Text>
            <Text style={s.bannerTitle}>{summary.election?.name || "No Active Election"}</Text>
            <Text style={s.bannerMeta}>{summary.election ? niceDate(summary.election.election_date) + countdown(summary.election.election_date) : "Tap to choose one"}</Text>
          </View>
          <Feather name="chevron-right" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={s.grid}>
          {stat("Results to Review", summary.results, "bar-chart-2", "results", true)}
          {stat("Open Incidents", summary.incidents, "flag", "incidents", true)}
          {stat("Agent Applications", summary.applications, "user-plus", "agents", true)}
          {stat("Active Devices", String(devices), "smartphone", "activity")}
        </View>
        {([["ELECTION DAY", ["submit", "results", "incidents", "reporting", "coverage", "activity", "irev"]], ["PEOPLE", ["agents", "accounts"]], ["COMMUNICATION", ["chat", "messages", "news", "link"]], ["SETTINGS", ["elections", "appearance"]]] as const).map(([heading, keys]) => <React.Fragment key={heading}>
        <Text style={[s.section, { color: colors.muted }]}>{heading}</Text>
        <View style={[card, s.menu]}>
          {MENU.filter(item => (keys as readonly string[]).includes(item.key)).map((item, index) => <Pressable key={item.key} accessibilityRole="button" onPress={() => open(item.key)} style={({ pressed }) => [s.menuRow, index > 0 && { borderTopWidth: 1, borderTopColor: colors.line }, pressed && s.pressed]}>
            <View style={[s.iconBox, { backgroundColor: colors.tint }]}><Feather name={item.icon} size={17} color={TEAL} /></View>
            <View style={{ flex: 1 }}><Text style={[s.menuLabel, { color: colors.ink }]}>{item.label}</Text><Text style={[s.small, { color: colors.muted }]}>{item.note}</Text></View>
            {item.key === "chat" && unread ? <View style={[s.count, { backgroundColor: colors.tint }]}><Text style={s.countText}>{unread}</Text></View> : null}
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Pressable>)}
        </View>
        </React.Fragment>)}
        <Pressable accessibilityRole="button" onPress={() => showDialog("Sign Out?", "You will need your password to sign in again.", [{ text: "Cancel", style: "cancel" }, { text: "Sign Out", style: "destructive", onPress: onSignOut }])} style={[card, s.signout]}>
          <Feather name="log-out" size={17} color={RED} /><Text style={s.signoutText}>Sign Out</Text>
        </Pressable>
      </> : screen === "activity" ? <>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search polling unit, ward or LGA" placeholderTextColor="#8793a3" style={[s.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]} />
        <Text style={[s.small, { color: colors.muted }]}>Anonymous app installations recently active in each chosen polling unit. These are not verified people.</Text>
        {units.length ? <View style={[card, s.menu]}>
          {units.map((item, index) => <View key={item.polling_unit_id} style={[s.menuRow, index > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
            <View style={{ flex: 1 }}><Text style={[s.menuLabel, { color: colors.ink }]}>{pretty(item.polling_unit_name)}</Text><Text style={[s.small, { color: colors.muted }]}>{item.polling_unit_code} · {item.ward}, {item.lga}</Text></View>
            <View style={[s.count, { backgroundColor: colors.tint }]}><Text style={s.countText}>{item.active_devices}</Text></View>
          </View>)}
        </View> : <Text style={[s.empty, { color: colors.muted }]}>No recent activity found.</Text>}
      </> : screen === "appearance" ? <AdminAppearance api={api} token={token} dark={dark} />
      : screen === "messages" ? <>
        <View style={[s.segment, { backgroundColor: colors.card, borderColor: colors.line }]}>
          {([["push", "Push"], ["sms", "SMS"], ["email", "Email"]] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: channel === value }} onPress={() => { setChannel(value); setMessage(""); setError(""); }} style={[s.segmentItem, channel === value && { backgroundColor: TEAL }]}>
            <Text style={[s.segmentText, { color: channel === value ? "#FFFFFF" : colors.muted }]}>{label}</Text>
          </Pressable>)}
        </View>
        <View style={card}>
          <Text style={[s.small, { color: colors.muted }]}>{channel === "push" ? "Sent to everyone using PollEye." : channel === "sms" ? "Sent to registered accounts with a valid Nigerian phone number." : "Sent to registered admins and agents, except those who unsubscribed."}</Text>
          {channel === "push" ? <><Text style={[s.label, { color: colors.ink }]}>Title</Text><TextInput value={title} onChangeText={setTitle} style={field} placeholder="Notification title" placeholderTextColor="#8793a3" /></> : null}
          {channel === "email" ? <><Text style={[s.label, { color: colors.ink }]}>Subject</Text><TextInput value={subject} onChangeText={setSubject} style={field} placeholder="Email subject" placeholderTextColor="#8793a3" /></> : null}
          <Text style={[s.label, { color: colors.ink }]}>Message</Text>
          <TextInput value={body} onChangeText={setBody} multiline maxLength={channel === "push" ? 2000 : undefined} style={[field, s.multiline]} placeholder="Write your message" placeholderTextColor="#8793a3" />
          {channel === "push" ? <Text style={{ color: colors.muted, fontSize: 12, textAlign: "right", marginTop: 6 }}>{body.length}/2000</Text> : null}
          {channel === "push" ? photo ? <View style={{ marginTop: 10, gap: 8 }}>
            <Image source={{ uri: photo.uri }} style={{ width: "100%", height: 180, borderRadius: 12 }} resizeMode="cover" />
            <Pressable accessibilityRole="button" onPress={() => setPhoto(null)} style={[s.attach, { borderColor: colors.line }]}><Feather name="x" size={17} color="#B4303E" /><Text style={{ color: "#B4303E", fontSize: 13 }}>Remove Photo</Text></Pressable>
          </View> : <Pressable accessibilityRole="button" onPress={() => void pickPhoto()} style={[s.attach, { borderColor: colors.line, marginTop: 10 }]}><Feather name="image" size={17} color={TEAL} /><Text style={{ color: TEAL, fontSize: 13 }}>Add Photo</Text></Pressable> : null}
          <Pressable accessibilityRole="button" disabled={busy || !ready} onPress={send} style={[s.send, (busy || !ready) && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <><Feather name="send" size={16} color="#FFFFFF" /><Text style={s.sendText}>{channel === "push" ? "Publish Notification" : channel === "sms" ? "Send SMS" : "Send Email"}</Text></>}
          </Pressable>
        </View>
        {channel === "push" && history.length ? <>
          <Text style={[s.section, { color: colors.muted }]}>RECENT ANNOUNCEMENTS</Text>
          <View style={[card, s.menu]}>
            {history.slice(0, 8).map((item, index) => <View key={item.id} style={[s.menuRow, index > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
              <View style={{ flex: 1 }}><Text style={[s.menuLabel, { color: colors.ink }]}>{item.title}</Text><Text style={[s.small, { color: colors.muted }]}>{item.read_count} reads</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel={"Delete " + item.title} hitSlop={10} onPress={() => showDialog("Delete Notification?", "\"" + item.title + "\" will be removed from everyone's in-app inbox. Push alerts already delivered cannot be recalled.", [
                { text: "Cancel", style: "cancel" },
                { text: "Delete", style: "destructive", onPress: () => { request("/api/notifications/admin/" + item.id, { method: "DELETE" }).then(() => setHistory(items => items.filter(other => other.id !== item.id))).catch(e => showDialog("Could Not Delete", e instanceof Error ? e.message : "Please try again.")); } },
              ])}><Feather name="trash-2" size={18} color="#B4303E" /></Pressable>
            </View>)}
          </View>
        </> : null}
      </> : screen === "reporting" ? <AdminReporting api={api} token={token} dark={dark} /> : screen === "irev" ? <AdminIrev api={api} token={token} dark={dark} /> : <AdminSections api={api} token={token} dark={dark} section={screen} />}
    </ScrollView>}
  </KeyboardAvoidingView>;
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { backgroundColor: NAVY, paddingHorizontal: 16, paddingBottom: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  back: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  eyebrow: { color: "#5CC8BB", fontSize: 10, fontWeight: "700", letterSpacing: 1.8 },
  heading: { color: "#FFFFFF", fontSize: 19, fontWeight: "700", marginTop: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  intro: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { borderRadius: 14, borderWidth: 1, padding: 16 },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: TEAL, borderRadius: 14, padding: 18 },
  bannerEyebrow: { color: "#CDEDE8", fontSize: 10, fontWeight: "700", letterSpacing: 1.5 },
  bannerTitle: { color: "#FFFFFF", fontSize: 17, lineHeight: 23, fontWeight: "700", marginTop: 6 },
  bannerMeta: { color: "#E2F4F1", fontSize: 12, marginTop: 3 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  stat: { width: "47%", flexGrow: 1, padding: 14 },
  statTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  statValue: { fontSize: 26, lineHeight: 32, fontWeight: "700", marginTop: 12, fontVariant: ["tabular-nums"] },
  statLabel: { fontSize: 12, marginTop: 2 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: RED },
  iconBox: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  section: { fontSize: 11, fontWeight: "700", letterSpacing: 1.5, marginTop: 8, marginLeft: 4 },
  menu: { paddingVertical: 2 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 66, paddingVertical: 12 },
  menuLabel: { fontSize: 14, fontWeight: "700" },
  small: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  pressed: { opacity: 0.7 },
  signout: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 6 },
  signoutText: { color: RED, fontWeight: "700" },
  count: { minWidth: 38, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  countText: { color: TEAL, fontWeight: "700" },
  empty: { textAlign: "center", padding: 24, fontSize: 13 },
  segment: { flexDirection: "row", borderWidth: 1, borderRadius: 14, padding: 4, gap: 4 },
  segmentItem: { flex: 1, minHeight: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segmentText: { fontSize: 13, fontWeight: "700" },
  label: { fontSize: 12, fontWeight: "700", marginTop: 16, marginBottom: 7 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 14 },
  attach: { minHeight: 46, borderWidth: 1, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  multiline: { minHeight: 130, textAlignVertical: "top", paddingTop: 12 },
  send: { marginTop: 18, minHeight: 50, borderRadius: 12, backgroundColor: TEAL, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  sendText: { color: "#FFFFFF", fontWeight: "700" },
  error: { backgroundColor: "#fff1f2", padding: 12, borderRadius: 12 },
  errorText: { color: "#9f1239", fontSize: 12 },
  success: { backgroundColor: "#ecfdf5", padding: 12, borderRadius: 12 },
  successText: { color: "#047857", fontWeight: "700", fontSize: 12 },
});
