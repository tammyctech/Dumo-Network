import { C } from "./brand";
import { pretty } from "./names";
import React, { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, BackHandler, Image, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { currentPosition, locationAvailable } from "./location";
import { enqueue, flush, OutboxNotice, signedInUser } from "./outbox";
import { showDialog } from "./dialog";
import { Button, Card, Input, Notice, PartyLogo, Screen, Select, T, num, theme, type Theme } from "./ui";

type Unit = { id: number; code: string; name: string; lga: string; ward: string };
type Nearby = Unit & { distance_m: number };
type Party = { acronym: string; name: string };
type Election = { id: number; name: string };
type Done = { reference: number | null; unit: Unit; accredited: string; valid: string; rejected: string; votes: Record<string, number>; photo: string; queued?: boolean };

async function problem(response: Response) {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join("; ");
  } catch { /* A proxy may return HTML. */ }
  return response.status === 413 ? "The photo is too large for the upload service." : `The request could not be completed (HTTP ${response.status}). Please retry.`;
}
const unitLine = (u: Unit) => `${u.code} · ${pretty(u.ward)} · ${u.lga}`;

// With an adminToken, the same steps file a result for any polling unit under the administrator's account.
export default function SubmitResult({ api, dark, onLocate, adminToken, agentToken }: { api: string; dark: boolean; onLocate?: () => void; adminToken?: string | null; agentToken?: string | null }) {
  const t = theme(dark);
  const isAdmin = !!adminToken;
  const key = useRef(adminToken);
  key.current = adminToken || agentToken;
  // The figures are saved first; if only the photo fails, a retry must not file them twice.
  const [pending, setPending] = useState<number | null>(null);
  const [elections, setElections] = useState<Election[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [electionId, setElectionId] = useState("");
  const [unit, setUnit] = useState<Unit | null>(null);
  const [unitSaved, setUnitSaved] = useState(false);
  const [savingUnit, setSavingUnit] = useState(false);
  const [manual, setManual] = useState(false);
  const [query, setQuery] = useState("");
  const [nearby, setNearby] = useState<Nearby[] | null>(null);
  const [lga, setLga] = useState("");
  const [ward, setWard] = useState("");
  const [step, setStep] = useState(0);
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [accredited, setAccredited] = useState("");
  const [valid, setValid] = useState("");
  const [rejected, setRejected] = useState("");
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState<Done | null>(null);
  const [viewing, setViewing] = useState(false);
  const [taken, setTaken] = useState<Set<number>>(new Set());
  const [saved, setSaved] = useState<Unit | null>(null);
  const [picking, setPicking] = useState(false);
  const [find, setFind] = useState("");

  useEffect(() => {
    if (!electionId) return;
    let active = true;
    fetch(api + "/api/public-result-reports/submitted-units?election_id=" + electionId)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (active && d) setTaken(new Set<number>(d.polling_unit_ids)); })
      .catch(() => {});
    return () => { active = false; };
  }, [api, electionId, attempt]);

  // The app passes a new onLocate on every redraw. Holding it in a ref stops the saved unit being
  // loaded again, which undid the unit chosen here (returning from the camera redraws the app).
  const locateUnit = useRef(onLocate);
  locateUnit.current = onLocate;
  useEffect(() => {
    if (isAdmin) return;
    let active = true;
    AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw => {
      if (!active) return;
      if (!raw) { locateUnit.current?.(); return; }
      try {
        const stored = JSON.parse(raw) as Unit;
        if (stored && Number.isFinite(Number(stored.id)) && stored.code && stored.name && stored.lga && stored.ward) {
          setUnit(stored); setSaved(stored); setUnitSaved(true);
        } else { locateUnit.current?.(); }
      } catch { locateUnit.current?.(); }
    }).catch(() => locateUnit.current?.());
    return () => { active = false; };
  }, [isAdmin]);
  // An administrator starts on the unit shown on the home screen, and can still change it.
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw => {
      const stored = raw ? JSON.parse(raw) as Unit : null;
      if (active && stored && Number.isFinite(Number(stored.id)) && stored.code && stored.name && stored.lga && stored.ward) {
        setUnit(stored); setSaved(stored); setUnitSaved(true); setLga(stored.lga); setWard(stored.ward); setStep(1);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    fetch(api + "/api/public-result-reports/options")
      .then(async r => { if (!r.ok) throw new Error(await problem(r)); return r.json(); })
      .then(d => { void AsyncStorage.setItem("polleye.submit.options.v1", JSON.stringify(d)); return d; })
      .catch(async caught => { const saved = await AsyncStorage.getItem("polleye.submit.options.v1"); if (!saved) throw caught; return JSON.parse(saved); })
      .then(d => { if (!active) return; setElections(d.elections || []); if (d.elections?.length === 1) setElectionId(String(d.elections[0].id)); setUnits(d.polling_units || []); setParties(d.parties || []); })
      .catch(() => { if (active) setError("Result submission is temporarily unavailable. Check your internet connection."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, attempt]);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (done || step === 0 || (step === 1 && !isAdmin)) return false;
      setError(""); setStep(step - 1); return true;
    });
    return () => back.remove();
  }, [step, done]);

  const go = (next: number) => { setError(""); setStep(next); };
  const savePollingUnit = async () => {
    if (!unit || savingUnit) return;
    setSavingUnit(true); setError("");
    try {
      await AsyncStorage.setItem("polleye.community.polling-unit.v1", JSON.stringify(unit));
      setUnitSaved(true);
    } catch {
      setError("Could not save your polling unit on this device. Please try again.");
    } finally { setSavingUnit(false); }
  };
  const reset = () => { setUnit(saved); setPicking(false); setAttempt(value => value + 1); setManual(false); setQuery(""); setNearby(null); setLga(""); setWard(""); setPhoto(null); setAccredited(""); setValid(""); setRejected(""); setVotes({}); setIndex(0); setDone(null); setViewing(false); setPending(null); if (isAdmin) { setUnit(null); setLga(""); setWard(""); } go(0); };

  const locate = async () => {
    setBusy(true); setError(""); setNearby(null);
    try {
      const position = await currentPosition();
      const response = await fetch(api + "/api/nearby-polling-units/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...position, radius_km: 0.5 }) });
      if (!response.ok) throw new Error(response.status === 422 ? "Your location is outside the supported area or not accurate enough. Try again in Rivers State." : "Nearby polling units are temporarily unavailable. You can still search manually.");
      setNearby((await response.json()).units);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not get your location."); }
    finally { setBusy(false); }
  };

  const choose = (next: Unit) => { setUnit(next); setPicking(false); setNearby(null); setFind(""); go(0); };

  const choosePhoto = async (camera: boolean) => {
    setError("");
    const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow PollEye to use your camera or photos."); return; }
    // Signed-in uploads are limited to 5 MB.
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: isAdmin ? 0.5 : 0.7 };
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled) setPhoto(result.assets[0]);
  };

  const figureError = () => {
    const boxes: [string, string][] = [["Accredited Voters", accredited], ["Valid Votes", valid], ["Rejected Votes", rejected]];
    const empty = boxes.filter(([, value]) => !value.trim()).map(([label]) => label);
    if (empty.length) return `Enter a value for ${empty.join(" and ")}.`;
    const wrong = boxes.find(([, value]) => !/^\d+$/.test(value));
    if (wrong) return `${wrong[0]} must be a whole number, 0 or more.`;
    return Number(valid) + Number(rejected) > Number(accredited) ? "Valid and rejected votes cannot exceed accredited voters." : "";
  };
  const sum = parties.reduce((total, p) => total + (Number(votes[p.acronym]) || 0), 0);

  const signed = async (path: string, init: RequestInit) => {
    const response = await fetch(api + path, { ...init, headers: { Authorization: "Bearer " + key.current, Accept: "application/json", ...(init.headers || {}) } });
    if (!response.ok) throw new Error(await problem(response));
    return response.json();
  };
  const submitAsAdmin = async (counts: Record<string, number>, body: FormData) => {
    let id = pending;
    if (id === null) {
      // A repeated sheet is refused here, before any figures are saved.
      const check = await fetch(api + "/api/results/check-photo", { method: "POST", headers: { Authorization: "Bearer " + key.current }, body });
      if (check.status === 409) throw new Error(await problem(check));
      const saved = await signed("/api/results/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ election_id: Number(electionId), polling_unit_id: unit!.id, accredited_voters: Number(accredited), valid_votes: Number(valid), rejected_votes: Number(rejected), party_results: Object.entries(counts).map(([party, votes]) => ({ party, votes })) }) });
      id = saved.submission_id as number;
      setPending(id);
    }
    try { await signed("/api/results/" + id + "/upload", { method: "POST", body }); }
    catch (caught) { throw new Error("The figures were saved, but the photo was not uploaded. Tap Submit again to retry the photo. " + (caught instanceof Error && !(caught instanceof TypeError) ? caught.message : "")); }
    return id;
  };

  const submit = async () => {
    if (!unit || !electionId || !photo) { setError("Choose an election, polling unit and result-sheet photo."); return; }
    const invalid = figureError() || (parties.some(p => votes[p.acronym] && !/^\d+$/.test(votes[p.acronym])) ? "Enter whole numbers for party votes." : sum !== Number(valid) ? "Party vote totals must add up to valid votes." : "");
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError("");
    // Set when this is an agent's sheet for their own unit, even if the app opened without network.
    let owner: string | undefined;
    const keep = async () => {
      const counts = Object.fromEntries(parties.map(p => [p.acronym, Number(votes[p.acronym] || 0)]));
      const kept = await enqueue({
        label: `${pretty(unit.name)} (${unit.code})`, photo: photo.uri, type: photo.mimeType === "image/png" ? "image/png" : "image/jpeg", owner,
        fields: { election_id: electionId, polling_unit_id: String(unit.id), accredited_voters: accredited, valid_votes: valid, rejected_votes: rejected, party_results: JSON.stringify(counts) },
      });
      setDone({ reference: null, unit, accredited, valid, rejected, votes: counts, photo: kept, queued: true });
      void flush(api);
    };
    try {
      const counts = Object.fromEntries(parties.map(p => [p.acronym, Number(votes[p.acronym] || 0)]));
      const body = new FormData();
      const type = photo.mimeType === "image/png" ? "image/png" : "image/jpeg";
      const file = { uri: photo.uri, name: type === "image/png" ? "result-sheet.png" : "result-sheet.jpg", type } as unknown as Blob;
      // An agent's sheet for their assigned unit goes straight into the result record.
      if (!isAdmin) {
        try {
          if ((JSON.parse(await AsyncStorage.getItem("polleye.agent.assigned-units.v1") || "[]") as { id: number }[]).some(item => Number(item.id) === unit.id)) owner = await signedInUser();
        } catch {}
      }
      // No access key yet (opened offline): the queue gets one and sends it.
      if (owner && !agentToken) { await keep(); return; }
      if (isAdmin || owner) {
        body.append("file", file);
        body.append("election_id", electionId); body.append("polling_unit_id", String(unit.id));
        const id = await submitAsAdmin(counts, body);
        setPending(null);
        setDone({ reference: id, unit, accredited, valid, rejected, votes: counts, photo: photo.uri });
        return;
      }
      body.append("election_id", electionId); body.append("polling_unit_id", String(unit.id));
      body.append("accredited_voters", accredited); body.append("valid_votes", valid); body.append("rejected_votes", rejected);
      body.append("party_results", JSON.stringify(counts));
      body.append("file", file);
      let response = await fetch(api + "/api/public-result-reports", { method: "POST", body });
      if (response.status === 428) {
        const warning = await problem(response);
        const send = await new Promise<boolean>(resolve => showDialog("Check Your Photo", warning, [{ text: "Retake", style: "cancel", onPress: () => resolve(false) }, { text: "Send Anyway", onPress: () => resolve(true) }]));
        if (!send) { setError(warning); return; }
        body.append("confirm_suspect", "true");
        response = await fetch(api + "/api/public-result-reports", { method: "POST", body });
      }
      if (!response.ok) throw new Error(await problem(response));
      const result = await response.json();
      if (result.verification_status === "held") showDialog("Held for Checking", result.message, [{ text: "OK" }]);
      setDone({ reference: result.id ?? null, unit, accredited, valid, rejected, votes: counts, photo: photo.uri });
    } catch (caught) {
      if (caught instanceof TypeError && !isAdmin) {
        try {
          await keep();
          return;
        } catch { /* Saving failed too, so show the network error. */ }
      }
      setError(caught instanceof TypeError ? "Could not reach the server. Check your internet connection and try again." : caught instanceof Error ? caught.message : "Could not submit this sheet.");
    } finally { setBusy(false); }
  };

  const alert = <><OutboxNotice t={t} />{error ? <Notice t={t} tone="error">{error}</Notice> : null}</>;

  if (done) return <Screen t={t}>
    <Card t={t}><T t={t} size={48} color={t.green} style={{ textAlign: "center" }}>✓</T><T t={t} size={22} bold style={{ textAlign: "center" }}>{done.queued ? "Saved on this phone" : "Result submitted successfully"}</T><T t={t} muted style={{ textAlign: "center" }}>{done.reference ? `Submission #${done.reference}. ` : ""}{done.queued ? "It has not been sent yet. It will send when there is network." : "It is unofficial until verified."}</T></Card>
    <OutboxNotice t={t} />
    <Card t={t}>
      <T t={t} size={17} bold>{pretty(done.unit.name)}</T><T t={t} muted>{unitLine(done.unit)}</T>
      <Button t={t} title={viewing ? "Hide Uploaded Result" : "View Uploaded Result"} onPress={() => setViewing(v => !v)} />
      {viewing && <View style={{ marginTop: 12, gap: 6 }}>
        <T t={t}>Accredited: {num(Number(done.accredited))} · Valid: {num(Number(done.valid))} · Rejected: {num(Number(done.rejected))}</T>
        {Object.entries(done.votes).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([party, v]) => <View key={party} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><PartyLogo party={party} size={32} /><View style={{ flex: 1 }}><T t={t} bold>{party}</T></View><T t={t}>{num(v)}</T></View>)}
        <Image source={{ uri: done.photo }} resizeMode="contain" style={{ height: 420, marginTop: 8 }} />
      </View>}
    </Card>
    <Button t={t} title="Submit Another Result" onPress={reset} />
  </Screen>;

  if (loading) return <Screen t={t}><ActivityIndicator color={t.green} /></Screen>;

  // An administrator may replace a result already on file; the public may not.
  const already = !isAdmin && !!unit && taken.has(unit.id);
  if (unit && (already || picking)) {
    const close = (nearby ?? []).filter(item => !taken.has(item.id));
    const sameWard = units.filter(item => item.lga === unit.lga && item.ward === unit.ward && item.id !== unit.id && !taken.has(item.id) && !close.some(near => near.id === item.id));
    const term = find.trim().toLowerCase();
    const shown = term ? sameWard.filter(item => (item.name + " " + pretty(item.name) + " " + item.code).toLowerCase().includes(term)) : sameWard;
    return <Screen t={t}>
      <Steps t={t} current={1} />
      <View style={{ gap: 4 }}>
        <T t={t} size={20} bold>{already ? "Result Already Submitted" : "Choose a Polling Unit"}</T>
        <T t={t} size={13} muted>Only units with no result yet are listed.</T>
      </View>
      {already && <Notice t={t} tone="warn">A result for {pretty(unit.name)} ({unit.code}) has already been submitted. Choose a polling unit near you that has no result yet.</Notice>}
      {alert}
      {locationAvailable() && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void locate()} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 18, backgroundColor: C.header }, pressed && { opacity: 0.85 }]}>
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" }}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Feather name="navigation" size={19} color="#FFFFFF" />}
        </View>
        <View style={{ flex: 1 }}>
          <T t={t} size={15} bold color="#FFFFFF">Find Units Near Me</T>
          <T t={t} size={12} color="#A9B8D0">Uses your location, within 500 metres</T>
        </View>
        <Feather name="chevron-right" size={20} color="#A9B8D0" />
      </Pressable>}
      {nearby && (close.length ? <UnitList t={t} title="Near You" count={Math.min(close.length, 10)}>{close.slice(0, 10).map((item, position) => <UnitRow key={item.id} t={t} unit={item} first={!position} distance={item.distance_m} onPress={() => choose(item)} />)}</UnitList>
        : <T t={t} size={13} muted>No unit without a result was found within 500 metres.</T>)}
      {sameWard.length > 0 ? <>
        <Input t={t} value={find} onChangeText={setFind} placeholder="Search by name or PU code" />
        {shown.length ? <UnitList t={t} title={pretty(unit.ward) + " Ward"} count={shown.length}>{shown.map((item, position) => <UnitRow key={item.id} t={t} unit={item} first={!position} onPress={() => choose(item)} />)}</UnitList>
          : <T t={t} size={13} muted>No unit matches your search.</T>}
      </> : !close.length && <T t={t} muted>Every unit listed for {pretty(unit.ward)} already has a result.</T>}
      {saved && unit.id !== saved.id && <Button t={t} title="Back to My Polling Unit" onPress={() => choose(saved)} />}
    </Screen>;
  }

  if (step === 0 && isAdmin) {
    const names = (values: string[]) => [...new Set(values)].sort().map(value => ({ id: value, label: pretty(value) }));
    return <Screen t={t}>
      <T t={t} size={20} bold>Choose a Polling Unit</T>
      <T t={t} muted>Choose any polling unit, then follow the same steps agents and the public use.</T>
      {alert}
      {locationAvailable() && <Card t={t}>
        <T t={t} size={11} bold color={t.green}>UNITS NEAR ME</T>
        <Button t={t} title="Find Units Near Me" busy={busy} onPress={() => void locate()} />
        {nearby && (nearby.length ? nearby.slice(0, 10).map((item, position) => <UnitRow key={item.id} t={t} unit={item} first={!position} distance={item.distance_m} onPress={() => { setLga(item.lga); setWard(item.ward); choose(units.find(known => known.id === item.id) ?? item); }} />)
          : <T t={t} muted>No mapped unit was found within 500 metres. Choose it below.</T>)}
      </Card>}
      <Card t={t}>
        <T t={t} size={11} bold color={t.green}>CHOOSE POLLING UNIT</T>
        <Select t={t} label="LGA" value={lga} options={names(units.map(item => item.lga))} onChange={value => { setLga(value); setWard(""); setUnit(null); }} />
        <Select t={t} label="Ward" value={ward} disabled={!lga} options={names(units.filter(item => item.lga === lga).map(item => item.ward))} onChange={value => { setWard(value); setUnit(null); }} />
        <Select t={t} label="Polling Unit" value={unit ? String(unit.id) : ""} disabled={!ward} options={units.filter(item => item.lga === lga && item.ward === ward).map(item => ({ id: String(item.id), label: item.code + " · " + pretty(item.name) }))} onChange={value => setUnit(units.find(item => String(item.id) === value) ?? null)} />
      </Card>
      {unit && <Card t={t}>
        <T t={t} size={11} bold color={t.green}>SELECTED POLLING UNIT</T>
        <T t={t} size={19} bold>{pretty(unit.name)}</T>
        <View style={{ gap: 10, marginTop: 12 }}>
          <View><T t={t} size={11} muted>PU CODE</T><T t={t} bold>{unit.code}</T></View>
          <View><T t={t} size={11} muted>WARD</T><T t={t} bold>{pretty(unit.ward)}</T></View>
          <View><T t={t} size={11} muted>LOCAL GOVERNMENT AREA</T><T t={t} bold>{unit.lga}</T></View>
        </View>
        {taken.has(unit.id) && <View style={{ marginTop: 12 }}><Notice t={t} tone="warn">The public has already sent a sheet for this unit.</Notice></View>}
        <Button t={t} title="Continue" onPress={() => go(1)} />
      </Card>}
    </Screen>;
  }

  if (step === 0 || step === 1) {
    if (!unit) return <Screen t={t}><ActivityIndicator color={t.green} /></Screen>;
    const election = elections.find(item => String(item.id) === electionId);
    const detail = (label: string, value: string) => <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 11, borderTopWidth: 1, borderTopColor: t.border }}>
      <T t={t} size={13} muted>{label}</T>
      <T t={t} size={13} bold style={{ flex: 1, textAlign: "right" }}>{value}</T>
    </View>;
    return <Screen t={t}>
      <Steps t={t} current={1} />
      <View>
        <T t={t} size={20} bold>{isAdmin || unit.id !== saved?.id ? "Confirm Polling Unit" : "Confirm Your Polling Unit"}</T>
        <T t={t} size={13} muted style={{ marginTop: 4 }}>Check that the result sheet is from this unit.</T>
      </View>
      {alert}
      <Card t={t}>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", marginBottom: 14 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.greenSoft, alignItems: "center", justifyContent: "center" }}><Feather name="map-pin" size={19} color={t.green} /></View>
          <View style={{ flex: 1 }}>
            <T t={t} size={11} bold color={t.green}>{unit.id === saved?.id ? "SAVED POLLING UNIT" : "SELECTED POLLING UNIT"}</T>
            <T t={t} size={16} bold style={{ marginTop: 2 }}>{pretty(unit.name)}</T>
          </View>
        </View>
        {detail("PU Code", unit.code)}
        {detail("Ward", pretty(unit.ward))}
        {detail("Local Government", unit.lga)}
        {elections.length === 1 && election ? detail("Election", election.name) : null}
        <Pressable accessibilityRole="button" disabled={busy || pending !== null} onPress={() => { setError(""); if (isAdmin) go(0); else setPicking(true); }} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderTopWidth: 1, borderTopColor: t.border, marginBottom: -8, opacity: pending !== null ? 0.4 : 1 }}>
          <Feather name="repeat" size={15} color={t.green} /><T t={t} size={13} bold color={t.green}>Change Polling Unit</T>
        </Pressable>
      </Card>
      {elections.length > 1 ? <Select t={t} label="Election" value={electionId} options={elections.map(e => ({ id: String(e.id), label: e.name }))} onChange={setElectionId} /> : null}
      {!elections.length ? <Notice t={t} tone="warn">There is no active election open for public result submissions.</Notice> : null}
      <View>
        <Button t={t} title="Continue" disabled={!electionId} onPress={() => go(2)} />
        <T t={t} size={12} muted style={{ textAlign: "center", marginTop: 10 }}>Next, take a photo of the result sheet. Reports stay unofficial until verified.</T>
      </View>
    </Screen>;
  }



  const titles = ["", "", "Upload Result Sheet", "Voter Figures", "Party Results"];
  const party = parties[index];
  const nextParty = () => { if (party && !votes[party.acronym]) setVotes(v => ({ ...v, [party.acronym]: "0" })); setIndex(i => Math.min(parties.length - 1, i + 1)); };
  return <Screen t={t}>
    <Steps t={t} current={step} />
    {alert}
    <Card t={t}>
      <T t={t} size={18} bold>{titles[step]}</T>
      <T t={t} size={12} muted style={{ marginTop: 2 }}>{pretty(unit?.name)} · {unit?.code}</T>
      {step > 2 ? <T t={t} size={12} muted>Enter the figures exactly as shown on the result sheet.</T> : null}
      {step === 2 && <>
        <T t={t} muted>Fit the whole sheet in the photo. Hold steady, in good light. Only take a photo when it is safe.</T>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => void choosePhoto(true)} style={{ flex: 1, minHeight: 54, borderWidth: 1, borderColor: t.green, borderRadius: 12, backgroundColor: t.green, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, paddingHorizontal: 8 }}>
            <Feather name="camera" size={19} color="#FFFFFF" />
            <T t={t} bold color="#FFFFFF">{photo ? "Take It Again" : "Take a Photo"}</T>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => void choosePhoto(false)} style={{ flex: 1, minHeight: 54, borderWidth: 1, borderColor: t.border, borderRadius: 12, backgroundColor: "transparent", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, paddingHorizontal: 8 }}>
            <Feather name="image" size={19} color={t.green} />
            <T t={t} bold color={t.text}>{photo ? "Choose Another" : "Choose Gallery"}</T>
          </Pressable>
        </View>
        {photo && <Image source={{ uri: photo.uri }} resizeMode="contain" style={{ height: 360, marginTop: 12, borderRadius: 12, backgroundColor: "#06101f" }} />}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18 }}>
          <Pressable accessibilityRole="button" onPress={() => go(1)} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 6 }}>
            <Feather name="arrow-left" size={18} color={t.green} />
            <T t={t} bold color={t.green}>Back</T>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!photo} onPress={() => go(3)} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, opacity: photo ? 1 : 0.4 }}>
            <T t={t} bold color={t.green}>Next</T>
            <Feather name="arrow-right" size={18} color={t.green} />
          </Pressable>
        </View>
      </>}

      {step === 3 && <>
        <Input t={t} label="Accredited Voters" keyboardType="number-pad" value={accredited} onChangeText={setAccredited} />
        <Input t={t} label="Valid Votes" keyboardType="number-pad" value={valid} onChangeText={setValid} />
        <Input t={t} label="Rejected Votes" keyboardType="number-pad" value={rejected} onChangeText={setRejected} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18 }}>
          <Pressable accessibilityRole="button" onPress={() => go(2)} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 6 }}>
            <Feather name="arrow-left" size={18} color={t.green} />
            <T t={t} bold color={t.green}>Back</T>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { const invalid = figureError(); if (invalid) setError(invalid); else go(4); }} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
            <T t={t} bold color={t.green}>Next</T>
            <Feather name="arrow-right" size={18} color={t.green} />
          </Pressable>
        </View>
      </>}

      {step === 4 && <>
        {party ? <View style={{ marginTop: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <PartyLogo party={party.acronym} size={64} />
            <View style={{ flex: 1 }}><T t={t} size={11} bold muted>PARTY {index + 1} OF {parties.length}</T><T t={t} size={28} bold>{party.acronym}</T><T t={t} size={12}>{party.name}</T></View>
          </View>
          <Input t={t} label="Number of votes" keyboardType="number-pad" placeholder="Leave empty to record 0" value={votes[party.acronym] ?? ""} onChangeText={value => setVotes(v => ({ ...v, [party.acronym]: value }))} onSubmitEditing={nextParty} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18 }}>
            <Pressable accessibilityRole="button" disabled={index === 0} onPress={() => setIndex(i => i - 1)} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 6, opacity: index === 0 ? 0.4 : 1 }}>
              <Feather name="arrow-left" size={18} color={t.green} />
              <T t={t} bold color={t.green}>Back</T>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={nextParty} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
              <T t={t} bold color={t.green}>{index === parties.length - 1 ? "Finish" : "Next"}</T>
              <Feather name="arrow-right" size={18} color={t.green} />
            </Pressable>
          </View>
        </View> : <Notice t={t} tone="warn">The party list is not available.</Notice>}
        <Notice t={t} tone={sum === Number(valid) ? "ok" : "warn"}>Total party votes {num(sum)} · Valid votes {num(Number(valid || 0))}. Party votes {sum === Number(valid) ? "match" : "do not match"} valid votes.</Notice>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 }}>
          <View style={{ flex: 1 }}><Button t={t} title="Back to Voter Figures" onPress={() => go(3)} /></View>
          <View style={{ flex: 1 }}><Button t={t} title="Submit Result" busy={busy} disabled={sum !== Number(valid) || !elections.length} onPress={() => void submit()} /></View>
        </View>
      </>}
    </Card>
  </Screen>;
}

