import { pretty } from "./names";
import { C } from "./brand";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { showDialog } from "./dialog";
import SubmitResult from "./SubmitResult";
import { Feather } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import { Text, TextInput } from "./text";
import { partyLogoUrls } from "./partyLogoUrls";

export type AdminSection = "submit" | "link" | "news" | "elections" | "results" | "coverage" | "incidents" | "agents" | "accounts";
type Props = { api: string; token: string; dark: boolean; section: AdminSection };

type Election = { id: number; name: string; election_date: string; is_active: boolean };
type Unit = { id: number; code: string; name: string; lga: string; ward: string };
type Submission = { id: number; polling_unit: Unit; agent: { full_name: string; phone_number?: string | null }; submitted_at: string; is_flagged: boolean; verification_status: string };
type Detail = Submission & { flags?: string[];
  accredited_voters: number | null; valid_votes: number | null; rejected_votes: number | null;
  party_results: { party: string; votes: number }[]; evidence: { id: number; image_url: string }[];
};
type Incident = { id: number; category: string; severity: string; status: string; description: string; resolution_notes: string | null; reporter_name: string | null; assigned_to: number | null; created_at: string; reporter_phone?: string | null; videos: { id: number; content_type?: string }[] };
type Application = { id: number; full_name: string; phone_number: string; email: string; status: string; polling_unit: Unit | null };
type Assignment = { id: number; agent: { id: number; full_name: string; email: string; phone_number?: string | null }; polling_unit: Unit };
type Request = (path: string, method?: string, body?: unknown) => Promise<any>;
type Colors = { card: string; ink: string; muted: string; line: string };

const TEAL = C.primary;
const RED = "#B4303E";
const title = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
const when = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const place = (unit: Unit | null) => unit ? unit.code + " · " + pretty(unit.ward) + ", " + unit.lga : "No polling unit";

const confirm = (heading: string, message: string, action: string, run: () => void, destructive = false) =>
  showDialog(heading, message, [{ text: "Cancel", style: "cancel" }, { text: action, style: destructive ? "destructive" : "default", onPress: run }]);

export default function AdminSections({ api, token, dark, section }: Props) {
  // Read the key through a ref so renewing it does not reload screens or clear typed notes.
  const key = useRef(token);
  key.current = token;
  const request = useCallback<Request>(async (path, method = "GET", body) => {
    const response = await fetch(api + path, {
      method,
      headers: { Authorization: "Bearer " + key.current, Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed (error " + response.status + "). Please try again.");
    return data;
  }, [api]);
  const colors: Colors = dark
    ? { card: "#172235", ink: "#edf3fa", muted: "#aab8ca", line: "#29384d" }
    : { card: "#FFFFFF", ink: C.header, muted: "#64748b", line: "#D6DDE4" };
  const shared = { request, colors };
  if (section === "submit") return <SubmitResult api={api} adminToken={token} dark={dark} />;
  if (section === "link") return <PushLink {...shared} api={api} />;
  if (section === "news") return <InecNews {...shared} />;
  if (section === "elections") return <Elections {...shared} />;
  if (section === "results") return <Results {...shared} api={api} token={token} />;
  if (section === "incidents") return <Incidents {...shared} api={api} token={token} />;
  if (section === "coverage") return <Coverage {...shared} />;
  if (section === "accounts") return <Accounts {...shared} />;
  return <Agents {...shared} />;
}

// Loads a list and runs actions against it, with one place for busy and error states.
function useAdmin<T>(fetcher: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    try { setData(await fetcher()); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load. Check your connection."); }
  }, deps);
  useEffect(() => { void load(); }, [load]);
  const act = async (run: () => Promise<any>, done?: string) => {
    if (busy) return false;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await run();
      setNotice(done || result?.message || "Saved.");
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete the request.");
      return false;
    } finally { setBusy(false); }
  };
  return { data, error, notice, busy, load, act };
}

function Status({ error, notice, loading, onRetry }: { error: string; notice: string; loading: boolean; onRetry: () => void }) {
  return <>
    {error ? <View style={s.error}><Feather name="alert-circle" size={22} color="#9f1239" /><Text style={s.errorText}>{error}</Text><Pressable onPress={onRetry}><Text style={s.retry}>Try Again</Text></Pressable></View> : null}
    {notice ? <View style={s.success}><Text style={s.successText}>{notice}</Text></View> : null}
    {loading && !error ? <ActivityIndicator color={TEAL} style={{ padding: 24 }} /> : null}
  </>;
}

function Empty({ text, colors }: { text: string; colors: Colors }) {
  return <View style={[s.empty, { borderColor: colors.line, backgroundColor: colors.card }]}><Feather name="inbox" size={28} color={colors.muted} /><Text style={{ color: colors.muted, textAlign: "center" }}>{text}</Text></View>;
}

function Person({ name, colors }: { name: string; colors: Colors }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: TEAL, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{initials}</Text></View>
    <Text style={[s.name, { color: colors.ink, flex: 1 }]}>{name}</Text>
  </View>;
}

const ICONS: [RegExp, React.ComponentProps<typeof Feather>["name"]][] = [[/^(Approve|Verify|Save|Make Active)/, "check"], [/^(Reject|Cancel|Close)/, "x"], [/^(Remove|Delete|Clear|Permanently)/, "trash-2"], [/^(Dispute)/, "alert-triangle"], [/^(Send|Message|Open WhatsApp)/, "send"], [/^(Add|Create)/, "plus"], [/^Reassign/, "repeat"], [/^Share/, "share-2"]];

function Pill({ value, flagged, label }: { value: string; flagged?: boolean; label?: string }) {
  const [back, front] = flagged || ["disputed", "high", "critical"].includes(value) ? ["#FDECEC", "#B4303E"]
    : ["verified", "resolved"].includes(value) ? ["#E7F3F1", TEAL]
    : ["closed", "low"].includes(value) ? ["#EDF0F3", "#475569"]
    : ["#FFF4DD", "#8A5A00"];
  return <View style={[s.pill, { backgroundColor: back }]}><Text style={[s.pillText, { color: front }]}>{label || title(value)}</Text></View>;
}

// One-tap call or WhatsApp. WhatsApp needs the number in international form.
function Contact({ phone, name }: { phone?: string | null; name?: string }) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  const international = digits.startsWith("0") ? "234" + digits.slice(1) : digits;
  const open = (url: string) => void Linking.openURL(url).catch(() => showDialog("Could Not Open", phone));
  return <View style={s.row}>
    <Pressable accessibilityRole="button" accessibilityLabel={"Call " + (name || phone)} onPress={() => open("tel:" + phone)} style={s.contact}><Feather name="phone" size={14} color={TEAL} /><Text style={s.contactText}>Call</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={"WhatsApp " + (name || phone)} onPress={() => open("https://wa.me/" + international)} style={s.contact}><Feather name="message-circle" size={14} color={TEAL} /><Text style={s.contactText}>WhatsApp</Text></Pressable>
  </View>;
}

const Card = ({ colors, children }: { colors: Colors; children: React.ReactNode }) =>
  <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.line }]}>{children}</View>;

function Button({ label, onPress, tone = "teal", disabled }: { label: string; onPress: () => void; tone?: "teal" | "red" | "plain"; disabled?: boolean }) {
  const color = tone === "red" ? RED : TEAL;
  const icon = ICONS.find(([match]) => match.test(label))?.[1];
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, { borderColor: color, backgroundColor: tone === "teal" ? TEAL : "transparent" }, disabled && { opacity: 0.5 }]}>
    {icon ? <Feather name={icon} size={14} color={tone === "teal" ? "#FFFFFF" : color} /> : null}
    <Text style={{ color: tone === "teal" ? "#FFFFFF" : color, fontWeight: "700", fontSize: 12 }}>{label}</Text>
  </Pressable>;
}

function Chips({ options, value, onChange, colors }: { options: string[]; value: string; onChange: (v: string) => void; colors: Colors }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{options.map(option => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: value === option }} onPress={() => onChange(option)} style={[s.chip, { borderColor: value === option ? TEAL : colors.line, backgroundColor: value === option ? TEAL : colors.card }]}>
    <Text style={{ color: value === option ? "#FFFFFF" : colors.ink, fontSize: 12, fontWeight: "700" }}>{title(option)}</Text>
  </Pressable>)}</ScrollView>;
}

