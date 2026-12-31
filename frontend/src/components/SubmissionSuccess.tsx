import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Eye, EyeOff } from "lucide-react";

export type SubmittedResult = {
  reference: number | null;
  election: string;
  unitName: string;
  unitCode: string;
  accredited: number;
  valid: number;
  rejected: number;
  parties: { party: string; votes: number }[];
  photo: File | null;
};

// Shown in place of the form once a result and its photo are saved.
export default function SubmissionSuccess({ result, onAnother }: { result: SubmittedResult; onAnother: () => void }) {
  const [open, setOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState("");
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: "center" }); }, []);
  useEffect(() => {
    if (!result.photo) return;
    const url = URL.createObjectURL(result.photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result.photo]);
  const parties = [...result.parties].sort((a, b) => b.votes - a.votes);
  const scored = parties.filter((row) => row.votes > 0);
  const zero = parties.length - scored.length;

  return <div ref={top} className="space-y-5">
    <div role="status" className="rounded-3xl border border-emerald-200 bg-emerald-50 p-8 text-center text-emerald-900">
      <CheckCircle2 size={52} className="mx-auto text-emerald-600" aria-hidden="true" />
      <h2 className="mt-3 text-2xl font-black">Result submitted successfully</h2>
      <p className="mt-2 text-sm">{result.reference ? `Submission #${result.reference}. ` : ""}It is unofficial until verified.</p>
    </div>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{result.election}</p>
      <h3 className="mt-1 text-lg font-bold text-slate-900">{result.unitName}</h3>
      <p className="text-sm text-slate-600">{result.unitCode}</p>
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-emerald-700 px-4 py-3 font-bold text-emerald-700">
        {open ? <EyeOff size={18} /> : <Eye size={18} />}{open ? "Hide uploaded result" : "View uploaded result"}
      </button>
      {open && <div className="mt-4 space-y-4">
        <dl className="grid grid-cols-3 gap-2 text-center">{[["Accredited", result.accredited], ["Valid", result.valid], ["Rejected", result.rejected]].map(([label, value]) =>
          <div key={label} className="rounded-xl border border-slate-200 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="text-xl font-black text-slate-900">{value.toLocaleString()}</dd></div>)}</dl>
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">{scored.map((row) =>
          <li key={row.party} className="flex justify-between px-4 py-2 text-slate-900"><span className="font-bold">{row.party}</span><span>{row.votes.toLocaleString()}</span></li>)}</ul>
        {zero > 0 && <p className="text-xs text-slate-500">{zero} other {zero === 1 ? "party has" : "parties have"} 0 votes.</p>}
        {photoUrl && <img src={photoUrl} alt="Uploaded result sheet" className="mx-auto max-h-[70vh] w-full rounded-xl object-contain" />}
      </div>}
    </section>
    <button type="button" onClick={onAnother} className="w-full rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white">Submit another result</button>
  </div>;
}