// Where the sender is: Unit, Photo, Figures, Votes. "current" runs from 1 to 4.
function Steps({ t, current }: { t: Theme; current: number }) {
  return <View accessibilityLabel={"Step " + current + " of 4"} style={{ flexDirection: "row", gap: 8 }}>
    {["Unit", "Photo", "Figures", "Votes"].map((label, position) => <View key={label} style={{ flex: 1, gap: 6 }}>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: position < current ? t.green : t.border }} />
      <T t={t} size={11} bold={position === current - 1} muted={position !== current - 1} style={{ textAlign: "center" }}>{label}</T>
    </View>)}
  </View>;
}

// One card holding a titled list of units, so the ward is not repeated on every row.
function UnitList({ t, title, count, children }: { t: Theme; title: string; count: number; children: React.ReactNode }) {
  return <View style={{ borderRadius: 18, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, paddingHorizontal: 14 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: t.border }}>
      <T t={t} size={14} bold style={{ flex: 1 }}>{title}</T>
      <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20, backgroundColor: t.greenSoft }}><T t={t} size={12} bold color={t.green}>{count + (count === 1 ? " unit" : " units")}</T></View>
    </View>
    {children}
  </View>;
}

function UnitRow({ t, unit, first, distance, onPress }: { t: Theme; unit: Unit; first?: boolean; distance?: number; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderTopWidth: first ? 0 : 1, borderTopColor: t.border }, pressed && { opacity: 0.6 }]}>
    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.greenSoft, alignItems: "center", justifyContent: "center" }}><T t={t} size={12} bold color={t.green}>{unit.code.split("/").pop() ?? ""}</T></View>
    <View style={{ flex: 1, gap: 2 }}>
      <T t={t} bold>{pretty(unit.name)}</T>
      <T t={t} size={12} muted>{distance === undefined ? unit.code : unit.code + " · " + (distance < 1000 ? `${distance} m away` : `${(distance / 1000).toFixed(1)} km away`)}</T>
    </View>
    <Feather name="chevron-right" size={18} color={t.muted} />
  </Pressable>;
}
