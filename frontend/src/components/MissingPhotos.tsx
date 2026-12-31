import { useCallback, useEffect, useState } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { preparePhoto } from "../utils/photo";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Row = { submission_id:number; election:string; polling_unit_code:string; polling_unit_name:string };

// Saved results whose sheet photo never arrived, each with a way to add it.
export default function MissingPhotos({ token }: { token: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${API}/api/results/missing-photos`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.ok) setRows((await response.json()).submissions || []);
    } catch { /* The submission form still works without this list. */ }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  async function add(id: number, chosen: File | null) {
    if (!chosen) return;
    setBusy(id); setError(""); setNotice("");
    try {
      const photo = await preparePhoto(chosen);
      if (!["image/jpeg", "image/png"].includes(photo.type)) throw new Error("Choose a JPEG or PNG image.");
      if (photo.size > 5 * 1024 * 1024) throw new Error("The photo must not exceed 5 MB.");
      const body = new FormData(); body.append("file", photo);
      const response = await fetch(`${API}/api/results/${id}/upload`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(typeof data.detail === "string" ? data.detail : `Upload failed (HTTP ${response.status}).`);
      }
      setNotice(`Photo added to submission #${id}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  }

  if (!rows.length && !error && !notice) return null;
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-lg font-semibold text-slate-900">Results missing a photo</h2>
    {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
    <ul className="mt-3 space-y-3">{rows.map(row => <li key={row.submission_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
      <div className="min-w-0"><p className="font-semibold text-slate-900">{row.polling_unit_name}</p><p className="text-sm text-slate-600">{row.polling_unit_code} · {row.election} · Submission #{row.submission_id}</p></div>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-teal-700 px-4 py-2 text-sm font-bold text-teal-800">
        {busy === row.submission_id ? <LoaderCircle size={18} className="animate-spin" /> : <Camera size={18} />}
        {busy === row.submission_id ? "Uploading…" : "Add photo"}
        <input type="file" accept="image/jpeg,image/png" disabled={busy !== null} className="sr-only" onChange={event => { void add(row.submission_id, event.target.files?.[0] || null); event.target.value = ""; }} />
      </label>
    </li>)}</ul>
  </section>;
}
