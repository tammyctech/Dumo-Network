import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, ShieldCheck, UploadCloud } from "lucide-react";
import PublicPageHeader from "../components/PublicPageHeader";
import PublicMobileNav from "../components/PublicMobileNav";

const API_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "")
  : "";

type ElectionOption = { id: number; name: string };
type PollingUnitOption = { id: number; name: string; code: string; lga: string; ward: string };

export default function PublicIncidentReport() {
  const [elections, setElections] = useState<ElectionOption[]>([]);
  const [units, setUnits] = useState<PollingUnitOption[]>([]);
  const [selectedLga, setSelectedLga] = useState("");
  const [selectedWard, setSelectedWard] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const lgas = useMemo(() => [...new Set(units.map(unit => unit.lga))].sort(), [units]);
  const wards = useMemo(() => [...new Set(units.filter(unit => unit.lga === selectedLga).map(unit => unit.ward))].sort(), [units, selectedLga]);
  const pollingUnits = useMemo(() => units.filter(unit => unit.lga === selectedLga && unit.ward === selectedWard), [units, selectedLga, selectedWard]);

  useEffect(() => {
    void fetch(`${API_URL}/api/operations/public/incidents/options`)
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => { setElections(data.elections || []); setUnits(data.polling_units || []); })
      .catch(() => setError("Incident reporting options are temporarily unavailable. Please try again later."));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError(""); setMessage("");
    const data = new FormData(form);
    data.set("category", category);
    const files = (data.getAll("files") as File[]).filter(file => file.size > 0);
    if (!category) { setError("Choose an incident category."); setBusy(false); return; }
    if (files.length > 3 || files.some(file => file.size > 100 * 1024 * 1024)) {
      setError("Attach no more than 3 videos, no more than 100 MB each.");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch(`${API_URL}/api/operations/public/incidents`, { method: "POST", body: data });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body.detail === "string" ? body.detail : "Could not submit the incident report.");
      }
      form.reset();
      setSelectedLga(""); setSelectedWard(""); setSelectedUnit("");
      setMessage(files.length ? "Thank you. Your incident report and video evidence were sent to the monitoring team." : "Thank you. Your incident report was sent to the monitoring team.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit the incident report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 pb-28 text-slate-900 sm:px-6 sm:py-12 md:pb-12">
      <div className="mx-auto w-full max-w-4xl">
        <PublicPageHeader className="mb-8"/>
        <div className="mb-7">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-sky-700">Community incident reporting</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Report an election incident</h1>
          <p className="mt-3 max-w-2xl leading-7 text-slate-600">Share what happened at a polling unit with the PollEye monitoring team. Reports are reviewed privately and are not published automatically.</p>
        </div>
        <div className="mb-6 flex gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950">
          <ShieldCheck className="mt-0.5 shrink-0 text-sky-700" size={21}/>
          <p>Only authorized administrators can access visitor-submitted video evidence. If anyone is in immediate danger, contact emergency services first.</p>
        </div>
        <form onSubmit={submit} className="grid gap-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-8">
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{error}</p>}
          {message && <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 sm:col-span-2"><CheckCircle2 size={18}/>{message}</p>}
          <label className="text-sm font-bold">Your name<input name="reporter_name" required minLength={2} maxLength={150} className="input mt-2"/></label>
          <label className="text-sm font-bold">Phone number<input name="reporter_phone" required type="tel" className="input mt-2"/></label>
          <label className="text-sm font-bold sm:col-span-2">Election<select name="election_id" required className="input mt-2"><option value="">Select election</option>{elections.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-bold">LGA<select required value={selectedLga} onChange={event=>{setSelectedLga(event.target.value);setSelectedWard("");setSelectedUnit("");}} className="input mt-2"><option value="">Select LGA</option>{lgas.map(lga=><option key={lga} value={lga}>{lga}</option>)}</select></label>
          <label className="text-sm font-bold">Ward<select required disabled={!selectedLga} value={selectedWard} onChange={event=>{setSelectedWard(event.target.value);setSelectedUnit("");}} className="input mt-2"><option value="">Select ward</option>{wards.map(ward=><option key={ward} value={ward}>{ward}</option>)}</select></label>
          <label className="text-sm font-bold sm:col-span-2">Polling unit<select name="polling_unit_id" required disabled={!selectedWard} value={selectedUnit} onChange={event=>setSelectedUnit(event.target.value)} className="input mt-2"><option value="">Select polling unit</option>{pollingUnits.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          <fieldset className="sm:col-span-2"><legend className="mb-3 text-sm font-bold">What type of incident are you reporting?</legend><div className="grid grid-cols-2 gap-3">{["Violence or intimidation","Vote buying","Missing or late materials","Equipment failure","Access restriction","Result-sheet problem","Other"].map(item=><button key={item} type="button" aria-pressed={category===item} onClick={()=>setCategory(item)} className={`min-h-16 rounded-2xl border px-3 py-3 text-sm font-bold transition ${category===item?"border-[#b42318] bg-rose-50 text-[#12233d] ring-1 ring-[#b42318]":"border-slate-200 bg-white text-slate-800 hover:border-slate-300"}`}>{item}</button>)}</div></fieldset>
          <label className="text-sm font-bold">Severity<select name="severity" defaultValue="medium" className="input mt-2"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
          <label className="text-sm font-bold sm:col-span-2">What happened?<textarea name="description" required minLength={5} maxLength={3000} rows={5} className="input mt-2" placeholder="Describe what happened, when it happened, and who may be at risk."/></label>
          <label className="sm:col-span-2 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50/60 p-5 text-sm font-bold"><span className="flex items-center gap-2"><UploadCloud className="text-sky-700"/> Optional video evidence</span><span className="mt-1 block text-xs font-normal text-slate-500">You can submit the report without a video. If available, attach up to 3 MP4, WebM, or MOV videos (100 MB each).</span><input name="files" type="file" multiple accept="video/mp4,video/webm,video/quicktime" className="mt-3 block w-full text-sm"/></label>
          <button disabled={busy} className="rounded-xl bg-sky-800 px-5 py-3.5 font-black text-white transition hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2">{busy ? "Submitting report…" : "Submit incident report"}</button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-500">PollEye publishes unofficial monitoring information. Incident reports are handled separately from result submissions.</p>
      </div>
      <PublicMobileNav/>
    </main>
  );
}
