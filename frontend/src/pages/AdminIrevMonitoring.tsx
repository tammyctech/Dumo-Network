import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Activity, ExternalLink, FileSearch, Plus, RefreshCw, ShieldAlert, Save } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Source = {id:number;label:string;source_url:string;state:string;enabled:boolean;access_confirmed:boolean;check_interval_seconds:number;last_checked_at:string|null;last_status:string;last_error:string|null};
type Publication = {id:number;document_url:string;link_label:string|null;polling_unit_code:string|null;polling_unit_name:string|null;first_seen_at:string;extraction_status:string;mapping_status:string;votewatch_polling_unit_id:number|null;extraction_data:{party_results?:Record<string,number>;needs_human_review?:boolean;polling_unit_codes?:string[];polling_unit_code?:string;accredited_voters?:number|null;valid_votes?:number|null;rejected_votes?:number|null;reviewed_data?:{polling_unit_code?:string;party_results?:Record<string,number>;accredited_voters?:number;valid_votes?:number;rejected_votes?:number}}|null};
type CheckResult = {page_url:string;page_title:string|null;links_seen:number;pdf_links:number;new_publications:number;note:string};
type TestResult = {url:string;status:number|null;content_type:string;preview:string;error:string|null;recognised:boolean;units:number;with_sheet:number;samples:{code:string;name:string;sheet_url:string|null}[]};
const starterLinks=[
 "https://www.inecelectionresults.ng/elections/types/5f129a04df41d910dcdc1d51?type=gov",
 "https://www.inecelectionresults.ng/elections/6407de35ce35006e92182776/context/ward/lga/5f0f39a84d89fc3a883de36f",
 "https://www.inecelectionresults.ng/elections/6407de35ce35006e92182776/context/pus/lga/5f0f39a84d89fc3a883de36f/ward/5f0f3eca8f77bb3acad0ac32"
];