function PushLink({ request, colors, api }: { request: Request; colors: Colors; api: string }) {
  const empty = { title: "", body: "", image_url: "" };
  const [url, setUrl] = useState("");
  const [draft, setDraft] = useState(empty);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const input = { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.ink };
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError(""); setNotice("");
    try { await task(); } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  };
  const fetchLink = () => run(async () => {
    setLoaded(true);
    setDraft(await request("/api/admin/link-push/preview", "POST", { url: url.trim() }));
  });
  const send = () => run(async () => {
    const result = await request("/api/admin/link-push", "POST", { ...draft, url: url.trim() });
    setUrl(""); setDraft(empty); setLoaded(false); setNotice(result.message);
  });
  return <>
    <TextInput accessibilityLabel="Link" value={url} editable={!busy} autoCapitalize="none" autoCorrect={false} placeholder="Paste a link (https://…)" placeholderTextColor={colors.muted} style={input}
      onChangeText={value => { setUrl(value); setDraft(empty); setLoaded(false); }} />
    <Button label={busy ? "Please wait…" : "Get Details"} disabled={busy || !url.trim()} onPress={() => void fetchLink()} />
    {error ? <View style={s.error}><Feather name="alert-circle" size={22} color="#9f1239" /><Text style={s.errorText}>{error}</Text></View> : null}
    {notice ? <View style={s.success}><Text style={s.successText}>{notice}</Text></View> : null}
    {loaded && !busy ? <Card colors={colors}>
      {draft.image_url ? <>
        <Image source={{ uri: draft.image_url }} style={{ width: "100%", height: 180, borderRadius: 10 }} resizeMode="cover" />
        <Button label="Remove Picture" tone="plain" onPress={() => setDraft({ ...draft, image_url: "" })} />
      </> : null}
      <TextInput accessibilityLabel="Title" value={draft.title} maxLength={120} placeholder="Title" placeholderTextColor={colors.muted} style={input} onChangeText={title => setDraft({ ...draft, title })} />
      <TextInput accessibilityLabel="Text" value={draft.body} maxLength={2000} multiline placeholder="Text" placeholderTextColor={colors.muted} style={[input, { minHeight: 90, textAlignVertical: "top" }]} onChangeText={body => setDraft({ ...draft, body })} />
      <Button label="Push to Users" disabled={draft.title.trim().length < 2 || draft.body.trim().length < 2} onPress={() => confirm("Send to All Users?", "Check that this is true before sending: " + draft.title, "Send", () => void send())} />
    </Card> : null}
  </>;
}

type Release = { url: string; title: string; sent: boolean };

function InecNews({ request, colors }: { request: Request; colors: Colors }) {
  const [source, setSource] = useState("latest");
  const [page, setPage] = useState(1);
  const key = source + page;
  const { data, error, notice, busy, load, act } = useAdmin<{ key: string; items: Release[] }>(async () => ({ key, items: (await request("/api/admin/inec-news?source=" + source + "&page=" + page)).items }), [request, source, page]);
  // Never show one page's releases under another while loading.
  const items = data?.key === key ? data.items : null;
  return <>
    <Chips options={["latest", "archive"]} value={source} onChange={value => { setSource(value); setPage(1); }} colors={colors} />
    <Status error={error} notice={notice} loading={!items} onRetry={() => void load()} />
    {items?.map(item => <Card key={item.url} colors={colors}>
      <Text style={[s.name, { color: colors.ink }]}>{item.title}</Text>
      <View style={s.row}>
        <Button label="Read" tone="plain" onPress={() => void Linking.openURL(item.url)} />
        <Button label={item.sent ? "Already Sent" : "Push"} disabled={busy || item.sent} onPress={() => confirm("Send to Users?", (source === "archive" ? "This is an old release. " : "") + item.title, "Send", () => void act(() => request("/api/admin/inec-news/push", "POST", { url: item.url, title: item.title })))} />
      </View>
    </Card>)}
    {source === "archive" ? <View style={s.row}>
      <Button label="Newer" tone="plain" disabled={busy || page === 1} onPress={() => setPage(page - 1)} />
      <Button label="Older" tone="plain" disabled={busy} onPress={() => setPage(page + 1)} />
    </View> : null}
  </>;
}

function Elections({ request, colors }: { request: Request; colors: Colors }) {
  const { data, error, notice, busy, load, act } = useAdmin<Election[]>(async () => (await request("/api/admin/elections")).elections, [request]);
  const phrase = "CLEAR ELECTION RESULTS";
  const [clearing, setClearing] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const startClear = (id: number | null) => { setClearing(id); setTyped(""); };
  const clear = async (id: number) => {
    if (await act(() => request("/api/admin/elections/" + id + "/results", "DELETE", { confirmation: typed }))) startClear(null);
  };
  return <>
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    {data?.map(item => <Card key={item.id} colors={colors}>
      <Text style={[s.name, { color: colors.ink }]}>{item.name}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>Election date: {when(item.election_date)}</Text>
      {item.is_active
        ? <View style={s.badge}><Feather name="check-circle" size={13} color={TEAL} /><Text style={s.badgeText}>Active: Shown to All Users</Text></View>
        : <Button label="Make Active" disabled={busy} onPress={() => confirm("Change Active Election?", item.name + " will be shown to every user on the app and website.", "Make Active", () => void act(() => request("/api/admin/elections/" + item.id + "/activate", "PUT")))} />}
      {clearing === item.id ? <>
        <Text style={[s.meta, { color: colors.ink }]}>This permanently removes all submitted results, party votes, reviews, flags, public result sheets and result-sheet evidence for {item.name}. Type {phrase} to continue.</Text>
        <TextInput accessibilityLabel={"Type " + phrase} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} editable={!busy} placeholder={phrase} placeholderTextColor={colors.muted} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.ink }} />
        <View style={s.row}>
          <Button label="Cancel" tone="plain" disabled={busy} onPress={() => startClear(null)} />
          <Button label={busy ? "Clearing…" : "Permanently Clear Data"} tone="red" disabled={busy || typed !== phrase} onPress={() => void clear(item.id)} />
        </View>
      </> : <Button label="Clear Live Data" tone="red" disabled={busy} onPress={() => startClear(item.id)} />}
    </Card>)}
    {data && !data.length ? <Empty colors={colors} text="No elections yet." /> : null}
  </>;
}

// Figures first, then parties ranked by votes. Parties with no votes stay folded away.
function ResultTally({ detail, colors }: { detail: Pick<Detail, "accredited_voters" | "valid_votes" | "rejected_votes" | "party_results">; colors: Colors }) {
  const [showAll, setShowAll] = useState(false);
  const number = (value: number | null) => value === null ? "Not given" : value.toLocaleString("en-NG");
  const ranked = [...detail.party_results].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party));
  const total = ranked.reduce((sum, row) => sum + row.votes, 0);
  const empty = ranked.filter(row => !row.votes).length;
  const { accredited_voters: accredited, valid_votes: valid, rejected_votes: rejected } = detail;
  const warnings = [
    valid !== null && valid !== total ? `Party votes add up to ${number(total)}, but valid votes are ${number(valid)}.` : "",
    accredited !== null && (valid ?? total) + (rejected ?? 0) > accredited ? "Votes cast are more than accredited voters." : "",
  ].filter(Boolean);
  return <View style={{ marginVertical: 14 }}>
    <View style={{ flexDirection: "row", gap: 8 }}>
      {([["Accredited", accredited], ["Valid", valid], ["Rejected", rejected]] as const).map(([label, value]) => <View key={label} style={{ flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 10 }}>
        <Text style={{ color: colors.muted, fontSize: 11 }}>{label}</Text>
        <Text style={{ color: colors.ink, fontWeight: "700", fontSize: value === null ? 13 : 20 }}>{number(value)}</Text>
      </View>)}
    </View>
    {warnings.map(text => <Text key={text} style={[s.errorText, { marginTop: 10 }]}>{text}</Text>)}
    {ranked.filter(row => showAll || row.votes > 0).map(row => {
      const share = total ? row.votes / total * 100 : 0;
      return <View key={row.party} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
        <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.line, overflow: "hidden" }}>
          {partyLogoUrls[row.party] ? <Image source={{ uri: partyLogoUrls[row.party] }} resizeMode="contain" style={{ width: 30, height: 30 }} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: colors.ink, fontWeight: "700" }}>{row.party}</Text>
            <Text style={{ color: colors.ink, fontWeight: "700" }}>{number(row.votes)}<Text style={{ color: colors.muted, fontSize: 12 }}>  {share.toFixed(1)}%</Text></Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 6 }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: TEAL, width: `${share}%` }} />
          </View>
        </View>
      </View>;
    })}
    {empty ? <Pressable accessibilityRole="button" onPress={() => setShowAll(value => !value)} style={{ paddingVertical: 14 }}>
      <Text style={s.retry}>{showAll ? "Hide parties with no votes" : `Show ${empty} ${empty === 1 ? "party" : "parties"} with no votes`}</Text>
    </Pressable> : null}
  </View>;
}

