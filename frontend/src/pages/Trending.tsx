import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Flame, Play, Plus, Radio, Share2, ShieldCheck, Upload, X } from "lucide-react";
import BrandLogo from "../components/BrandLogo";
import ThemeToggle from "../components/ThemeToggle";

const API = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";
type Reel = { id: number; alias: string; caption: string; state: string; lga: string; created_at: string; video_url: string; likes: number };
const LGAS = ["Abua/Odual","Ahoada East","Ahoada West","Akuku-Toru","Andoni","Asari-Toru","Bonny","Degema","Eleme","Emohua","Etche","Gokana","Ikwerre","Khana","Obio/Akpor","Ogba/Egbema/Ndoni","Ogu/Bolo","Okrika","Omuma","Opobo/Nkoro","Oyigbo","Port Harcourt","Tai"];
type Topic = { name: string; mentions: number };
type Post = { id: string; text: string; created_at?: string; likes: number; reposts: number; url: string; author: string; username: string; avatar: string; replies: number; media: {type: string; url: string}[]; categories: string[] };

export default function Trending() {
  const [tab, setTab] = useState<"reels" | "x">("reels");
  const [videos, setVideos] = useState<Reel[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [xMessage, setXMessage] = useState("");
  const [xLga, setXLga] = useState("");
  const [category, setCategory] = useState("all");
  const [updatedAt, setUpdatedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [playbackMessage, setPlaybackMessage] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [lga, setLga] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const reelFeedRef = useRef<HTMLElement>(null);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);

  const loadVideos = useCallback(async () => {
    try { const r = await fetch(`${API}/api/trending/videos`); const d = await r.json(); setVideos(d.videos || []); }
    catch { setError("Could not load community videos."); }
  }, []);
  const loadX = useCallback(async () => {
    try { const r = await fetch(`${API}/api/trending/x?lga=${encodeURIComponent(xLga)}&category=${category}`); const d = await r.json(); setTopics(d.topics || []); setPosts(d.posts || []); setXMessage(d.message || ""); setUpdatedAt(d.updated_at || ""); }
    catch { setXMessage("X conversations are temporarily unavailable."); }
  }, [xLga, category]);

  useEffect(() => {
    let active = true;
    Promise.all([loadVideos(), loadX()]).finally(() => { if (active) setLoading(false); });
    const timer = window.setInterval(() => { void loadVideos(); void loadX(); }, 300000);
    return () => { active = false; window.clearInterval(timer); };
  }, [loadVideos, loadX]);

  useEffect(() => {
    const feed = reelFeedRef.current;
    if (tab !== "reels" || !feed) return;
    const elements = Array.from(feed.querySelectorAll<HTMLVideoElement>("[data-trending-reel]"));
    let disposed = false;
    const play = (video: HTMLVideoElement) => {
      if (disposed || document.hidden) return;
      activeVideoRef.current = video;
      video.preload = "auto";
      video.defaultMuted = true;
      video.muted = true;
      if (video.paused) void video.play().then(() => { if (!disposed && activeVideoRef.current === video) setPlaybackMessage(""); }).catch(() => { if (!disposed && activeVideoRef.current === video) setPlaybackMessage("Tap the video to play"); });
    };
    const pause = () => {
      elements.forEach(video => video.pause());
      activeVideoRef.current = null;
    };
    const selectNearest = () => {
      if (document.hidden) { pause(); return; }
      const bounds = feed.getBoundingClientRect();
      const center = (bounds.top + bounds.bottom) / 2;
      const nearest = elements.reduce<HTMLVideoElement | null>((best, video) => {
        const r = video.getBoundingClientRect();
        if (r.bottom <= bounds.top || r.top >= bounds.bottom) return best;
        if (!best) return video;
        const old = best.getBoundingClientRect();
        return Math.abs((r.top + r.bottom) / 2 - center) < Math.abs((old.top + old.bottom) / 2 - center) ? video : best;
      }, null);
      if (!nearest) return;
      if (nearest === activeVideoRef.current) return;
      pause();
      const index = elements.indexOf(nearest);
      if (elements[index + 1]) elements[index + 1].preload = "auto";
      elements.forEach(video => { if (video !== nearest) video.pause(); });
      play(nearest);
    };
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(selectNearest, { root: feed, threshold: [0, 0.5, 0.75] }) : null;
    elements.forEach(video => observer?.observe(video));
    feed.addEventListener("scroll", selectNearest, { passive: true });
    document.addEventListener("visibilitychange", selectNearest);
    const frame = requestAnimationFrame(selectNearest);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      feed.removeEventListener("scroll", selectNearest);
      document.removeEventListener("visibilitychange", selectNearest);
      pause();
    };
  }, [tab, videos, loading]);

  async function submitVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!file || !lga) { setError("Choose a video and LGA."); return; }
    const body = new FormData(); body.append("caption", caption); body.append("state", "Rivers"); body.append("lga", lga); body.append("file", file);
    setUploading(true);
    try {
      const response = await fetch(`${API}/api/trending/videos`, { method: "POST", credentials: "include", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Upload failed.");
      setVideos(current => [data, ...current]); setUploadOpen(false); setCaption(""); setLga(""); setFile(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setUploading(false); }
  }

  return <main className="min-h-screen bg-slate-50 pb-16 text-slate-900">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-4 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <Link to="/" aria-label="PollEye home" className="inline-flex min-w-0 items-center"><BrandLogo alt="PollEye Election Monitoring" className="h-10 w-44 max-w-[42vw] object-contain object-left"/></Link>
        <div className="flex items-center gap-2 sm:gap-4"><Link to="/" className="inline-flex whitespace-nowrap text-xs font-medium text-slate-600 transition hover:text-slate-950 sm:text-sm">Back to public site <ArrowUpRight size={15} className="ml-1 inline"/></Link><ThemeToggle/><button onClick={() => { setUploadOpen(true); }} className="flex items-center gap-2 shrink-0 rounded-full bg-teal-600 px-4 py-2.5 text-sm font-bold text-white"><Plus size={18}/> <span>Upload</span></button></div>
      </div>
    </header>
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-6 grid grid-cols-2 gap-2 rounded-2xl bg-white p-1">
        <button onClick={() => setTab("reels")} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold ${tab === "reels" ? "bg-teal-600 text-white" : "text-slate-600"}`}><Play size={16}/> Community Reels</button>
        <button onClick={() => setTab("x")} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold ${tab === "x" ? "bg-teal-600 text-white" : "text-slate-600"}`}><Flame size={16}/> X Conversations</button>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading ? <p className="py-16 text-center text-slate-600">Loading trending updates…</p> : tab === "reels" ? (
        <section ref={reelFeedRef}  className="trending-reels mx-auto h-[calc(100dvh-170px)] max-w-md snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none]">
          {videos.map(video => <article key={video.id} className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black sm:rounded-2xl">
            <div className="relative h-full w-full bg-black">
              <video data-trending-reel src={video.video_url} controls muted playsInline loop preload="metadata" onClick={e => { const v = e.currentTarget; if (v.paused) void v.play().then(() => setPlaybackMessage("")).catch(() => setPlaybackMessage("Video unavailable. Please try again.")); }} onPlay={() => setPlaybackMessage("")} onError={() => setPlaybackMessage("Video could not load. Try refreshing the feed.")} className="h-full w-full object-contain" aria-label={video.caption || `Community reel from ${video.lga}`}/>
              {playbackMessage && <button type="button" onClick={e => { const v = e.currentTarget.parentElement?.querySelector("video"); if (v) { activeVideoRef.current = v; void v.play().then(() => setPlaybackMessage("")).catch(() => setPlaybackMessage("Video unavailable. Please try again.")); } }} className="absolute inset-x-4 top-1/2 mx-auto w-fit rounded-full bg-black/80 px-5 py-3 text-sm font-bold text-white">{playbackMessage}</button>}
              <span className="absolute left-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs font-bold">For You</span>
              <div className="absolute bottom-16 left-3 right-3 pointer-events-none"><p className="text-sm font-bold drop-shadow">{video.alias}</p><p className="mt-1 text-xs text-white/80">{video.lga}, {video.state || "Rivers"} State</p></div>
            </div>
            <div className="absolute bottom-28 left-3 right-3 pointer-events-none"><p className="text-sm leading-6 text-white">{video.caption}</p><p className="mt-3 flex items-center gap-2 text-xs text-white"><ShieldCheck size={14}/> Community upload · Not independently verified</p><button onClick={() => navigator.share ? void navigator.share({title:"PollEye polling-unit video",url:window.location.origin+video.video_url}) : void navigator.clipboard.writeText(window.location.origin+video.video_url)} className="pointer-events-auto mt-3 inline-flex items-center gap-2 text-xs font-bold text-teal-300"><Share2 size={14}/> Share</button></div>
          </article>)}
          {!videos.length && <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center"><Radio className="mx-auto mb-3 text-teal-700" size={32}/><h2 className="font-bold">No videos yet</h2><p className="mt-2 text-sm text-slate-600">Be the first to share what is happening in your Rivers State LGA.</p></div>}
        </section>
      ) : <section className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="flex items-center gap-2 font-bold"><Flame className="text-orange-500"/> Election conversations</h2>
            <label className="mt-4 block text-sm font-medium">Filter by LGA</label>
            <select value={xLga} onChange={e=>setXLga(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="">All Rivers State</option>{LGAS.map(name=><option key={name}>{name}</option>)}</select>
            <div className="mt-3 flex items-center justify-between"><span className="text-xs text-slate-500">{updatedAt ? "Updated " + new Date(updatedAt).toLocaleString() : "Awaiting update"}</span><button onClick={()=>void loadX()} className="text-sm font-bold text-teal-700">Refresh</button></div>
            <p className="mt-3 text-xs text-slate-500">Public reports are not independently verified.</p>
            {xMessage && <p role="status" className="mt-3 text-sm text-amber-800">{xMessage}</p>}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="font-bold">Trending hashtags</h2><p className="mt-1 text-xs text-slate-500">Ranked within retrieved election posts</p>{topics.map((topic,index)=><div key={topic.name} className="flex justify-between border-b border-slate-100 py-3"><div><p className="text-xs text-slate-500">#{index+1}</p><p className="font-bold">{topic.name}</p></div><span className="text-xs text-slate-600">{topic.mentions} mentions</span></div>)}{!topics.length && <p className="py-4 text-sm text-slate-500">No trending topics available.</p>}</div>
        </div>
        <div className="space-y-3">
          <div className="flex gap-2 overflow-x-auto pb-2">{["all","election","results","inec","incidents","trending","media"].map(name=><button key={name} onClick={()=>setCategory(name)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium capitalize ${category===name?"bg-teal-700 text-white":"bg-white text-slate-700"}`}>{name}</button>)}</div>
          {posts.map(post=><article key={post.id} className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-3">{post.avatar && <img src={post.avatar} alt="" className="h-10 w-10 rounded-full"/>}<div className="min-w-0 flex-1"><p className="truncate font-bold">{post.author || "Public X post"}</p><p className="text-xs text-slate-500">@{post.username} · {post.created_at ? new Date(post.created_at).toLocaleString() : ""}</p></div><span className="font-bold">𝕏</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{post.text}</p>{post.media.map((m,i)=><img key={i} src={m.url} alt="Public post media preview" loading="lazy" className="mt-3 max-h-80 w-full rounded-xl object-contain"/>)}<div className="mt-4 flex items-center justify-between text-xs text-slate-600"><span>♡ {post.likes} · ↻ {post.reposts} · Replies {post.replies}</span><a href={post.url} target="_blank" rel="noreferrer" className="font-bold text-teal-700">View on X ↗</a></div></article>)}
          {!posts.length && <p className="rounded-2xl border border-slate-200 p-6 text-sm text-slate-500">No matching public posts are available right now.</p>}
        </div>
      </section>}
    </div>
    {uploadOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"><form onSubmit={submitVideo} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 text-slate-900 shadow-2xl">
      <div className="mb-5 flex items-center justify-between"><div><h2 className="text-xl font-black">Upload a reel</h2><p className="mt-1 text-xs text-slate-500"></p></div><button type="button" onClick={() => setUploadOpen(false)} aria-label="Close upload" className="rounded-full p-2 hover:bg-slate-100"><X/></button></div>
      <label className="mb-2 block text-sm font-bold">Video (MP4, WebM or MOV · max 100 MB)</label><input ref={fileRef} required type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e => setFile(e.target.files?.[0] || null)} className="mb-4 block w-full text-sm"/>
      <label className="mb-2 block text-sm font-bold">State</label><input value="Rivers State" readOnly className="mb-4 w-full rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm"/>
      <label className="mb-2 block text-sm font-bold">Local Government Area (LGA)</label><select value={lga} onChange={e=>setLga(e.target.value)} required className="mb-4 w-full rounded-xl border border-slate-300 p-3 text-sm"><option value="">Select LGA</option>{LGAS.map(name=><option key={name} value={name}>{name}</option>)}</select>
      <label className="mb-2 block text-sm font-bold">Caption (optional)</label><textarea value={caption} onChange={e=>setCaption(e.target.value)} maxLength={500} rows={3} placeholder="Describe what is happening. Avoid claims you cannot substantiate." className="mb-4 w-full rounded-xl border border-slate-300 p-3 text-sm"/>
      <p className="mb-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Do not upload videos showing voters' ballots, private information, children, or people who have not consented where consent is required. Your public alias is anonymous. The platform may retain technical request information for safety.</p>
      {error && <p role="alert" className="mb-3 text-sm text-rose-600">{error}</p>}
      <button disabled={uploading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 font-bold text-white disabled:opacity-50"><Upload size={17}/>{uploading ? "Uploading…" : "Publish anonymously"}</button>
    </form></div>}
  </main>;
}
