import { useRef, useState } from "react";
import { LoaderCircle, MapPin, Navigation, Search } from "lucide-react";

type Unit = { id:number; code:string; name:string; lga:string; ward:string };
type Nearby = Unit & { distance_m:number; latitude:number; longitude:number; source:string; source_date:string };
type SearchResult = { units:Nearby[]; count:number; limited:boolean; accuracy_m:number; mapped_count:number; total_count:number };
type Props = { api:string; units:Unit[]; onSelect:(unit:Unit)=>void; onManual:()=>void };

export default function SubmissionUnitFinder({api,units,onSelect,onManual}:Props){
  const [radius,setRadius]=useState("5");
  const [result,setResult]=useState<SearchResult|null>(null);
  const [position,setPosition]=useState<{latitude:number;longitude:number;accuracy:number}|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState("");
  const sequence=useRef(0);
  const distance=(m:number)=>m<1000?`${m} m`:`${(m/1000).toFixed(1)} km`;
  const matching=units.filter(unit=>[unit.name,unit.code,unit.lga,unit.ward].join(" ").toLowerCase().includes(query.trim().toLowerCase())).slice(0,100);

  async function search(coords:{latitude:number;longitude:number;accuracy:number},km:string,request:number){
    try{
      const response=await fetch(`${api}/api/nearby-polling-units/search`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,radius_km:Number(km)})});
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
      setPosition(next);void search(next,radius,request);
    },e=>{if(request!==sequence.current)return;setError(e.code===1?"Location permission was denied. Enable location in your browser and try again, or choose manually.":"Could not get your location. Turn on GPS and try again, or choose manually.");setBusy(false);},{enableHighAccuracy:true,timeout:30000,maximumAge:0});
  }
  function changeRadius(value:string){
    setRadius(value);
    if(position){const request=++sequence.current;setBusy(true);setError("");setResult(null);void search(position,value,request);}
  }
  return <section aria-label="Find polling unit" className="space-y-5 rounded-3xl border bg-white p-5 shadow-sm sm:p-8">
    <div className="flex items-start gap-4"><span className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><MapPin size={28}/></span><div><h2 className="text-2xl font-black">Find my polling unit</h2><p className="mt-1 text-sm leading-6 text-slate-600">Use your phone's location to find nearby polling units in Rivers State, then select the unit whose result sheet you are reporting.</p></div></div>
    <label className="block text-sm font-bold">Search radius<select value={radius} onChange={e=>changeRadius(e.target.value)} className="ml-3 rounded-lg border p-2">{[1,2,5,10,25].map(km=><option key={km} value={String(km)}>{km} km</option>)}</select></label>
    <button type="button" disabled={busy} onClick={locate} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-black text-white hover:bg-emerald-800 disabled:opacity-60">{busy?<LoaderCircle size={20} className="animate-spin"/>:<Navigation size={20}/>} {busy?"Finding nearby polling units…":position?"Use my location again":"Use my current location"}</button>
    <p className="text-xs leading-5 text-slate-500">Your location is used only for this search. Distance is straight-line, not walking distance. GPS and coordinate sources can be approximate; confirm the unit name and code on the result sheet.</p>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {result&&<div className="space-y-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-black">Nearby polling units ({result.count})</h3><span className="text-xs text-slate-600">GPS accuracy: ±{Math.round(result.accuracy_m)} m</span></div><p className="text-xs text-slate-500">{result.mapped_count.toLocaleString()} of {result.total_count.toLocaleString()} registered units have mapped coordinates.</p>
      {result.units.length===0?<p className="rounded-xl bg-slate-50 p-4 text-sm">No mapped polling units found within {radius} km. Increase the radius or choose manually below.</p>:<div className="max-h-[32rem] space-y-3 overflow-y-auto">{result.units.map(unit=><article key={unit.id} className="rounded-xl border p-4"><div className="flex flex-wrap justify-between gap-2"><h4 className="font-bold">{unit.name}</h4><span className="text-sm font-bold text-emerald-700">{distance(unit.distance_m)}</span></div><p className="mt-1 text-sm text-slate-600">{unit.code} · {unit.ward} · {unit.lga}</p><p className="mt-1 text-xs text-slate-500">Coordinate source / dataset snapshot: {unit.source} ({unit.source_date})</p><button type="button" onClick={()=>onSelect(unit)} className="mt-3 w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">Select this polling unit</button></article>)}</div>}
      {result.limited&&<p className="text-xs text-slate-500">Showing the nearest 100 results. Narrow the radius to see fewer units.</p>}
      {result.mapped_count<result.total_count&&<p className="text-xs text-slate-500">{(result.total_count-result.mapped_count).toLocaleString()} units do not yet have mapped coordinates from the source dataset. They remain available through manual search below.</p>}
    </div>}
    <div className="border-t pt-5"><h3 className="font-black">Or find your unit manually</h3><label className="relative mt-3 block"><Search size={18} className="absolute left-3 top-3.5 text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by unit name, code, ward or LGA" aria-label="Search polling units manually" className="w-full rounded-xl border py-3 pl-10 pr-3 text-sm"/></label>
      {query.trim()&&<div className="mt-2 max-h-72 space-y-2 overflow-y-auto">{matching.length?matching.map(unit=><button key={unit.id} type="button" onClick={()=>onSelect(unit)} className="block w-full rounded-lg border p-3 text-left text-sm hover:bg-emerald-50"><strong>{unit.name}</strong><span className="mt-1 block text-slate-600">{unit.code} · {unit.ward} · {unit.lga}</span></button>):<p className="text-sm text-slate-600">No matching polling unit found.</p>}</div>}
      <button type="button" onClick={onManual} className="mt-3 text-sm font-bold text-emerald-700 underline">Choose by LGA and ward instead</button>
    </div>
  </section>;
}
