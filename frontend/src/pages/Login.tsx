import ThemeToggle from "../components/ThemeToggle";
import BrandLogo from "../components/BrandLogo";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowUpRight, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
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
    <main className="min-h-[100dvh] bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-[1120px] flex-col">
        <header className="flex items-center justify-between border-b border-slate-200/80 pb-5">
          <Link to="/" aria-label="PollEye home" className="inline-flex items-center focus:outline-none focus:ring-2 focus:ring-teal-700 focus:ring-offset-4">
            <BrandLogo alt="PollEye" className="h-9 w-auto max-w-[180px] object-contain object-left" />
          </Link>
          <div className="flex items-center gap-3">
          <Link to="/" className="text-sm font-medium text-slate-600 transition hover:text-slate-950">
            Back to public site <ArrowUpRight size={15} className="ml-1 inline" />
          </Link>
          <ThemeToggle />
          </div>
        </header>

        <div className="flex flex-1 items-center justify-center py-10 sm:py-14">
          <div className="grid w-full max-w-[900px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_55px_-35px_rgba(15,23,42,0.35)] md:grid-cols-[1fr_1.05fr]">
            <aside className="hidden flex-col justify-between bg-white p-9 text-slate-800 md:flex lg:p-11">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-teal-400" />
                  Rivers State, Nigeria
                </div>
                <h2 className="mt-12 max-w-xs text-[27px] font-semibold leading-[1.25] tracking-tight">
                  Election monitoring. Clearer public information.
                </h2>
                <p className="mt-5 max-w-sm text-sm leading-7 text-slate-600">
                  A secure workspace for authorised monitoring personnel to manage field submissions, review activity and access election-monitoring reports.
                </p>
              </div>
              <div className="border-t border-slate-300 pt-5">
                <p className="text-xs leading-6 text-slate-500">
                  PollEye supports transparent observation. Information displayed on this platform is unofficial and does not replace results declared by the electoral authority.
                </p>
              </div>
            </aside>

            <section aria-labelledby="login-heading" className="flex items-center justify-center px-6 py-10 sm:px-10 lg:px-12 lg:py-12">
              <div className="w-full max-w-[380px]">
                <div className="mb-7">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Authorised access</p>
                  <h1 id="login-heading" className="mt-2 text-[28px] font-semibold tracking-tight text-slate-950">
                    {branding.login_heading || "Sign in to PollEye"}
                  </h1>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {branding.login_description || "Enter your account details to access the monitoring workspace."}
                  </p>
                </div>

                {error && (
                  <div role="alert" className="mb-5 flex gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-rose-800">
                    <AlertCircle size={18} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">Sign-in unsuccessful</p>
                      <p className="mt-1 text-xs leading-5 text-rose-700">{error}</p>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-5">
                  {mfaChallenge ? (
                    <label className="block text-sm font-medium text-slate-700" htmlFor="mfa-code">
                      Verification code
                      <input
                        id="mfa-code"
                        autoFocus
                        required
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={mfaCode}
                        onChange={(event) => setMfaCode(event.target.value)}
                        placeholder="Enter your authenticator or recovery code"
                        className="mt-2 h-12 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 focus:border-teal-700 focus:ring-2 focus:ring-teal-100"
                      />
                    </label>
                  ) : (
                    <>
                      <label className="block text-sm font-medium text-slate-700" htmlFor="identifier">
                        Email address or phone number
                        <span className="relative mt-2 block">
                          <UserRound size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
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
                            placeholder="Enter your email or phone number"
                            className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 hover:border-slate-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-100 disabled:opacity-60"
                          />
                        </span>
                      </label>

                      <label className="block text-sm font-medium text-slate-700" htmlFor="password">
                        <span className="flex items-center justify-between gap-3">
                          <span>Password</span>
                          <Link to="/forgot-password" className="text-xs font-semibold text-teal-800 hover:text-teal-950 hover:underline">Forgot password?</Link>
                        </span>
                        <span className="relative mt-2 block">
                          <LockKeyhole size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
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
                            className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 hover:border-slate-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-100 disabled:opacity-60"
                          />
                          <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700">
                            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                          </button>
                        </span>
                      </label>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? <><LoaderCircle size={17} className="animate-spin" /> Signing in…</> : (mfaChallenge ? "Verify and continue" : "Sign in")}
                  </button>
                </form>

                <div className="mt-7 border-t border-slate-200 pt-5">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0 text-slate-500" />
                    <p className="text-xs leading-5 text-slate-500">
                      This workspace is restricted to authorised monitoring personnel. Public election updates are available without an account.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>

        <footer className="flex flex-col items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-[11px] text-slate-500 sm:flex-row">
          <span>© {new Date().getFullYear()} PollEye. All rights reserved.</span>
          <span>Rivers State Election Monitoring Platform · PollEye</span>
        </footer>
      </div>
    </main>
  );
}
