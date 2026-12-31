import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Image, Modal, Pressable, ScrollView, StatusBar, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { AppIcon } from "./ui";
import * as ImagePicker from "expo-image-picker";
import { partyColor } from "../../../frontend/src/constants/partyColors";
import { findAnomalies, type Anomaly, type AnomalyGeo } from "../../../frontend/src/constants/anomalies";
import { lgaVoters, statewideVoters, unitVoters, wardVoters } from "../../../frontend/src/constants/registeredVoters";
import { Button, Card, Input, Notice, PartyLogo, Screen, Select, T, num, theme, type Theme } from "./ui";
import { SignedOut, call, photoForm } from "./workspaceApi";

type User = { id: number; full_name: string; email: string; phone_number: string | null; role: string; must_change_password: boolean };
type Ctx = { api: string; t: Theme; user: User; fail: (error: unknown) => string };
type Section = "dashboard" | "submit" | "results" | "flags" | "units" | "incidents" | "applications" | "users" | "assignments" | "elections" | "account";
const SECTIONS: { key: Section; label: string; icon: keyof typeof Feather.glyphMap; admin?: boolean }[] = [
  { key: "dashboard", label: "Dashboard", icon: "grid" },
  { key: "submit", label: "Submit result", icon: "upload-cloud" },
  { key: "results", label: "Results", icon: "bar-chart-2" },
  { key: "flags", label: "Abnormalities", icon: "flag", admin: true },
  { key: "units", label: "Polling units", icon: "map-pin" },
  { key: "incidents", label: "Incidents", icon: "alert-triangle" },
  { key: "applications", label: "Agent applications", icon: "user-plus", admin: true },
  { key: "users", label: "Users", icon: "users", admin: true },
  { key: "assignments", label: "Agent assignments", icon: "link", admin: true },
  { key: "elections", label: "Elections", icon: "calendar", admin: true },
  { key: "account", label: "My profile", icon: "user" },
];
const when = (value?: string) => (value ? new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "—");
const count = (value: number | null | undefined) => (value == null ? "—" : num(value));
const words = (value: string) => value.replace(/_/g, " ");

export default function Dashboard({ api, dark, updateAvailable, onTheme, onNotifications, onExit, onSignedOut }: { api: string; dark: boolean; updateAvailable: boolean; onTheme: () => void; onNotifications: () => void; onExit: () => void; onSignedOut: () => void }) {
  const t = theme(dark);
  const [user, setUser] = useState<User | null>(null);
  const [section, setSection] = useState<Section>("dashboard");
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState("");
  const fail = useCallback((caught: unknown) => {
    if (caught instanceof SignedOut) { onSignedOut(); return caught.message; }
    return caught instanceof TypeError ? "Could not reach PollEye. Check your internet connection." : caught instanceof Error ? caught.message : "Something went wrong.";
  }, [onSignedOut]);
  const loadUser = useCallback(() => { setError(""); call<User>(api, "/api/auth/me").then(setUser).catch(e => setError(fail(e))); }, [api, fail]);
  useEffect(loadUser, []);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { if (section !== "dashboard") setSection("dashboard"); else onExit(); return true; });
    return () => back.remove();
  }, [section]);
  const signOut = async () => { try { await call(api, "/api/auth/logout", "POST"); } catch { /* sign out on this phone anyway */ } onSignedOut(); };

  const items = SECTIONS.filter(s => !s.admin || user?.role === "admin");
  const current = SECTIONS.find(s => s.key === section)!;
  const icon = { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: t.border, alignItems: "center" as const, justifyContent: "center" as const };
  // The dashboard has its own header, like the website's: menu, logo, theme and notifications.
  const header = <View style={{ backgroundColor: t.card, borderBottomWidth: 1, borderColor: t.border, paddingTop: (StatusBar.currentHeight ?? 20) + 10, paddingHorizontal: 14, paddingBottom: 10 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Pressable accessibilityLabel="Menu" onPress={() => setMenu(true)} style={icon}><AppIcon name="menu" size={22} color={t.text} /></Pressable>
      <Image source={dark ? require("../../../frontend/public/logos/polleye-dark.png") : require("../../../frontend/public/logos/polleye-primary.png")} resizeMode="contain" style={{ width: 130, height: 44 }} />
      <View style={{ flex: 1 }} />
      <Pressable accessibilityLabel={dark ? "Switch to light mode" : "Switch to dark mode"} onPress={onTheme} style={icon}><AppIcon name={dark ? "sun" : "moon"} size={19} color={t.text} /></Pressable>
      <Pressable accessibilityLabel="Notifications" onPress={onNotifications} style={icon}><AppIcon name="bell" size={19} color={t.text} />{updateAvailable && <View style={{ position: "absolute", top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: "#f4b740" }} />}</Pressable>
    </View>
    <View style={{ marginTop: 10 }}><T t={t} size={18} bold>{current.label}</T><T t={t} size={12} muted>{user ? `${user.full_name} · ${user.role}` : "PollEye"}</T></View>
  </View>;

  if (!user) return <View style={{ flex: 1, backgroundColor: t.page }}>{header}<Screen t={t}>{error ? <><Notice t={t} tone="error">{error}</Notice><Button t={t} title="Try again" onPress={loadUser} /></> : <ActivityIndicator color={t.green} />}<Button t={t} outline title="Back to PollEye home" onPress={onExit} /></Screen></View>;
  if (user.must_change_password) return <View style={{ flex: 1, backgroundColor: t.page }}>{header}<Password ctx={{ api, t, user, fail }} first onDone={loadUser} /></View>;

  const ctx = { api, t, user, fail };
  const tabs: Section[] = ["dashboard", "submit", "results", "incidents"];
  return <View style={{ flex: 1, backgroundColor: t.page }}>
    {header}
    <View style={{ flex: 1 }}>
      {section === "dashboard" && <Overview ctx={ctx} go={setSection} />}
      {section === "submit" && <Submit ctx={ctx} />}
      {section === "results" && <Results ctx={ctx} />}
      {section === "flags" && <Flags ctx={ctx} />}
      {section === "units" && <Units ctx={ctx} />}
      {section === "incidents" && <Incidents ctx={ctx} />}
      {section === "applications" && <Applications ctx={ctx} />}
      {section === "users" && <Users ctx={ctx} />}
      {section === "assignments" && <Assignments ctx={ctx} />}
      {section === "elections" && <Elections ctx={ctx} />}
      {section === "account" && <Account ctx={ctx} onSaved={loadUser} />}
    </View>
    <View style={{ flexDirection: "row", backgroundColor: t.card, borderTopWidth: 1, borderColor: t.border, paddingVertical: 8 }}>
      {tabs.map(key => { const item = SECTIONS.find(s => s.key === key)!; const color = section === key ? t.green : t.muted; return <Pressable key={key} onPress={() => setSection(key)} style={{ flex: 1, alignItems: "center", minHeight: 44, justifyContent: "center" }}><AppIcon name={item.icon} size={20} color={color} /><T t={t} size={11} color={color}>{key === "submit" ? "Submit" : item.label}</T></Pressable>; })}
    </View>
    <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
      <Pressable style={{ flex: 1, flexDirection: "row", backgroundColor: "rgba(0,0,0,.45)" }} onPress={() => setMenu(false)}>
        <View style={{ width: 280, backgroundColor: t.card, paddingTop: (StatusBar.currentHeight ?? 20) + 16 }}>
          <ScrollView contentContainerStyle={{ padding: 14, gap: 4 }}>
            <T t={t} size={20} bold style={{ marginBottom: 10 }}>PollEye</T>
            {items.map(item => <MenuRow key={item.key} t={t} icon={item.icon} label={item.label} active={item.key === section} onPress={() => { setSection(item.key); setMenu(false); }} />)}
            <MenuRow t={t} icon="home" label="Public home" onPress={() => { setMenu(false); onExit(); }} />
            <MenuRow t={t} icon="log-out" label="Sign out" onPress={() => { setMenu(false); void signOut(); }} />
          </ScrollView>
        </View>
      </Pressable>
    </Modal>
  </View>;
}

function MenuRow({ t, icon, label, active, onPress }: { t: Theme; icon: keyof typeof Feather.glyphMap; label: string; active?: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingHorizontal: 12, borderRadius: 12, backgroundColor: active ? t.greenSoft : "transparent" }}><AppIcon name={icon} size={18} color={active ? t.green : t.muted} /><T t={t} bold={active}>{label}</T></Pressable>;
}