type Step = { name: string; key: string | number };
type Totals = Pick<Detail, "accredited_voters" | "valid_votes" | "rejected_votes" | "party_results"> & {
  units: number; reported: number;
  children: { key: string | number; name: string; units: number; reported: number; leader: { party: string; votes: number } | null }[];
};
// Rivers State totals, opening down to LGA, ward and polling unit.
function Collation({ request, colors }: { request: Request; colors: Colors }) {
  const [path, setPath] = useState<Step[]>([]);
  const [lga, ward, unit] = path;
  const query = (lga ? "&lga=" + encodeURIComponent(lga.key) : "") + (ward ? "&ward=" + encodeURIComponent(ward.key) : "") + (unit ? "&polling_unit_id=" + unit.key : "");
  const { data, error, load } = useAdmin<Totals & { query: string }>(async () => {
    const elections: Election[] = (await request("/api/admin/elections")).elections;
    const active = elections.find(item => item.is_active);
    if (!active) throw new Error("No election is active.");
    return { ...await request("/api/result-details/collation?election_id=" + active.id + query), query };
  }, [request, query]);
  useEffect(() => {
    if (!path.length) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { setPath(path.slice(0, -1)); return true; });
    return () => back.remove();
  }, [path]);
  // Never show one area's figures under another area's name while loading.
  const shown = data?.query === query ? data : null;
  return <>
    {path.length ? <Pressable onPress={() => setPath(path.slice(0, -1))} style={s.backRow}><Feather name="arrow-left" size={16} color={TEAL} /><Text style={s.retry}>{path.length > 1 ? path[path.length - 2].name : "Rivers State"}</Text></Pressable> : null}
    <Text style={[s.name, { color: colors.ink }]}>{path.length ? path[path.length - 1].name : "Rivers State"}</Text>
    <Status error={error} notice="" loading={!shown && !error} onRetry={() => void load()} />
    {shown ? <>
      <Text style={[s.meta, { color: colors.muted }]}>{shown.reported.toLocaleString("en-NG")} of {shown.units.toLocaleString("en-NG")} polling units counted · Unofficial</Text>
      {shown.reported ? <ResultTally key={query} detail={shown} colors={colors} /> : <Text style={[s.meta, { color: colors.muted }]}>No results counted here yet.</Text>}
      {shown.children.map(item => <Pressable key={item.key} accessibilityRole="button" onPress={() => setPath([...path, { name: item.name, key: item.key }])}><Card colors={colors}>
        <Text style={[s.name, { color: colors.ink }]}>{item.name}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{item.reported} of {item.units} counted{item.leader ? ` · ${item.leader.party} leads with ${item.leader.votes.toLocaleString("en-NG")}` : ""}</Text>
      </Card></Pressable>)}
    </> : null}
  </>;
}

function Results({ request, colors, api, token }: { request: Request; colors: Colors; api: string; token: string }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("pending");
  const [open, setOpen] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notes, setNotes] = useState("");
  const list = useAdmin<{ submissions: Submission[]; has_more: boolean }>(async () => {
    const elections: Election[] = (await request("/api/admin/elections")).elections;
    const active = elections.find(item => item.is_active);
    return request("/api/result-details?page=" + page + (active ? "&election_id=" + active.id : ""));
  }, [request, page]);
  const loadDetail = useCallback(async (id: number) => (await request("/api/result-details/" + id)).submission as Detail, [request]);
  const [detailError, setDetailError] = useState("");
  useEffect(() => {
    setDetail(null); setNotes(""); setDetailError("");
    if (open === null) return;
    let active = true;
    loadDetail(open).then(next => { if (active) setDetail(next); }).catch(e => { if (active) setDetailError(e.message); });
    const back = BackHandler.addEventListener("hardwareBackPress", () => { setOpen(null); return true; });
    return () => { active = false; back.remove(); };
  }, [open, loadDetail]);

  const review = (status: string, label: string) => confirm(label + "?", "This records your review of " + (detail?.polling_unit.code || "this result") + ".", label, () => {
    void list.act(() => request("/api/operations/results/" + open + "/reviews", "POST", { status, notes: notes.trim() || null })).then(done => { if (done) setOpen(null); });
  }, status === "disputed");

  if (open !== null) return <>
    <Pressable onPress={() => setOpen(null)} style={s.backRow}><Feather name="arrow-left" size={16} color={TEAL} /><Text style={s.retry}>All Results</Text></Pressable>
    <Status error={list.error || detailError} notice="" loading={!detail && !detailError} onRetry={() => setOpen(null)} />
    {detail ? <Card colors={colors}>
      <Text style={[s.name, { color: colors.ink }]}>{pretty(detail.polling_unit.name)}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>{place(detail.polling_unit)}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>Sent by {detail.agent.full_name} · {when(detail.submitted_at)}</Text>
      <View style={s.row}><Pill value={detail.verification_status} />{detail.is_flagged ? <Pill value="flagged" flagged /> : null}</View>
      {detail.is_flagged && detail.flags?.length ? <FlagReasons reasons={detail.flags} /> : null}
      <Contact phone={detail.agent.phone_number} name={detail.agent.full_name} />
      <ResultTally key={detail.id} detail={detail} colors={colors} />
      {detail.evidence.map(item => <Image key={item.id} source={{ uri: api + item.image_url, headers: { Authorization: "Bearer " + token } }} resizeMode="contain" style={s.sheet} />)}
      {!detail.evidence.length ? <Text style={[s.meta, { color: colors.muted }]}>No result-sheet photo was attached.</Text> : null}
      <TextInput value={notes} onChangeText={setNotes} multiline maxLength={2000} placeholder="Review notes (optional)" placeholderTextColor="#8793a3" style={[s.input, { color: colors.ink, borderColor: colors.line }]} />
      <View style={s.row}>
        <Button label="Verify" disabled={list.busy} onPress={() => review("verified", "Verify Result")} />
        <Button label="Under Review" tone="plain" disabled={list.busy} onPress={() => review("under_review", "Mark Under Review")} />
        <Button label="Ask for Correction" tone="plain" disabled={list.busy} onPress={() => review("correction_requested", "Request Correction")} />
        <Button label="Dispute" tone="red" disabled={list.busy} onPress={() => review("disputed", "Dispute Result")} />
      </View>
    </Card> : null}
  </>;

  const rows = (list.data?.submissions || []).filter(item =>
    filter === "all" ? true : filter === "flagged" ? item.is_flagged : filter === "verified" ? item.verification_status === "verified" : !["verified", "disputed"].includes(item.verification_status));
  return <>
    <Chips options={["totals", "pending", "flagged", "verified", "all", "public"]} value={filter} onChange={setFilter} colors={colors} />
    {filter === "totals" ? <Collation request={request} colors={colors} /> : filter === "public" ? <PublicSheets request={request} colors={colors} api={api} token={token} /> : <>
    <Status error={list.error} notice={list.notice} loading={!list.data} onRetry={() => void list.load()} />
    {rows.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => setOpen(item.id)}><Card colors={colors}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={[s.name, { color: colors.ink }]}>{pretty(item.polling_unit.name)}</Text>
          <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
        </View>
        <Feather name="chevron-right" size={20} color={colors.muted} />
      </View>
      <View style={[s.row, { alignItems: "center" }]}>
        <Pill value={item.verification_status} />{item.is_flagged ? <Pill value="flagged" flagged /> : null}
        <Text style={{ color: colors.muted, fontSize: 12, marginLeft: "auto" }}>{when(item.submitted_at)}</Text>
      </View>
    </Card></Pressable>)}
    {list.data && !rows.length ? <View style={s.empty}><Feather name="inbox" size={30} color={colors.muted} /><Empty colors={colors} text="No results in this list." /></View> : null}
    <View style={s.row}>
      {page > 1 ? <Button label="Newer" tone="plain" onPress={() => setPage(page - 1)} /> : null}
      {list.data?.has_more ? <Button label="Older" tone="plain" onPress={() => setPage(page + 1)} /> : null}
    </View>
    </>}
  </>;
}

