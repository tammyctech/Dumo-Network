import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileImage, LoaderCircle, ShieldCheck, UploadCloud } from "lucide-react";
import BrandLogo from "../components/BrandLogo";
import SubmissionUnitFinder from "../components/SubmissionUnitFinder";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Unit = { id:number; code:string; name:string; lga:string; ward:string };
type Election = { id:number; name:string };
type Party = { acronym:string; name:string };
type Report = { id:number; accredited_voters:number; valid_votes:number; rejected_votes:number; party_results:Record<string,number>; verification_status:string; submitted_at:string; source_url:string };
type Scan = { accredited_voters:number|null; valid_votes:number|null; rejected_votes:number|null; party_results:Record<string,number>; raw_text:string; needs_review:boolean; warnings?:string[]; scanner?:string };

async function errorMessage(response:Response) {
  const raw = await response.text();
  try {
    const body = JSON.parse(raw) as {detail?: unknown; message?: unknown};
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) {
      const messages = body.detail.map(item => typeof item === "object" && item && "msg" in item ? String(item.msg) : "").filter(Boolean);
      if (messages.length) return messages.join("; ");
    }
    if (typeof body.message === "string") return body.message;
  } catch { /* A proxy may return HTML instead of JSON. */ }
  if (response.status === 413) return "The photo is too large for the upload service.";
  if (response.status === 504) return "Scanning timed out. Please retry or enter the figures manually.";
  if (response.status === 502 || response.status === 503) return `Scanning service is temporarily unavailable (HTTP ${response.status}). Retry or enter the figures manually.`;
  if (response.status === 422) return "The scanner could not read this sheet. Enter the figures manually.";
  return `The request could not be completed (HTTP ${response.status}). Please retry.`;
}

