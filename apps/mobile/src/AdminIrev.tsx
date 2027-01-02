import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C, SHADOW } from "./brand";
import { Text, TextInput } from "./text";

// How long the IReV pages take to open, reported to administrators every five minutes.
type Step = { page: string; seconds: number; problem: string };
type Report = { at: string; title: string; steps: Step[] };
type State = { enabled: boolean; election_id: string; reports: Report[] };

const took = (seconds: number) => seconds < 60 ? seconds.toFixed(1) + " s" : Math.floor(seconds / 60) + " min " + Math.floor(seconds % 60) + " s";
const when = (value: string) => new Date(value).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function AdminIrev({ api, token, dark }: { api: string; token: string; dark: boolean }) {
  const colors = dark
    ? { card: "#172235", ink: "#edf3fa", muted: "#aab8ca", line: "#29384d", page: "#0b1220" }
    : { card: "#FFFFFF", ink: C.header, muted: "#64748b", line: "#E6EBEF", page: C.background };
  const key = useRef(token);
  key.current = token;
  const [state, setState] = useState<State | null>(null);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (path: string, method = "GET", body?: unknown) => {
    const response = await fetch(api + "/api/irev-timing" + path, {
      method, headers: { Authorization: "Bearer " + key.current, Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed. Please try again.");
    return data;
  }, [api]);
  const load = useCallback(async () => {
    try { setState(await call("")); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the reports."); }
  }, [call]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => clearInterval(timer);
  }, [load]);

  const act = async (run: () => Promise<unknown>, done: string) => {
    setBusy(true); setError(""); setNotice("");
    try { await run(); setNotice(done); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not complete the request."); }
    finally { setBusy(false); }
  };
  const card = [s.card, { backgroundColor: colors.card, borderColor: colors.line }];
  const button = (label: string, icon: React.ComponentProps<typeof Feather>["name"], onPress: () => void, plain?: boolean) =>
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={[s.button, { borderColor: C.primary, backgroundColor: plain ? "transparent" : C.primary }, busy && { opacity: 0.5 }]}>
      <Feather name={icon} size={16} color={plain ? C.primary : "#FFFFFF"} /><Text style={{ color: plain ? C.primary : "#FFFFFF", fontWeight: "700" }}>{label}</Text>
    </Pressable>;

  return <View style={{ gap: 12 }}>
    {error ? <Text style={s.error}>{error}</Text> : null}
    {notice ? <Text style={s.success}>{notice}</Text> : null}
    {!state ? !error ? <ActivityIndicator color={C.primary} style={{ padding: 30 }} /> : null : <>
      <View style={card}>
        <Text style={[s.name, { color: colors.ink }]}>{state.enabled ? "Reports Are On" : "Reports Are Off"}</Text>
        <Text style={[s.small, { color: colors.muted }]}>{state.enabled ? "Administrators get a push every 5 minutes." : "Turn on to get a push every 5 minutes."} Times are measured from the PollEye server, so your own network may differ.</Text>
        {button(state.enabled ? "Stop Reports" : "Start 5-Minute Reports", state.enabled ? "pause" : "play",
          () => void act(() => call("", "PUT", { enabled: !state.enabled }), state.enabled ? "Reports stopped." : "Reports started."))}
        {button("Check Now", "refresh-cw", () => void act(() => call("/check", "POST"), "Checking. The report appears below shortly."), true)}
      </View>
      <View style={card}>
        <Text style={[s.name, { color: colors.ink }]}>Election To Check</Text>
        <Text style={[s.small, { color: colors.muted }]}>Starts with the 2023 Rivers governorship election. For another, paste its IReV link.</Text>
        <TextInput value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} placeholder="https://www.inecelectionresults.ng/elections/..." placeholderTextColor="#8793a3" style={[s.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.page }]} />
        {link.trim() ? button("Use This Election", "check", () => void act(async () => { await call("", "PUT", { election_link: link.trim() }); setLink(""); }, "Election changed.")) : null}
      </View>
      {state.reports.map(report => <View key={report.at} style={card}>
        <Text style={[s.name, { color: colors.ink }]}>{report.title}</Text>
        <Text style={[s.small, { color: colors.muted }]}>{when(report.at)}</Text>
        {report.steps.map(step => <View key={step.page} style={[s.line, { borderTopColor: colors.line }]}>
          <Text style={[s.small, { color: colors.ink, flex: 1 }]}>{step.page}</Text>
          <Text style={[s.value, { color: step.problem ? "#B4303E" : C.primary }]}>{step.problem || took(step.seconds)}</Text>
        </View>)}
      </View>)}
      {!state.reports.length ? <Text style={[s.small, { color: colors.muted, textAlign: "center" }]}>No reports yet. Tap Check Now.</Text> : null}
    </>}
  </View>;
}

const s = StyleSheet.create({
  card: { ...SHADOW, borderWidth: 1, borderRadius: 14, padding: 16 },
  name: { fontSize: 14, fontWeight: "700" },
  small: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  button: { minHeight: 48, borderWidth: 1, borderRadius: 12, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginTop: 12 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 13, marginTop: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, paddingTop: 8, marginTop: 8 },
  value: { fontSize: 12, fontWeight: "700", textAlign: "right", maxWidth: "48%" },
  error: { color: "#9f1239", backgroundColor: "#fff1f2", padding: 12, borderRadius: 12, fontSize: 12 },
  success: { color: "#047857", backgroundColor: "#ecfdf5", padding: 12, borderRadius: 12, fontSize: 12 },
});
