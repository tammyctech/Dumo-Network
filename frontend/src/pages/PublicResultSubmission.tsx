import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Camera, CheckCircle2, ChevronLeft, ChevronRight, FileImage, LoaderCircle, ShieldCheck, UploadCloud } from "lucide-react";
import { preparePhoto } from "../utils/photo";
import SubmissionSuccess, { type SubmittedResult } from "../components/SubmissionSuccess";
import PublicPageHeader from "../components/PublicPageHeader";
import SubmissionUnitFinder from "../components/SubmissionUnitFinder";
import { PartyLogo } from "../constants/partyLogos";
import PublicMobileNav from "../components/PublicMobileNav";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Unit = { id:number; code:string; name:string; lga:string; ward:string };
type Election = { id:number; name:string };
type Party = { acronym:string; name:string };
type Report = { id:number; accredited_voters:number; valid_votes:number; rejected_votes:number; party_results:Record<string,number>; verification_status:string; submitted_at:string; source_url:string };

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
  return `The request could not be completed (HTTP ${response.status}). Please retry.`;
}

export default function PublicResultSubmission() {
  const [elections,setElections]=useState<Election[]>([]),[units,setUnits]=useState<Unit[]>([]),[parties,setParties]=useState<Party[]>([]);
  const [electionId,setElectionId]=useState(""),[lga,setLga]=useState(""),[ward,setWard]=useState(""),[unitId,setUnitId]=useState("");
  const [file,setFile]=useState<File|null>(null),[accredited,setAccredited]=useState(""),[valid,setValid]=useState(""),[rejected,setRejected]=useState("");
  const [partyVotes,setPartyVotes]=useState<Record<string,string>>({}),[reports,setReports]=useState<Report[]>([]);
  const [currentPartyIndex,setCurrentPartyIndex]=useState(0);
  const [loading,setLoading]=useState(true),[sending,setSending]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
  const cameraRef=useRef<HTMLInputElement>(null), galleryRef=useRef<HTMLInputElement>(null);
  const [preview,setPreview]=useState("");
  const [choosingUnit,setChoosingUnit]=useState(true);
  const [done,setDone]=useState<SubmittedResult|null>(null);
  const [submissionStep,setSubmissionStep]=useState(1);
  function selectUnit(unit:Unit){
    if(!electionId){setError("Select an election before choosing a polling unit.");return;}
    const registered=units.find(item=>item.id===unit.id);
    if(!registered){setError("This unit is not in the current reporting directory. Choose another unit or retry.");return;}
    setLga(registered.lga);setWard(registered.ward);setUnitId(String(registered.id));setError("");setChoosingUnit(false);setSubmissionStep(2);
  }
  function changeUnit(){
    setFile(null);setAccredited("");setValid("");setRejected("");setPartyVotes({});setCurrentPartyIndex(0);setReports([]);setMessage("");setError("");setLga("");setWard("");setUnitId("");setSubmissionStep(1);setChoosingUnit(true);
  }
  useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
  const lgas=useMemo(()=>[...new Set(units.map(unit=>unit.lga))].sort(),[units]);
  const wards=useMemo(()=>[...new Set(units.filter(unit=>unit.lga===lga).map(unit=>unit.ward))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})),[units,lga]);
  const filteredUnits=useMemo(()=>units.filter(unit=>unit.lga===lga&&unit.ward===ward),[units,lga,ward]);
  const selectedUnit=units.find(unit=>String(unit.id)===unitId);
  const partySum=parties.reduce((sum,party)=>sum+(Number(partyVotes[party.acronym])||0),0);
  const partiesRecorded=parties.filter(party=>(partyVotes[party.acronym]??"").trim()!=="").length;
  function updatePartyVotes(index:number,value:string){const party=parties[index];if(!party)return;setPartyVotes(current=>({...current,[party.acronym]:value}));}
  function showNextParty(){setError("");const party=parties[currentPartyIndex];if(party&&(partyVotes[party.acronym]??"")==="")setPartyVotes(current=>({...current,[party.acronym]:"0"}));setCurrentPartyIndex(index=>Math.min(parties.length-1,index+1));}

  useEffect(()=>{void fetch(`${API}/api/public-result-reports/options`).then(async response=>{if(!response.ok)throw new Error(await errorMessage(response));return response.json()}).then(data=>{
    const active=data.elections||[];setElections(active);setElectionId(active.length===1?String(active[0].id):"");setUnits(data.polling_units||[]);setParties(data.parties||[]);
  }).catch(caught=>setError(caught instanceof Error?caught.message:"Result submission is temporarily unavailable.")).finally(()=>setLoading(false));},[]);

  async function loadReports(eid=electionId,uid=unitId){
    if(!eid||!uid){setReports([]);return}
    try{const query=new URLSearchParams({election_id:eid,polling_unit_id:uid});const response=await fetch(`${API}/api/public-result-reports?${query}`);if(!response.ok)throw new Error(await errorMessage(response));setReports((await response.json()).reports||[])}catch{setReports([])}
  }
  useEffect(()=>{void loadReports()},[electionId,unitId]);

  async function chooseImage(image:File|null){
    setFile(null);setError("");setMessage("");
    if(!image)return;
    if(!["image/jpeg","image/png"].includes(image.type)){setError("Choose a JPEG or PNG image.");return;}
    if(image.size>50*1024*1024){setError("The sheet image must be 50 MB or smaller.");return;}
    let photo:File;
    try{photo=await preparePhoto(image);}
    catch{setError("Your phone would not let the app read this photo. Take a new photo or choose another.");return;}
    setFile(photo);setAccredited("");setValid("");setRejected("");
    setPartyVotes(Object.fromEntries(parties.map(party=>[party.acronym,""])));setCurrentPartyIndex(0);
  }

  // Names exactly which voter-figure box is empty or wrong.
  function figureError():string{
    const boxes:[string,string][]=[["Accredited Voters",accredited],["Valid Votes",valid],["Rejected Votes",rejected]];
    const empty=boxes.filter(([,value])=>value.trim()==="").map(([label])=>label);
    if(empty.length)return `Enter a value for ${empty.join(" and ")}.`;
    const wrong=boxes.find(([,value])=>!/^\d+$/.test(value));
    return wrong?`${wrong[0]} must be a whole number, 0 or more.`:"";
  }

  function goToPartyStep(){
    setError("");
    const problem=figureError();
    if(problem){setError(problem);return;}
    if(Number(valid)+Number(rejected)>Number(accredited)){
      setError("Valid and rejected votes cannot exceed accredited voters.");
      return;
    }
    setSubmissionStep(4);
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setMessage("");
    if(!file||!electionId||!unitId){setError("Choose an election, polling unit, and result-sheet image.");return}
    const problem=figureError();if(problem){setError(problem);return}
    if(parties.some(party=>{const value=(partyVotes[party.acronym]??"").trim();return value!==""&&!/^\d+$/.test(value)})){setError("Enter a nonnegative whole number for each party total, or leave it empty to record zero.");return}
    const normalized=Object.fromEntries(parties.map(party=>[party.acronym,Number((partyVotes[party.acronym]??"").trim()||0)]));
    if(Object.values(normalized).reduce((sum,votes)=>sum+votes,0)!==Number(valid)){setError("Party vote totals must add up to valid votes.");return}
    if(Number(valid)+Number(rejected)>Number(accredited)){setError("Valid and rejected votes cannot exceed accredited voters.");return}
    setSending(true);
    try{const body=new FormData();body.append("election_id",electionId);body.append("polling_unit_id",unitId);body.append("accredited_voters",accredited);body.append("valid_votes",valid);body.append("rejected_votes",rejected);body.append("party_results",JSON.stringify(normalized));body.append("file",file);let response=await fetch(`${API}/api/public-result-reports`,{method:"POST",body});if(response.status===428){const warning=await errorMessage(response);if(!window.confirm(`${warning}\n\nPress OK to send it anyway, or Cancel to choose another photo.`)){setError(warning);return}body.append("confirm_suspect","true");response=await fetch(`${API}/api/public-result-reports`,{method:"POST",body})}if(!response.ok)throw new Error(await errorMessage(response));const result=await response.json();if(result.verification_status==="held")window.alert(result.message);setDone({reference:result.id??null,election:elections.find(item=>String(item.id)===electionId)?.name||"",unitName:selectedUnit?.name||"",unitCode:selectedUnit?.code||"",accredited:Number(accredited),valid:Number(valid),rejected:Number(rejected),parties:Object.entries(normalized).map(([party,votes])=>({party,votes})),photo:file});setFile(null);setAccredited("");setValid("");setRejected("");setPartyVotes(Object.fromEntries(parties.map(party=>[party.acronym,"0"])));setCurrentPartyIndex(0);await loadReports();}
    catch(caught){setError(caught instanceof TypeError?`Could not reach the server. Check your internet connection and try again. (${caught.message})`:caught instanceof Error?caught.message:"Could not submit this sheet.")}finally{setSending(false)}
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-8 pb-28 text-slate-950 sm:px-6 md:pb-12"><div className="mx-auto max-w-5xl space-y-7">
    <header><PublicPageHeader className="mb-8"/><p className="mt-6 text-xs font-black uppercase tracking-[.18em] text-emerald-700">Community result reporting</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">{choosingUnit?"Find your polling unit":"Submit result sheet"}</h1><p className="mt-3 max-w-3xl leading-7 text-slate-600">{choosingUnit?"Find the polling unit whose result you want to report. No account is needed.":"Upload a photo of the result sheet, then enter the figures for each party manually. No account is needed."}</p></header>
    <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><AlertTriangle className="shrink-0" size={19}/><p>Enter the figures exactly as shown on the result sheet. Reports are public and marked unverified; they do not replace an assigned agent’s result or confirm an official result.</p></div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}{message&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">{message}</p>}
    {done?<SubmissionSuccess result={done} onAnother={()=>{setDone(null);changeUnit();}}/>:loading?<div className="rounded-2xl border bg-white p-10 text-center text-slate-500"><LoaderCircle className="mx-auto animate-spin"/></div>:choosingUnit?<section className="space-y-4"><div><p className="text-xs font-black uppercase tracking-widest text-emerald-700">Step 1 of 4</p><h2 className="mt-1 text-xl font-black">Find polling unit</h2><p className="mt-1 text-sm text-slate-600">Choose the election first, then find the polling unit you are reporting.</p></div><label className="block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold shadow-sm">Election<select required value={electionId} onChange={event=>setElectionId(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 p-3"><option value="">Select active election</option>{elections.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><SubmissionUnitFinder api={API} units={units} onSelect={selectUnit} onManual={()=>{setChoosingUnit(false);setSubmissionStep(1);}}/></section>:<form onSubmit={submit} className="space-y-6 rounded-3xl border bg-white p-5 shadow-sm sm:p-8">
      <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-emerald-700">Step {submissionStep} of 4</p><h2 className="text-xl font-black">{submissionStep===1?"Confirm polling unit":submissionStep===2?"Upload result sheet":submissionStep===3?"Voter figures":"Party results"}</h2></div><button type="button" disabled={sending} onClick={changeUnit} className="text-sm font-bold text-emerald-700 underline disabled:opacity-50">Change polling unit</button></div>
{submissionStep===1&&<>      <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-bold">Election<select required value={electionId} onChange={event=>setElectionId(event.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">Select active election</option>{elections.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {!selectedUnit&&<><label className="text-sm font-bold">Local government<select required value={lga} onChange={event=>{setLga(event.target.value);setWard("");setUnitId("");}} className="mt-2 w-full rounded-xl border p-3"><option value="">Select LGA</option>{lgas.map(item=><option key={item}>{item}</option>)}</select></label>
      <label className="text-sm font-bold">Ward<select required disabled={!lga} value={ward} onChange={event=>{setWard(event.target.value);setUnitId("");}} className="mt-2 w-full rounded-xl border p-3"><option value="">Select ward</option>{wards.map(item=><option key={item}>{item}</option>)}</select></label>
      <label className="text-sm font-bold">Polling unit<select required disabled={!ward} value={unitId} onChange={event=>setUnitId(event.target.value)} className="mt-2 w-full rounded-xl border p-3"><option value="">Select polling unit</option>{filteredUnits.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label></>}</div>
      {selectedUnit&&<div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"><p className="font-black">Polling unit already filled</p><p className="mt-1"><strong>{selectedUnit.name}</strong> · {selectedUnit.code}</p><p className="mt-1">{selectedUnit.ward} · {selectedUnit.lga}, Rivers State</p></div>}
<div className="mt-5 flex justify-end"><button type="button" disabled={!electionId||!unitId} onClick={()=>setSubmissionStep(2)} className="rounded-xl bg-emerald-700 px-6 py-3 font-black text-white disabled:opacity-40">Next: Upload result sheet <ChevronRight className="ml-1 inline" size={18}/></button></div></>}
      {submissionStep===2&&<>      <div className="rounded-2xl border bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3"><FileImage size={34} className="shrink-0 text-emerald-700"/><div><p className="text-xs font-black uppercase tracking-wider text-slate-500">Polling unit sheet · EC8A</p><p className="font-bold">{selectedUnit?.name||"Select your polling unit"}</p><p className="text-sm text-slate-600">Fit the whole sheet in the photo. Hold steady, in good light.</p></div></div>
      </div>
      <input ref={cameraRef} aria-label="Take a result sheet photo" type="file" accept="image/jpeg,image/png" capture="environment" onChange={event=>void chooseImage(event.target.files?.[0]||null)} className="sr-only"/>
      <input ref={galleryRef} aria-label="Choose result sheet from gallery" type="file" accept="image/jpeg,image/png" onChange={event=>void chooseImage(event.target.files?.[0]||null)} className="sr-only"/>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={()=>cameraRef.current?.click()} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-emerald-700 bg-white px-4 py-3 font-black text-emerald-700"><Camera size={20}/>{file?"Take it again":"Take a photo"}</button>
        <button type="button" onClick={()=>galleryRef.current?.click()} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-emerald-700 bg-white px-4 py-3 font-black text-emerald-700"><UploadCloud size={20}/>{file?"Choose another photo":"Choose from gallery"}</button>
      </div>
      {preview&&<div className="overflow-hidden rounded-2xl bg-slate-950"><img src={preview} alt="Selected polling-unit result sheet preview" className="mx-auto max-h-[65vh] w-full object-contain"/></div>}
      {file&&<div className="space-y-2 rounded-2xl border bg-white p-4 text-sm"><p className="text-xs font-black uppercase tracking-wider text-slate-500">Photo ready to upload</p><p className="flex items-center gap-2"><CheckCircle2 size={19} className="text-emerald-700"/> {file.name}</p><p className="text-slate-600">This photo will be saved with your manually entered figures.</p></div>}
      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><FileImage size={20} className="shrink-0"/> Your photo is stored as supporting evidence. Enter the figures below by reading the original sheet.</div>
      <p className="flex items-center justify-center gap-2 text-sm text-slate-600"><ShieldCheck size={17}/> Only take a photo when it is safe.</p>
<div className="mt-5 flex justify-between gap-3"><button type="button" onClick={()=>setSubmissionStep(1)} className="rounded-xl border px-5 py-3 font-bold">Back</button><button type="button" disabled={!file} onClick={()=>setSubmissionStep(3)} className="rounded-xl bg-emerald-700 px-6 py-3 font-black text-white disabled:opacity-40">Next: Voter figures <ChevronRight className="ml-1 inline" size={18}/></button></div></>}
      {submissionStep===3&&<>      {/* VOTER FIGURES — match the authenticated dashboard layout */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-5 text-lg font-semibold text-slate-900">Voter Figures</h2>
        <div className="grid gap-5 md:grid-cols-3">
          {[{label:"Accredited Voters",value:accredited,setter:setAccredited},{label:"Valid Votes",value:valid,setter:setValid},{label:"Rejected Votes",value:rejected,setter:setRejected}].map(field=><label key={field.label} className="block text-sm font-medium text-slate-700">{field.label}<input type="number" min="0" step="1" required value={field.value} onChange={event=>field.setter(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"/></label>)}
        </div>
      </section>
      <div className="mt-5 flex items-center justify-between gap-3"><button type="button" onClick={()=>setSubmissionStep(2)} className="rounded-xl border px-5 py-3 font-bold">Back to result sheet</button><button type="button" onClick={goToPartyStep} className="rounded-xl bg-emerald-700 px-6 py-3 font-black text-white">Next: Party results <ChevronRight className="ml-1 inline" size={18}/></button></div></>}
      {submissionStep===4&&<>      {/* PARTY RESULTS — one party at a time, like the dashboard */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5"><h2 className="text-lg font-semibold text-slate-900">Political Party Votes</h2><p className="mt-1 text-sm text-slate-500">Enter votes for one party, then select Next to continue.</p></div>
        {parties.length===0?<p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Loading the INEC registered-party list…</p>:<div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:p-6">
          <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true"><div className="h-full rounded-full bg-slate-700 transition-all" style={{width:`${((currentPartyIndex+1)/parties.length)*100}%`}}/></div>
          <div className="flex items-center gap-4">
            <PartyLogo party={parties[currentPartyIndex]?.acronym} name={parties[currentPartyIndex]?.name} className="h-16 w-16 sm:h-20 sm:w-20"/>
            <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Party {currentPartyIndex+1} of {parties.length}</p><h3 className="mt-2 text-3xl font-black text-slate-950">{parties[currentPartyIndex]?.acronym}</h3><p className="mt-1 text-sm font-medium text-slate-700">{parties[currentPartyIndex]?.name}</p></div>
          </div>
          <label className="mt-6 block text-sm font-semibold text-slate-700">Number of votes
            <input key={currentPartyIndex} autoFocus type="number" min="0" step="1" aria-label={`${parties[currentPartyIndex]?.acronym} votes`} placeholder="Leave empty to record 0" value={partyVotes[parties[currentPartyIndex]?.acronym]??""} onChange={event=>updatePartyVotes(currentPartyIndex,event.target.value)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();showNextParty();}}} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-4 text-xl font-bold outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"/>
          </label>
          <div className="mt-5 flex justify-between gap-3">
            <button type="button" disabled={currentPartyIndex===0} onClick={()=>setCurrentPartyIndex(index=>Math.max(0,index-1))} className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40"><ChevronLeft size={17}/> Back</button>
            <button type="button" onClick={showNextParty} className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-900">{currentPartyIndex===parties.length-1?"Finish":"Next"}{currentPartyIndex<parties.length-1&&<ChevronRight size={17}/>}</button>
          </div>
        </div>}
        <p className="mt-3 text-xs text-slate-500">Enter one party at a time. Select Next with an empty field to record zero automatically.</p>
        <div className="mt-6 rounded-xl bg-slate-50 p-4"><div className="flex justify-between text-sm"><span>Total Party Votes</span><strong>{partySum.toLocaleString("en-NG")}</strong></div><div className="mt-2 flex justify-between text-sm"><span>Valid Votes</span><strong>{Number(valid||0).toLocaleString("en-NG")}</strong></div><p className="mt-2 text-xs text-slate-500">{partiesRecorded} of {parties.length} party totals entered. Empty party fields count as 0 when you submit.</p><p className={`mt-3 text-sm font-bold ${partySum===Number(valid)?"text-emerald-700":"text-amber-700"}`}>Party votes {partySum===Number(valid)?"match":"do not match"} valid votes.</p></div>
      </section>
      <div className="mt-5 flex items-center justify-between gap-3"><button type="button" onClick={()=>setSubmissionStep(3)} className="rounded-xl border px-5 py-3 font-bold">Back to voter figures</button></div><button disabled={sending||!elections.length||partySum!==Number(valid)} className="inline-flex w-full min-h-14 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-black text-white hover:bg-emerald-800 disabled:opacity-50">{sending?<LoaderCircle size={18} className="animate-spin"/>:<UploadCloud size={18}/>} {sending?"Saving report…":"Save result sheet and figures"}</button>
      </>}
    </form>}
    {!choosingUnit&&reports.length>0&&<section className="space-y-4"><div><h2 className="text-xl font-black">Other reports for this polling unit</h2><p className="text-sm text-slate-600">These public submissions are unverified. Similar figures show agreement between reports, not proof of accuracy.</p></div>{reports.map(report=>{const matching=reports.filter(other=>other.id!==report.id&&other.accredited_voters===report.accredited_voters&&other.valid_votes===report.valid_votes&&other.rejected_votes===report.rejected_votes&&Object.keys(report.party_results).every(party=>report.party_results[party]===other.party_results[party])).length;return <article key={report.id} className="rounded-2xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black uppercase text-amber-900">Unverified public report</span><p className="mt-2 text-xs text-slate-500">{new Date(report.submitted_at).toLocaleString("en-NG")}{matching>0&&<strong className="ml-2 text-emerald-700">Matches {matching} other report{matching===1?"":"s"}</strong>}</p></div><a href={`${API}${report.source_url}`} target="_blank" rel="noreferrer" className="font-bold text-emerald-700 underline">View sheet</a></div><div className="mt-4 grid gap-2 text-sm sm:grid-cols-3"><p>Accredited: <strong>{report.accredited_voters.toLocaleString()}</strong></p><p>Valid: <strong>{report.valid_votes.toLocaleString()}</strong></p><p>Rejected: <strong>{report.rejected_votes.toLocaleString()}</strong></p></div><div className="mt-3 flex flex-wrap gap-2">{Object.entries(report.party_results).filter(([,votes])=>votes>0).map(([party,votes])=><span key={party} className="rounded-lg bg-slate-100 px-2 py-1 text-xs">{party}: {votes.toLocaleString()}</span>)}</div></article>})}</section>}
    {!loading&&!elections.length&&<p className="rounded-xl border bg-white p-5 text-sm text-slate-600">There is no active Rivers State election open for public result submissions.</p>}
  </div><PublicMobileNav/></main>;
}