function FlagReasons({ reasons }: { reasons: string[] }) {
  return <View style={{ backgroundColor: "#FDECEC", borderColor: "#F5C2C7", borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Feather name="alert-triangle" size={16} color="#B4303E" /><Text style={{ color: "#B4303E", fontFamily: "RobotoBold", fontSize: 14 }}>Why This Was Flagged</Text></View>
    {reasons.map(reason => <Text key={reason} style={{ color: "#7A1F2B", fontFamily: "Roboto", fontSize: 13, lineHeight: 19 }}>{reason}</Text>)}
  </View>;
}

type Sheet = { id: number; polling_unit: Unit; accredited_voters: number; valid_votes: number; rejected_votes: number; party_results: Record<string, number>; submitted_at: string; ai_flag?: string | null; flag_reasons?: string[]; verification_status: string };
// Sheets sent in by the public. They count in the totals only once an administrator approves them.
function PublicSheets({ request, colors, api, token }: { request: Request; colors: Colors; api: string; token: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const { data, error, load } = useAdmin<Sheet[]>(async () => (await request("/api/public-result-reports/recent")).reports, [request]);
  return <>
    <Status error={error} notice="" loading={!data} onRetry={() => void load()} />
    {data?.map(item => <Card key={item.id} colors={colors}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(open === item.id ? null : item.id)}>
        <Text style={[s.name, { color: colors.ink }]}>{pretty(item.polling_unit.name)}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{when(item.submitted_at)} · {item.verification_status === "held" ? "Held, not public" : item.verification_status === "rejected" ? "Rejected" : item.verification_status === "counted" ? "Counted" : "Waiting for approval"}</Text>
        {item.ai_flag && item.ai_flag !== "none" ? <Pill value={"AI check: " + item.ai_flag.replace(/_/g, " ")} flagged /> : null}
      </Pressable>
      {open === item.id ? <>
        {item.flag_reasons?.length ? <FlagReasons reasons={item.flag_reasons} /> : null}
        <View style={[s.table, { borderColor: colors.line }]}>
          {Object.entries(item.party_results).filter(([, votes]) => votes > 0).sort((a, b) => b[1] - a[1]).map(([party, votes]) => <View key={party} style={s.line}><Text style={{ color: colors.ink, fontWeight: "700" }}>{party}</Text><Text style={{ color: colors.ink }}>{votes.toLocaleString("en-NG")}</Text></View>)}
          {([["Accredited Voters", item.accredited_voters], ["Valid Votes", item.valid_votes], ["Rejected Votes", item.rejected_votes]] as const).map(([label, value]) => <View key={label} style={s.line}><Text style={{ color: colors.muted }}>{label}</Text><Text style={{ color: colors.muted }}>{value}</Text></View>)}
        </View>
        <Image source={{ uri: api + "/api/public-result-reports/" + item.id + "/review-sheet", headers: { Authorization: "Bearer " + token } }} resizeMode="contain" style={s.sheet} />
        {item.verification_status === "unverified" ? <Button label="Approve and Count" onPress={() => showDialog("Count This Result?", "Check that the figures and polling unit match the sheet. It will count in all totals and replace any earlier result for this unit.", [{ text: "Cancel", style: "cancel" }, { text: "Approve", onPress: () => void request("/api/public-result-reports/" + item.id + "/count", "POST").then(() => load()).catch(error => showDialog("Not Added", error instanceof Error ? error.message : "Please try again.")) }])} /> : null}
        {item.verification_status === "unverified" ? <Button label="Reject" tone="red" onPress={() => showDialog("Reject This Sheet?", "It will be removed from public view and will never be counted.", [{ text: "Cancel", style: "cancel" }, { text: "Reject", style: "destructive", onPress: () => void request("/api/public-result-reports/" + item.id + "/review?approve=false", "POST").finally(() => load()) }])} /> : null}
        {item.verification_status === "counted" ? <Text style={[s.meta, { color: TEAL }]}>Approved and counted in the totals</Text> : null}
        {item.verification_status === "held" ? <View style={s.row}>
          <Button label="Approve and Count" onPress={() => void request("/api/public-result-reports/" + item.id + "/review?approve=true", "POST").finally(() => load())} />
          <Button label="Reject" tone="plain" onPress={() => void request("/api/public-result-reports/" + item.id + "/review?approve=false", "POST").finally(() => load())} />
        </View> : null}
      </> : null}
    </Card>)}
    {data && !data.length ? <Empty colors={colors} text="No public result sheets yet." /> : null}
  </>;
}

function Attachment({ uri, kind, api, token }: { uri: string; kind: string; api: string; token: string }) {
  const [playing, setPlaying] = useState(false);
  const headers = { Authorization: "Bearer " + token };
  if (kind.startsWith("image/")) return <Image source={{ uri, headers }} resizeMode="contain" style={s.sheet} />;
  if (!playing) return <Pressable accessibilityRole="button" onPress={() => setPlaying(true)} style={s.play}><Feather name="play-circle" size={20} color="#FFFFFF" /><Text style={s.playText}>Play Video</Text></Pressable>;
  // Loaded under the site's own address, so the video request carries the sign-in cookie.
  return <View style={s.video}><WebView originWhitelist={["*"]} sharedCookiesEnabled thirdPartyCookiesEnabled allowsFullscreenVideo source={{ baseUrl: api, html: '<body style="margin:0;background:#000"><video src="' + uri + '" controls autoplay playsinline style="width:100%;height:100vh"></video></body>' }} /></View>;
}

function Incidents({ request, colors, api, token }: { request: Request; colors: Colors; api: string; token: string }) {
  const [filter, setFilter] = useState("open");
  const [open, setOpen] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const { data, error, notice, busy, load, act } = useAdmin<Incident[]>(async () => (await request("/api/operations/incidents")).incidents, [request]);
  const rows = (data || []).filter(item => filter === "all" || item.status === filter);
  const update = (item: Incident, status: string) =>
    void act(() => request("/api/operations/incidents/" + item.id, "PATCH", { status, resolution_notes: notes.trim() || null, assigned_to: item.assigned_to }));
  return <>
    <Chips options={["open", "investigating", "resolved", "closed", "all"]} value={filter} onChange={value => { setFilter(value); setOpen(null); }} colors={colors} />
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    {rows.map(item => <Card key={item.id} colors={colors}>
      <Pressable accessibilityRole="button" onPress={() => { setOpen(open === item.id ? null : item.id); setNotes(item.resolution_notes || ""); }}>
        <Text style={[s.name, { color: colors.ink }]}>{title(item.category)}</Text>
        <View style={s.row}><Pill value={item.severity} /><Pill value={item.status} /></View>
        <Text style={[s.meta, { color: colors.muted }]}>{when(item.created_at)}</Text>
        <Text numberOfLines={open === item.id ? undefined : 2} style={[s.body, { color: colors.ink }]}>{item.description}</Text>
      </Pressable>
      {open === item.id ? <>
        <Text style={[s.meta, { color: colors.muted }]}>Reported by {item.reporter_name || "a site visitor"}{item.reporter_phone ? " · " + item.reporter_phone : ""}</Text>
        <Contact phone={item.reporter_phone} name={item.reporter_name || undefined} />
        {item.videos.map(file => <Attachment key={file.id} uri={api + "/api/operations/incidents/" + item.id + "/videos/" + file.id} kind={file.content_type || ""} api={api} token={token} />)}
        {!item.videos.length ? <Text style={[s.meta, { color: colors.muted }]}>No photos or videos attached.</Text> : null}
        <TextInput value={notes} onChangeText={setNotes} multiline maxLength={3000} placeholder="Resolution notes" placeholderTextColor="#8793a3" style={[s.input, { color: colors.ink, borderColor: colors.line }]} />
        <View style={s.row}>
          {["open", "investigating", "resolved", "closed"].map(status => <Button key={status} label={status === item.status ? "Save " + title(status) : title(status)} tone={status === item.status ? "teal" : "plain"} disabled={busy} onPress={() => update(item, status)} />)}
        </View>
      </> : null}
    </Card>)}
    {data && !rows.length ? <Empty colors={colors} text="No reports in this list." /> : null}
  </>;
}

// Opens WhatsApp for one agent at a time. The administrator taps send, so nothing is sent automatically.
function MessageAgents({ assignments, colors, request }: { assignments: Assignment[]; colors: Colors; request: Request }) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("Hello {name}, your details were submitted as a polling unit agent. You were assigned to:\n\n{assignment}\n\nDownload the PollEye Android app: https://dumo-network.vercel.app/polleye.apk\n\nSign in with your phone number {phone} and this temporary password: {password}\n\nAfter signing in you will be asked to set a new password and confirm your email address.\n\nFrom Dumo Youth Network");
  const [queue, setQueue] = useState<{ id: number; name: string; number: string; phone: string; places: string[] }[] | null>(null);
  const [index, setIndex] = useState(0);
  const start = () => {
    // An agent with several units gets one message listing all of them.
    const unique = new Map<string, { id: number; name: string; number: string; phone: string; places: string[] }>();
    assignments.forEach(({ agent, polling_unit: unit }) => {
      const digits = (agent.phone_number || "").replace(/\D/g, "");
      if (!digits) return;
      const number = digits.startsWith("0") ? "234" + digits.slice(1) : digits;
      const entry = unique.get(number) || { id: agent.id, name: agent.full_name, number, phone: agent.phone_number || "", places: [] };
      entry.places.push(`Polling unit: ${pretty(unit.name)} (${unit.code})\nWard: ${unit.ward}\nLGA: ${unit.lga}`);
      unique.set(number, entry);
    });
    setQueue([...unique.values()]);
    setIndex(0);
  };
  const current = queue?.[index];
  // Each agent gets their own temporary password, created only when their message is opened.
  const send = async () => {
    if (!current || sending) return;
    if (!message.includes("{password}")) { showDialog("Keep {password}", "The message must contain {password}, or the agent cannot sign in."); return; }
    setSending(true);
    try {
      const result = await request("/api/admin/assignments/agents/" + current.id + "/temporary-password", "POST", {});
      const text = message.split("{name}").join(current.name).split("{assignment}").join(current.places.join("\n\n")).split("{phone}").join(current.phone).split("{password}").join(result.temporary_password);
      await Linking.openURL("https://wa.me/" + current.number + "?text=" + encodeURIComponent(text));
      setIndex(value => value + 1);
    } catch (error) {
      showDialog("Could Not Message " + current.name, error instanceof Error ? error.message : current.number);
    } finally { setSending(false); }
  };
  if (!queue) return <View style={s.row}><Button label="Message All Agents" disabled={!assignments.length} onPress={start} /></View>;
  return <Card colors={colors}>
    <TextInput accessibilityLabel="WhatsApp message" value={message} onChangeText={setMessage} multiline style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.ink, minHeight: 90, textAlignVertical: "top" }} />
    <Text style={[s.meta, { color: colors.muted }]}>{current ? `${index + 1} of ${queue.length}: ${current.name}. Send in WhatsApp, then come back.` : queue.length ? `Done. Opened WhatsApp for ${index} agent(s).` : "No agents have a phone number."}</Text>
    <View style={s.row}>
      {current ? <Button label="Open WhatsApp" disabled={sending} onPress={() => void send()} /> : null}
      {current ? <Button label="Skip" tone="plain" onPress={() => setIndex(value => value + 1)} /> : null}
      <Button label="Close" tone="plain" onPress={() => setQueue(null)} />
    </View>
  </Card>;
}

