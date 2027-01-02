// Result sheets that could not be sent for lack of network wait here until the app can send them.
// An agent's sheet is sent under that agent's own account, so it counts like any other agent upload.
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Button, Notice, type Theme } from "./ui";

const KEY = "polleye.outbox.v1";
export type Queued = { id: string; label: string; fields: Record<string, string>; photo: string; type: string; error?: string; owner?: string; submissionId?: number };
// Saved by App.tsx until the agent signs out.
const REFRESH_KEY = "polleye.session.refresh.v1";

function userOf(token: string | null): string | undefined {
  try {
    const part = token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const sub = JSON.parse(atob(part + "=".repeat((4 - part.length % 4) % 4))).sub;
    return sub === undefined ? undefined : String(sub);
  } catch { return undefined; }
}
export async function signedInUser() { return userOf(await AsyncStorage.getItem(REFRESH_KEY).catch(() => null)); }

// The usual access key lasts 30 minutes, so get a new one when it is time to send.
async function accessKey(api: string): Promise<{ user: string; token: string } | null> {
  const saved = await AsyncStorage.getItem(REFRESH_KEY).catch(() => null);
  const user = userOf(saved);
  if (!user) return null;
  const response = await fetch(api + "/api/auth/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: saved }) });
  if (!response.ok) return null;
  return { user, token: (await response.json()).access_token };
}
const listeners = new Set<() => void>();
let sending = false;
let lock: Promise<unknown> = Promise.resolve();

export async function readQueue(): Promise<Queued[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) || "[]"); } catch { return []; }
}
// Changes run one at a time so a new item is not lost while another is being sent.
function change(update: (items: Queued[]) => Queued[]) {
  const next = lock.then(async () => { await AsyncStorage.setItem(KEY, JSON.stringify(update(await readQueue()))); listeners.forEach(fn => fn()); });
  lock = next.catch(() => {});
  return next;
}
export async function enqueue(item: Omit<Queued, "id">) {
  const id = String(Date.now());
  // The picker keeps photos in a cache the phone may clear, so keep our own copy.
  const photo = FileSystem.documentDirectory + "outbox-" + id + (item.type === "image/png" ? ".png" : ".jpg");
  await FileSystem.copyAsync({ from: item.photo, to: photo });
  await change(items => [...items, { ...item, id, photo }]);
  return photo;
}
async function remove(item: Queued) {
  await change(items => items.filter(other => other.id !== item.id));
  await FileSystem.deleteAsync(item.photo, { idempotent: true }).catch(() => {});
}
const REFUSED = [400, 403, 404, 409, 413, 422];

function photoBody(item: Queued) {
  const body = new FormData();
  body.append("file", { uri: item.photo, name: item.type === "image/png" ? "result-sheet.png" : "result-sheet.jpg", type: item.type } as unknown as Blob);
  return body;
}
// The photo with its unit, so a copy already held for that unit is refused early.
function unitPhotoBody(item: Queued) {
  const body = photoBody(item);
  body.append("election_id", String(item.fields.election_id));
  body.append("polling_unit_id", String(item.fields.polling_unit_id));
  return body;
}
async function refuse(item: Queued, response: Response, fallback: string) {
  const detail = await response.json().then(b => b.detail).catch(() => null);
  await change(items => items.map(other => other.id === item.id ? { ...other, error: typeof detail === "string" ? detail : fallback } : other));
}
// Each sender returns false when sending should stop and be tried again later.
async function sendPublic(api: string, item: Queued) {
  const body = photoBody(item);
  Object.entries(item.fields).forEach(([name, value]) => body.append(name, value));
  // Nobody is there to answer a warning, so a suspect sheet goes to an admin.
  body.append("confirm_suspect", "true");
  const response = await fetch(api + "/api/public-result-reports", { method: "POST", body });
  // 409 means the server already has this photo, for example when the first reply was lost.
  if (response.ok || response.status === 409) await remove(item);
  else if (REFUSED.includes(response.status)) await refuse(item, response, "The server did not accept this sheet.");
  else return false;
  return true;
}
async function sendAgent(api: string, item: Queued, token: string) {
  const auth = { Authorization: "Bearer " + token, Accept: "application/json" };
  let id = item.submissionId;
  if (!id) {
    const check = await fetch(api + "/api/results/check-photo", { method: "POST", headers: auth, body: unitPhotoBody(item) });
    if (check.status === 409) { await refuse(item, check, "This photo has already been submitted."); return true; }
    const f = item.fields;
    const response = await fetch(api + "/api/results/submit", { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({
      election_id: Number(f.election_id), polling_unit_id: Number(f.polling_unit_id), accredited_voters: Number(f.accredited_voters), valid_votes: Number(f.valid_votes), rejected_votes: Number(f.rejected_votes),
      party_results: Object.entries(JSON.parse(f.party_results)).map(([party, votes]) => ({ party, votes })),
    }) });
    if (!response.ok) {
      if (!REFUSED.includes(response.status)) return false;
      await refuse(item, response, "The server did not accept these figures.");
      return true;
    }
    id = (await response.json()).submission_id as number;
    // Remember the figures are in, so a failed photo does not send them again.
    await change(items => items.map(other => other.id === item.id ? { ...other, submissionId: id } : other));
  }
  const response = await fetch(api + "/api/results/" + id + "/upload", { method: "POST", headers: auth, body: photoBody(item) });
  if (response.ok) await remove(item);
  else if (REFUSED.includes(response.status)) await refuse(item, response, "The figures were saved, but the photo was not accepted.");
  else return false;
  return true;
}
export async function flush(api: string) {
  if (sending) return;
  sending = true;
  try {
    let key: Awaited<ReturnType<typeof accessKey>> | undefined;
    for (const item of await readQueue()) {
      if (item.error) continue;
      if (item.owner) {
        if (key === undefined) key = await accessKey(api);
        // Waits until the agent who saved it is signed in.
        if (key?.user !== item.owner) continue;
        if (!await sendAgent(api, item, key.token)) break;
      } else if (!await sendPublic(api, item)) break;
    }
  } catch { /* Still offline. Try again later. */ } finally { sending = false; }
}
export function OutboxNotice({ t }: { t: Theme }) {
  const [items, setItems] = useState<Queued[]>([]);
  useEffect(() => {
    const load = () => void readQueue().then(setItems);
    listeners.add(load); load();
    return () => { listeners.delete(load); };
  }, []);
  const waiting = items.filter(item => !item.error).length;
  return <>
    {waiting > 0 && <Notice t={t} tone="warn">{waiting} result sheet(s) saved on this phone and not yet sent. Keep PollEye open when you have network.{items.some(item => item.owner && !item.error) ? " Agents must stay signed in for theirs to send." : ""}</Notice>}
    {items.filter(item => item.error).map(item => <React.Fragment key={item.id}>
      <Notice t={t} tone="error">{item.label} was not sent: {item.error}</Notice>
      <Button t={t} title="Remove Unsent Sheet" onPress={() => void remove(item)} />
    </React.Fragment>)}
  </>;
}
