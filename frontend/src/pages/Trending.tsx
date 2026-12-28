import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Flame, Play, Plus, Radio, Share2, ShieldCheck, Upload, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Reel = { id: number; alias: string; caption: string; lga: string; ward: string; polling_unit: string; created_at: string; video_url: string; likes: number };
type Topic = { name: string; mentions: number };
type Post = { id: string; text: string; created_at?: string; likes: number; reposts: number; url: string };

export default function Trending() {
  const { isAuthenticated } = useAuth();
  const [tab, setTab] = useState<"reels" | "x">("reels");
  const [videos, setVideos] = useState<Reel[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [xMessage, setXMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [unitId, setUnitId] = useState("");
  const [units, setUnits] = useState<{id:number;name:string;code:string;lga:string;ward:string}[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const loadVideos = useCallback(async () => {
    try { const r = await fetch(`${API}/api/trending/videos`); const d = await r.json(); setVideos(d.videos || []); }
    catch { setError("Could not load community videos."); }
  }, []);
  const loadX = useCallback(async () => {
    try { const r = await fetch(`${API}/api/trending/x`); const d = await r.json(); setTopics(d.topics || []); setPosts(d.posts || []); setXMessage(d.message || ""); }
    catch { setXMessage("X conversations are temporarily unavailable."); }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadVideos(), loadX()]).finally(() => { if (active) setLoading(false); });
    const timer = window.setInterval(() => { void loadVideos(); void loadX(); }, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, [loadVideos, loadX]);

  useEffect(() => {
    if (tab !== "reels") return;
    const elements = Array.from(document.querySelectorAll<HTMLVideoElement>("[data-trending-reel]"));
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting) void video.play().catch(() => undefined);
        else video.pause();
      });
    }, { threshold: 0.65 });
    elements.forEach(video => observer.observe(video));
    return () => observer.disconnect();
  }, [tab, videos]);

  useEffect(() => {
    if (!uploadOpen || !isAuthenticated) return;
    fetch(`${API}/api/public-result-reports/options`).then(r => r.json()).then(d => setUnits(d.polling_units || [])).catch(() => setError("Could not load polling units."));
  }, [uploadOpen, isAuthenticated]);

  async function submitVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!file || !unitId) { setError("Choose a video and polling unit."); return; }
    const body = new FormData(); body.append("caption", caption); body.append("polling_unit_id", unitId); body.append("file", file);
    setUploading(true);
    try {
      const response = await fetch(`${API}/api/trending/videos`, { method: "POST", credentials: "include", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Upload failed.");
      setVideos(current => [data, ...current]); setUploadOpen(false); setCaption(""); setUnitId(""); setFile(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setUploading(false); }
  }

  return <main className="min-h-screen bg-slate-950 pb-16 text-white">
    <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/90 px-4 py-4 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between">
        <div className="flex items-center gap-3"><Link to="/" className="rounded-full p-2 hover:bg-white/10" aria-label="Back home"><ArrowLeft size={20}/></Link><div><p className="text-xs font-bold uppercase tracking-[.2em] text-teal-300">VoteWatch</p><h1 className="text-xl font-black">Trending</h1></div></div>
        <button onClick={() => { if (!isAuthenticated) { window.location.href = "/login"; return; } setUploadOpen(true); }} className="flex items-center gap-2 rounded-full bg-teal-400 px-4 py-2.5 text-sm font-bold text-slate-950"><Plus size={18}/> Upload</button>
      </div>
    </header>
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-6 grid grid-cols-2 gap-2 rounded-2xl bg-white/5 p-1">
        <button onClick={() => setTab("reels")} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold ${tab === "reels" ? "bg-teal-400 text-slate-950" : "text-slate-300"}`}><Play size={16}/> Polling Unit Reels</button>
        <button onClick={() => setTab("x")} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold ${tab === "x" ? "bg-teal-400 text-slate-950" : "text-slate-300"}`}><Flame size={16}/> X Conversations</button>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-500/15 p-3 text-sm text-rose-200">{error}</p>}
      {loading ? <p className="py-16 text-center text-slate-400">Loading trending updates…</p> : tab === "reels" ? (
        <section className="trending-reels mx-auto flex max-h-[calc(100dvh-190px)] max-w-md snap-y snap-mandatory flex-col gap-5 overflow-y-auto overscroll-contain pr-1">
          {videos.map(video => <article key={video.id} className="snap-start overflow-hidden rounded-3xl border border-white/10 bg-white/5 shadow-2xl">
            <div className="relative aspect-[9/14] max-h-[650px] bg-black">
              <video data-trending-reel src={video.video_url} controls muted playsInline loop preload="metadata" className="h-full w-full object-contain" aria-label={video.caption}/>
              <span className="absolute left-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs font-bold">For You</span>
              <div className="absolute bottom-3 left-3 right-3 pointer-events-none"><p className="text-sm font-bold drop-shadow">{video.alias}</p><p className="mt-1 text-xs text-white/80">{video.polling_unit} · {video.ward}, {video.lga}</p></div>
            </div>
            <div className="p-4"><p className="text-sm leading-6 text-slate-200">{video.caption}</p><p className="mt-3 flex items-center gap-2 text-xs text-slate-400"><ShieldCheck size={14}/> Community upload · Not independently verified</p><button onClick={() => navigator.share ? void navigator.share({title:"VoteWatch polling-unit video",url:window.location.origin+video.video_url}) : void navigator.clipboard.writeText(window.location.origin+video.video_url)} className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-teal-300"><Share2 size={14}/> Share</button></div>
          </article>)}
          {!videos.length && <div className="rounded-3xl border border-dashed border-white/20 p-12 text-center"><Radio className="mx-auto mb-3 text-teal-300" size={32}/><h2 className="font-bold">No videos yet</h2><p className="mt-2 text-sm text-slate-400">Be the first to share what is happening at a Rivers State polling unit.</p></div>}
        </section>
      ) : <section className="grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
        <div className="rounded-3xl border border-white/10 bg-white/5 p-5"><h2 className="flex items-center gap-2 text-lg font-black"><Flame className="text-orange-400"/> Trending hashtags</h2>{xMessage && <p className="mt-3 text-sm text-amber-200">{xMessage}</p>}{topics.map((topic,index)=><div key={topic.name} className="flex items-center justify-between border-b border-white/10 py-4"><div><p className="text-xs text-slate-500">#{index+1} · Rivers election conversation</p><p className="mt-1 font-bold">{topic.name}</p></div><span className="text-xs text-slate-400">{topic.mentions} mentions</span></div>)}{!topics.length && <p className="py-8 text-sm text-slate-400">Live hashtags will appear when X API access is connected.</p>}</div>
        <div className="space-y-3"><h2 className="text-lg font-black">Public posts on X</h2>{posts.map(post=><article key={post.id} className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="whitespace-pre-wrap text-sm leading-6 text-slate-200">{post.text}</p><div className="mt-4 flex items-center justify-between text-xs text-slate-400"><span>♥ {post.likes} · ↻ {post.reposts}</span><a href={post.url} target="_blank" rel="noreferrer" className="font-bold text-teal-300">View on X ↗</a></div></article>)}{!posts.length && <p className="rounded-2xl border border-white/10 p-6 text-sm text-slate-400">No public X posts are available right now.</p>}</div>
      </section>}
    </div>
    {uploadOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"><form onSubmit={submitVideo} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 text-slate-900 shadow-2xl">
      <div className="mb-5 flex items-center justify-between"><div><h2 className="text-xl font-black">Upload a polling-unit reel</h2><p className="mt-1 text-xs text-slate-500">Your public identity stays anonymous.</p></div><button type="button" onClick={() => setUploadOpen(false)} aria-label="Close upload" className="rounded-full p-2 hover:bg-slate-100"><X/></button></div>
      <label className="mb-2 block text-sm font-bold">Video (MP4, WebM or MOV · max 100 MB)</label><input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e => setFile(e.target.files?.[0] || null)} className="mb-4 block w-full text-sm"/>
      <label className="mb-2 block text-sm font-bold">Polling unit</label><select value={unitId} onChange={e=>setUnitId(e.target.value)} required className="mb-4 w-full rounded-xl border border-slate-300 p-3 text-sm"><option value="">Select polling unit</option>{units.map(unit=><option key={unit.id} value={unit.id}>{unit.lga} · {unit.ward} · {unit.name} ({unit.code})</option>)}</select>
      <label className="mb-2 block text-sm font-bold">Caption</label><textarea value={caption} onChange={e=>setCaption(e.target.value)} required minLength={3} maxLength={500} rows={3} placeholder="Describe what is happening. Avoid claims you cannot substantiate." className="mb-4 w-full rounded-xl border border-slate-300 p-3 text-sm"/>
      <p className="mb-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Do not upload videos showing voters' ballots, private information, children, or people who have not consented where consent is required. Your public alias is anonymous; VoteWatch retains account details privately for safety.</p>
      {error && <p role="alert" className="mb-3 text-sm text-rose-600">{error}</p>}
      <button disabled={uploading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 font-bold text-white disabled:opacity-50"><Upload size={17}/>{uploading ? "Uploading…" : "Publish anonymously"}</button>
    </form></div>}
  </main>;
}