export default function PublicResultSubmission() {
  const [elections,setElections]=useState<Election[]>([]),[units,setUnits]=useState<Unit[]>([]),[parties,setParties]=useState<Party[]>([]);
  const [electionId,setElectionId]=useState(""),[lga,setLga]=useState(""),[ward,setWard]=useState(""),[unitId,setUnitId]=useState("");
  const [file,setFile]=useState<File|null>(null),[accredited,setAccredited]=useState(""),[valid,setValid]=useState(""),[rejected,setRejected]=useState("");
  const [partyVotes,setPartyVotes]=useState<Record<string,string>>({}),[reports,setReports]=useState<Report[]>([]),[scan,setScan]=useState<Scan|null>(null);
  const [loading,setLoading]=useState(true),[scanning,setScanning]=useState(false),[sending,setSending]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
  const cameraRef=useRef<HTMLInputElement>(null), galleryRef=useRef<HTMLInputElement>(null), reviewRef=useRef<HTMLElement>(null);
  const [preview,setPreview]=useState("");
  const [choosingUnit,setChoosingUnit]=useState(true);
  function selectUnit(unit:Unit){
    const registered=units.find(item=>item.id===unit.id);
    if(!registered){setError("This unit is not in the current reporting directory. Choose another unit or retry.");return;}
    setLga(registered.lga);setWard(registered.ward);setUnitId(String(registered.id));setError("");setChoosingUnit(false);
  }
  function changeUnit(){
    ++scanSequence.current;setScanning(false);setFile(null);setScan(null);setAccredited("");setValid("");setRejected("");setPartyVotes({});setReports([]);setMessage("");setError("");setLga("");setWard("");setUnitId("");setChoosingUnit(true);
  }
  const scanSequence=useRef(0);
  useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
  const lgas=useMemo(()=>[...new Set(units.map(unit=>unit.lga))].sort(),[units]);
  const wards=useMemo(()=>[...new Set(units.filter(unit=>unit.lga===lga).map(unit=>unit.ward))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})),[units,lga]);
  const filteredUnits=useMemo(()=>units.filter(unit=>unit.lga===lga&&unit.ward===ward),[units,lga,ward]);
  const selectedUnit=units.find(unit=>String(unit.id)===unitId);
  const partySum=parties.reduce((sum,party)=>sum+(Number(partyVotes[party.acronym])||0),0);

  useEffect(()=>{void fetch(`${API}/api/public-result-reports/options`).then(async response=>{if(!response.ok)throw new Error(await errorMessage(response));return response.json()}).then(data=>{
    const active=data.elections||[];setElections(active);setElectionId(active.length===1?String(active[0].id):"");setUnits(data.polling_units||[]);setParties(data.parties||[]);
  }).catch(caught=>setError(caught instanceof Error?caught.message:"Result submission is temporarily unavailable.")).finally(()=>setLoading(false));},[]);

  async function loadReports(eid=electionId,uid=unitId){
    if(!eid||!uid){setReports([]);return}
    try{const query=new URLSearchParams({election_id:eid,polling_unit_id:uid});const response=await fetch(`${API}/api/public-result-reports?${query}`);if(!response.ok)throw new Error(await errorMessage(response));setReports((await response.json()).reports||[])}catch{setReports([])}
  }
  useEffect(()=>{void loadReports()},[electionId,unitId]);

  async function scanSheet(image:File|null){
    const sequence=++scanSequence.current;setFile(image);setScan(null);setError("");setMessage("");setAccredited("");setValid("");setRejected("");setPartyVotes({});if(!image){setScanning(false);return;}
    if(!["image/jpeg","image/png"].includes(image.type)){setFile(null);setError("Choose a JPEG or PNG image.");return}
    if(image.size>25*1024*1024){setFile(null);setError("The sheet image must be 25 MB or smaller.");return}
    setScanning(true);
    try{const form=new FormData();form.append("file",image);const response=await fetch(`${API}/api/public-result-reports/ocr`,{method:"POST",body:form});if(!response.ok)throw new Error(await errorMessage(response));const initial:{job_id:string}=await response.json();let result:Scan|null=null;for(let attempt=0;attempt<75;attempt++){await new Promise(resolve=>setTimeout(resolve,2000));const statusResponse=await fetch(`${API}/api/public-result-reports/ocr/${encodeURIComponent(initial.job_id)}`);if(!statusResponse.ok)throw new Error(await errorMessage(statusResponse));const job:{status:string;result?:Scan;message?:string}=await statusResponse.json();if(job.status==="failed")throw new Error(job.message||"Scanning failed.");if(job.status==="complete"&&job.result){result=job.result;break}}if(!result)throw new Error("Scanning is still taking too long. Retry or enter figures manually.");if(sequence!==scanSequence.current)return;setScan(result);setAccredited(result.accredited_voters==null?"":String(result.accredited_voters));setRejected(result.rejected_votes==null?"":String(result.rejected_votes));const votes:Record<string,string>={};for(const party of parties)votes[party.acronym]=result.party_results?.[party.acronym]==null?"":String(result.party_results[party.acronym]);setPartyVotes(votes);setValid(result.valid_votes==null?"":String(result.valid_votes));
    }catch(caught){if(sequence!==scanSequence.current)return;setError(caught instanceof Error?caught.message:"The sheet could not be scanned. You can still enter figures manually.");const empty=Object.fromEntries(parties.map(party=>[party.acronym,""]));setPartyVotes(empty);setAccredited("");setValid("");setRejected("")}
    finally{if(sequence===scanSequence.current)setScanning(false)}
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const formElement=event.currentTarget;setError("");setMessage("");
    if(!file||!electionId||!unitId){setError("Choose an election, polling unit, and result-sheet image.");return}
    if(!/^\d+$/.test(accredited)||!/^\d+$/.test(valid)||!/^\d+$/.test(rejected)){setError("Enter nonnegative whole numbers for the voter totals.");return}
    if(parties.some(party=>!/^\d+$/.test(partyVotes[party.acronym]??""))){setError("Check each party vote total. Use 0 when the party has no votes.");return}
    const normalized=Object.fromEntries(parties.map(party=>[party.acronym,Number(partyVotes[party.acronym])]));
    if(Object.values(normalized).reduce((sum,votes)=>sum+votes,0)!==Number(valid)){setError("Party vote totals must add up to valid votes.");return}
    if(Number(valid)+Number(rejected)>Number(accredited)){setError("Valid and rejected votes cannot exceed accredited voters.");return}
    setSending(true);
    try{const body=new FormData();body.append("election_id",electionId);body.append("polling_unit_id",unitId);body.append("accredited_voters",accredited);body.append("valid_votes",valid);body.append("rejected_votes",rejected);body.append("party_results",JSON.stringify(normalized));body.append("file",file);const response=await fetch(`${API}/api/public-result-reports`,{method:"POST",body});if(!response.ok)throw new Error(await errorMessage(response));const result=await response.json();setMessage(result.message);setFile(null);setScan(null);setAccredited("");setValid("");setRejected("");setPartyVotes(Object.fromEntries(parties.map(party=>[party.acronym,"0"])));formElement.reset();await loadReports();}
    catch(caught){setError(caught instanceof Error?caught.message:"Could not submit this sheet.")}finally{setSending(false)}
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950 sm:px-6"><div className="mx-auto max-w-5xl space-y-7">
    <header><a href="/" aria-label="PollEye home" className="inline-block"><BrandLogo alt="PollEye Election Monitoring" className="h-auto w-56 max-w-full"/></a><p className="mt-6 text-xs font-black uppercase tracking-[.18em] text-emerald-700">Community result reporting</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">{choosingUnit?"Find your polling unit":"Submit result sheet"}</h1><p className="mt-3 max-w-3xl leading-7 text-slate-600">{choosingUnit?"Find the polling unit whose result you want to report. No account is needed.":"Upload a clear photo. PollEye will scan the figures so you can check them before sending. No account is needed."}</p></header>
    <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><AlertTriangle className="shrink-0" size={19}/><p>AI can misread figures. Review every value against the photo. Reports are public and marked unverified; they do not replace an assigned agent’s result or confirm an official result.</p></div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}{message&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">{message}</p>}
    {loading?<div className="rounded-2xl border bg-white p-10 text-center text-slate-500"><LoaderCircle className="mx-auto animate-spin"/></div>:choosingUnit?<SubmissionUnitFinder api={API} units={units} onSelect={selectUnit} onManual={()=>setChoosingUnit(false)}/>:<form onSubmit={submit} className="space-y-6 rounded-3xl border bg-white p-5 shadow-sm sm:p-8">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-black">Submit result sheet</h2><button type="button" disabled={sending} onClick={changeUnit} className="text-sm font-bold text-emerald-700 underline disabled:opacity-50">Change polling unit</button></div>
      <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">Election<select required value={electionId} onChange={event=>setElectionId(event.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">Select active election</option>{elections.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {!selectedUnit&&<><label className="text-sm font-bold">Local government<select required value={lga} onChange={event=>{setLga(event.target.value);setWard("");setUnitId("");}} className="mt-2 w-full rounded-xl border p-3"><option value="">Select LGA</option>{lgas.map(item=><option key={item}>{item}</option>)}</select></label>
      <label className="text-sm font-bold">Ward<select required disabled={!lga} value={ward} onChange={event=>{setWard(event.target.value);setUnitId("");}} className="mt-2 w-full rounded-xl border p-3"><option value="">Select ward</option>{wards.map(item=><option key={item}>{item}</option>)}</select></label>
      <label className="text-sm font-bold">Polling unit<select required disabled={!ward} value={unitId} onChange={event=>setUnitId(event.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">Select polling unit</option>{filteredUnits.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label></>}</div>
      {selectedUnit&&<div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"><p className="font-black">Polling unit already filled</p><p className="mt-1"><strong>{selectedUnit.name}</strong> · {selectedUnit.code}</p><p className="mt-1">{selectedUnit.ward} · {selectedUnit.lga}, Rivers State</p></div>}
      <div className="rounded-2xl border bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3"><FileImage size={34} className="shrink-0 text-emerald-700"/><div><p className="text-xs font-black uppercase tracking-wider text-slate-500">Polling unit sheet · EC8A</p><p className="font-bold">{selectedUnit?.name||"Select your polling unit"}</p><p className="text-sm text-slate-600">Fit the whole sheet in the photo. Hold steady, in good light.</p></div></div>
      </div>
      <input ref={cameraRef} aria-label="Take a result sheet photo" type="file" accept="image/jpeg,image/png" capture="environment" onChange={event=>void scanSheet(event.target.files?.[0]||null)} className="sr-only"/>
      <input ref={galleryRef} aria-label="Choose result sheet from gallery" type="file" accept="image/jpeg,image/png" onChange={event=>void scanSheet(event.target.files?.[0]||null)} className="sr-only"/>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={()=>cameraRef.current?.click()} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-emerald-700 bg-white px-4 py-3 font-black text-emerald-700"><Camera size={20}/>{file?"Take it again":"Take a photo"}</button>
        <button type="button" onClick={()=>galleryRef.current?.click()} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-emerald-700 bg-white px-4 py-3 font-black text-emerald-700"><UploadCloud size={20}/>{file?"Choose another photo":"Choose from gallery"}</button>
      </div>
      {preview&&<div className="overflow-hidden rounded-2xl bg-slate-950"><img src={preview} alt="Selected polling-unit result sheet preview" className="mx-auto max-h-[65vh] w-full object-contain"/></div>}
      {file&&<div className="space-y-2 rounded-2xl border bg-white p-4 text-sm"><p className="text-xs font-black uppercase tracking-wider text-slate-500">Photo selected</p><p className="flex items-center gap-2"><CheckCircle2 size={19} className="text-emerald-700"/> {file.name}</p><p className="flex items-center gap-2"><CheckCircle2 size={19} className="text-emerald-700"/> {scanning?"Reading figures…":"Ready to review before sending"}</p></div>}
      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><FileImage size={20} className="shrink-0"/> PollEye scans this photo to help you enter figures. Always check the original before sending.</div>
      {file&&<button type="button" disabled={scanning} onClick={()=>reviewRef.current?.scrollIntoView({behavior:"smooth",block:"start"})} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-3 font-black text-white hover:bg-emerald-800 disabled:opacity-50">Review and send this photo</button>}
      <p className="flex items-center justify-center gap-2 text-sm text-slate-600"><ShieldCheck size={17}/> Only take a photo when it is safe.</p>
      {scanning&&<p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">AI is reading the sheet…</p>}
      {scan&&<div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-bold">AI draft — check every figure against the photo</p>{scan.warnings?.length?<ul className="mt-2 list-disc pl-5">{scan.warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul>:<p className="mt-1">No additional AI warnings. This does not confirm accuracy.</p>}</div>}
      <section ref={reviewRef}><h2 className="text-lg font-black">Review scanned figures</h2><p className="mt-1 text-sm text-slate-600">Check and correct every field. Enter 0 for parties with no votes.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><label className="text-sm font-bold">Accredited voters<input required type="number" min="0" step="1" value={accredited} onChange={event=>setAccredited(event.target.value)} className="mt-2 w-full rounded-xl border p-3"/></label><label className="text-sm font-bold">Valid votes<input required type="number" min="0" step="1" value={valid} onChange={event=>setValid(event.target.value)} className="mt-2 w-full rounded-xl border p-3"/></label><label className="text-sm font-bold">Rejected votes<input required type="number" min="0" step="1" value={rejected} onChange={event=>setRejected(event.target.value)} className="mt-2 w-full rounded-xl border p-3"/></label></div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">{parties.map(party=><label key={party.acronym} className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm"><span><strong>{party.acronym}</strong><span className="ml-2 text-slate-500">{party.name}</span></span><input aria-label={`${party.acronym} votes`} required type="number" min="0" step="1" value={partyVotes[party.acronym]??"0"} onChange={event=>setPartyVotes(current=>({...current,[party.acronym]:event.target.value}))} className="w-28 rounded-lg border p-2 text-right"/></label>)}</div>
        <p className={`mt-3 text-sm font-bold ${partySum===Number(valid)?"text-emerald-700":"text-amber-700"}`}>Party votes total: {partySum.toLocaleString("en-NG")} · Valid votes: {Number(valid||0).toLocaleString("en-NG")}</p>
      </section>
      <button disabled={sending||scanning||!elections.length} className="inline-flex w-full min-h-14 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-black text-white hover:bg-emerald-800 disabled:opacity-50">{sending?<LoaderCircle size={18} className="animate-spin"/>:<UploadCloud size={18}/>} {sending?"Sending report…":"Send this photo and figures"}</button>
    </form>}
    {!choosingUnit&&reports.length>0&&<section className="space-y-4"><div><h2 className="text-xl font-black">Other reports for this polling unit</h2><p className="text-sm text-slate-600">These public submissions are unverified. Similar figures show agreement between reports, not proof of accuracy.</p></div>{reports.map(report=>{const matching=reports.filter(other=>other.id!==report.id&&other.accredited_voters===report.accredited_voters&&other.valid_votes===report.valid_votes&&other.rejected_votes===report.rejected_votes&&Object.keys(report.party_results).every(party=>report.party_results[party]===other.party_results[party])).length;return <article key={report.id} className="rounded-2xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black uppercase text-amber-900">Unverified public report</span><p className="mt-2 text-xs text-slate-500">{new Date(report.submitted_at).toLocaleString("en-NG")}{matching>0&&<strong className="ml-2 text-emerald-700">Matches {matching} other report{matching===1?"":"s"}</strong>}</p></div><a href={`${API}${report.source_url}`} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 underline">View sheet</a></div><div className="mt-4 grid gap-2 text-sm sm:grid-cols-3"><p>Accredited: <strong>{report.accredited_voters.toLocaleString()}</strong></p><p>Valid: <strong>{report.valid_votes.toLocaleString()}</strong></p><p>Rejected: <strong>{report.rejected_votes.toLocaleString()}</strong></p></div><div className="mt-3 flex flex-wrap gap-2">{Object.entries(report.party_results).filter(([,votes])=>votes>0).map(([party,votes])=><span key={party} className="rounded-lg bg-slate-100 px-2 py-1 text-xs">{party}: {votes.toLocaleString()}</span>)}</div></article>})}</section>}
    {!loading&&!elections.length&&<p className="rounded-xl border bg-white p-5 text-sm text-slate-600">There is no active Rivers State election open for public result submissions.</p>}
  </div></main>;
}
