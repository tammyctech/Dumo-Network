import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { showDialog } from "./dialog";
import { Button, Card, Input, Notice, Select, T, theme } from "./ui";

type Unit = { id: number; code: string; name: string; lga: string; ward: string };
type Party = { acronym: string; name: string };
type Election = { id: number; name: string; is_active: boolean };

const unique = (values: string[]) => [...new Set(values)].map(value => ({ id: value, label: value }));

// Lets an administrator file a result for any polling unit in the state.
export default function AdminSubmit({ api, token, dark }: { api: string; token: string; dark: boolean }) {
  const t = theme(dark);
  const key = useRef(token);
  key.current = token;
  const [election, setElection] = useState<Election | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [lga, setLga] = useState("");
  const [ward, setWard] = useState("");
  const [unitId, setUnitId] = useState("");
  const [earlier, setEarlier] = useState(0);
  const [accredited, setAccredited] = useState("");
  const [valid, setValid] = useState("");
  const [rejected, setRejected] = useState("");
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Set when the figures were saved but the photo was not, so a retry does not file them twice.
  const [pending, setPending] = useState<number | null>(null);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(api + path, { ...init, headers: { Authorization: "Bearer " + key.current, Accept: "application/json", ...(init.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail
      : Array.isArray(data.detail) && data.detail[0] ? String(data.detail[0].msg).replace("Value error, ", "")
      : "Request failed. Please try again.");
    return data;
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [elections, places, register] = await Promise.all([request("/api/admin/elections"), request("/api/admin/polling-units"), request("/api/results/political-parties")]);
      setElection(elections.elections.find((item: Election) => item.is_active) || null);
      setUnits(places.polling_units); setParties(register.parties);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load. Check your connection."); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { void load(); }, [load]);

  // Warn before replacing a result that is already on file for this unit.
  useEffect(() => {
    setEarlier(0);
    if (!unitId || !election) return;
    let active = true;
    request("/api/result-details?election_id=" + election.id + "&polling_unit_id=" + unitId)
      .then(data => { if (active) setEarlier(data.submissions.length); }).catch(() => {});
    return () => { active = false; };
  }, [unitId, election, request]);

  const unit = units.find(item => String(item.id) === unitId) || null;
  const total = parties.reduce((sum, party) => sum + (Number(votes[party.acronym]) || 0), 0);
  const digits = (value: string) => /^\d+$/.test(value);

  const problem = !unit ? "Choose the LGA, ward and polling unit."
    : ![accredited, valid, rejected].every(digits) ? "Enter accredited, valid and rejected votes as whole numbers."
    : Number(valid) + Number(rejected) > Number(accredited) ? "Valid and rejected votes cannot exceed accredited voters."
    : parties.some(party => votes[party.acronym] && !digits(votes[party.acronym])) ? "Enter whole numbers for party votes."
    : total !== Number(valid) ? "Party votes add up to " + total + ", but valid votes are " + valid + "."
    : !photo ? "Add a photo of the result sheet." : "";

  const sendPhoto = async (submissionId: number) => {
    if (!photo) return;
    const type = photo.mimeType === "image/png" ? "image/png" : "image/jpeg";
    const form = new FormData();
    form.append("file", { uri: photo.uri, name: type === "image/png" ? "result-sheet.png" : "result-sheet.jpg", type } as unknown as Blob);
    await request("/api/result-uploads/" + submissionId + "/upload", { method: "POST", body: form });
  };

  const reset = () => { setUnitId(""); setAccredited(""); setValid(""); setRejected(""); setVotes({}); setPhoto(null); setPending(null); };

  const save = async () => {
    if (!unit || !election) return;
    setBusy(true); setError(""); setDone("");
    let id = pending;
    try {
      if (id === null) {
        const result = await request("/api/results/submit", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ election_id: election.id, polling_unit_id: unit.id, accredited_voters: Number(accredited), valid_votes: Number(valid), rejected_votes: Number(rejected), party_results: parties.map(party => ({ party: party.acronym, votes: Number(votes[party.acronym] || 0) })) }),
        });
        id = result.submission_id as number;
        setPending(id);
      }
      await sendPhoto(id);
      setDone("Result submitted for " + unit.name + " (" + unit.code + ").");
      reset();
    } catch (e) {
      const why = e instanceof Error ? e.message : "Check your connection.";
      setError(id === null ? why : "The figures were saved, but the photo was not: " + why + " Tap Retry Photo.");
    } finally { setBusy(false); }
  };

  const submit = () => {
    if (pending !== null) { void save(); return; }
    if (problem) { setError(problem); return; }
    showDialog("Submit This Result?", unit!.name + " (" + unit!.code + "), " + unit!.lga + "\nValid votes: " + valid + "\nIt will be public and marked unverified.", [{ text: "Cancel", style: "cancel" }, { text: "Submit", onPress: () => void save() }]);
  };

  const pick = async (camera: boolean) => {
    const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError("Allow PollEye to use your camera or photos."); return; }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.5 };
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled) setPhoto(result.assets[0]);
  };

  if (loading) return <ActivityIndicator color={t.green} style={{ padding: 32 }} />;
  if (!election) return <View style={{ gap: 12 }}><Notice t={t} tone={error ? "error" : "warn"}>{error || "Choose an active election before submitting results."}</Notice><Button t={t} title="Try Again" onPress={() => void load()} /></View>;

  return <View style={{ gap: 12 }}>
    {done ? <Notice t={t} tone="ok">{done}</Notice> : null}
    <Card t={t}>
      <T t={t} size={17} bold>Polling Unit</T>
      <T t={t} muted>{election.name}</T>
      <Select t={t} label="LGA" value={lga} disabled={pending !== null} options={unique(units.map(item => item.lga))} onChange={value => { setLga(value); setWard(""); setUnitId(""); }} />
      <Select t={t} label="Ward" value={ward} disabled={!lga || pending !== null} options={unique(units.filter(item => item.lga === lga).map(item => item.ward))} onChange={value => { setWard(value); setUnitId(""); }} />
      <Select t={t} label="Polling Unit" value={unitId} disabled={!ward || pending !== null} options={units.filter(item => item.lga === lga && item.ward === ward).map(item => ({ id: String(item.id), label: item.code + " · " + item.name }))} onChange={setUnitId} />
      {earlier ? <View style={{ marginTop: 10 }}><Notice t={t} tone="warn">This unit already has a result. Yours will replace it in public totals and be marked Under Review.</Notice></View> : null}
    </Card>
    <Card t={t}>
      <T t={t} size={17} bold>Voter Figures</T>
      <Input t={t} label="Accredited Voters" keyboardType="number-pad" editable={pending === null} value={accredited} onChangeText={setAccredited} />
      <Input t={t} label="Valid Votes" keyboardType="number-pad" editable={pending === null} value={valid} onChangeText={setValid} />
      <Input t={t} label="Rejected Votes" keyboardType="number-pad" editable={pending === null} value={rejected} onChangeText={setRejected} />
    </Card>
    <Card t={t}>
      <T t={t} size={17} bold>Party Votes</T>
      <T t={t} muted>Leave a party empty to record 0.</T>
      {parties.map(party => <Input key={party.acronym} t={t} label={party.acronym} keyboardType="number-pad" placeholder="0" editable={pending === null} value={votes[party.acronym] ?? ""} onChangeText={value => setVotes(current => ({ ...current, [party.acronym]: value }))} />)}
      <View style={{ marginTop: 12 }}><Notice t={t} tone={valid && total === Number(valid) ? "ok" : "warn"}>Total party votes: {total}</Notice></View>
    </Card>
    <Card t={t}>
      <T t={t} size={17} bold>Result Sheet Photo</T>
      {photo ? <Image source={{ uri: photo.uri }} resizeMode="contain" style={{ height: 320, marginTop: 10 }} /> : null}
      <Button t={t} title={photo ? "Take Another Photo" : "Take a Photo"} onPress={() => void pick(true)} />
      <Button t={t} title="Choose From Gallery" onPress={() => void pick(false)} />
    </Card>
    {error ? <Notice t={t} tone="error">{error}</Notice> : null}
    <Button t={t} title={pending !== null ? "Retry Photo" : "Submit Result"} busy={busy} onPress={submit} />
    {pending !== null ? <Button t={t} title="Start a New Result" onPress={() => { setError(""); reset(); }} /> : null}
  </View>;
}