export default function AdminIrevMonitoring() {
 const {token}=useAuth();
 const [sources,setSources]=useState<Source[]>([]);
 const [publications,setPublications]=useState<Publication[]>([]);
 const [label,setLabel]=useState("Rivers IReV election results");
 const [url,setUrl]=useState(starterLinks[0]);
 const [loading,setLoading]=useState(false),[checking,setChecking]=useState<number|null>(null);
 const [error,setError]=useState(""),[notice,setNotice]=useState("");
 const [lastCheck,setLastCheck]=useState<CheckResult|null>(null),[termsConfirmed,setTermsConfirmed]=useState(false);
 const [reviewing,setReviewing]=useState<number|null>(null);
 const [test,setTest]=useState<TestResult|null>(null),[testing,setTesting]=useState(false);
 const [reviewCode,setReviewCode]=useState("");
 const [reviewParties,setReviewParties]=useState("{}");
 const [reviewAccredited,setReviewAccredited]=useState("");
 const [reviewValid,setReviewValid]=useState("");
 const [reviewRejected,setReviewRejected]=useState("");
 const [reviewNotes,setReviewNotes]=useState("");


 const request=useCallback(async(path:string,init:RequestInit={})=>{
  const response=await fetch(API+"/api/admin/irev-monitoring"+path,{
   ...init,headers:{Authorization:"Bearer "+token,...(init.headers||{})}
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(typeof data.detail==="string"?data.detail:"Request failed.");
  return data;
 },[token]);

 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const values=await Promise.all([request("/sources"),request("/publications?limit=100")]);
   setSources(values[0].sources||[]);setPublications(values[1].publications||[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load IReV monitoring.");}
  finally{setLoading(false);}
 },[request]);
 useEffect(()=>{void load();},[load]);

 async function addSource(event:FormEvent){
  event.preventDefault();setError("");setNotice("");
  try{
   const data=await request("/sources",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({label,source_url:url,state:"Rivers"})});
   setNotice(data.created?"IReV link saved. Select Check now to inspect its public page.":"This IReV link is already registered.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Could not save IReV link.");}
 }

 async function check(id:number){
  setChecking(id);setError("");setNotice("");
  try{
   const data:CheckResult=await request("/sources/"+id+"/check",{method:"POST"});
   setLastCheck(data);
   setNotice("Page checked: "+data.pdf_links+" PDF link(s), "+data.new_publications+" new publication(s) detected.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"IReV check failed.");}
  finally{setChecking(null);}
 }

 async function runTest(){
  setTesting(true);setError("");setTest(null);
  try{setTest(await request("/test-2023",{method:"POST"}));}
  catch(e){setError(e instanceof Error?e.message:"The 2023 test could not run.");}
  finally{setTesting(false);}
 }

 async function configure(source:Source,enabled:boolean){
  setError("");
  try{
   const data=await request("/sources/"+source.id+"/settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled,access_confirmed:enabled&&termsConfirmed,check_interval_seconds:300})});
   setNotice(enabled?(data.scheduler_enabled?"Scheduled checks enabled.":"Source enabled, but set IREV_MONITOR_ENABLED=true in the backend environment to run the scheduler."):"Scheduled monitoring paused.");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Unable to update monitoring settings.");}
 }

 function beginReview(item:Publication){
  const data=item.extraction_data?.reviewed_data||item.extraction_data||{};
  setReviewing(item.id);
  setReviewCode(data.polling_unit_code||item.polling_unit_code||"");
  setReviewParties(JSON.stringify(data.party_results||{},null,2));
  setReviewAccredited(String(data.accredited_voters??""));
  setReviewValid(String(data.valid_votes??""));
  setReviewRejected(String(data.rejected_votes??""));
  setReviewNotes("");
 }
 async function saveReview(id:number){
  setError("");setNotice("");
  try{
   const parties=JSON.parse(reviewParties);
   if(!parties||typeof parties!=="object"||Array.isArray(parties))throw new Error("Party figures must be a JSON object.");
   await request("/publications/"+id+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
    polling_unit_code:reviewCode,party_results:parties,
    accredited_voters:Number(reviewAccredited),valid_votes:Number(reviewValid),
    rejected_votes:Number(reviewRejected),notes:reviewNotes
   })});
   setNotice("Administrator review saved. Reviewed figures now appear on the public IReV feed as unverified source data.");
   setReviewing(null);await load();
  }catch(e){setError(e instanceof Error?e.message:"Could not save reviewed figures.");}
 }
 async function extract(id:number){
  setError("");
  try{await request("/publications/"+id+"/extract",{method:"POST"});setNotice("PDF processed. Extracted figures are proposals requiring human review.");await load();}
  catch(e){setError(e instanceof Error?e.message:"PDF extraction failed.");}
 }

 return <main className="mx-auto max-w-7xl space-y-6">
  <header className="flex flex-wrap items-start justify-between gap-4">
   <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Administrator · INEC public source</p><h1 className="mt-2 text-3xl font-black text-slate-950">IReV Live Monitor</h1><p className="mt-2 max-w-3xl text-sm text-slate-600">Check the actual election, LGA and polling-unit links you supplied. New PDF links are recorded, matched against PollEye polling-unit codes and OCR-processed where accessible.</p></div>
   <button onClick={()=>void load()} className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-3 font-bold"><RefreshCw size={16}/>Refresh</button>
  </header>
  {error&&<div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</div>}
  {notice&&<div role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}

  <section className="rounded-2xl border bg-white p-5 shadow-sm">
   <h2 className="text-xl font-black">Test IReV with 2023 results</h2>
   <p className="mt-1 text-sm text-slate-600">Asks IReV once for one Rivers ward from the 2023 governorship election. Nothing is saved.</p>
   <button type="button" disabled={testing} onClick={()=>void runTest()} className="mt-3 rounded-xl bg-slate-900 px-4 py-3 font-bold text-white">{testing?"Testing…":"Test IReV (2023)"}</button>
   {test&&<div className="mt-4 space-y-3 text-sm">
    <p className="font-bold">{test.recognised?"It works: "+test.units+" polling unit(s), "+test.with_sheet+" with a result sheet.":test.error||"IReV answered "+test.status+", but not with polling unit data."}</p>
    {test.samples.length>0&&<ul className="space-y-1">{test.samples.map((s,i)=><li key={i}>{s.code} {s.name} · {s.sheet_url?<a href={s.sheet_url} target="_blank" rel="noreferrer" className="text-emerald-700 underline">Open sheet</a>:"no sheet"}</li>)}</ul>}
    <label className="block text-xs font-semibold">IReV's answer (status {test.status??"none"}). Copy this if you need help with it.<textarea readOnly value={test.preview} rows={8} className="mt-1 w-full rounded-lg border bg-white p-2 font-mono text-xs"/></label>
   </div>}
  </section>

  <section className="grid gap-3 sm:grid-cols-3">
   <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">Saved IReV links</p><p className="mt-1 text-3xl font-black">{sources.length}</p></div>
   <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">PDF publications discovered</p><p className="mt-1 text-3xl font-black">{publications.length}</p></div>
   <div className="rounded-2xl border bg-white p-4"><p className="text-sm text-slate-500">Exact PollEye code matches</p><p className="mt-1 text-3xl font-black">{publications.filter(p=>p.mapping_status==="exact_code_match").length}</p></div>
  </section>

  <section className="rounded-2xl border bg-white p-5 shadow-sm">
   <h2 className="text-xl font-black">Add an IReV page</h2>
   <p className="mt-1 text-sm text-slate-600">These are the three historical examples you supplied. Replace the election URL when INEC publishes a new election. Different election identifiers are supported.</p>
   <div className="mt-3 flex flex-wrap gap-2">{starterLinks.map((item,i)=><button key={item} type="button" onClick={()=>{setUrl(item);setLabel(["Rivers election listing","Rivers LGA and ward listing","Bonny Court/Ada Allison polling units"][i]);}} className="rounded-lg border px-3 py-2 text-xs font-semibold text-slate-700">Use supplied link {i+1}</button>)}</div>
   <form onSubmit={addSource} className="mt-4 space-y-3">
    <label className="block text-sm font-semibold">Source label<input value={label} onChange={e=>setLabel(e.target.value)} required maxLength={160} className="mt-1 w-full rounded-xl border p-3"/></label>
    <label className="block text-sm font-semibold">INEC IReV URL<input type="url" value={url} onChange={e=>setUrl(e.target.value)} required className="mt-1 w-full rounded-xl border p-3 font-mono text-xs"/></label>
    <button disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 font-bold text-white"><Plus size={16}/>Save IReV link</button>
   </form>
  </section>

  <section className="rounded-2xl border bg-white p-5 shadow-sm">
   <div className="flex items-center gap-2"><Activity className="text-emerald-700"/><h2 className="text-xl font-black">Configured sources</h2></div>
   {sources.length===0?<p className="mt-3 text-sm text-slate-500">No IReV links saved yet.</p>:<div className="mt-4 space-y-3">{sources.map(source=><article key={source.id} className="rounded-xl border p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><h3 className="font-bold">{source.label}</h3><a href={source.source_url} target="_blank" rel="noreferrer" className="mt-1 block break-all text-xs text-emerald-700 underline">{source.source_url}</a><p className="mt-2 text-xs text-slate-500">Last check: {source.last_checked_at?new Date(source.last_checked_at).toLocaleString("en-NG"):"Never"} · Status: {source.last_status}{source.last_error?" · "+source.last_error:""}</p></div>
     <button disabled={checking===source.id} onClick={()=>void check(source.id)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold"><RefreshCw size={15}/>{checking===source.id?"Checking…":"Check now"}</button>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-3"><span className={source.enabled?"rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800":"rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800"}>{source.enabled?"Scheduled checks enabled":"Manual checks only"}</span><button onClick={()=>void configure(source,!source.enabled)} className="rounded-lg border px-3 py-2 text-xs font-bold">{source.enabled?"Pause scheduled checks":"Enable scheduled checks"}</button></div>
   </article>)}</div>}
   <label className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900"><input type="checkbox" checked={termsConfirmed} onChange={e=>setTermsConfirmed(e.target.checked)} className="mt-0.5"/><span>I have confirmed that automated checking of these public INEC pages is permitted by the applicable IReV terms or written authorisation. Scheduled checks also require IREV_MONITOR_ENABLED=true in the backend environment.</span></label>
  </section>

  {lastCheck&&<section className="rounded-2xl border bg-white p-5"><h2 className="font-black">Last page check</h2><p className="mt-2 text-sm">{lastCheck.page_title||lastCheck.page_url}</p><div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-lg bg-slate-50 p-3"><strong className="block text-xl">{lastCheck.links_seen}</strong><span className="text-xs text-slate-500">Links found</span></div><div className="rounded-lg bg-slate-50 p-3"><strong className="block text-xl">{lastCheck.pdf_links}</strong><span className="text-xs text-slate-500">PDF links</span></div><div className="rounded-lg bg-slate-50 p-3"><strong className="block text-xl">{lastCheck.new_publications}</strong><span className="text-xs text-slate-500">New records</span></div></div><p className="mt-3 text-xs text-amber-800">{lastCheck.note}</p></section>}

  <section className="rounded-2xl border bg-white p-5 shadow-sm">
   <div className="flex items-center gap-2"><FileSearch className="text-emerald-700"/><h2 className="text-xl font-black">Detected IReV result documents</h2></div>
   {publications.length===0?<p className="mt-3 text-sm text-slate-500">No public PDF links detected yet. Some IReV pages render result entries dynamically; those may require a separately authorised browser adapter.</p>:<div className="mt-4 space-y-3">{publications.map(item=><article key={item.id} className="rounded-xl border p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><h3 className="font-bold">{item.polling_unit_name||item.link_label||"IReV result document"}</h3><p className="mt-1 text-xs text-slate-500">{item.polling_unit_code||"Polling-unit code not found in link label"} · {item.mapping_status.replaceAll("_"," ")}</p><p className="mt-1 text-xs text-slate-500">First detected: {new Date(item.first_seen_at).toLocaleString("en-NG")} · Extraction: {item.extraction_status}</p><a href={item.document_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 underline"><ExternalLink size={13}/>Open original IReV document</a></div>
     {item.extraction_status!=="needs_human_review"&&<button onClick={()=>void extract(item.id)} className="rounded-lg border px-3 py-2 text-xs font-bold">Extract PDF</button>}
    </div>
    {item.extraction_data?.party_results&&<div className="mt-3 rounded-lg bg-amber-50 p-3"><p className="text-xs font-bold text-amber-900">{item.extraction_data?.reviewed_data?"Administrator-reviewed figures":"OCR proposal — human review required"}</p><div className="mt-2 flex flex-wrap gap-3 text-xs">{Object.entries(item.extraction_data.party_results).map(([party,votes])=><span key={party}><strong>{party}</strong> {votes.toLocaleString()}</span>)}</div></div>}
    {item.extraction_data?.reviewed_data&&<p className="mt-2 text-xs font-bold text-emerald-700">Admin-reviewed figures saved · still unofficial</p>}
    <button type="button" onClick={()=>beginReview(item)} className="mt-3 rounded-lg border px-3 py-2 text-xs font-bold">{item.extraction_data?.reviewed_data?"Edit reviewed figures":"Review / correct figures"}</button>
    {reviewing===item.id&&<div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
     <h4 className="font-bold">Administrator review</h4>
     <label className="block text-xs font-semibold">Polling-unit code<input value={reviewCode} onChange={e=>setReviewCode(e.target.value)} placeholder="32/08/16/006" className="mt-1 w-full rounded-lg border bg-white p-2 font-mono"/></label>
     <label className="block text-xs font-semibold">Party votes (JSON object)<textarea value={reviewParties} onChange={e=>setReviewParties(e.target.value)} rows={7} className="mt-1 w-full rounded-lg border bg-white p-2 font-mono text-xs"/></label>
     <div className="grid grid-cols-3 gap-2">
      <label className="text-xs font-semibold">Accredited<input type="number" min="0" value={reviewAccredited} onChange={e=>setReviewAccredited(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2"/></label>
      <label className="text-xs font-semibold">Valid votes<input type="number" min="0" value={reviewValid} onChange={e=>setReviewValid(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2"/></label>
      <label className="text-xs font-semibold">Rejected<input type="number" min="0" value={reviewRejected} onChange={e=>setReviewRejected(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2"/></label>
     </div>
     <label className="block text-xs font-semibold">Review notes<textarea value={reviewNotes} onChange={e=>setReviewNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border bg-white p-2"/></label>
     <div className="flex gap-2"><button type="button" onClick={()=>void saveReview(item.id)} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white"><Save size={14}/>Save review</button><button type="button" onClick={()=>setReviewing(null)} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold">Cancel</button></div>
    </div>}
   </article>)}</div>}
  </section>
  <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs leading-5 text-sky-900"><ShieldAlert className="mb-1 inline" size={15}/> This monitor checks links exposed in returned public HTML on approved INEC domains. It does not bypass login, CAPTCHA or other controls. OCR figures remain proposals for human review and are never silently written over agent submissions. JavaScript-rendered pages may need an additional permitted browser adapter.</div>
 </main>;
}
