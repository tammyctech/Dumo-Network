import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, History, LoaderCircle, Trash2, Upload } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAppPrompt } from "../context/AppPrompt";

// Production uploads use Vercel's same-origin /api proxy. This avoids
// cross-origin upload failures on browsers and networks that block Render.
const API = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "")
  : "";
type Row = { row_number:number; full_name:string; phone_number:string|null; lga:string; ward:string; polling_unit_number:string; polling_unit_code:string; polling_unit_id:number|null; existing_account:boolean; already_assigned:boolean; valid:boolean; errors:string[] };
type Preview = { total_records:number; valid_records:number; invalid_records:number; can_import:boolean; rows:Row[] };
type ImportRecord = { id:number; import_date:string; administrator:string; filename:string; election:string; total_records:number; registered_agents:number; assigned_agents:number; skipped_records:number; failed_records:number; email_delivery?:Record<string,number> };
type Unit = { id:number; code:string; name:string; lga:string; ward:string; ward_number?:number|null };
type Assignment = { polling_unit:{ id:number } };

async function detail(response: Response) {
  try {
    const data = await response.json();
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) {
      const messages = data.detail
        .map((item: unknown) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object" && "msg" in item && typeof item.msg === "string") {
            return item.msg;
          }
          return "";
        })
        .filter(Boolean);
      if (messages.length) return messages.join(" ");
    }
    if (typeof data.message === "string") return data.message;
  } catch {
    // Some upstream and proxy errors return HTML or an empty response body.
  }
  return `Request failed (${response.status} ${response.statusText || "Unknown error"}).`;
}
function requestMessage(error: unknown) {
  if (error instanceof TypeError) {
    const endpoint = API || window.location.origin;
    return `Could not reach the VoteChecker API through ${endpoint}. Check that the backend deployment is online.`;
  }
  return error instanceof Error ? error.message : "Request failed.";
}