function Agents({ request, colors }: { request: Request; colors: Colors }) {
  const [view, setView] = useState("applications");
  const [search, setSearch] = useState("");
  const [moving, setMoving] = useState<number | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitSearch, setUnitSearch] = useState("");
  const [unitError, setUnitError] = useState("");
  const { data, error, notice, busy, load, act } = useAdmin<{ applications: Application[]; assignments: Assignment[] }>(async () => {
    const [applications, assigned] = await Promise.all([request("/api/admin/agent-applications?status=pending"), request("/api/admin/assignments")]);
    return { applications, assignments: assigned.assignments };
  }, [request]);
  useEffect(() => {
    if (moving === null || units.length) return;
    request("/api/admin/polling-units").then(next => { setUnits(next.polling_units); setUnitError(""); }).catch(e => setUnitError(e.message));
  }, [moving, units.length, request]);
  const matches = useMemo(() => {
    const term = unitSearch.trim().toLowerCase();
    return term.length < 2 ? [] : units.filter(unit => (unit.name + " " + unit.code + " " + unit.ward + " " + unit.lga).toLowerCase().includes(term)).slice(0, 8);
  }, [units, unitSearch]);
  const assigned = (data?.assignments || []).filter(item => (item.agent.full_name + " " + item.polling_unit.name + " " + item.polling_unit.code + " " + item.polling_unit.lga).toLowerCase().includes(search.trim().toLowerCase()));

  const approve = (item: Application) => confirm("Approve " + item.full_name + "?", "This creates an agent account, assigns the polling unit and sends the sign-in details.", "Approve", () => {
    void act(async () => {
      const result = await request("/api/admin/agent-applications/" + item.id + "/approve", "POST", {});
      // The agent cannot sign in without this, so show it when neither message got through.
      if (!result.email_sent && !result.sms_sent) showDialog("Send These Details Yourself", "Email and SMS were not sent. Temporary password: " + result.temporary_password, [{ text: "Close" }, { text: "Share", onPress: () => void Share.share({ message: "PollEye sign-in for " + item.full_name + "\nPhone: " + item.phone_number + "\nTemporary password: " + result.temporary_password }) }]);
      return result;
    });
  });

  return <>
    <Chips options={["applications", "assigned", "application_link"]} value={view} onChange={setView} colors={colors} />
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    {view === "assigned" && data ? <MessageAgents assignments={assigned} colors={colors} request={request} /> : null}
    {view === "application_link" ? <ApplicationLinks request={request} colors={colors} /> : view === "applications" ? <>
      {data?.applications.map(item => <Card key={item.id} colors={colors}>
        <Person name={item.full_name} colors={colors} />
        <Text style={[s.meta, { color: colors.muted }]}>{item.phone_number} · {item.email}</Text>
        <Contact phone={item.phone_number} name={item.full_name} />
        <Text style={[s.meta, { color: colors.muted }]}>{pretty(item.polling_unit?.name)}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
        <View style={s.row}>
          <Button label="Approve" disabled={busy} onPress={() => approve(item)} />
          <Button label="Reject" tone="red" disabled={busy} onPress={() => confirm("Reject Application?", item.full_name + " will not become an agent.", "Reject", () => void act(() => request("/api/admin/agent-applications/" + item.id + "/reject", "POST", {})), true)} />
        </View>
      </Card>)}
      {data && !data.applications.length ? <Empty colors={colors} text="No applications are waiting." /> : null}
    </> : <>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search agent or polling unit" placeholderTextColor="#8793a3" style={[s.search, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]} />
      {assigned.slice(0, 50).map(item => <Card key={item.id} colors={colors}>
        <Person name={item.agent.full_name} colors={colors} />
        <Contact phone={item.agent.phone_number} name={item.agent.full_name} />
        <Text style={[s.meta, { color: colors.muted }]}>{pretty(item.polling_unit.name)}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
        <View style={s.row}>
          <Button label={moving === item.id ? "Cancel" : "Reassign"} tone="plain" disabled={busy} onPress={() => { setMoving(moving === item.id ? null : item.id); setUnitSearch(""); }} />
          <Button label="Remove" tone="red" disabled={busy} onPress={() => confirm("Remove Assignment?", item.agent.full_name + " will no longer be assigned to this polling unit.", "Remove", () => void act(() => request("/api/admin/assignments/" + item.id, "DELETE")), true)} />
        </View>
        {moving === item.id ? <>
          <TextInput value={unitSearch} onChangeText={setUnitSearch} autoFocus placeholder="Type the new polling unit name or code" placeholderTextColor="#8793a3" style={[s.search, { marginTop: 10, color: colors.ink, borderColor: colors.line }]} />
          {unitError ? <Text style={s.errorText}>{unitError}</Text> : !units.length ? <ActivityIndicator color={TEAL} /> : null}
          {matches.map(unit => <Pressable key={unit.id} accessibilityRole="button" style={[s.option, { borderColor: colors.line }]} onPress={() => confirm("Reassign Agent?", item.agent.full_name + " moves to " + unit.name + " (" + unit.code + ").", "Reassign", () => void act(() => request("/api/admin/assignments/" + item.id, "PATCH", { polling_unit_id: unit.id })).then(done => { if (done) setMoving(null); }))}>
            <Text style={{ color: colors.ink, fontWeight: "700", fontSize: 13 }}>{pretty(unit.name)}</Text>
            <Text style={[s.meta, { color: colors.muted }]}>{place(unit)}</Text>
          </Pressable>)}
        </> : null}
      </Card>)}
      {assigned.length > 50 ? <Text style={{ color: colors.muted }}>Showing 50 of {assigned.length}. Search to narrow the list.</Text> : null}
      {data && !assigned.length ? <Empty colors={colors} text="No assigned agents found." /> : null}
    </>}
  </>;
}

