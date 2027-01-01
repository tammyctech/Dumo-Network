import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Pressable, StyleSheet, View } from "react-native";
import { showDialog } from "./dialog";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "./text";

export type AdminSection = "elections" | "results" | "incidents" | "agents";
type Props = { api: string; token: string; dark: boolean; section: AdminSection };

type Election = { id: number; name: string; election_date: string; is_active: boolean };
type Unit = { id: number; code: string; name: string; lga: string; ward: string };
type Submission = { id: number; polling_unit: Unit; agent: { full_name: string }; submitted_at: string; is_flagged: boolean; verification_status: string };
type Detail = Submission & {
  accredited_voters: number | null; valid_votes: number | null; rejected_votes: number | null;
  party_results: { party: string; votes: number }[]; evidence: { id: number; image_url: string }[];
};
type Incident = { id: number; category: string; severity: string; status: string; description: string; resolution_notes: string | null; reporter_name: string | null; assigned_to: number | null; created_at: string; videos: { id: number }[] };
type Application = { id: number; full_name: string; phone_number: string; email: string; status: string; polling_unit: Unit | null };
type Assignment = { id: number; agent: { id: number; full_name: string; email: string }; polling_unit: Unit };
type Request = (path: string, method?: string, body?: unknown) => Promise<any>;
type Colors = { card: string; ink: string; muted: string; line: string };

const TEAL = "#0F766E";
const RED = "#B4303E";
const title = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
const when = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const place = (unit: Unit | null) => unit ? unit.code + " · " + unit.ward + ", " + unit.lga : "No polling unit";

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
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed. Please try again.");
    return data;
  }, [api]);
  const colors: Colors = dark
    ? { card: "#172235", ink: "#edf3fa", muted: "#aab8ca", line: "#29384d" }
    : { card: "#FFFFFF", ink: "#132440", muted: "#64748b", line: "#E6EBEF" };
  const shared = { request, colors };
  if (section === "elections") return <Elections {...shared} />;
  if (section === "results") return <Results {...shared} api={api} token={token} />;
  if (section === "incidents") return <Incidents {...shared} />;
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
    {error ? <View style={s.error}><Text style={s.errorText}>{error}</Text><Pressable onPress={onRetry}><Text style={s.retry}>Try Again</Text></Pressable></View> : null}
    {notice ? <View style={s.success}><Text style={s.successText}>{notice}</Text></View> : null}
    {loading && !error ? <ActivityIndicator color={TEAL} style={{ padding: 24 }} /> : null}
  </>;
}

function Pill({ value, flagged }: { value: string; flagged?: boolean }) {
  const [back, front] = flagged || ["disputed", "high", "critical"].includes(value) ? ["#FDECEC", "#B4303E"]
    : ["verified", "resolved"].includes(value) ? ["#E7F3F1", TEAL]
    : ["closed", "low"].includes(value) ? ["#EDF0F3", "#475569"]
    : ["#FFF4DD", "#8A5A00"];
  return <View style={[s.pill, { backgroundColor: back }]}><Text style={[s.pillText, { color: front }]}>{title(value)}</Text></View>;
}

const Card = ({ colors, children }: { colors: Colors; children: React.ReactNode }) =>
  <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.line }]}>{children}</View>;

function Button({ label, onPress, tone = "teal", disabled }: { label: string; onPress: () => void; tone?: "teal" | "red" | "plain"; disabled?: boolean }) {
  const color = tone === "red" ? RED : TEAL;
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, { borderColor: color, backgroundColor: tone === "teal" ? TEAL : "transparent" }, disabled && { opacity: 0.5 }]}>
    <Text style={{ color: tone === "teal" ? "#FFFFFF" : color, fontWeight: "800", fontSize: 12 }}>{label}</Text>
  </Pressable>;
}

function Chips({ options, value, onChange, colors }: { options: string[]; value: string; onChange: (v: string) => void; colors: Colors }) {
  return <View style={s.row}>{options.map(option => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: value === option }} onPress={() => onChange(option)} style={[s.chip, { borderColor: value === option ? TEAL : colors.line, backgroundColor: value === option ? TEAL : colors.card }]}>
    <Text style={{ color: value === option ? "#FFFFFF" : colors.ink, fontSize: 12, fontWeight: "700" }}>{title(option)}</Text>
  </Pressable>)}</View>;
}