// Loads one thing and reloads it on demand.
function useLoad<T>(ctx: Ctx, path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let active = true;
    setBusy(true); setError("");
    call<T>(ctx.api, path).then(next => { if (active) setData(next); }).catch(e => { if (active) setError(ctx.fail(e)); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [path, round]);
  return { data, error, busy, reload: () => setRound(n => n + 1) };
}
function State({ t, load }: { t: Theme; load: { error: string; busy: boolean; reload: () => void } }) {
  return <>{load.busy ? <ActivityIndicator color={t.green} /> : null}{load.error ? <Notice t={t} tone="error">{load.error}</Notice> : null}<Button t={t} outline title="Refresh" disabled={load.busy} onPress={load.reload} /></>;
}
function Stat({ t, label, value }: { t: Theme; label: string; value: string }) {
  return <View style={{ flexGrow: 1, flexBasis: "46%", borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, padding: 14 }}><T t={t} size={22} bold>{value}</T><T t={t} size={12} muted>{label}</T></View>;
}
function Bar({ t, label, value, percent, color }: { t: Theme; label: string; value: string; percent: number; color: string }) {
  return <View style={{ marginTop: 12 }}><View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><T t={t} bold>{label}</T><T t={t} size={12} muted>{value}</T></View><View style={{ height: 8, borderRadius: 4, backgroundColor: t.soft, marginTop: 4 }}><View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, Math.max(0, percent))}%`, backgroundColor: color }} /></View></View>;
}

function Overview({ ctx, go }: { ctx: Ctx; go: (section: Section) => void }) {
  const { t, user } = ctx;
  const admin = user.role === "admin";
  const load = useLoad<any>(ctx, "/api/dashboard/statistics");
  const d = load.data;
  const total = (d?.party_totals ?? []).reduce((sum: number, p: any) => sum + p.votes, 0);
  return <Screen t={t}>
    <State t={t} load={load} />
    {d && <>
      <Card t={t}><T t={t} size={17} bold>Quick actions</T>
        <Button t={t} title="Submit a result" onPress={() => go("submit")} />
        <Button t={t} title="Report an incident" onPress={() => go("incidents")} />
        <Button t={t} title={admin ? "Review submissions" : "My submissions"} onPress={() => go("results")} />
        {admin && <><Button t={t} title="Assign agents" onPress={() => go("assignments")} /><Button t={t} title="Manage elections" onPress={() => go("elections")} /></>}
      </Card>
      {!admin && <MyArea ctx={ctx} />}
      <T t={t} muted>{d.election?.name ?? d.message ?? "No election"}{d.scope_lgas ? ` · ${d.scope_lgas.join(", ") || "No LGA assigned"}` : " · All of Rivers State"}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat t={t} label="Polling units" value={count(d.total_polling_units)} />
        <Stat t={t} label="Results submitted" value={count(d.submitted_polling_units)} />
        <Stat t={t} label="Assigned units" value={count(d.assigned_polling_units)} />
        <Stat t={t} label="Awaiting from agents" value={count(d.missing_assigned_polling_units)} />
        <Stat t={t} label="Accredited voters" value={count(d.accredited_voters)} />
        <Stat t={t} label="Valid votes" value={count(d.valid_votes)} />
        <Stat t={t} label="Rejected votes" value={count(d.rejected_votes)} />
        <Stat t={t} label="Open incidents" value={count(d.open_incidents)} />
        <Stat t={t} label="Flagged results" value={count(d.active_flags)} />
        {Object.entries(d.verification_summary ?? {}).map(([key, value]) => <Stat key={key} t={t} label={words(key).replace(/^./, c => c.toUpperCase())} value={count(value as number)} />)}
        <Stat t={t} label="Coverage" value={d.submission_coverage_percent == null ? "—" : `${d.submission_coverage_percent}%`} />
      </View>
      <Card t={t}><T t={t} size={17} bold>Party vote totals</T>
        {[...d.party_totals].sort((a: any, b: any) => b.votes - a.votes).filter((p: any) => p.votes > 0).map((p: any) => <Bar key={p.party} t={t} label={p.party} value={`${num(p.votes)} · ${total ? (p.votes / total * 100).toFixed(1) : 0}%`} percent={total ? p.votes / total * 100 : 0} color={partyColor(p.party)} />)}
        {!total && <T t={t} muted>No votes reported yet.</T>}
      </Card>
      <Card t={t}><T t={t} size={17} bold>Reporting by LGA</T>
        {d.lga_progress.map((l: any) => <Bar key={l.lga} t={t} label={l.lga} value={`${l.submitted_polling_units}/${l.total_polling_units}`} percent={l.coverage_percent ?? 0} color={t.green} />)}
      </Card>
      <Card t={t}><T t={t} size={17} bold>Recent submissions</T>
        {d.recent_submissions.map((r: any) => <View key={r.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: t.border }}><T t={t} bold>{r.polling_unit_name}</T><T t={t} size={12} muted>{r.lga} · {r.ward} · {when(r.submitted_at)}</T></View>)}
        {!d.recent_submissions.length && <T t={t} muted>Nothing submitted yet.</T>}
      </Card>
    </>}
  </Screen>;
}

function Results({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const load = useLoad<any>(ctx, `/api/result-details?page=${page}`);
  const [search, setSearch] = useState("");
  if (open !== null) return <ResultDetail ctx={ctx} id={open} onBack={() => setOpen(null)} />;
  const rows = (load.data?.submissions ?? []).filter((r: any) => `${r.polling_unit.name} ${r.polling_unit.code} ${r.polling_unit.lga} ${r.polling_unit.ward}`.toLowerCase().includes(search.toLowerCase())).slice(0, 100);
  return <Screen t={t}>
    <State t={t} load={load} />
    <Input t={t} value={search} onChangeText={setSearch} placeholder="Search unit, ward or LGA" />
    {rows.map((r: any) => <Pressable key={r.id} onPress={() => setOpen(r.id)}><Card t={t}><T t={t} bold>{r.polling_unit.name}</T><T t={t} size={12} muted>{r.polling_unit.code} · {r.polling_unit.lga}</T><T t={t} size={12} muted>{r.agent.full_name} · {when(r.submitted_at)}</T><T t={t} size={12} bold color={r.is_flagged ? t.redText : t.green}>{words(r.verification_status ?? "submitted")}{r.is_flagged ? " · flagged" : ""} ›</T></Card></Pressable>)}
    {!load.busy && !rows.length && <T t={t} muted>No results to show.</T>}
    {page > 1 && <Button t={t} outline title="Newer results" onPress={() => setPage(page - 1)} />}
    {load.data?.has_more && <Button t={t} outline title="Older results" onPress={() => setPage(page + 1)} />}
  </Screen>;
}
function ResultDetail({ ctx, id, onBack }: { ctx: Ctx; id: number; onBack: () => void }) {
  const { t, api } = ctx;
  const load = useLoad<any>(ctx, `/api/result-details/${id}`);
  const s = load.data?.submission;
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const review = (status: string) => Alert.alert(`Mark as ${words(status)}?`, `Submission #${id}`, [{ text: "Cancel" }, { text: "Yes", onPress: async () => {
    setBusy(true);
    try { await call(api, `/api/operations/results/${id}/reviews`, "POST", { status, notes: notes.trim() || null }); setNotes(""); load.reload(); }
    catch (e) { Alert.alert("Review not saved", ctx.fail(e)); } finally { setBusy(false); }
  } }]);
  return <Screen t={t}>
    <Button t={t} outline title="‹ All results" onPress={onBack} />
    <State t={t} load={load} />
    {s && <>
      <Card t={t}><T t={t} size={18} bold>{s.polling_unit.name}</T><T t={t} muted>{s.polling_unit.code} · {s.polling_unit.ward} · {s.polling_unit.lga}</T><T t={t} muted>{s.election.name}</T><T t={t} muted>By {s.agent.full_name}, {when(s.submitted_at)}</T>
        <T t={t} style={{ marginTop: 10 }}>Accredited {count(s.accredited_voters)} · Valid {count(s.valid_votes)} · Rejected {count(s.rejected_votes)}</T>
        {[...s.party_results].sort((a: any, b: any) => b.votes - a.votes).filter((p: any) => p.votes > 0).map((p: any) => <Bar key={p.party} t={t} label={p.party} value={num(p.votes)} percent={s.valid_votes ? p.votes / s.valid_votes * 100 : 0} color={partyColor(p.party)} />)}
      </Card>
      {s.evidence.map((e: any) => <Card key={e.id} t={t}><T t={t} bold>Result sheet · {when(e.uploaded_at)}</T><Image source={{ uri: api + e.image_url }} resizeMode="contain" style={{ height: 420, marginTop: 8 }} /></Card>)}
      {!s.evidence.length && <Notice t={t} tone="warn">No sheet photo is attached to this result.</Notice>}
      {ctx.user.role === "admin" && <Card t={t}><T t={t} size={17} bold>Review this result</T><T t={t} muted>Current status: {words(s.verification_status ?? "submitted")}</T>
        <Input t={t} label="Review notes (optional)" multiline value={notes} onChangeText={setNotes} style={{ minHeight: 80 }} />
        <Button t={t} title="Verify" disabled={busy} onPress={() => review("verified")} />
        <Button t={t} title="Mark under review" disabled={busy} onPress={() => review("under_review")} />
        <Button t={t} title="Request correction" disabled={busy} onPress={() => review("correction_requested")} />
        <Button t={t} title="Dispute" disabled={busy} onPress={() => review("disputed")} />
      </Card>}
    </>}
  </Screen>;
}