type Link = { id: number; url: string; is_active: boolean; expires_at: string; application_count: number };
function ApplicationLinks({ request, colors }: { request: Request; colors: Colors }) {
  const { data, error, notice, busy, load, act } = useAdmin<Link[]>(() => request("/api/admin/agent-application-links"), [request]);
  const live = data?.filter(item => item.is_active && new Date(item.expires_at).getTime() > Date.now()) || [];
  return <>
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    <Button label="Create New Link (30 Days)" disabled={busy} onPress={() => void act(() => request("/api/admin/agent-application-links", "POST", { expires_in_days: 30 }), "Link created.")} />
    {live.map(item => <Card key={item.id} colors={colors}>
      <Text selectable style={[s.body, { color: colors.ink, marginTop: 0 }]}>{item.url}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>{item.application_count} application(s) · Expires {when(item.expires_at)}</Text>
      <View style={s.row}>
        <Button label="Close Link" tone="red" disabled={busy} onPress={() => confirm("Close This Link?", "Nobody will be able to apply with it any more.", "Close Link", () => void act(() => request("/api/admin/agent-application-links/" + item.id + "/close", "PATCH")), true)} />
      </View>
    </Card>)}
    {data && !live.length ? <Empty colors={colors} text="No open application link." /> : null}
  </>;
}

type Area = { name: string; units: number; reported: number; public_only: number; no_agent: number; public_users: number };
type CoverageData = { election: string | null; totals: Omit<Area, "name">; areas: Area[]; polling_units: { id: number; code: string; name: string; reported: boolean; public_sheet: boolean; public_users: number; agents: { full_name: string; phone_number: string | null }[] }[] };
function Coverage({ request, colors }: { request: Request; colors: Colors }) {
  const [lga, setLga] = useState("");
  const [ward, setWard] = useState("");
  const [filter, setFilter] = useState("all");
  const { data, error, load } = useAdmin<CoverageData & { key: string }>(async () => {
    const query = [lga && "lga=" + encodeURIComponent(lga), ward && "ward=" + encodeURIComponent(ward)].filter(Boolean).join("&");
    return { ...(await request("/api/admin/coverage" + (query ? "?" + query : ""))), key: lga + "/" + ward };
  }, [request, lga, ward]);
  const up = useCallback(() => { if (ward) setWard(""); else setLga(""); }, [ward]);
  useEffect(() => {
    if (!lga) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { up(); return true; });
    return () => back.remove();
  }, [lga, up]);
  // Never show the previous area's figures under a new heading while loading.
  const shown = data && data.key === lga + "/" + ward ? data : null;
  const units = (shown?.polling_units || []).filter(unit => filter === "all" ? true : filter === "no_result" ? !unit.reported : filter === "public" ? unit.public_sheet : !unit.agents.length);
  return <>
    {lga ? <Pressable onPress={up} style={s.backRow}><Feather name="arrow-left" size={16} color={TEAL} /><Text style={s.retry}>{ward ? lga : "All LGAs"}</Text></Pressable> : null}
    <Status error={error} notice="" loading={!shown} onRetry={() => void load()} />
    {shown ? <Card colors={colors}>
      <Text style={[s.name, { color: colors.ink }]}>{ward || lga || "Rivers State"}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>{shown.election || "No active election"}</Text>
      <Text style={[s.body, { color: colors.ink }]}>{shown.totals.reported.toLocaleString("en-NG")} of {shown.totals.units.toLocaleString("en-NG")} units have sent a result</Text>
      <Text style={[s.meta, { color: colors.muted }]}>{shown.totals.public_only.toLocaleString("en-NG")} covered by the public only</Text>
      <Text style={[s.body, { color: colors.ink }]}>{shown.totals.public_users.toLocaleString("en-NG")} public users have chosen a unit here</Text>
      <View style={s.track}><View style={[s.fill, { width: ((shown.totals.units ? shown.totals.reported / shown.totals.units : 0) * 100 + "%") as `${number}%` }]} /></View>
      <Text style={[s.meta, { color: shown.totals.no_agent ? RED : colors.muted }]}>{shown.totals.no_agent.toLocaleString("en-NG")} without an agent</Text>
    </Card> : null}
    {shown?.areas.map(area => <Pressable key={area.name} accessibilityRole="button" onPress={() => { if (lga) setWard(area.name); else setLga(area.name); }}><Card colors={colors}>
      <View style={s.line}><Text style={[s.name, { color: colors.ink, flex: 1 }]}>{area.name}</Text><Text style={[s.name, { color: colors.ink }]}>{area.reported}/{area.units}</Text></View>
      <View style={s.track}><View style={[s.fill, { width: ((area.units ? area.reported / area.units : 0) * 100 + "%") as `${number}%` }]} /></View>
      <Text style={[s.meta, { color: colors.ink }]}>{area.public_users.toLocaleString("en-NG")} public users</Text>
      <Text style={[s.meta, { color: area.no_agent ? RED : colors.muted }]}>{area.public_only} public only · {area.no_agent} without an agent</Text>
    </Card></Pressable>)}
    {ward && shown ? <>
      <Chips options={["all", "no_result", "public", "no_agent"]} value={filter} onChange={setFilter} colors={colors} />
      {units.map(unit => <Card key={unit.id} colors={colors}>
        <Text style={[s.name, { color: colors.ink }]}>{pretty(unit.name)}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{unit.code}</Text>
        <Text style={[s.meta, { color: colors.ink }]}>{unit.public_users.toLocaleString("en-NG")} public users</Text>
        <View style={s.row}><Pill value={unit.reported ? "resolved" : "waiting"} label={unit.reported ? "Result Sent" : "No Result"} />{unit.public_sheet ? <Pill value="resolved" label="Public Sheet" /> : null}</View>
        {unit.agents.map(agent => <View key={agent.full_name + agent.phone_number}><Text style={[s.meta, { color: colors.ink }]}>{agent.full_name}</Text><Contact phone={agent.phone_number} name={agent.full_name} /></View>)}
        {!unit.agents.length ? <Text style={[s.meta, { color: RED }]}>No agent assigned</Text> : null}
      </Card>)}
      {!units.length ? <Empty colors={colors} text="No units in this list." /> : null}
    </> : null}
  </>;
}

