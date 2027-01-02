import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { C, SHADOW } from "./brand";
import { Text, TextInput } from "./text";

// Private chat between an agent and the administrators.
type Props = { api: string; token?: string | null; dark: boolean };
type Message = { id: number; from_admin: boolean; sender: string; body: string; created_at: string; read: boolean };
type Thread = { agent_id: number; full_name: string; unit: string; unread: number; last_body: string; last_at: string | null };

const when = (value: string) => {
  // The server stores UTC and may leave the zone off.
  const date = new Date(/Z|[+-]\d\d:?\d\d$/.test(value) ? value : value + "Z");
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const palette = (dark: boolean) => dark
  ? { page: "#0b1220", card: "#172235", ink: "#edf3fa", muted: "#aab8ca", line: "#29384d" }
  : { page: C.background, card: "#FFFFFF", ink: C.header, muted: "#64748b", line: "#E6EBEF" };

function useRequest(api: string, token?: string | null) {
  // Read the key through a ref so renewing it does not restart the refresh timer.
  const key = useRef(token);
  key.current = token;
  return useCallback(async (path: string, body?: string) => {
    const response = await fetch(api + "/api/messages" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: "Bearer " + key.current, Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify({ body }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not reach the chat. Try again.");
    return data;
  }, [api]);
}

// One conversation. An agent passes "/mine"; an admin passes "/threads/<agent id>".
export function ChatThread({ api, token, dark, path, asAdmin }: Props & { path: string; asAdmin: boolean }) {
  const colors = palette(dark);
  const request = useRequest(api, token);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try { setMessages((await request(path)).messages); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the chat."); }
  }, [request, path]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 8000);
    return () => clearInterval(timer);
  }, [load]);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true); setError("");
    try { await request(path, text); setDraft(""); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Your message was not sent."); }
    finally { setSending(false); }
  };

  return <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: colors.page }}>
    <ScrollView ref={list} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
      {!messages && !error ? <ActivityIndicator color={C.primary} style={{ padding: 30 }} /> : null}
      {messages && !messages.length ? <Text style={[s.empty, { color: colors.muted }]}>{asAdmin ? "No messages yet. Write the first one." : "No messages yet. Write to the administrator."}</Text> : null}
      {messages?.map(item => {
        const mine = item.from_admin === asAdmin;
        return <View key={item.id} style={[s.bubble, mine ? { alignSelf: "flex-end", backgroundColor: C.primary } : { alignSelf: "flex-start", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }]}>
          {!mine ? <Text style={[s.sender, { color: C.primary }]}>{item.from_admin ? "PollEye Admin" : item.sender}</Text> : null}
          <Text style={[s.body, { color: mine ? "#FFFFFF" : colors.ink }]}>{item.body}</Text>
          <Text style={[s.time, { color: mine ? "#D5F0EC" : colors.muted }]}>{when(item.created_at)}{mine && item.read ? " · Read" : ""}</Text>
        </View>;
      })}
    </ScrollView>
    {error ? <Text style={s.error}>{error}</Text> : null}
    <View style={[s.composer, { backgroundColor: colors.card, borderTopColor: colors.line }]}>
      <TextInput value={draft} onChangeText={setDraft} multiline maxLength={2000} placeholder="Write a message" placeholderTextColor="#8793a3" style={[s.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.page }]} />
      <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!draft.trim() || sending} onPress={() => void send()} style={[s.send, { backgroundColor: C.primary }, (!draft.trim() || sending) && { opacity: 0.5 }]}>
        {sending ? <ActivityIndicator color="#FFFFFF" /> : <Feather name="send" size={18} color="#FFFFFF" />}
      </Pressable>
    </View>
  </KeyboardAvoidingView>;
}

// The admin's list of agents, newest conversation first.
export function AdminChat({ api, token, dark }: Props) {
  const colors = palette(dark);
  const request = useRequest(api, token);
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [open, setOpen] = useState<Thread | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      const back = BackHandler.addEventListener("hardwareBackPress", () => { setOpen(null); return true; });
      return () => back.remove();
    }
    let active = true;
    const load = () => request("/threads").then(data => { if (active) { setThreads(data.threads); setError(""); } })
      .catch(e => { if (active) setError(e.message); });
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => { active = false; clearInterval(timer); };
  }, [open, request]);

  if (open) return <View style={{ flex: 1 }}>
    <Pressable accessibilityRole="button" onPress={() => setOpen(null)} style={[s.top, { backgroundColor: colors.card, borderBottomColor: colors.line }]}>
      <Feather name="arrow-left" size={18} color={C.primary} />
      <View style={{ flex: 1 }}><Text style={[s.name, { color: colors.ink }]}>{open.full_name}</Text>{open.unit ? <Text numberOfLines={1} style={[s.small, { color: colors.muted }]}>{open.unit}</Text> : null}</View>
    </Pressable>
    <ChatThread api={api} token={token} dark={dark} path={"/threads/" + open.agent_id} asAdmin />
  </View>;

  const term = search.trim().toLowerCase();
  const rows = (threads || []).filter(item => (item.full_name + " " + item.unit).toLowerCase().includes(term));
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
    <TextInput value={search} onChangeText={setSearch} placeholder="Search agent or polling unit" placeholderTextColor="#8793a3" style={[s.search, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]} />
    {error ? <Text style={s.error}>{error}</Text> : null}
    {!threads && !error ? <ActivityIndicator color={C.primary} style={{ padding: 30 }} /> : null}
    {rows.map(item => <Pressable key={item.agent_id} accessibilityRole="button" onPress={() => setOpen(item)} style={[s.row, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <View style={{ flex: 1 }}>
        <Text style={[s.name, { color: colors.ink }]}>{item.full_name}</Text>
        <Text numberOfLines={1} style={[s.small, { color: item.unread ? colors.ink : colors.muted }]}>{item.last_body || item.unit || "No messages yet"}</Text>
        {item.last_at ? <Text style={[s.time, { color: colors.muted, textAlign: "left" }]}>{when(item.last_at)}</Text> : null}
      </View>
      {item.unread ? <View style={[s.badge, { backgroundColor: C.primary }]}><Text style={s.badgeText}>{item.unread}</Text></View> : <Feather name="chevron-right" size={18} color={colors.muted} />}
    </Pressable>)}
    {threads && !rows.length ? <Text style={[s.empty, { color: colors.muted }]}>No agents found.</Text> : null}
  </ScrollView>;
}

const s = StyleSheet.create({
  list: { padding: 16, gap: 10, flexGrow: 1 },
  empty: { textAlign: "center", fontSize: 13, padding: 24 },
  bubble: { maxWidth: "84%", borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9 },
  sender: { fontSize: 11, fontWeight: "700", marginBottom: 2 },
  body: { fontSize: 14, lineHeight: 20 },
  time: { fontSize: 10, marginTop: 4, textAlign: "right" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopWidth: 1 },
  input: { flex: 1, minHeight: 46, maxHeight: 120, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, fontSize: 14 },
  send: { width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  error: { color: "#9f1239", fontSize: 12, paddingHorizontal: 16, paddingVertical: 4 },
  top: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1 },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 14 },
  row: { ...SHADOW, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 14 },
  name: { fontSize: 14, fontWeight: "700" },
  small: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  badge: { minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
});