async function takePhoto(camera: boolean) {
  const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) { Alert.alert("Permission needed", "Allow PollEye to use your camera or photos."); return null; }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.5 };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : result.assets[0];
}

// Agents choose from their assigned units; administrators from any election and unit.
function Submit({ ctx }: { ctx: Ctx }) {
  const { t, api, user } = ctx;
  const admin = user.role === "admin";
  const mine = useLoad<any>(ctx, admin ? "/api/admin/elections" : "/api/agent/assignments");
  const all = useLoad<any>(ctx, admin ? "/api/admin/polling-units" : "/api/results/political-parties");
  const partyLoad = useLoad<any>(ctx, "/api/results/political-parties");
  const missing = useLoad<any>(ctx, "/api/results/missing-photos");
  const [electionId, setElectionId] = useState("");
  const [lga, setLga] = useState("");
  const [ward, setWard] = useState("");
  const [unitId, setUnitId] = useState("");
  const [step, setStep] = useState(1);
  const [accredited, setAccredited] = useState("");
  const [valid, setValid] = useState("");
  const [rejected, setRejected] = useState("");
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const assignments: any[] = admin ? [] : mine.data?.assignments ?? [];
  const elections: any[] = admin ? mine.data?.elections ?? [] : [...new Map(assignments.map(a => [a.election.id, a.election])).values()];
  const units: any[] = admin ? all.data?.polling_units ?? [] : [...new Map(assignments.map(a => [a.polling_unit.id, a.polling_unit])).values()];
  const active = admin ? elections.find(e => e.is_active) : mine.data?.active_election;
  useEffect(() => { if (!electionId && active) setElectionId(String(active.id)); }, [active?.id]);
  const parties: any[] = partyLoad.data?.parties ?? [];
  const party = parties[index];
  const sum = parties.reduce((total, p) => total + (Number(votes[p.acronym]) || 0), 0);
  const unit = units.find(u => String(u.id) === unitId);
  const lgas: string[] = [...new Set<string>(units.map(u => u.lga))].sort();
  const wards: string[] = [...new Set<string>(units.filter(u => u.lga === lga).map(u => u.ward))].sort();
  const choices = admin ? units.filter(u => u.lga === lga && u.ward === ward) : units;

  const figures = () => {
    const boxes: [string, string][] = [["Accredited Voters", accredited], ["Valid Votes", valid], ["Rejected Votes", rejected]];
    const empty = boxes.filter(([, v]) => !v.trim()).map(([l]) => l);
    if (empty.length) return `Enter a value for ${empty.join(" and ")}.`;
    const wrong = boxes.find(([, v]) => !/^\d+$/.test(v));
    if (wrong) return `${wrong[0]} must be a whole number, 0 or more.`;
    return Number(valid) + Number(rejected) > Number(accredited) ? "Valid and rejected votes cannot exceed accredited voters." : "";
  };
  const submit = async () => {
    if (sum !== Number(valid)) { setError("Party vote totals must add up to valid votes."); return; }
    setBusy(true); setError("");
    let id = saved;
    try {
      if (id === null) {
        const result = await call<any>(api, "/api/results/submit", "POST", { election_id: Number(electionId), polling_unit_id: Number(unitId), accredited_voters: Number(accredited), valid_votes: Number(valid), rejected_votes: Number(rejected), party_results: parties.map(p => ({ party: p.acronym, votes: Number(votes[p.acronym] || 0) })) });
        id = result.submission_id ?? result.id;
        setSaved(id);
      }
      await call(api, `/api/results/${id}/upload`, "POST", photoForm(photo!));
      setDone(true); missing.reload();
    } catch (e) { setError((id !== null ? `Figures saved as submission #${id}, but the photo was not uploaded. ` : "") + ctx.fail(e)); }
    finally { setBusy(false); }
  };
  const reset = () => { setStep(1); setUnitId(""); setAccredited(""); setValid(""); setRejected(""); setVotes({}); setIndex(0); setPhoto(null); setSaved(null); setDone(false); setError(""); };
  const addPhoto = async (id: number) => {
    const next = await takePhoto(false);
    if (!next) return;
    try { await call(api, `/api/results/${id}/upload`, "POST", photoForm(next)); Alert.alert("Photo added"); missing.reload(); } catch (e) { setError(ctx.fail(e)); }
  };

  if (done) return <Screen t={t}><Card t={t}><T t={t} size={22} bold>Result submitted successfully</T><T t={t} muted>Submission #{saved}. {unit?.name}</T>{photo && <Image source={{ uri: photo.uri }} resizeMode="contain" style={{ height: 360, marginTop: 10 }} />}</Card><Button t={t} title="Submit another result" onPress={reset} /></Screen>;
  const next = (to: number, invalid = "") => { setError(invalid); if (!invalid) setStep(to); };
  return <Screen t={t}>
    {error ? <Notice t={t} tone="error">{error}</Notice> : null}
    {mine.error ? <Notice t={t} tone="error">{mine.error}</Notice> : null}
    <Card t={t}>
      <T t={t} size={11} bold color={t.green}>STEP {step} OF 4</T>
      <T t={t} size={20} bold>{["Polling unit", "Result sheet", "Voter figures", "Party results"][step - 1]}</T>
      {step === 1 && <>
        {mine.busy || all.busy ? <ActivityIndicator color={t.green} /> : null}
        <Select t={t} label="Election" value={electionId} options={elections.map(e => ({ id: String(e.id), label: e.name }))} onChange={setElectionId} />
        {admin && <><Select t={t} label="Local government" value={lga} options={lgas.map(x => ({ id: x, label: x }))} onChange={v => { setLga(v); setWard(""); setUnitId(""); }} /><Select t={t} label="Ward" disabled={!lga} value={ward} options={wards.map(x => ({ id: x, label: x }))} onChange={v => { setWard(v); setUnitId(""); }} /></>}
        <Select t={t} label="Polling unit" disabled={admin && !ward} value={unitId} options={choices.map(u => ({ id: String(u.id), label: `${u.code} · ${u.name}` }))} onChange={setUnitId} />
        {!admin && !mine.busy && !units.length && <Notice t={t} tone="warn">You have no polling unit assigned yet.</Notice>}
        <Button t={t} title="Next: Result sheet" disabled={!electionId || !unitId} onPress={() => next(2)} />
      </>}
      {step === 2 && <>
        <Button t={t} outline title="Take a photo" onPress={async () => setPhoto(await takePhoto(true) ?? photo)} />
        <Button t={t} outline title="Choose from gallery" onPress={async () => setPhoto(await takePhoto(false) ?? photo)} />
        {photo && <Image source={{ uri: photo.uri }} resizeMode="contain" style={{ height: 320, marginTop: 10 }} />}
        <Button t={t} title="Next: Voter figures" disabled={!photo} onPress={() => next(3)} />
        <Button t={t} outline title="Back" onPress={() => next(1)} />
      </>}
      {step === 3 && <>
        <Input t={t} label="Accredited Voters" keyboardType="number-pad" value={accredited} onChangeText={setAccredited} />
        <Input t={t} label="Valid Votes" keyboardType="number-pad" value={valid} onChangeText={setValid} />
        <Input t={t} label="Rejected Votes" keyboardType="number-pad" value={rejected} onChangeText={setRejected} />
        <Button t={t} title="Next: Party results" onPress={() => next(4, figures())} />
        <Button t={t} outline title="Back" onPress={() => next(2)} />
      </>}
      {step === 4 && <>
        {party ? <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 }}><PartyLogo party={party.acronym} /><View style={{ flex: 1 }}><T t={t} size={11} muted>PARTY {index + 1} OF {parties.length}</T><T t={t} size={24} bold>{party.acronym}</T><T t={t} size={12}>{party.name}</T></View></View>
          <Input t={t} label="Number of votes" keyboardType="number-pad" placeholder="Empty counts as 0" value={votes[party.acronym] ?? ""} onChangeText={v => setVotes(all => ({ ...all, [party.acronym]: v.replace(/\D/g, "") }))} />
          <View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Button t={t} outline title="Previous" disabled={!index} onPress={() => setIndex(index - 1)} /></View><View style={{ flex: 1 }}><Button t={t} title="Next" disabled={index === parties.length - 1} onPress={() => setIndex(index + 1)} /></View></View>
        </> : <ActivityIndicator color={t.green} />}
        <Notice t={t} tone={sum === Number(valid) ? "ok" : "warn"}>Party votes {num(sum)} of {num(Number(valid || 0))} valid votes.</Notice>
        <Button t={t} title={saved === null ? "Submit result" : "Retry photo upload"} busy={busy} disabled={sum !== Number(valid)} onPress={() => void submit()} />
        <Button t={t} outline title="Back" disabled={busy || saved !== null} onPress={() => next(3)} />
      </>}
    </Card>
    {!!missing.data?.submissions?.length && <Card t={t}><T t={t} size={17} bold>Results missing a photo</T>{missing.data.submissions.map((m: any) => <View key={m.submission_id}><T t={t} style={{ marginTop: 10 }}>#{m.submission_id} · {m.polling_unit_name}</T><Button t={t} outline title="Add photo" onPress={() => void addPhoto(m.submission_id)} /></View>)}</Card>}
  </Screen>;
}

function Units({ ctx }: { ctx: Ctx }) {
  const { t } = ctx;
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const summary = useLoad<any>(ctx, "/api/polling-units/summary");
  const load = useLoad<any>(ctx, `/api/polling-units/directory?page=${page}&page_size=25&search=${encodeURIComponent(search)}`);
  return <Screen t={t}>
    {summary.data && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}><Stat t={t} label="Polling units" value={count(summary.data.total_polling_units)} /><Stat t={t} label="LGAs" value={count(summary.data.total_lgas)} /><Stat t={t} label="Wards" value={count(summary.data.total_wards)} /></View>}
    <Input t={t} value={text} onChangeText={setText} placeholder="Search name, code, ward or LGA" returnKeyType="search" onSubmitEditing={() => { setPage(1); setSearch(text); }} />
    <Button t={t} title="Search" onPress={() => { setPage(1); setSearch(text); }} />
    <State t={t} load={load} />
    {load.data?.polling_units.map((u: any) => <Card key={u.id} t={t}><T t={t} bold>{u.name}</T><T t={t} size={12} muted>{u.code} · {u.ward} · {u.lga}</T><T t={t} size={12} muted>Registered voters: {count(unitVoters(u.lga, u.ward, u.code))}</T></Card>)}
    {load.data && <T t={t} muted>Page {load.data.page} of {Math.max(1, load.data.total_pages)} · {num(load.data.total)} units</T>}
    <View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><Button t={t} outline title="Previous" disabled={page === 1} onPress={() => setPage(page - 1)} /></View><View style={{ flex: 1 }}><Button t={t} outline title="Next" disabled={!load.data || page >= load.data.total_pages} onPress={() => setPage(page + 1)} /></View></View>
  </Screen>;
}

function Incidents({ ctx }: { ctx: Ctx }) {
  const { t, api, user } = ctx;
  const admin = user.role === "admin";
  const load = useLoad<any>(ctx, "/api/operations/incidents");
  const options = useLoad<any>(ctx, "/api/operations/public/incidents/options");
  const [form, setForm] = useState(false);
  const [electionId, setElectionId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [lga, setLga] = useState("");
  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const units: any[] = options.data?.polling_units ?? [];
  const send = async () => {
    if (!electionId || !category || description.trim().length < 5) { setError("Choose the election and category, and describe what happened."); return; }
    setBusy(true); setError("");
    try {
      await call(api, "/api/operations/incidents", "POST", { election_id: Number(electionId), polling_unit_id: unitId ? Number(unitId) : null, category, severity, description: description.trim() });
      setForm(false); setDescription(""); load.reload();
    } catch (e) { setError(ctx.fail(e)); } finally { setBusy(false); }
  };
  const update = async (item: any, status: string) => {
    try { await call(api, `/api/operations/incidents/${item.id}`, "PATCH", { status, resolution_notes: item.resolution_notes, assigned_to: item.assigned_to }); load.reload(); } catch (e) { setError(ctx.fail(e)); }
  };
  return <Screen t={t}>
    {error ? <Notice t={t} tone="error">{error}</Notice> : null}
    <Button t={t} title={form ? "Close form" : "New incident report"} onPress={() => setForm(!form)} />
    {form && <Card t={t}>
      <Select t={t} label="Election" value={electionId} options={(options.data?.elections ?? []).map((e: any) => ({ id: String(e.id), label: e.name }))} onChange={setElectionId} />
      <Select t={t} label="LGA" value={lga} options={[...new Set<string>(units.map(u => u.lga))].sort().map(x => ({ id: x, label: x }))} onChange={v => { setLga(v); setUnitId(""); }} />
      <Select t={t} label="Polling unit" disabled={!lga} value={unitId} options={units.filter(u => u.lga === lga).map(u => ({ id: String(u.id), label: `${u.code} · ${u.name}` }))} onChange={setUnitId} />
      <Select t={t} label="Category" value={category} options={["Violence or intimidation", "Vote buying", "Equipment failure", "Missing or late materials", "Access restriction", "Result-sheet problem", "Other"].map(x => ({ id: x, label: x }))} onChange={setCategory} />
      <Select t={t} label="Severity" value={severity} options={["low", "medium", "high", "critical"].map(x => ({ id: x, label: x }))} onChange={setSeverity} />
      <Input t={t} label="What happened?" multiline value={description} onChangeText={setDescription} style={{ minHeight: 100 }} />
      <Button t={t} title="Submit incident" busy={busy} onPress={() => void send()} />
    </Card>}
    <State t={t} load={load} />
    {load.data?.incidents.map((i: any) => <Card key={i.id} t={t}>
      <T t={t} bold>{i.category}</T><T t={t} size={12} muted>{i.severity} · {words(i.status)} · {when(i.created_at)}</T><T t={t} style={{ marginTop: 6 }}>{i.description}</T>
      {!!i.videos.length && <T t={t} size={12} muted>{i.videos.length} video(s) attached</T>}
      {admin && <Select t={t} label="Status" value={i.status} options={["open", "investigating", "resolved", "closed"].map(x => ({ id: x, label: x }))} onChange={v => void update(i, v)} />}
    </Card>)}
    {load.data && !load.data.incidents.length && <T t={t} muted>No incidents recorded.</T>}
  </Screen>;
}

function Applications({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const [status, setStatus] = useState("pending");
  const load = useLoad<any[]>(ctx, `/api/admin/agent-applications?status=${status}`);
  const [busy, setBusy] = useState(0);
  const review = (item: any, action: "approve" | "reject") => Alert.alert(action === "approve" ? "Approve application?" : "Reject application?", item.full_name, [{ text: "Cancel" }, { text: action === "approve" ? "Approve" : "Reject", onPress: async () => {
    setBusy(item.id);
    try { const result = await call<any>(api, `/api/admin/agent-applications/${item.id}/${action}`, "POST", { notes: null }); Alert.alert("Done", result.temporary_password ? `${result.message}\nTemporary password: ${result.temporary_password}` : result.message); load.reload(); }
    catch (e) { Alert.alert("Not done", ctx.fail(e)); } finally { setBusy(0); }
  } }]);
  return <Screen t={t}>
    <Select t={t} label="Show" value={status} options={["pending", "approved", "rejected"].map(x => ({ id: x, label: x }))} onChange={setStatus} />
    <State t={t} load={load} />
    {load.data?.map(a => <Card key={a.id} t={t}><T t={t} bold>{a.full_name}</T><T t={t} size={12} muted>{a.phone_number} · {a.email}</T><T t={t} size={12} muted>{a.polling_unit ? `${a.polling_unit.code} · ${a.polling_unit.name}, ${a.polling_unit.lga}` : "Unit unavailable"}</T>
      {a.status === "pending" && <><Button t={t} title="Approve" busy={busy === a.id} onPress={() => review(a, "approve")} /><Button t={t} outline title="Reject" disabled={busy === a.id} onPress={() => review(a, "reject")} /></>}</Card>)}
    {load.data && !load.data.length && <T t={t} muted>No {status} applications.</T>}
  </Screen>;
}

function Users({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const load = useLoad<any>(ctx, "/api/admin/users");
  const [search, setSearch] = useState("");
  const toggle = (u: any) => Alert.alert(u.is_active ? "Deactivate agent?" : "Activate agent?", u.full_name, [{ text: "Cancel" }, { text: "Yes", onPress: async () => {
    try { await call(api, `/api/admin/users/${u.id}`, "PATCH", { full_name: u.full_name, email: u.email, phone_number: u.phone_number, role: "agent", is_active: !u.is_active }); load.reload(); }
    catch (e) { Alert.alert("Not done", ctx.fail(e)); }
  } }]);
  const [editing, setEditing] = useState<any>(null);
  const set = (key: string) => (value: string) => setEditing((item: any) => ({ ...item, [key]: value }));
  const save = async () => {
    try { await call(api, `/api/admin/users/${editing.id}`, "PATCH", { full_name: editing.full_name.trim(), email: editing.email.trim(), phone_number: editing.phone_number?.trim() || null, role: "agent", is_active: editing.is_active }); setEditing(null); load.reload(); }
    catch (e) { Alert.alert("Not saved", ctx.fail(e)); }
  };
  const remove = (u: any) => Alert.alert("Delete agent account?", `${u.full_name}\nThis permanently deletes the account and its linked records.`, [{ text: "Cancel" }, { text: "Delete", style: "destructive", onPress: async () => {
    try { await call(api, `/api/admin/users/${u.id}`, "DELETE"); load.reload(); } catch (e) { Alert.alert("Not deleted", ctx.fail(e)); }
  } }]);
  const rows = (load.data?.users ?? []).filter((u: any) => `${u.full_name} ${u.email} ${u.phone_number}`.toLowerCase().includes(search.toLowerCase())).slice(0, 50);
  return <Screen t={t}>
    <Input t={t} value={search} onChangeText={setSearch} placeholder="Search name, email or phone" />
    <State t={t} load={load} />
    {editing && <Card t={t}><T t={t} size={17} bold>Edit agent</T><Input t={t} label="Full name" value={editing.full_name} onChangeText={set("full_name")} /><Input t={t} label="Email" autoCapitalize="none" keyboardType="email-address" value={editing.email} onChangeText={set("email")} /><Input t={t} label="Phone number" keyboardType="phone-pad" value={editing.phone_number ?? ""} onChangeText={set("phone_number")} /><Button t={t} title="Save changes" onPress={() => void save()} /><Button t={t} outline title="Cancel" onPress={() => setEditing(null)} /></Card>}
    {rows.map((u: any) => <Card key={u.id} t={t}><T t={t} bold>{u.full_name}</T><T t={t} size={12} muted>{u.role} · {u.is_active ? "active" : "inactive"}</T><T t={t} size={12} muted>{u.email}{u.phone_number ? ` · ${u.phone_number}` : ""}</T>{u.role === "agent" && <><Button t={t} title="Edit" onPress={() => setEditing(u)} /><Button t={t} title={u.is_active ? "Deactivate" : "Activate"} onPress={() => toggle(u)} /><Button t={t} title="Delete" onPress={() => remove(u)} /></>}</Card>)}
  </Screen>;
}

function Assignments({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const load = useLoad<any>(ctx, "/api/admin/assignments");
  const [search, setSearch] = useState("");
  const remove = (a: any) => Alert.alert("Remove assignment?", `${a.agent.full_name} · ${a.polling_unit.name}`, [{ text: "Cancel" }, { text: "Remove", style: "destructive", onPress: async () => {
    try { await call(api, `/api/admin/assignments/${a.id}`, "DELETE"); load.reload(); } catch (e) { Alert.alert("Not done", ctx.fail(e)); }
  } }]);
  const agents = useLoad<any>(ctx, "/api/admin/agents");
  const units = useLoad<any>(ctx, "/api/admin/polling-units");
  const [agentId, setAgentId] = useState("");
  const [lga, setLga] = useState("");
  const [ward, setWard] = useState("");
  const [unitId, setUnitId] = useState("");
  const all: any[] = units.data?.polling_units ?? [];
  const options = (values: string[]) => [...new Set(values)].sort().map(x => ({ id: x, label: x }));
  const assign = async () => {
    try { await call(api, "/api/agent-assignments", "POST", { agent_id: Number(agentId), polling_unit_id: Number(unitId) }); setAgentId(""); setUnitId(""); Alert.alert("Agent assigned"); load.reload(); }
    catch (e) { Alert.alert("Not assigned", ctx.fail(e)); }
  };
  const rows = (load.data?.assignments ?? []).filter((a: any) => `${a.agent.full_name} ${a.polling_unit.name} ${a.polling_unit.code} ${a.polling_unit.lga}`.toLowerCase().includes(search.toLowerCase())).slice(0, 50);
  return <Screen t={t}>
    <Card t={t}><T t={t} size={17} bold>Assign an agent</T>
      <Select t={t} label="Agent" value={agentId} options={(agents.data?.agents ?? []).map((a: any) => ({ id: String(a.id), label: `${a.full_name} · ${a.email}` }))} onChange={setAgentId} />
      <Select t={t} label="Local government" value={lga} options={options(all.map(u => u.lga))} onChange={v => { setLga(v); setWard(""); setUnitId(""); }} />
      <Select t={t} label="Ward" disabled={!lga} value={ward} options={options(all.filter(u => u.lga === lga).map(u => u.ward))} onChange={v => { setWard(v); setUnitId(""); }} />
      <Select t={t} label="Polling unit" disabled={!ward} value={unitId} options={all.filter(u => u.lga === lga && u.ward === ward).map(u => ({ id: String(u.id), label: `${u.code} · ${u.name}` }))} onChange={setUnitId} />
      <Button t={t} title="Assign agent" disabled={!agentId || !unitId} onPress={() => void assign()} />
    </Card>
    <Input t={t} value={search} onChangeText={setSearch} placeholder="Search agent, unit or LGA" />
    <State t={t} load={load} />
    {rows.map((a: any) => <Card key={a.id} t={t}><T t={t} bold>{a.agent.full_name}</T><T t={t} size={12} muted>{a.polling_unit.code} · {a.polling_unit.name}</T><T t={t} size={12} muted>{a.polling_unit.ward} · {a.polling_unit.lga}</T><Button t={t} outline title="Remove assignment" onPress={() => remove(a)} /></Card>)}
    {load.data && !rows.length && <T t={t} muted>No assignments found.</T>}
  </Screen>;
}

function Elections({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const load = useLoad<any>(ctx, "/api/admin/elections");
  const activate = (e: any) => Alert.alert("Make this the active election?", `${e.name}\nThis changes what everyone sees.`, [{ text: "Cancel" }, { text: "Activate", onPress: async () => {
    try { await call(api, `/api/admin/elections/${e.id}/activate`, "PUT"); load.reload(); } catch (x) { Alert.alert("Not done", ctx.fail(x)); }
  } }]);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const create = async () => {
    const day = new Date(`${date.trim()}T00:00:00Z`);
    if (!name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) || Number.isNaN(day.getTime())) { Alert.alert("Check the details", "Enter a name and a date as YYYY-MM-DD."); return; }
    try { await call(api, "/api/elections", "POST", { name: name.trim(), election_date: day.toISOString() }); setName(""); setDate(""); load.reload(); }
    catch (e) { Alert.alert("Not created", ctx.fail(e)); }
  };
  return <Screen t={t}>
    <Card t={t}><T t={t} size={17} bold>New election</T><Input t={t} label="Election name" value={name} onChangeText={setName} /><Input t={t} label="Election date (YYYY-MM-DD)" value={date} onChangeText={setDate} /><Button t={t} title="Create election" onPress={() => void create()} /></Card>
    <State t={t} load={load} />
    {load.data?.elections.map((e: any) => <Card key={e.id} t={t}><T t={t} bold>{e.name}</T><T t={t} size={12} muted>{new Date(e.election_date).toLocaleDateString("en-NG", { dateStyle: "long" })}</T>{e.is_active ? <T t={t} bold color={t.green}>Active</T> : <Button t={t} outline title="Make active" onPress={() => activate(e)} />}</Card>)}
  </Screen>;
}

function Account({ ctx, onSaved }: { ctx: Ctx; onSaved: () => void }) {
  const { t, api, user } = ctx;
  const [name, setName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone_number ?? "");
  const [password, setPassword] = useState(false);
  const save = async () => {
    try { await call(api, "/api/auth/me", "PATCH", { full_name: name.trim(), phone_number: phone.trim() || null }); Alert.alert("Saved"); onSaved(); } catch (e) { Alert.alert("Not saved", ctx.fail(e)); }
  };
  if (password) return <Password ctx={ctx} onDone={() => setPassword(false)} />;
  return <Screen t={t}><Card t={t}><T t={t} muted>{user.email}</T><Input t={t} label="Full name" value={name} onChangeText={setName} /><Input t={t} label="Phone number" keyboardType="phone-pad" value={phone} onChangeText={setPhone} /><Button t={t} title="Save profile" onPress={() => void save()} /><Button t={t} outline title="Change password" onPress={() => setPassword(true)} /></Card></Screen>;
}

function Password({ ctx, first, onDone }: { ctx: Ctx; first?: boolean; onDone: () => void }) {
  const { t, api, user } = ctx;
  const [email, setEmail] = useState(user.email);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const save = async () => {
    setError("");
    try {
      await call(api, "/api/auth/change-password", "POST", first ? { email: email.trim(), new_password: next, confirm_password: again } : { current_password: current, new_password: next, confirm_password: again });
      Alert.alert("Password changed"); onDone();
    } catch (e) { setError(ctx.fail(e)); }
  };
  return <Screen t={t}><Card t={t}>
    <T t={t} size={20} bold>{first ? "Set your own password" : "Change password"}</T>
    {error ? <Notice t={t} tone="error">{error}</Notice> : null}
    {first ? <Input t={t} label="Email address" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} /> : <Input t={t} label="Current password" secureTextEntry value={current} onChangeText={setCurrent} />}
    <Input t={t} label="New password" secureTextEntry value={next} onChangeText={setNext} />
    <Input t={t} label="Confirm new password" secureTextEntry value={again} onChangeText={setAgain} />
    <Button t={t} title="Save password" onPress={() => void save()} />
    {!first && <Button t={t} outline title="Back" onPress={onDone} />}
  </Card></Screen>;
}

function AreaCard({ t, level, title, units, registered }: { t: Theme; level: string; title: string; units: any[]; registered?: number }) {
  const reported = units.filter(u => u.result_status === "submitted");
  const tally = new Map<string, number>();
  for (const unit of reported) for (const p of unit.party_totals) tally.set(p.party, (tally.get(p.party) ?? 0) + p.votes);
  return <PartyCard t={t} level={level} title={title} registered={registered} parties={[...tally].map(([party, votes]) => ({ party, votes }))} note={reported.length ? `${reported.length} of ${units.length} polling units reported` : "No results submitted yet"} />;
}
function PartyCard({ t, level, title, note, parties, registered }: { t: Theme; level: string; title: string; note: string; parties: { party: string; votes: number }[]; registered?: number }) {
  const total = parties.reduce((sum, p) => sum + p.votes, 0);
  return <Card t={t}>
    <T t={t} size={11} bold muted>{level.toUpperCase()}</T><T t={t} size={17} bold>{title}</T>
    <T t={t} size={12} muted>{note} · Registered voters: {count(registered)}</T>
    {[...parties].sort((a, b) => b.votes - a.votes).filter(p => p.votes > 0).slice(0, 6).map(p => <Bar key={p.party} t={t} label={p.party} value={`${num(p.votes)} · ${(p.votes / total * 100).toFixed(1)}%`} percent={p.votes / total * 100} color={partyColor(p.party)} />)}
  </Card>;
}

// An agent sees the state total, then only their own LGA, ward and polling unit.
function MyArea({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      const overview = await call<any>(api, "/api/public/election-overview");
      if (!overview.election?.id) throw new Error("There is no active election yet.");
      const assigned = (await call<any>(api, "/api/agent/assignments")).assignments?.[0]?.polling_unit;
      const wards = assigned ? (await call<any>(api, `/api/public/lga-geography?lga=${encodeURIComponent(assigned.lga)}&election_id=${overview.election.id}`)).wards : [];
      if (active) setData({ overview, assigned, wards });
    })().catch(e => { if (active) setError(ctx.fail(e)); });
    return () => { active = false; };
  }, []);
  if (error) return <Notice t={t} tone="error">{error}</Notice>;
  if (!data) return <ActivityIndicator color={t.green} />;
  const { overview, assigned, wards } = data;
  const ward = wards.find((w: any) => w.units.some((u: any) => u.id === assigned?.id));
  return <>
    <PartyCard t={t} level="Statewide" title="Rivers State" parties={overview.party_totals} registered={statewideVoters()} note={`${overview.submitted_polling_units} of ${num(overview.total_polling_units)} polling units reported`} />
    {assigned ? <>
      <AreaCard t={t} level="My LGA" title={assigned.lga} units={wards.flatMap((w: any) => w.units)} registered={lgaVoters(assigned.lga)} />
      <AreaCard t={t} level="My ward" title={ward?.name ?? assigned.ward} units={ward?.units ?? []} registered={wardVoters(assigned.lga, assigned.ward)} />
      <AreaCard t={t} level="My polling unit" title={assigned.name} units={(ward?.units ?? []).filter((u: any) => u.id === assigned.id)} registered={unitVoters(assigned.lga, assigned.ward, assigned.code)} />
    </> : <Notice t={t} tone="warn">No polling unit is assigned to your account yet.</Notice>}
  </>;
}

function Flags({ ctx }: { ctx: Ctx }) {
  const { t, api } = ctx;
  const [flags, setFlags] = useState<Anomaly[] | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState(20);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    setFlags(null); setError("");
    (async () => {
      const overview = await call<any>(api, "/api/public/election-overview");
      if (!overview.election?.id) throw new Error("There is no active election to check.");
      const geos = await Promise.all(overview.lga_results.map((row: any) => call<AnomalyGeo>(api, `/api/public/lga-geography?lga=${encodeURIComponent(row.lga)}&election_id=${overview.election.id}`)));
      if (active) setFlags(findAnomalies(geos));
    })().catch(e => { if (active) setError(ctx.fail(e)); });
    return () => { active = false; };
  }, [round]);
  return <Screen t={t}>
    <Notice t={t} tone="warn">A flag asks for a closer look. It proves nothing by itself.</Notice>
    {error ? <Notice t={t} tone="error">{error}</Notice> : !flags && <ActivityIndicator color={t.green} />}
    <Button t={t} title="Check again" onPress={() => setRound(n => n + 1)} />
    {flags && <T t={t} muted>{flags.length} flag{flags.length === 1 ? "" : "s"} in the submitted results</T>}
    {flags?.slice(0, shown).map((f, i) => <Pressable key={f.type + f.unit.id} onPress={() => setOpen(open === i ? null : i)}><Card t={t}><T t={t} size={11} bold color={f.severity === "critical" ? t.redText : t.amberText}>{f.severity === "critical" ? "CRITICAL" : "REVIEW"} · {f.type}</T><T t={t} bold>{f.detail}</T><T t={t} size={12} muted>{f.lga} · {f.ward} · {f.unit.code} · {f.unit.name}</T>
      {open === i && f.unit.party_totals.filter(p => p.votes > 0).map(p => <T key={p.party} t={t} size={12}>{p.party}: {num(p.votes)}</T>)}</Card></Pressable>)}
    {!!flags && flags.length > shown && <Button t={t} title="Show more" onPress={() => setShown(shown + 20)} />}
  </Screen>;
}