export default function BulkAgentRegistration() {
  const ask = useAppPrompt();
  const { token } = useAuth();
  const headers = useCallback(() => ({ Authorization:`Bearer ${token}` }), [token]);
  const [history,setHistory]=useState<ImportRecord[]>([]);
  const [file,setFile]=useState<File|null>(null), [preview,setPreview]=useState<Preview|null>(null);
  const [units,setUnits]=useState<Unit[]>([]), [occupiedUnitIds,setOccupiedUnitIds]=useState<Set<number>>(new Set()), [overrides,setOverrides]=useState<Record<string,number>>({});
  const [busy,setBusy]=useState(false), [error,setError]=useState(""), [success,setSuccess]=useState(""), [credentials,setCredentials]=useState<Record<string,string>[]>([]);
  const load=useCallback(async()=>{if(!token)return; try { const response=await fetch(`${API}/api/admin/agent-imports`,{headers:headers()}); if(!response.ok)throw new Error(await detail(response));setHistory(await response.json()); } catch(value) { setError(requestMessage(value)); }},[token,headers]);
  const loadUnits=useCallback(async()=>{if(!token)return;try{const [unitResponse,assignmentResponse]=await Promise.all([fetch(`${API}/api/admin/polling-units`,{headers:headers()}),fetch(`${API}/api/admin/assignments`,{headers:headers()})]);if(!unitResponse.ok)throw new Error(await detail(unitResponse));if(!assignmentResponse.ok)throw new Error(await detail(assignmentResponse));const unitData=await unitResponse.json();const assignmentData=await assignmentResponse.json();setUnits(unitData.polling_units||[]);setOccupiedUnitIds(new Set((assignmentData.assignments||[]).map((item:Assignment)=>item.polling_unit.id)))}catch(value){setError(requestMessage(value))}},[token,headers]);
  useEffect(()=>{void load();void loadUnits()},[load,loadUnits]);
  const availableUnits=useMemo(()=>units.filter(unit=>!occupiedUnitIds.has(unit.id)).sort((a,b)=>a.lga.localeCompare(b.lga)||((a.ward_number??Number.MAX_SAFE_INTEGER)-(b.ward_number??Number.MAX_SAFE_INTEGER))||a.code.localeCompare(b.code,undefined,{numeric:true})),[units,occupiedUnitIds]);
  function choose(value:File|null){setFile(value);setPreview(null);setCredentials([]);setOverrides({});setError("")}
  function drop(event:DragEvent){event.preventDefault();choose(event.dataTransfer.files[0]||null)}
  async function send(path:string,nextOverrides:Record<string,number>=overrides){if(!file){setError("Select a file first.");return} if(file.size>10*1024*1024){setError("The file exceeds the 10 MB upload limit.");return} setBusy(true);setError("");setSuccess(""); const form=new FormData();form.append("file",file);form.append("overrides",JSON.stringify(nextOverrides)); try{const r=await fetch(`${API}/api/admin/agent-imports/${path}`,{method:"POST",headers:headers(),body:form});if(!r.ok)throw new Error(await detail(r));const data=await r.json();if(path==="preview")setPreview(data);else{setCredentials(data.credentials||[]);setPreview(null);const queued=Number(data.email_notifications_queued||0),pending=Number(data.email_notifications_pending||0),skipped=Number(data.email_notifications_skipped||0),sms=Number(data.sms_notifications_queued||0);setSuccess(`${data.assigned_agents} agent${data.assigned_agents===1?" was":"s were"} assigned successfully. ${queued} assignment email${queued===1?" was":"s were"} queued for this batch${pending?`; ${pending} remain safely queued for the next batch`:""}${skipped?`; ${skipped} skipped because no deliverable email address was provided`:""}. ${sms} new-agent SMS notification${sms===1?" was":"s were"} queued.`);await load();await loadUnits()}}catch(e){setError(requestMessage(e))}finally{setBusy(false)}}
  async function changePollingUnit(row:Row,unitId:number){const next={...overrides,[String(row.row_number)]:unitId};setOverrides(next);await send("preview",next)}
  function downloadCredentials(){const rows=[["Full Name","Phone Number","Temporary Password"],...credentials.map(c=>[c.full_name,c.phone_number,c.temporary_password])];const csv=rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(",")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="dumo-agent-credentials.csv";a.click();URL.revokeObjectURL(a.href)}
  async function clearHistory(){if((await ask({ title: "Clear bulk import history?", message: "This clears the import history. Agent accounts and assignments will remain.", confirmLabel: "Clear history", destructive: true })) === null)return;setBusy(true);setError("");setSuccess("");try{const response=await fetch(`${API}/api/admin/agent-imports`,{method:"DELETE",headers:headers()});if(!response.ok)throw new Error(await detail(response));const result=await response.json();setHistory([]);setSuccess(`${result.imports_deleted} import record${result.imports_deleted===1?"":"s"} cleared. Agent accounts and assignments were preserved.`)}catch(value){setError(requestMessage(value))}finally{setBusy(false)}}
  async function retryEmails(){setBusy(true);setError("");try{const response=await fetch(`${API}/api/admin/agent-imports/emails/retry`,{method:"POST",headers:headers()});if(!response.ok)throw new Error(await detail(response));const result=await response.json();setSuccess(`${result.scheduled} unsent assignment email${result.scheduled===1?"":"s"} queued. ${result.remaining} remain for a later batch.`);await load()}catch(value){setError(requestMessage(value))}finally{setBusy(false)}}
  return <div className="space-y-7 pb-10">
    <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Administration</p><h1 className="mt-2 text-3xl font-black text-slate-950">Bulk Agent Registration</h1><p className="mt-2 text-sm text-slate-600">Register permanent polling-unit agents for all current and future elections.</p></div>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {success&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{success}</p>}
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div onDragOver={e=>e.preventDefault()} onDrop={drop} className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center"><FileSpreadsheet className="mx-auto text-emerald-700"/><p className="mt-2 text-sm font-semibold">{file?.name||"Drop CSV/XLSX here"}</p><label className="mt-3 inline-flex cursor-pointer rounded-lg bg-white px-4 py-2 text-xs font-bold shadow-sm">Choose file<input type="file" accept=".csv,.xlsx" className="sr-only" onChange={e=>choose(e.target.files?.[0]||null)}/></label></div>
      <div className="mt-5 flex flex-wrap gap-3"><button onClick={()=>void send("preview")} disabled={busy} className="flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin" size={18}/>:<Upload size={18}/>}Validate file</button><a href={`${API}/api/admin/agent-imports/template`} onClick={async e=>{e.preventDefault();const r=await fetch(e.currentTarget.href,{headers:headers()});const b=await r.blob();const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download="dumo-agent-import-template.csv";a.click()}} className="flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold"><Download size={18}/>Download template</a></div>
    </section>
    {preview&&<section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-black">Validation results</h2><p className="text-sm text-slate-600">{preview.valid_records} ready · {preview.invalid_records} failed · {preview.total_records} total</p></div><button disabled={!preview.can_import||busy} onClick={()=>void send("confirm")} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-40">Confirm valid records</button></div>
      <p className="mt-3 text-xs text-slate-500">If a polling unit is occupied or duplicated in this file, choose an available replacement below. The row will be revalidated before confirmation.</p>
      <div className="mt-5 max-h-[32rem] overflow-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{["Row","Agent","Phone","Location","Polling Unit","Status"].map(x=><th className="p-3" key={x}>{x}</th>)}</tr></thead><tbody>{preview.rows.map(r=>{
        const pollingUnitConflict=r.errors.some(message=>message.includes("already has a permanent agent")||message.includes("duplicated in this file"));
        const selectedElsewhere=new Set(Object.entries(overrides).filter(([row])=>row!==String(r.row_number)).map(([,unitId])=>unitId));
        const usedByOtherRows=new Set(preview.rows.filter(row=>row.row_number!==r.row_number&&row.polling_unit_id).map(row=>row.polling_unit_id));
        const currentOverride=overrides[String(r.row_number)];
        const replacements=availableUnits.filter(unit=>(unit.id===currentOverride||!usedByOtherRows.has(unit.id))&&!selectedElsewhere.has(unit.id)).sort((a,b)=>Number(b.lga===r.lga&&b.ward===r.ward)-Number(a.lga===r.lga&&a.ward===r.ward)||Number(b.lga===r.lga)-Number(a.lga===r.lga));
        return <tr key={r.row_number} className="border-t align-top"><td className="p-3">{r.row_number}</td><td className="p-3 font-medium">{r.full_name}</td><td className="p-3">{r.phone_number||"—"}</td><td className="p-3">{r.ward}, {r.lga}</td><td className="p-3"><p className="font-medium">{r.polling_unit_code||r.polling_unit_number}</p>{(pollingUnitConflict||Boolean(currentOverride))&&<select disabled={busy} value={currentOverride||""} onChange={event=>event.target.value&&void changePollingUnit(r,Number(event.target.value))} className="mt-2 w-72 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs"><option value="">Choose available replacement…</option>{replacements.map(unit=><option key={unit.id} value={unit.id}>{unit.lga} · {unit.ward} · {unit.code} · {unit.name}</option>)}</select>}</td><td className="p-3">{r.valid?<span className="text-emerald-700"><CheckCircle2 className="inline" size={16}/> {r.already_assigned?"Already assigned · no change needed":"Ready"}{r.existing_account?" (existing)":""}{currentOverride?" · polling unit changed":""}</span>:<span className="text-red-700" title={r.errors.join(" ")}><AlertTriangle className="inline" size={16}/> {r.errors.join(" ")}</span>}</td></tr>
      })}</tbody></table></div>
    </section>}
    {credentials.length>0&&<section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-black text-amber-950">Agent login credentials</h2><p className="mt-1 text-sm text-amber-800">All newly created agents use the temporary password <strong>12345</strong> and must change it immediately after their first login.</p><button onClick={downloadCredentials} className="mt-4 flex items-center gap-2 rounded-xl bg-amber-900 px-5 py-3 text-sm font-bold text-white"><Download size={18}/>Download credentials</button></section>}
    <section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-black"><History size={19}/>Import history</h2><div className="flex gap-2"><button type="button" onClick={()=>void retryEmails()} disabled={busy||!history.some(h=>(h.email_delivery?.queued||0)+(h.email_delivery?.failed||0)>0)} className="rounded-xl border border-emerald-300 px-4 py-2 text-sm font-bold text-emerald-700 disabled:opacity-40">Send next email batch</button><button type="button" onClick={()=>void clearHistory()} disabled={busy||history.length===0} className="flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-40"><Trash2 size={17}/>Clear history</button></div></div>{history.length===0?<p className="mt-5 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">No bulk import history.</p>:<div className="mt-4 overflow-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr>{["Date","File","Election","Administrator","Total","Registered","Assigned","Email delivery","Failed"].map(x=><th className="border-b p-3" key={x}>{x}</th>)}</tr></thead><tbody>{history.map(h=><tr key={h.id}><td className="p-3">{new Date(h.import_date).toLocaleString()}</td><td>{h.filename}</td><td>{h.election}</td><td>{h.administrator}</td><td>{h.total_records}</td><td>{h.registered_agents}</td><td>{h.assigned_agents}</td><td className="whitespace-nowrap text-xs"><span className="text-emerald-700">{h.email_delivery?.sent||0} sent</span> · <span className="text-amber-700">{h.email_delivery?.queued||0} queued</span> · <span className="text-red-700">{h.email_delivery?.failed||0} failed</span></td><td>{h.failed_records}{h.failed_records>0&&<a className="ml-2 text-emerald-700 underline" href={`${API}/api/admin/agent-imports/${h.id}/errors`} onClick={async e=>{e.preventDefault();const r=await fetch(e.currentTarget.href,{headers:headers()});const b=await r.blob();const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download=`agent-import-${h.id}-errors.csv`;a.click()}}>report</a>}</td></tr>)}</tbody></table></div>}</section>
  </div>;
}
