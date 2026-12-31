import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, BackHandler, Image, Pressable, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { currentPosition, locationAvailable } from "./location";
import { Button, Card, Input, Notice, PartyLogo, Screen, Select, T, num, theme, type Theme } from "./ui";

type Unit = { id: number; code: string; name: string; lga: string; ward: string };
type Nearby = Unit & { distance_m: number };
type Party = { acronym: string; name: string };
type Election = { id: number; name: string };
type Done = { reference: number | null; unit: Unit; accredited: string; valid: string; rejected: string; votes: Record<string, number>; photo: string };

async function problem(response: Response) {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join("; ");
  } catch { /* A proxy may return HTML. */ }
  return response.status === 413 ? "The photo is too large for the upload service." : `The request could not be completed (HTTP ${response.status}). Please retry.`;
}
const unitLine = (u: Unit) => `${u.code} · ${u.ward} · ${u.lga}`;

export default function SubmitResult({ api, dark }: { api: string; dark: boolean }) {
  const t = theme(dark);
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

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    fetch(api + "/api/public-result-reports/options")
      .then(async r => { if (!r.ok) throw new Error(await problem(r)); return r.json(); })
      .then(d => { if (!active) return; setElections(d.elections || []); if (d.elections?.length === 1) setElectionId(String(d.elections[0].id)); setUnits(d.polling_units || []); setParties(d.parties || []); })
      .catch(() => { if (active) setError("Result submission is temporarily unavailable. Check your internet connection."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, attempt]);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (done || step === 0) return false;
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
  const reset = () => { setUnit(null); setManual(false); setQuery(""); setNearby(null); setLga(""); setWard(""); setPhoto(null); setAccredited(""); setValid(""); setRejected(""); setVotes({}); setIndex(0); setDone(null); setViewing(false); go(0); };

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

  const choosePhoto = async (camera: boolean) => {
    setError("");
    const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow PollEye to use your camera or photos."); return; }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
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

  const submit = async () => {
    if (!unit || !electionId || !photo) { setError("Choose an election, polling unit and result-sheet photo."); return; }
    const invalid = figureError() || (parties.some(p => votes[p.acronym] && !/^\d+$/.test(votes[p.acronym])) ? "Enter whole numbers for party votes." : sum !== Number(valid) ? "Party vote totals must add up to valid votes." : "");
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError("");
    try {
      const counts = Object.fromEntries(parties.map(p => [p.acronym, Number(votes[p.acronym] || 0)]));
      const body = new FormData();
      body.append("election_id", electionId); body.append("polling_unit_id", String(unit.id));
      body.append("accredited_voters", accredited); body.append("valid_votes", valid); body.append("rejected_votes", rejected);
      body.append("party_results", JSON.stringify(counts));
      const type = photo.mimeType === "image/png" ? "image/png" : "image/jpeg";
      body.append("file", { uri: photo.uri, name: type === "image/png" ? "result-sheet.png" : "result-sheet.jpg", type } as unknown as Blob);
      const response = await fetch(api + "/api/public-result-reports", { method: "POST", body });
      if (!response.ok) throw new Error(await problem(response));
      const result = await response.json();
      setDone({ reference: result.id ?? null, unit, accredited, valid, rejected, votes: counts, photo: photo.uri });
    } catch (caught) {
      setError(caught instanceof TypeError ? "Could not reach the server. Check your internet connection and try again." : caught instanceof Error ? caught.message : "Could not submit this sheet.");
    } finally { setBusy(false); }
  };

  const alert = error ? <Notice t={t} tone="error">{error}</Notice> : null;

  if (done) return <Screen t={t}>
    <Card t={t}><T t={t} size={48} color={t.green} style={{ textAlign: "center" }}>✓</T><T t={t} size={22} bold style={{ textAlign: "center" }}>Result submitted successfully</T><T t={t} muted style={{ textAlign: "center" }}>{done.reference ? `Submission #${done.reference}. ` : ""}It is unofficial until verified.</T></Card>
    <Card t={t}>
      <T t={t} size={17} bold>{done.unit.name}</T><T t={t} muted>{unitLine(done.unit)}</T>
      <Button t={t} title={viewing ? "Hide uploaded result" : "View uploaded result"} onPress={() => setViewing(v => !v)} />
      {viewing && <View style={{ marginTop: 12, gap: 6 }}>
        <T t={t}>Accredited: {num(Number(done.accredited))} · Valid: {num(Number(done.valid))} · Rejected: {num(Number(done.rejected))}</T>
        {Object.entries(done.votes).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([party, v]) => <View key={party} style={{ flexDirection: "row", justifyContent: "space-between" }}><T t={t} bold>{party}</T><T t={t}>{num(v)}</T></View>)}
        <Image source={{ uri: done.photo }} resizeMode="contain" style={{ height: 420, marginTop: 8 }} />
      </View>}
    </Card>
    <Button t={t} title="Submit another result" onPress={reset} />
  </Screen>;

  if (loading) return <Screen t={t}><ActivityIndicator color={t.green} /></Screen>;

  if (step === 0) {
    const matches = query.trim() ? units.filter(u => `${u.name} ${u.code} ${u.lga} ${u.ward}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 30) : [];
    const pick = (u: Unit) => <UnitRow key={u.id} t={t} unit={u} selected={unit?.id === u.id} distance={(u as Nearby).distance_m} onPress={() => { const next = units.find(x => x.id === u.id) ?? u; setUnit(next); setUnitSaved(false); }} />;
    const lgas = [...new Set(units.map(u => u.lga))].sort();
    const wards = [...new Set(units.filter(u => u.lga === lga).map(u => u.ward))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return <Screen t={t}>
      <T t={t} size={11} bold color={t.green}>COMMUNITY RESULT REPORTING</T>
      <T t={t} size={28} bold>Find your polling unit</T>
      <T t={t} muted>Find the polling unit whose result you want to report. No account is needed.</T>
      {alert}
      {!units.length && <Button t={t} title="Try again" onPress={() => setAttempt(n => n + 1)} />}
      <Card t={t}>
        <T t={t} size={20} bold>Find my polling unit</T>
        {locationAvailable()
          ? <><T t={t} muted>Use your phone’s location to find polling units within 500 m.</T><Button t={t} title="Use my current location" busy={busy} onPress={() => void locate()} /></>
          : <T t={t} muted>Finding units by location needs the newest PollEye app. Search below for now.</T>}
        {nearby && <View style={{ marginTop: 12, gap: 8 }}><T t={t} bold>Nearby polling units ({nearby.length})</T>{nearby.length ? nearby.slice(0, 30).map(pick) : <T t={t} muted>No mapped polling units within 500 m. Search manually.</T>}</View>}
        <Input t={t} label="Or find your unit manually" value={query} onChangeText={setQuery} placeholder="Unit name, code, ward or LGA" />
        {!!query.trim() && <View style={{ marginTop: 8, gap: 8 }}>{matches.length ? matches.map(pick) : <T t={t} muted>No matching polling unit found.</T>}</View>}
        <Button t={t} title={manual ? "Hide LGA and ward lists" : "Choose by LGA and ward instead"} onPress={() => setManual(v => !v)} />
        {manual && <>
          <Select t={t} label="Local government" value={lga} options={lgas.map(x => ({ id: x, label: x }))} onChange={v => { setLga(v); setWard(""); setUnit(null); setUnitSaved(false); }} />
          <Select t={t} label="Ward" disabled={!lga} value={ward} options={wards.map(x => ({ id: x, label: x }))} onChange={v => { setWard(v); setUnit(null); setUnitSaved(false); }} />
          <Select t={t} label="Polling unit" disabled={!ward} value={unit ? String(unit.id) : ""} options={units.filter(u => u.lga === lga && u.ward === ward).map(u => ({ id: String(u.id), label: `${u.code} · ${u.name}` }))} onChange={v => { setUnit(units.find(u => String(u.id) === v) ?? null); setUnitSaved(false); }} />
        </>}
      </Card>
      {unit && <Card t={t}><T t={t} size={11} bold color={t.green}>SELECTED POLLING UNIT</T><T t={t} bold>{unit.name}</T><T t={t} muted>{unitLine(unit)}</T><Button t={t} title={unitSaved ? "Polling unit saved" : "Save polling unit"} busy={savingUnit} disabled={unitSaved} onPress={() => void savePollingUnit()} /><Button t={t} title="Continue" onPress={() => go(1)} /></Card>}
    </Screen>;
  }

  const titles = ["", "Confirm polling unit", "Upload result sheet", "Voter figures", "Party results"];
  const party = parties[index];
  const nextParty = () => { if (party && !votes[party.acronym]) setVotes(v => ({ ...v, [party.acronym]: "0" })); setIndex(i => Math.min(parties.length - 1, i + 1)); };
  return <Screen t={t}>
    <T t={t} size={28} bold>Submit result sheet</T>
    <Notice t={t} tone="warn">Enter the figures exactly as shown on the result sheet. Reports are public and marked unverified.</Notice>
    {alert}
    <Card t={t}>
      <T t={t} size={11} bold color={t.green}>STEP {step} OF 4</T><T t={t} size={20} bold>{titles[step]}</T>
      <View style={{ flexDirection: "row", gap: 5, marginTop: 8 }}>{[1, 2, 3, 4].map(n => <View key={n} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: n <= step ? t.green : t.border }} />)}</View>
      <Pressable disabled={busy} onPress={reset} style={{ minHeight: 40, justifyContent: "center" }}><T t={t} bold color={t.green}>Change polling unit</T></Pressable>

      {step === 1 && <>
        <Select t={t} label="Election" value={electionId} options={elections.map(e => ({ id: String(e.id), label: e.name }))} onChange={setElectionId} />
        {!elections.length && <T t={t} muted style={{ marginTop: 8 }}>There is no active election open for public result submissions.</T>}
        <Notice t={t} tone="ok">{unit?.name}{"\n"}{unit ? unitLine(unit) : ""}</Notice>
        <Button t={t} title="Next: Upload result sheet" disabled={!electionId || !unit} onPress={() => go(2)} />
      </>}

      {step === 2 && <>
        <T t={t} muted>Fit the whole sheet in the photo. Hold steady, in good light. Only take a photo when it is safe.</T>
        <Button t={t} title={photo ? "Take it again" : "Take a photo"} onPress={() => void choosePhoto(true)} />
        <Button t={t} title={photo ? "Choose another photo" : "Choose from gallery"} onPress={() => void choosePhoto(false)} />
        {photo && <Image source={{ uri: photo.uri }} resizeMode="contain" style={{ height: 360, marginTop: 12, borderRadius: 12, backgroundColor: "#06101f" }} />}
        <Button t={t} title="Next: Voter figures" disabled={!photo} onPress={() => go(3)} />
        <Button t={t} title="Back" onPress={() => go(1)} />
      </>}

      {step === 3 && <>
        <Input t={t} label="Accredited Voters" keyboardType="number-pad" value={accredited} onChangeText={setAccredited} />
        <Input t={t} label="Valid Votes" keyboardType="number-pad" value={valid} onChangeText={setValid} />
        <Input t={t} label="Rejected Votes" keyboardType="number-pad" value={rejected} onChangeText={setRejected} />
        <Button t={t} title="Next: Party results" onPress={() => { const invalid = figureError(); if (invalid) setError(invalid); else go(4); }} />
        <Button t={t} title="Back to result sheet" onPress={() => go(2)} />
      </>}

      {step === 4 && <>
        {party ? <View style={{ marginTop: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <PartyLogo party={party.acronym} size={64} />
            <View style={{ flex: 1 }}><T t={t} size={11} bold muted>PARTY {index + 1} OF {parties.length}</T><T t={t} size={28} bold>{party.acronym}</T><T t={t} size={12}>{party.name}</T></View>
          </View>
          <Input t={t} label="Number of votes" keyboardType="number-pad" placeholder="Leave empty to record 0" value={votes[party.acronym] ?? ""} onChangeText={value => setVotes(v => ({ ...v, [party.acronym]: value }))} onSubmitEditing={nextParty} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}><Button t={t} title="Previous" disabled={index === 0} onPress={() => setIndex(i => i - 1)} /></View>
            <View style={{ flex: 1 }}><Button t={t} title={index === parties.length - 1 ? "Finish" : "Next"} onPress={nextParty} /></View>
          </View>
        </View> : <Notice t={t} tone="warn">The party list is not available.</Notice>}
        <Notice t={t} tone={sum === Number(valid) ? "ok" : "warn"}>Total party votes {num(sum)} · Valid votes {num(Number(valid || 0))}. Party votes {sum === Number(valid) ? "match" : "do not match"} valid votes.</Notice>
        <Button t={t} title="Save result sheet and figures" busy={busy} disabled={sum !== Number(valid) || !elections.length} onPress={() => void submit()} />
        <Button t={t} title="Back to voter figures" onPress={() => go(3)} />
      </>}
    </Card>
  </Screen>;
}

function UnitRow({ t, unit, selected, distance, onPress }: { t: Theme; unit: Unit; selected: boolean; distance?: number; onPress: () => void }) {
  return <Pressable onPress={onPress} style={{ padding: 12, borderRadius: 14, borderWidth: selected ? 2 : 1, borderColor: selected ? t.green : t.border, backgroundColor: selected ? t.greenSoft : t.card }}>
    <T t={t} bold>{unit.name}</T><T t={t} size={12} muted>{unitLine(unit)}</T>
    {distance !== undefined && <T t={t} size={12} bold color={t.green}>{distance < 1000 ? `${distance} m away` : `${(distance / 1000).toFixed(1)} km away`}</T>}
  </Pressable>;
}