function Elections({ request, colors }: { request: Request; colors: Colors }) {
  const { data, error, notice, busy, load, act } = useAdmin<Election[]>(async () => (await request("/api/admin/elections")).elections, [request]);
  return <>
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    {data?.map(item => <Card key={item.id} colors={colors}>
      <Text style={[s.name, { color: colors.ink }]}>{item.name}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>Election date: {item.election_date}</Text>
      {item.is_active
        ? <View style={s.badge}><Feather name="check-circle" size={13} color={TEAL} /><Text style={s.badgeText}>Active: Shown to All Users</Text></View>
        : <Button label="Make Active" disabled={busy} onPress={() => confirm("Change Active Election?", item.name + " will be shown to every user on the app and website.", "Make Active", () => void act(() => request("/api/admin/elections/" + item.id + "/activate", "PUT")))} />}
    </Card>)}
    {data && !data.length ? <Text style={{ color: colors.muted }}>No elections yet.</Text> : null}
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
      <Text style={[s.name, { color: colors.ink }]}>{detail.polling_unit.name}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>{place(detail.polling_unit)}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>Sent by {detail.agent.full_name} · {when(detail.submitted_at)}</Text>
      <View style={s.row}><Pill value={detail.verification_status} />{detail.is_flagged ? <Pill value="flagged" flagged /> : null}</View>
      <View style={[s.table, { borderColor: colors.line }]}>
        {detail.party_results.map(row => <View key={row.party} style={s.line}><Text style={{ color: colors.ink, fontWeight: "700" }}>{row.party}</Text><Text style={{ color: colors.ink }}>{row.votes.toLocaleString("en-NG")}</Text></View>)}
        {([["Accredited Voters", detail.accredited_voters], ["Valid Votes", detail.valid_votes], ["Rejected Votes", detail.rejected_votes]] as const).map(([label, value]) => <View key={label} style={s.line}><Text style={{ color: colors.muted }}>{label}</Text><Text style={{ color: colors.muted }}>{value ?? "Not given"}</Text></View>)}
      </View>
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
    <Chips options={["pending", "flagged", "verified", "all"]} value={filter} onChange={setFilter} colors={colors} />
    <Status error={list.error} notice={list.notice} loading={!list.data} onRetry={() => void list.load()} />
    {rows.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => setOpen(item.id)}><Card colors={colors}>
      <Text style={[s.name, { color: colors.ink }]}>{item.polling_unit.name}</Text>
      <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
      <View style={s.row}><Pill value={item.verification_status} />{item.is_flagged ? <Pill value="flagged" flagged /> : null}</View>
      <Text style={[s.meta, { color: colors.muted }]}>{when(item.submitted_at)}</Text>
    </Card></Pressable>)}
    {list.data && !rows.length ? <Text style={{ color: colors.muted }}>No results in this list.</Text> : null}
    <View style={s.row}>
      {page > 1 ? <Button label="Newer" tone="plain" onPress={() => setPage(page - 1)} /> : null}
      {list.data?.has_more ? <Button label="Older" tone="plain" onPress={() => setPage(page + 1)} /> : null}
    </View>
  </>;
}