type Account = { id: number; full_name: string; email: string; phone_number: string | null; role: string; is_active: boolean };
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
function Accounts({ request, colors }: { request: Request; colors: Colors }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Account | null>(null);
  const [view, setView] = useState("by location");
  const [places, setPlaces] = useState<{ agent: number; unitId?: number; lga: string; ward: string; unit: string }[] | null>(null);
  const [openLga, setOpenLga] = useState("");
  const [openWard, setOpenWard] = useState("");
  // null until the server answers, so nobody is wrongly shown as not uploaded.
  const [uploads, setUploads] = useState<Map<number, { submitted_at: string | null; source: string }> | null>(null);
  useEffect(() => { let active = true; const check = () => request("/api/admin/assignments/uploads").then(r => { if (active) setUploads(new Map(r.uploads.map((u: any) => [u.polling_unit_id, u]))); }).catch(() => {}); void check(); const timer = setInterval(check, 30000); return () => { active = false; clearInterval(timer); }; }, [request]);
  const uploadText = (unitId?: number) => {
    const found = unitId ? uploads?.get(unitId) : undefined;
    if (!found) return "No result yet";
    return "✓ Result uploaded" + (found.source === "public" ? " by the public" : "") + (found.submitted_at ? " · " + when(found.submitted_at) : "");
  };
  // Polling units by agent; the list still works if this cannot be loaded.
  const [units, setUnits] = useState<Record<number, string[]>>({});
  useEffect(() => { let active = true; request("/api/admin/assignments").then(r => {
    const found: Record<number, string[]> = {};
    for (const a of r.assignments) (found[a.agent.id] ??= []).push(pretty(a.polling_unit.name) + " (" + a.polling_unit.code + ")\n" + pretty(a.polling_unit.ward) + ", " + a.polling_unit.lga);
    if (active) { setUnits(found); setPlaces(r.assignments.map((a: any) => ({ agent: a.agent.id, unitId: a.polling_unit.id, lga: a.polling_unit.lga, ward: pretty(a.polling_unit.ward), unit: pretty(a.polling_unit.name) + " (" + a.polling_unit.code + ")" }))); }
  }).catch(() => {}); return () => { active = false; }; }, [request]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const { data, error, notice, busy, load, act } = useAdmin<Account[]>(async () => (await request("/api/admin/users")).users, [request]);
  const [page, setPage] = useState(0);
  const rows = (data || []).filter(item => (item.full_name + " " + item.email + " " + (item.phone_number || "")).toLowerCase().includes(search.trim().toLowerCase()));
  const field = [s.search, { marginTop: 10, color: colors.ink, borderColor: colors.line }];
  const toggle = (item: Account) => confirm((item.is_active ? "Deactivate " : "Reactivate ") + item.full_name + "?", item.is_active ? "They will be signed out and unable to sign in." : "They will be able to sign in again.", item.is_active ? "Deactivate" : "Reactivate", () =>
    void act(() => request("/api/admin/users/" + item.id, "PATCH", { full_name: item.full_name, email: item.email, phone_number: item.phone_number, role: "agent", is_active: !item.is_active })), item.is_active);
  const newPassword = (item: Account) => confirm("New Password for " + item.full_name + "?", "Their old password will stop working and they will be signed out.", "Create Password", () => void act(async () => {
    const result = await request("/api/admin/assignments/agents/" + item.id + "/temporary-password", "POST", {});
    showDialog("New Password", "Temporary password: " + result.temporary_password + "\nIt is shown only once. They will choose their own after signing in.", [{ text: "Close" }, { text: "Share", onPress: () => void Share.share({ message: "PollEye agent sign-in\nPhone: " + (item.phone_number || item.email) + "\nTemporary password: " + result.temporary_password }) }]);
    return result;
  }, "Password created."));
  const create = () => confirm("Add Administrator?", name.trim() + " will have full control of PollEye.", "Add", () => void act(async () => {
    const result = await request("/api/admin/users/admins", "POST", { full_name: name.trim(), email: email.trim(), phone_number: phone.trim() || null });
    showDialog("Administrator Added", "Temporary password: " + result.temporary_password + "\nIt is shown only once.", [{ text: "Close" }, { text: "Share", onPress: () => void Share.share({ message: "PollEye admin sign-in\nEmail: " + result.email + "\nTemporary password: " + result.temporary_password }) }]);
    setName(""); setEmail(""); setPhone(""); setAdding(false);
    return result;
  }, "Administrator added."));
  const agentRow = (item: Account, index: number, key?: string) => <Pressable key={key ?? item.id} accessibilityRole="button" accessibilityLabel={"Details for " + item.full_name} onPress={() => setPicked(item)}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderColor: colors.line, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: TEAL, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>{initials(item.full_name)}</Text>
          <View style={{ position: "absolute", right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.card, backgroundColor: item.is_active ? "#22C55E" : "#DC2626" }} />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: colors.ink, fontWeight: "700", fontSize: 15 }}>{item.full_name}</Text>
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13 }}>{item.phone_number || item.email}{item.is_active ? "" : " · Deactivated"}</Text>
        </View>
        {item.role === "admin" ? <Pill value="verified" label="Admin" /> : null}
        <Feather name="chevron-right" size={18} color={colors.muted} />
      </Pressable>;
  return <>
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}>
      <Feather name="search" size={18} color={colors.muted} />
      <TextInput accessibilityLabel="Search accounts" value={search} onChangeText={value => { setSearch(value); setPage(0); if (value) setView("list"); }} autoCorrect={false} returnKeyType="search" placeholder="Search name, email or phone" placeholderTextColor="#8793a3" style={{ flex: 1, padding: 0, fontSize: 14, color: colors.ink }} />
      {search ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => { setSearch(""); setPage(0); }}><Feather name="x-circle" size={18} color={colors.muted} /></Pressable> : null}
    </View>
    <View style={{ flexDirection: "row", padding: 4, borderRadius: 12, backgroundColor: colors.line }}>
      {[["by location", "By Location"], ["list", "All Accounts"]].map(([key, label]) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: view === key }} onPress={() => setView(key)} style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 9, backgroundColor: view === key ? colors.card : "transparent" }}>
        <Text style={{ color: view === key ? TEAL : colors.muted, fontWeight: "700", fontSize: 13 }}>{label}</Text>
      </Pressable>)}
    </View>
    {view === "by location" && !search.trim() ? (() => {
      if (!places || !data) return <Text style={{ color: colors.muted }}>Loading locations…</Text>;
      const byId = new Map(data.filter(item => item.role === "agent").map(item => [item.id, item]));
      const known = places.filter(place => byId.has(place.agent));
      const assigned = new Set(known.map(place => place.agent));
      const all: NonNullable<typeof places> = [...known, ...[...byId.keys()].filter(id => !assigned.has(id)).map(agent => ({ agent, lga: "Not Assigned", ward: "No ward", unit: "No polling unit" }))];
      const group = <T,>(list: T[], by: (item: T) => string) => {
        const found = new Map<string, T[]>();
        for (const item of list) found.set(by(item), [...(found.get(by(item)) ?? []), item]);
        return [...found].sort((x, y) => x[0].localeCompare(y[0], undefined, { numeric: true }));
      };
      const inLga = all.filter(place => place.lga === openLga);
      const inWard = inLga.filter(place => place.ward === openWard);
      const shown = openWard ? inWard : openLga ? inLga : all;
      const count = (list: typeof all) => new Set(list.map(place => place.agent)).size;
      const units = (list: typeof all) => new Set(list.filter(place => place.unitId).map(place => place.unitId!));
      const inCount = (list: typeof all) => [...units(list)].filter(id => uploads?.has(id)).length;
      const box = { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: "hidden" as const };
      const row = (key: string, index: number, press: () => void, children: React.ReactNode) => <Pressable key={key} accessibilityRole="button" onPress={press}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderTopWidth: index ? 1 : 0, borderColor: colors.line, opacity: pressed ? 0.6 : 1 })}>
        {children}<Feather name="chevron-right" size={18} color={colors.muted} />
      </Pressable>;
      return <>
        {openLga ? <Pressable accessibilityRole="button" onPress={() => openWard ? setOpenWard("") : setOpenLga("")} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}>
          <Feather name="arrow-left" size={18} color={TEAL} />
          <Text style={{ color: TEAL, fontWeight: "700" }}>{openWard ? openLga : "All LGAs"}</Text>
        </Pressable> : null}
        <View style={{ backgroundColor: "#132440", borderRadius: 18, padding: 18, gap: 14 }}>
          <Text style={{ color: "#A9B8CF", fontSize: 12, fontWeight: "700", letterSpacing: 1 }}>{(openWard || openLga || "Rivers State").toUpperCase()}</Text>
          <View style={{ flexDirection: "row" }}>
            {([["Agents", count(shown)], ["Polling units", units(shown).size], ["Results in", uploads ? inCount(shown) : "—"]] as const).map(([label, value], index) => <View key={label} style={{ flex: 1, paddingLeft: index ? 14 : 0, borderLeftWidth: index ? 1 : 0, borderColor: "rgba(255,255,255,0.14)" }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 24 }}>{value.toLocaleString()}</Text>
              <Text style={{ color: "#A9B8CF", fontSize: 11 }}>{label}</Text>
            </View>)}
          </View>
          {uploads ? <View style={{ height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.14)", overflow: "hidden" }}><View style={{ height: 5, backgroundColor: "#25B7A2", width: `${units(shown).size ? inCount(shown) / units(shown).size * 100 : 0}%` }} /></View> : null}
        </View>
        {openWard ? <View style={box}>
          {group(inWard, place => place.unit).flatMap(([, list]) => list).map((place, index) => {
            const item = byId.get(place.agent)!;
            const sent = !!place.unitId && !!uploads?.has(place.unitId);
            return row(place.unit + place.agent, index, () => setPicked(item), <>
              <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(15,118,110,0.12)" }}><Text style={{ color: TEAL, fontWeight: "700", fontSize: 13 }}>{initials(item.full_name)}</Text></View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: colors.ink, fontWeight: "700", fontSize: 14 }}>{item.full_name}</Text>
                <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 12 }}>{place.unit}</Text>
                {uploads || !item.is_active ? <Text style={{ color: !item.is_active ? "#DC2626" : sent ? "#16A34A" : "#B45309", fontSize: 11, fontWeight: "700", marginTop: 3 }}>{!item.is_active ? "Deactivated" : uploadText(place.unitId)}</Text> : null}
              </View>
            </>);
          })}
        </View> : <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
          {group(shown, place => openLga ? place.ward : place.lga).map(([name, list]) => {
            const total = units(list).size, done = inCount(list);
            return <Pressable key={name} accessibilityRole="button" accessibilityLabel={name + ", " + count(list) + " agents"} onPress={() => openLga ? setOpenWard(name) : setOpenLga(name)}
              style={({ pressed }) => ({ width: "48.5%", backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 8, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Text numberOfLines={1} style={{ flex: 1, color: colors.ink, fontWeight: "700", fontSize: 14 }}>{name}</Text>
                <Feather name="chevron-right" size={15} color={colors.muted} />
              </View>
              <Text style={{ color: colors.muted, fontSize: 12 }}><Text style={{ color: colors.ink, fontWeight: "700", fontSize: 20 }}>{count(list)}</Text> {count(list) === 1 ? "agent" : "agents"}</Text>
              {uploads ? <>
                <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.line, overflow: "hidden" }}><View style={{ height: 4, backgroundColor: TEAL, width: `${total ? done / total * 100 : 0}%` }} /></View>
                <Text style={{ color: done ? TEAL : colors.muted, fontSize: 11 }}>{done} of {total} results</Text>
              </> : null}
            </Pressable>;
          })}
        </View>}
      </>;
    })() : (() => {
      const pages = Math.max(1, Math.ceil(rows.length / 10));
      const current = Math.min(page, pages - 1);
      return <>
    <View style={{ backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: "hidden" }}>
      {rows.slice(current * 10, current * 10 + 10).map((item, index) => agentRow(item, index))}
    </View>
        <Text style={{ color: colors.muted, textAlign: "center" }}>{Math.min(rows.length, current * 10 + 10)} of {rows.length}</Text>
        <View style={s.row}>
          <Button label="Previous" tone="plain" disabled={current === 0} onPress={() => setPage(current - 1)} />
          <Button label="Next" tone="plain" disabled={current >= pages - 1} onPress={() => setPage(current + 1)} />
        </View>
      </>;
    })()}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: adding }} onPress={() => setAdding(!adding)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(15,118,110,0.12)" }}>
        <Feather name={adding ? "x" : "user-plus"} size={19} color={TEAL} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.ink, fontWeight: "700", fontSize: 14 }}>{adding ? "Cancel" : "Add Administrator"}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{adding ? "Close without adding" : "Give someone full control of PollEye"}</Text>
      </View>
      {adding ? null : <Feather name="chevron-right" size={18} color={colors.muted} />}
    </Pressable>
    {adding ? <Card colors={colors}>
      <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor="#8793a3" style={field} />
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" placeholderTextColor="#8793a3" style={field} />
      <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Phone number (optional)" placeholderTextColor="#8793a3" style={field} />
      <View style={s.row}><Button label="Create Account" disabled={busy || name.trim().length < 2 || !email.includes("@")} onPress={create} /></View>
    </Card> : null}
    <Modal visible={!!picked} transparent animationType="slide" onRequestClose={() => setPicked(null)}>
      <Pressable accessibilityLabel="Close details" onPress={() => setPicked(null)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} />
      {picked ? <View style={{ height: "55%", backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10 }}>
        <View style={{ alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Person name={picked.full_name} colors={colors} />
          </View>
          <Pill value={picked.is_active ? "verified" : "disputed"} label={title(picked.role) + " · " + (picked.is_active ? "Active" : "Deactivated")} />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
          {([["phone", "Phone", picked.phone_number || "Not provided"], ["mail", "Email", picked.email],
            ...(picked.role === "agent" ? [["map-pin", "Polling unit", units[picked.id]?.join("\n\n") || "None shown"], ...(uploads ? (places ?? []).filter(place => place.agent === picked.id).map((place, index) => ["upload", index ? "Result (unit " + (index + 1) + ")" : "Result", uploadText(place.unitId)]) : [])] : [])] as [React.ComponentProps<typeof Feather>["name"], string, string][]).map(([icon, label, value]) => <View key={label} style={{ flexDirection: "row", gap: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
              <Feather name={icon} size={18} color={TEAL} style={{ marginTop: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
                <Text selectable style={{ color: colors.ink, fontWeight: "700" }}>{value}</Text>
              </View>
            </View>)}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28 }}>
          {([
            ...(picked.phone_number ? [
              ["phone", "Call", TEAL, () => void Linking.openURL("tel:" + picked.phone_number).catch(() => {})],
              ["message-circle", "WhatsApp", TEAL, () => void Linking.openURL("https://wa.me/" + picked.phone_number!.replace(/\D/g, "").replace(/^0/, "234")).catch(() => {})],
            ] : []),
            ...(picked.role === "agent" && picked.is_active ? [["key", "Password", TEAL, () => { setPicked(null); newPassword(picked); }]] : []),
            ...(picked.role === "agent" ? [[picked.is_active ? "user-x" : "user-check", picked.is_active ? "Deactivate" : "Reactivate", picked.is_active ? "#DC2626" : TEAL, () => { setPicked(null); toggle(picked); }]] : []),
          ] as [React.ComponentProps<typeof Feather>["name"], string, string, () => void][]).map(([icon, label, tint, press]) => <Pressable key={label} accessibilityRole="button" disabled={busy} onPress={press}
            style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, opacity: pressed || busy ? 0.5 : 1 })}>
            <Feather name={icon} size={20} color={tint} />
            <Text numberOfLines={1} style={{ color: tint, fontSize: 11, fontWeight: "700" }}>{label}</Text>
          </Pressable>)}
        </View>
      </View> : null}
    </Modal>
  </>;
}

