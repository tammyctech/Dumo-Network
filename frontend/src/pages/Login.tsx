import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, LoaderCircle, LockKeyhole, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useBranding } from "../context/branding";
import { MfaRequiredError, verifyAdministratorMfa } from "../services/api";

export default function Login(){
 const navigate=useNavigate();const {login,user,token}=useAuth();
 const branding=useBranding();
 const [identifier,setIdentifier]=useState(""),[password,setPassword]=useState(""),[showPassword,setShowPassword]=useState(false),[error,setError]=useState(""),[loading,setLoading]=useState(false),[mfaChallenge,setMfaChallenge]=useState(""),[mfaCode,setMfaCode]=useState("");
 async function handleSubmit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(loading)return;setError("");setLoading(true);try{if(mfaChallenge){await verifyAdministratorMfa(mfaChallenge,mfaCode);window.location.assign("/dashboard");return}await login(identifier.trim(),password);navigate("/dashboard",{replace:true})}catch(err){if(err instanceof MfaRequiredError){setMfaChallenge(err.challengeToken);setError("")}else setError(err instanceof Error?err.message:"Unable to sign in. Please try again.")}finally{setLoading(false)}}
 if(user&&token)return <Navigate to={user.must_change_password?"/change-password":"/dashboard"} replace/>;
 return <main className="auth-screen grid min-h-screen place-items-center bg-slate-100 px-4 py-8">
  <section aria-labelledby="login-heading" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
    <h1 id="login-heading" className="text-3xl font-bold text-slate-950">{branding.login_heading}</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">{branding.login_description}</p>
     {error&&<div role="alert" className="mt-6 flex gap-3 rounded-2xl border border-red-200 bg-red-50 p-4"><AlertCircle size={20} className="mt-0.5 shrink-0 text-red-600"/><div><p className="text-sm font-bold text-red-900">Sign-in unsuccessful</p><p className="mt-1 text-sm text-red-700">{error}</p></div></div>}
     <form onSubmit={handleSubmit} className="mt-8 space-y-5">{mfaChallenge?<label className="block text-sm font-bold text-slate-800">Authenticator or recovery code<input autoFocus required inputMode="numeric" autoComplete="one-time-code" className="input mt-2" value={mfaCode} onChange={e=>setMfaCode(e.target.value)} placeholder="123456"/></label>:<><label className="block text-sm font-bold text-slate-800" htmlFor="identifier">Email address or phone number<div className="relative mt-2"><UserRound size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"/><input id="identifier" name="identifier" type="text" autoCapitalize="none" spellCheck={false} autoComplete="username" required disabled={loading} value={identifier} onChange={e=>setIdentifier(e.target.value)} placeholder="name@example.com or 08012345678" className="h-14 w-full rounded-2xl border border-slate-200 bg-slate-50/70 pl-12 pr-4 font-normal text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-600 focus:bg-white focus:ring-4 focus:ring-sky-100"/></div></label>
      <label className="block text-sm font-bold text-slate-800" htmlFor="password"><span className="flex items-center justify-between"><span>Password</span><Link to="/forgot-password" className="text-xs font-bold text-sky-700 hover:text-sky-800">Forgot password?</Link></span><div className="relative mt-2"><LockKeyhole size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"/><input id="password" name="password" type={showPassword?"text":"password"} autoComplete="current-password" required disabled={loading} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" className="h-14 w-full rounded-2xl border border-slate-200 bg-slate-50/70 pl-12 pr-14 font-normal text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-600 focus:bg-white focus:ring-4 focus:ring-sky-100"/><button type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"Hide password":"Show password"} className="absolute right-4 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700">{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></label>
      </>}
      <button disabled={loading} className="group flex h-14 w-full items-center justify-center gap-3 rounded-2xl bg-[#005b8f] px-5 text-sm font-black text-white shadow-lg shadow-sky-900/15 transition hover:-translate-y-0.5 enabled:hover:bg-[#0000ff] hover:shadow-xl disabled:translate-y-0 disabled:opacity-60">{loading?<><LoaderCircle size={19} className="animate-spin"/>Verifying…</>:(mfaChallenge?"Verify and sign in":"Sign in securely")}</button></form>
  </section>
 </main>
}
