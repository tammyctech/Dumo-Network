import { useRef, useState } from "react";
import { LoaderCircle, MapPin, Navigation, Search } from "lucide-react";

type Unit = { id:number; code:string; name:string; lga:string; ward:string };
type Nearby = Unit & { distance_m:number; latitude:number; longitude:number; source:string; source_date:string };
type SearchResult = { units:Nearby[]; count:number; limited:boolean; accuracy_m:number; mapped_count:number; total_count:number };
type Props = { api:string; units:Unit[]; onSelect:(unit:Unit)=>void; onManual:()=>void };

export default function SubmissionUnitFinder({api,units,onSelect,onManual}:Props){
  const [result,setResult]=useState<SearchResult|null>(null);
  const [position,setPosition]=useState<{latitude:number;longitude:number;accuracy:number}|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState("");
  const [selectedUnit,setSelectedUnit]=useState<Unit|null>(null);
  const [savedUnit,setSavedUnit]=useState<Unit|null>(()=>{try{const raw=localStorage.getItem("polleye_saved_polling_unit");return raw?JSON.parse(raw) as Unit:null;}catch{return null;}});
  const sequence=useRef(0);
  const SEARCH_RADIUS_M = 500;
  const distance=(m:number)=>m<1000?`${m} m`:`${(m/1000).toFixed(1)} km`;
  const matching=units.filter(unit=>[unit.name,unit.code,unit.lga,unit.ward].join(" ").toLowerCase().includes(query.trim().toLowerCase())).slice(0,100);
  function choose(unit:Unit){setSelectedUnit(unit);}
  function saveUnit(){if(!selectedUnit)return;try{localStorage.setItem("polleye_saved_polling_unit",JSON.stringify(selectedUnit));setSavedUnit(selectedUnit);onSelect(selectedUnit);}catch{setError("This browser could not save your polling unit. Please allow site storage and try again.");}}

  async function search(coords:{latitude:number;longitude:number;accuracy:number},request:number){
    try{
      const response=await fetch(`${api}/api/nearby-polling-units/search`,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,radius_km:SEARCH_RADIUS_M/1000})});
      if(!response.ok)throw new Error(response.status===422?"Your location is outside the supported area or has insufficient accuracy. Try again in Rivers State.":"Nearby polling units are temporarily unavailable. You can still choose manually.");
      const data=await response.json() as SearchResult;
      if(request===sequence.current)setResult(data);
    }catch(e){if(request===sequence.current)setError(e instanceof Error?e.message:"Unable to search nearby polling units.");}
    finally{if(request===sequence.current)setBusy(false);}
  }
  function locate(){
    const request=++sequence.current;
    setBusy(true);setError("");setResult(null);
    if(!navigator.geolocation){setError("Location is not supported on this device. Choose manually below.");setBusy(false);return;}
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(request!==sequence.current)return;
      const next={latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy};
      setPosition(next);void search(next,request);
    },e=>{if(request!==sequence.current)return;setError(e.code===1?"Location permission was denied. Enable location in your browser and try again, or choose manually.":"Could not get your location. Turn on GPS and try again, or choose manually.");setBusy(false);},{enableHighAccuracy:true,timeout:30000,maximumAge:0});
  }
  return <section aria-label="Find polling unit" className="space-y-5 rounded-3xl border bg-white p-5 shadow-sm sm:p-8">
    <div className="flex items-start gap-4"><span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><MapPin size={28}/></span><div><h2 className="text-2xl font-black">Find my polling unit</h2><p className="mt-1 text-sm leading-6 text-slate-600">Use your phone’s location to find polling units within a fixed 500 m radius in Rivers State, then select the unit whose result sheet you are reporting.</p></div></div>
    <button type="button" disabled={busy} onClick={locate} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-black text-white hover:bg-emerald-800 disabled:opacity-60">{busy?<LoaderCircle size={20} className="animate-spin"/>:<Navigation size={20}/>} {busy?"Finding nearby polling units…":position?"Use my location again":"Use my current location"}</button>
    {savedUnit&&<button type="button" onClick={()=>choose(savedUnit)} className="w-full rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left"><span className="block text-xs font-black uppercase tracking-wider text-emerald-800">Your saved polling unit</span><strong className="mt-1 block">{savedUnit.name}</strong><span className="mt-1 block text-sm text-slate-600">{savedUnit.code} · {savedUnit.ward} · {savedUnit.lga}</span></button>}
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {result&&<div className="space-y-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-black">Nearby polling units ({result.count})</h3><span className="text-xs text-slate-600">GPS accuracy: ±{Math.round(result.accuracy_m)} m</span></div><p className="text-xs text-slate-500">{result.mapped_count.toLocaleString()} of {result.total_count.toLocaleString()} registered units have mapped coordinates.</p>
      {result.units.length===0?<p className="rounded-xl bg-slate-50 p-4 text-sm">No mapped polling units found within the 500 m radius. Choose manually below.</p>:<div className="max-h-[32rem] space-y-3 overflow-y-auto">{result.units.map(unit=><button key={unit.id} type="button" onClick={()=>choose(unit)} aria-pressed={selectedUnit?.id===unit.id} className={`w-full rounded-xl border p-4 text-left ${selectedUnit?.id===unit.id?"border-emerald-600 bg-emerald-50 ring-2 ring-emerald-200":"hover:border-emerald-300 hover:bg-emerald-50"}`}><span className="flex flex-wrap justify-between gap-2"><strong>{unit.name}</strong><span className="text-sm font-bold text-emerald-700">{distance(unit.distance_m)}</span></span><span className="mt-1 block text-sm text-slate-600">{unit.code} · {unit.ward} · {unit.lga}</span>{selectedUnit?.id===unit.id&&<span className="mt-2 block text-xs font-black text-emerald-800">Selected</span>}</button>)}</div>}
      {result.limited&&<p className="text-xs text-slate-500">Showing the nearest 100 results. </p>}
      {result.mapped_count<result.total_count&&<p className="text-xs text-slate-500">{(result.total_count-result.mapped_count).toLocaleString()} units do not yet have mapped coordinates from the source dataset. They remain available through manual search below.</p>}
    </div>}
    <div className="border-t pt-5"><h3 className="font-black">Or find your unit manually</h3><label className="relative mt-3 block"><Search size={18} className="absolute left-3 top-3.5 text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by unit name, code, ward or LGA" aria-label="Search polling units manually" className="w-full rounded-xl border py-3 pl-10 pr-3 text-sm"/></label>
      {query.trim()&&<div className="mt-2 max-h-72 space-y-2 overflow-y-auto">{matching.length?matching.map(unit=><button key={unit.id} type="button" onClick={()=>choose(unit)} aria-pressed={selectedUnit?.id===unit.id} className={`block w-full rounded-lg border p-3 text-left text-sm ${selectedUnit?.id===unit.id?"border-emerald-600 bg-emerald-50":"hover:bg-emerald-50"}`}><strong>{unit.name}</strong><span className="mt-1 block text-slate-600">{unit.code} · {unit.ward} · {unit.lga}</span>{selectedUnit?.id===unit.id&&<span className="mt-1 block text-xs font-black text-emerald-800">Selected</span>}</button>):<p className="text-sm text-slate-600">No matching polling unit found.</p>}</div>}
      <button type="button" onClick={onManual} className="mt-3 text-sm font-bold text-emerald-700 underline">Choose by LGA and ward instead</button>
      {selectedUnit&&<div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-black uppercase tracking-wider text-emerald-800">Selected polling unit</p><p className="mt-1 font-black">{selectedUnit.name}</p><p className="mt-1 text-sm text-slate-700">{selectedUnit.code} · {selectedUnit.ward} · {selectedUnit.lga}</p><button type="button" onClick={saveUnit} className="mt-4 min-h-12 w-full rounded-xl bg-emerald-700 px-4 py-3 font-black text-white hover:bg-emerald-800">Save Unit</button><p className="mt-2 text-xs text-slate-600">Saved on this device. No account or login is required.</p></div>}
    </div>
  </section>;
}
