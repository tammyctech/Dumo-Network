import {useRef,useState} from "react";
const API_URL=import.meta.env.DEV?(import.meta.env.VITE_API_URL||"http://127.0.0.1:8000").replace(/\/$/,""):"";
import {Link} from "react-router-dom";

type Unit={id:number;code:string;name:string;lga:string;ward:string;latitude:number;longitude:number;distance_m:number;source:string;source_date:string};
type Response={units:Unit[];count:number;limited:boolean;accuracy_m:number;mapped_count:number;total_count:number};
export default function FindPollingUnit(){
 const [data,setData]=useState<Response|null>(null);
 const [position,setPosition]=useState<GeolocationCoordinates|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [radius,setRadius]=useState("0.5");
 const sequence=useRef(0);
 async function locate(){
  const request=++sequence.current;setBusy(true);setError("");setData(null);
  if(!navigator.geolocation){setError("Location is not supported on this device.");setBusy(false);return;}
  navigator.geolocation.getCurrentPosition(async ({coords})=>{
   if(request!==sequence.current)return;
   setPosition(coords);
   try{
    const res=await fetch(API_URL+"/api/nearby-polling-units/search",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,radius_km:Number(radius)})});
    if(!res.ok)throw new Error(res.status===422?"Your location is outside the supported search area or has insufficient GPS accuracy. Try again in Rivers State.":"Nearby polling units are temporarily unavailable. Please try again.");
    const result=await res.json() as Response;if(request===sequence.current)setData(result);
   }catch(e){if(request===sequence.current)setError(e instanceof Error?e.message:"Unable to search nearby polling units.");}finally{if(request===sequence.current)setBusy(false);}
  },e=>{if(request!==sequence.current)return;setError(e.code===1?"Location permission was denied. Enable it in your browser settings and try again.":"Unable to get your location. Turn on GPS and try again.");setBusy(false);},{enableHighAccuracy:true,timeout:30000,maximumAge:0});
 }
 function distance(m:number){return m<1000?m+" m":(m/1000).toFixed(1)+" km";}
 return <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900"><div className="mx-auto max-w-3xl"><Link to="/" className="text-sm font-semibold text-emerald-700">← Back to home</Link><h1 className="mt-6 text-3xl font-bold">Find My Polling Unit</h1><p className="mt-2 text-slate-600">Discover polling units near your current location in Rivers State.</p><div className="mt-6 rounded-2xl border bg-white p-5 shadow-sm"><label className="block text-sm font-semibold">Search radius<select className="ml-3 rounded-lg border p-2" value={radius} onChange={e=>setRadius(e.target.value)}><option value="0.1">100 m</option><option value="0.2">200 m</option><option value="0.3">300 m</option><option value="0.4">400 m</option><option value="0.5">500 m</option></select></label><button disabled={busy} onClick={()=>void locate()} className="mt-4 w-full rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-60">{busy?"Finding your location…":"Use my current location"}</button><p className="mt-3 text-xs text-slate-500">Your location is used for this search only. Nearby does not mean you are registered to vote there.</p></div>{error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}{position&&<p className="mt-4 text-sm text-slate-600">GPS accuracy: ±{Math.round(position.accuracy)} m</p>}{data&&<section className="mt-6"><h2 className="text-xl font-bold">Nearby polling units ({data.count})</h2><p className="mt-1 text-xs text-slate-500">{data.mapped_count.toLocaleString()} of {data.total_count.toLocaleString()} registered units have mapped coordinates.</p>{data.units.length===0?<p className="mt-3">No mapped polling units found within {Number(radius)*1000} m. Use manual search on the submit result page or check the official INEC locator below.</p>:<div className="mt-3 space-y-3">{data.units.map(u=><article key={u.id} className="rounded-xl border bg-white p-4"><h3 className="font-bold">{u.name}</h3><p className="mt-1 text-sm text-slate-600">{u.lga} · {u.ward} · {u.code}</p><p className="mt-2 font-semibold text-emerald-700">{distance(u.distance_m)} straight-line distance</p><a className="mt-3 inline-block text-sm font-bold text-emerald-700" target="_blank" rel="noreferrer" href={"https://www.google.com/maps/dir/?api=1&destination="+u.latitude+","+u.longitude+"&travelmode=walking"}>Get directions ↗</a><p className="mt-2 text-xs text-slate-500">Coordinate source: {u.source} ({u.source_date})</p></article>)}</div>}{data.limited&&<p>Showing the nearest 100 results.</p>}</section>}<a href="https://efloc.inecnigeria.org/" target="_blank" rel="noreferrer" className="mt-6 block text-sm font-semibold text-emerald-700">Confirm your assigned polling unit with INEC ↗</a></div></main>;
}