function Incidents({ request, colors }: { request: Request; colors: Colors }) {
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
        <Text style={[s.meta, { color: colors.muted }]}>Reported by {item.reporter_name || "a site visitor"}{item.videos.length ? " · " + item.videos.length + " attachment(s), viewable on the website" : ""}</Text>
        <TextInput value={notes} onChangeText={setNotes} multiline maxLength={3000} placeholder="Resolution notes" placeholderTextColor="#8793a3" style={[s.input, { color: colors.ink, borderColor: colors.line }]} />
        <View style={s.row}>
          {["open", "investigating", "resolved", "closed"].map(status => <Button key={status} label={status === item.status ? "Save " + title(status) : title(status)} tone={status === item.status ? "teal" : "plain"} disabled={busy} onPress={() => update(item, status)} />)}
        </View>
      </> : null}
    </Card>)}
    {data && !rows.length ? <Text style={{ color: colors.muted }}>No reports in this list.</Text> : null}
  </>;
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
      if (!result.email_sent && !result.sms_sent) showDialog("Send These Details Yourself", "Email and SMS were not sent. Temporary password: " + result.temporary_password);
      return result;
    });
  });

  return <>
    <Chips options={["applications", "assigned"]} value={view} onChange={setView} colors={colors} />
    <Status error={error} notice={notice} loading={!data} onRetry={() => void load()} />
    {view === "applications" ? <>
      {data?.applications.map(item => <Card key={item.id} colors={colors}>
        <Text style={[s.name, { color: colors.ink }]}>{item.full_name}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{item.phone_number} · {item.email}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{item.polling_unit?.name}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
        <View style={s.row}>
          <Button label="Approve" disabled={busy} onPress={() => approve(item)} />
          <Button label="Reject" tone="red" disabled={busy} onPress={() => confirm("Reject Application?", item.full_name + " will not become an agent.", "Reject", () => void act(() => request("/api/admin/agent-applications/" + item.id + "/reject", "POST", {})), true)} />
        </View>
      </Card>)}
      {data && !data.applications.length ? <Text style={{ color: colors.muted }}>No applications are waiting.</Text> : null}
    </> : <>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search agent or polling unit" placeholderTextColor="#8793a3" style={[s.search, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]} />
      {assigned.slice(0, 50).map(item => <Card key={item.id} colors={colors}>
        <Text style={[s.name, { color: colors.ink }]}>{item.agent.full_name}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{item.polling_unit.name}</Text>
        <Text style={[s.meta, { color: colors.muted }]}>{place(item.polling_unit)}</Text>
        <View style={s.row}>
          <Button label={moving === item.id ? "Cancel" : "Reassign"} tone="plain" disabled={busy} onPress={() => { setMoving(moving === item.id ? null : item.id); setUnitSearch(""); }} />
          <Button label="Remove" tone="red" disabled={busy} onPress={() => confirm("Remove Assignment?", item.agent.full_name + " will no longer be assigned to this polling unit.", "Remove", () => void act(() => request("/api/admin/assignments/" + item.id, "DELETE")), true)} />
        </View>
        {moving === item.id ? <>
          <TextInput value={unitSearch} onChangeText={setUnitSearch} autoFocus placeholder="Type the new polling unit name or code" placeholderTextColor="#8793a3" style={[s.search, { marginTop: 10, color: colors.ink, borderColor: colors.line }]} />
          {unitError ? <Text style={s.errorText}>{unitError}</Text> : !units.length ? <ActivityIndicator color={TEAL} /> : null}
          {matches.map(unit => <Pressable key={unit.id} accessibilityRole="button" style={[s.option, { borderColor: colors.line }]} onPress={() => confirm("Reassign Agent?", item.agent.full_name + " moves to " + unit.name + " (" + unit.code + ").", "Reassign", () => void act(() => request("/api/admin/assignments/" + item.id, "PATCH", { polling_unit_id: unit.id })).then(done => { if (done) setMoving(null); }))}>
            <Text style={{ color: colors.ink, fontWeight: "700", fontSize: 13 }}>{unit.name}</Text>
            <Text style={[s.meta, { color: colors.muted }]}>{place(unit)}</Text>
          </Pressable>)}
        </> : null}
      </Card>)}
      {assigned.length > 50 ? <Text style={{ color: colors.muted }}>Showing 50 of {assigned.length}. Search to narrow the list.</Text> : null}
      {data && !assigned.length ? <Text style={{ color: colors.muted }}>No assigned agents found.</Text> : null}
    </>}
  </>;
}

const s = StyleSheet.create({
  pill: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: "800" },
  card: { borderRadius: 18, padding: 16, borderWidth: 1 },
  name: { fontSize: 15, fontWeight: "800" },
  meta: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  body: { fontSize: 13, lineHeight: 20, marginTop: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 8 },
  button: { minHeight: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 15, alignItems: "center", justifyContent: "center", marginTop: 4 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 },
  badgeText: { color: TEAL, fontSize: 12, fontWeight: "800" },
  table: { borderTopWidth: 1, marginTop: 12 },
  line: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7 },
  sheet: { width: "100%", height: 420, marginTop: 10 },
  input: { minHeight: 80, borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 12, textAlignVertical: "top", fontSize: 13 },
  search: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 13 },
  option: { borderTopWidth: 1, paddingVertical: 10 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  error: { backgroundColor: "#fff1f2", padding: 12, borderRadius: 10, gap: 6 },
  errorText: { color: "#9f1239", fontSize: 12 },
  retry: { color: TEAL, fontWeight: "800", fontSize: 13 },
  success: { backgroundColor: "#ecfdf5", padding: 12, borderRadius: 10 },
  successText: { color: "#047857", fontWeight: "700", fontSize: 12 },
});