const s = StyleSheet.create({
  contact: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, borderWidth: 1, borderColor: TEAL, borderRadius: 20, paddingHorizontal: 14 },
  contactText: { color: TEAL, fontSize: 12, fontWeight: "700" },
  play: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 56, borderRadius: 12, backgroundColor: C.header, marginTop: 10 },
  playText: { color: "#FFFFFF", fontWeight: "700" },
  video: { height: 240, marginTop: 10, borderRadius: 12, overflow: "hidden", backgroundColor: "#000000" },
  track: { height: 7, borderRadius: 4, backgroundColor: "#D6DDE4", overflow: "hidden", marginTop: 8 },
  fill: { height: 7, backgroundColor: "#5CC8BB" },
  pill: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: "700" },
  card: { borderRadius: 14, padding: 16, borderWidth: 1 },
  name: { fontSize: 16, lineHeight: 22, fontWeight: "700" },
  meta: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  body: { fontSize: 13, lineHeight: 20, marginTop: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chip: { borderWidth: 1, borderRadius: 10, minHeight: 38, paddingHorizontal: 14, justifyContent: "center" },
  empty: { alignItems: "center", gap: 10, paddingVertical: 32, paddingHorizontal: 16, borderWidth: 1, borderStyle: "dashed", borderRadius: 14 },
  button: { flexDirection: "row", gap: 6, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 15, alignItems: "center", justifyContent: "center", marginTop: 4 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 },
  badgeText: { color: TEAL, fontSize: 12, fontWeight: "700" },
  table: { borderTopWidth: 1, marginTop: 12 },
  line: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7 },
  sheet: { width: "100%", height: 420, marginTop: 10 },
  input: { minHeight: 96, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12, textAlignVertical: "top", fontSize: 14 },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 14 },
  option: { borderTopWidth: 1, paddingVertical: 10 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  error: { backgroundColor: "#fff1f2", borderWidth: 1, borderColor: "#fecdd3", padding: 16, borderRadius: 14, gap: 10, alignItems: "center" },
  errorText: { color: "#9f1239", fontSize: 13, textAlign: "center" },
  retry: { color: TEAL, fontWeight: "700", fontSize: 13 },
  success: { backgroundColor: "#ecfdf5", padding: 12, borderRadius: 10 },
  successText: { color: "#047857", fontWeight: "700", fontSize: 12 },
});
