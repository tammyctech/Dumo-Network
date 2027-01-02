// Public result sheets that could not be sent for lack of network wait here until the app can send them.
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Button, Notice, type Theme } from "./ui";

const KEY = "polleye.outbox.v1";
export type Queued = { id: string; label: string; fields: Record<string, string>; photo: string; type: string; error?: string };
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
export async function flush(api: string) {
  if (sending) return;
  sending = true;
  try {
    for (const item of await readQueue()) {
      if (item.error) continue;
      const body = new FormData();
      Object.entries(item.fields).forEach(([name, value]) => body.append(name, value));
      body.append("file", { uri: item.photo, name: item.type === "image/png" ? "result-sheet.png" : "result-sheet.jpg", type: item.type } as unknown as Blob);
      // Nobody is there to answer a warning, so a suspect sheet goes to an admin.
      body.append("confirm_suspect", "true");
      const response = await fetch(api + "/api/public-result-reports", { method: "POST", body });
      // 409 means the server already has this photo, for example when the first reply was lost.
      if (response.ok || response.status === 409) await remove(item);
      else if ([400, 404, 413, 422].includes(response.status)) {
        const detail = await response.json().then(b => b.detail).catch(() => null);
        await change(items => items.map(other => other.id === item.id ? { ...other, error: typeof detail === "string" ? detail : "The server did not accept this sheet." } : other));
      } else break;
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
    {waiting > 0 && <Notice t={t} tone="warn">{waiting} result sheet(s) saved on this phone and not yet sent. Keep PollEye open when you have network.</Notice>}
    {items.filter(item => item.error).map(item => <React.Fragment key={item.id}>
      <Notice t={t} tone="error">{item.label} was not sent: {item.error}</Notice>
      <Button t={t} title="Remove Unsent Sheet" onPress={() => void remove(item)} />
    </React.Fragment>)}
  </>;
}
