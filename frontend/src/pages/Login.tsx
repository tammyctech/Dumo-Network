import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, ArrowUpRight, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useBranding } from "../context/branding";
import { MfaRequiredError, verifyAdministratorMfa } from "../services/api";

export default function Login() {
  const navigate = useNavigate();
  const { login, user, token } = useAuth();
  const branding = useBranding();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState("");
  const [mfaCode, setMfaCode] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      if (mfaChallenge) {
        await verifyAdministratorMfa(mfaChallenge, mfaCode);
        window.location.assign("/dashboard");
        return;
      }
      await login(identifier.trim(), password);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (err instanceof MfaRequiredError) {
        setMfaChallenge(err.challengeToken);
        setError("");
      } else {
        setError(err instanceof Error ? err.message : "Unable to sign in. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  if (user && token) {
    return <Navigate to={user.must_change_password ? "/change-password" : "/dashboard"} replace />;
  }

  return (
    <main className="relative min-h-[100dvh] overflow-hidden bg-[#f4f7fb] px-4 py-5 sm:px-6 sm:py-8">
      <div aria-hidden="true" className="pointer-events-none absolute -left-36 -top-40 h-[28rem] w-[28rem] rounded-full bg-sky-200/40 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -right-32 h-[32rem] w-[32rem] rounded-full bg-teal-100/60 blur-3xl" />

      <div className="relative mx-auto flex min-h-[calc(100dvh-2.5rem)] w-full max-w-6xl flex-col">
        <header className="flex items-center justify-between py-2">
          <Link to="/" aria-label="VoteWatch home" className="inline-flex items-center rounded-lg focus:outline-none focus:ring-4 focus:ring-sky-200">
            <img src="/logos/votewatch.svg" alt="VoteWatch" className="h-9 w-auto max-w-[180px] object-contain object-left" />
          </Link>
          <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-sky-300 hover:text-sky-800">
            <ArrowLeft size={14} /> Back to home
          </Link>
        </header>

        <div className="my-auto grid overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_28px_90px_-38px_rgba(15,35,65,0.28)] lg:min-h-[650px] lg:grid-cols-[0.92fr_1.08fr]">
          <aside className="relative isolate flex min-h-[220px] flex-col justify-between overflow-hidden bg-[#10243d] p-7 text-white sm:p-10 lg:min-h-[650px] lg:p-12">
            <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_15%_15%,rgba(20,184,166,0.22),transparent_34%),radial-gradient(circle_at_95%_90%,rgba(56,189,248,0.2),transparent_38%)]" />
            <div aria-hidden="true" className="absolute -right-24 top-24 -z-10 h-72 w-72 rounded-full border border-white/10" />
            <div aria-hidden="true" className="absolute -right-12 top-36 -z-10 h-48 w-48 rounded-full border border-white/10" />

            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-300/20 bg-teal-300/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-teal-200">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> Rivers State · Election monitoring
              </div>
              <h2 className="mt-7 max-w-lg text-3xl font-semibold leading-[1.12] tracking-tight sm:text-4xl lg:mt-12 lg:text-[2.8rem]">
                Clear information.<br />
                <span className="text-teal-300">Stronger public trust.</span>
              </h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-slate-300 sm:text-base">
                Access the VoteWatch monitoring workspace to follow submissions, review reports and support transparent election observation across Rivers State.
              </p>
            </div>

            <div className="mt-8 border-t border-white/10 pt-5">
              <Link to="/live-results" className="group inline-flex items-center gap-3 text-sm font-semibold text-white transition hover:text-teal-200">
                Explore public election updates
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 transition group-hover:border-teal-300/60 group-hover:bg-teal-300/10">
                  <ArrowUpRight size={16} />
                </span>
              </Link>
              <p className="mt-5 text-[11px] leading-5 text-slate-400">
                Public information is presented as unofficial agent-submitted data and should not be treated as certified election results.
              </p>
            </div>
          </aside>

          <section aria-labelledby="login-heading" className="flex items-center justify-center px-6 py-9 sm:px-12 sm:py-12 lg:px-16">
            <div className="w-full max-w-md">
              <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-800 ring-1 ring-sky-100">
                <ShieldCheck size={24} strokeWidth={1.8} />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-800">Secure account access</p>
              <h1 id="login-heading" className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-[2.15rem]">
                {branding.login_heading || "Welcome back"}
              </h1>
              <p className="mt-3 text-sm leading-6 text-slate-500">
                {branding.login_description || "Sign in with your registered email address or phone number to continue."}
              </p>

              {error && (
                <div role="alert" className="mt-6 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-rose-800">
                  <AlertCircle size={19} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">We couldn't sign you in</p>
                    <p className="mt-1 text-xs leading-5 text-rose-700">{error}</p>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                {mfaChallenge ? (
                  <label className="block text-sm font-semibold text-slate-700" htmlFor="mfa-code">
                    Authenticator or recovery code
                    <input
                      id="mfa-code"
                      autoFocus
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={mfaCode}
                      onChange={(event) => setMfaCode(event.target.value)}
                      placeholder="Enter your verification code"
                      className="mt-2 h-13 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm font-normal text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                    />
                  </label>
                ) : (
                  <>
                    <label className="block text-sm font-semibold text-slate-700" htmlFor="identifier">
                      Email address or phone number
                      <span className="relative mt-2 block">
                        <UserRound size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          id="identifier"
                          name="identifier"
                          type="text"
                          autoCapitalize="none"
                          spellCheck={false}
                          autoComplete="username"
                          required
                          disabled={loading}
                          value={identifier}
                          onChange={(event) => setIdentifier(event.target.value)}
                          placeholder="Enter your email or phone"
                          className="h-13 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-11 pr-4 text-sm font-normal text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-600 focus:bg-white focus:ring-4 focus:ring-sky-100 disabled:opacity-60"
                        />
                      </span>
                    </label>

                    <label className="block text-sm font-semibold text-slate-700" htmlFor="password">
                      <span className="flex items-center justify-between gap-3">
                        <span>Password</span>
                        <Link to="/forgot-password" className="text-xs font-semibold text-sky-800 hover:text-sky-950 hover:underline">Forgot password?</Link>
                      </span>
                      <span className="relative mt-2 block">
                        <LockKeyhole size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          id="password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          required
                          disabled={loading}
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder="Enter your password"
                          className="h-13 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-11 pr-12 text-sm font-normal text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-sky-600 focus:bg-white focus:ring-4 focus:ring-sky-100 disabled:opacity-60"
                        />
                        <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </span>
                    </label>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#075985] px-5 text-sm font-bold text-white shadow-lg shadow-sky-900/15 transition hover:-translate-y-0.5 hover:bg-[#06496b] hover:shadow-xl focus:outline-none focus:ring-4 focus:ring-sky-200 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? <><LoaderCircle size={18} className="animate-spin" /> Please wait…</> : (mfaChallenge ? "Verify and continue" : "Sign in to VoteWatch")}
                </button>
              </form>

              <div className="mt-8 flex items-start gap-3 border-t border-slate-100 pt-5">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-emerald-700" />
                <p className="text-xs leading-5 text-slate-500">
                  This area is for authorised monitoring personnel. Public election updates remain accessible without signing in.
                </p>
              </div>
            </div>
          </section>
        </div>

        <footer className="py-5 text-center text-[11px] font-medium tracking-wide text-slate-400">
          © {new Date().getFullYear()} VoteWatch · Rivers State, Nigeria
        </footer>
      </div>
    </main>
  );
}
