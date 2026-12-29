import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Flame, Home, MapPin, Menu, Radio, ShieldCheck, UploadCloud, X } from "lucide-react";
import { useAuth } from "./context/AuthContext";

// Authentication
import { AuthProvider } from "./context/AuthContext";

// Route protection
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import SiteVisitTracker from "./components/SiteVisitTracker";
import SeoMetadata from "./components/SeoMetadata";

// Shared application layout
const AppLayout = lazy(() => import("./layouts/AppLayout"));

// Public pages
const Login = lazy(() => import("./pages/Login"));
const ActivateAgent = lazy(() => import("./pages/ActivateAgent"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const LiveResults = lazy(() => import("./pages/LiveResults"));
// Public Trending feed: keep this import on its own line for TypeScript.
const Trending = lazy(() => import("./pages/Trending"));
const PublicResultSubmission = lazy(() => import("./pages/PublicResultSubmission"));
const FindPollingUnit = lazy(() => import("./pages/FindPollingUnit"));
const PublicIncidentReport = lazy(() => import("./pages/PublicIncidentReport"));
const AgentApplicationForm = lazy(() => import("./pages/AgentApplicationForm"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

// Application pages
const Dashboard = lazy(() => import("./pages/Dashboard"));
const PollingUnits = lazy(() => import("./pages/PollingUnits"));
const Analytics = lazy(() => import("./pages/Analytics"));
const AgentResults = lazy(() => import("./pages/AgentResults"));
const ResultDetails = lazy(() => import("./pages/ResultDetails"));
const Settings = lazy(() => import("./pages/Settings"));
const Incidents = lazy(() => import("./pages/Incidents"));

// Administrator pages
const AdminElections = lazy(() => import("./pages/AdminElections"));
const WardManagement = lazy(() => import("./pages/WardManagement"));
const PollingUnitManagement = lazy(() => import("./pages/PollingUnitManagement"));
const UserManagement = lazy(() => import("./pages/UserManagement"));
const AgentAssignments = lazy(() => import("./pages/AgentAssignments"));
const AdminNotifications = lazy(() => import("./pages/AdminNotifications"));
const BulkAgentRegistration = lazy(() => import("./pages/BulkAgentRegistration"));
const MandatoryPasswordChange = lazy(() => import("./pages/MandatoryPasswordChange"));
const AdminAgentApplications = lazy(() => import("./pages/AdminAgentApplications"));
const AgentDataQuality = lazy(() => import("./pages/AgentDataQuality"));
const AdminMfa = lazy(() => import("./pages/AdminMfa"));
const AdminSms = lazy(() => import("./pages/AdminSms"));
const AdminIrevComparisons = lazy(() => import("./pages/AdminIrevComparisons"));
const AdminIrevMonitoring = lazy(() => import("./pages/AdminIrevMonitoring"));
const AdminCoordinateImport = lazy(() => import("./pages/AdminCoordinateImport"));

// Bulk Import Dashboard
const BulkImport = lazy(() => import("./pages/BulkImport"));


function PublicPageNavigation() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const appPaths = ["/dashboard", "/polling-units", "/agent-results", "/results", "/incidents", "/analytics", "/settings", "/change-password"];
  const isAppPage = appPaths.includes(pathname) || pathname.startsWith("/admin/");
  if (isAppPage || pathname === "/" || pathname === "/login" || pathname === "/live-results" || pathname === "/trending") return null;

  return (
    <div className="md:hidden">
      <button type="button" aria-label="Open navigation" aria-expanded={open} aria-controls="public-page-navigation" onClick={() => setOpen(value => !value)} className="fixed right-4 top-4 z-[70] flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-md">
        {open ? <X size={21} /> : <Menu size={21} />}
      </button>
      {open && (
        <nav id="public-page-navigation" aria-label="Public navigation" className="landing-side-nav">
          <div className="landing-side-nav-heading"><div><p className="landing-side-nav-eyebrow">NAVIGATION</p><p className="landing-side-nav-title">Explore VoteWatch</p></div><button type="button" aria-label="Close navigation" onClick={() => setOpen(false)} className="landing-side-nav-close"><X size={18} /></button></div>
          <div className="landing-side-nav-links">
            <Link to="/" onClick={() => setOpen(false)} className="landing-side-nav-link"><span className="landing-side-nav-icon"><Home size={19} /></span><span><strong>Home</strong><small>Rivers State overview</small></span><ArrowRight size={16} className="landing-side-nav-arrow" /></Link>
            <Link to="/trending" onClick={() => setOpen(false)} className="landing-side-nav-link"><span className="landing-side-nav-icon"><Flame size={19} /></span><span><strong>Trending</strong><small>Polling-unit reels and public conversation</small></span><ArrowRight size={16} className="landing-side-nav-arrow" /></Link>
            <Link to="/live-results" onClick={() => setOpen(false)} className="landing-side-nav-link landing-side-nav-live"><span className="landing-side-nav-icon"><Radio size={19} /></span><span><strong>Live Results</strong><small>Follow reported figures</small></span><ArrowRight size={16} className="landing-side-nav-arrow" /></Link>
            <Link to="/submit-result" onClick={() => setOpen(false)} className="landing-side-nav-link"><span className="landing-side-nav-icon"><UploadCloud size={19} /></span><span><strong>Submit Result</strong><small>Upload a polling-unit result</small></span><ArrowRight size={16} className="landing-side-nav-arrow" /></Link>
            <Link to="/find-polling-unit" onClick={() => setOpen(false)} className="landing-side-nav-link"><span className="landing-side-nav-icon"><MapPin size={19} /></span><span><strong>Find My Polling Unit</strong><small>Locate nearby voting centres</small></span><ArrowRight size={16} className="landing-side-nav-arrow" /></Link>
            <Link to="/report-incident" onClick={() => setOpen(false)} className="landing-side-nav-link"><span className="landing-side-nav-icon"><ShieldCheck size={19} /></span><span><strong>Report Incident</strong><small>Share an election incident</small></span><ArrowRight size={16} className="landing-side-nav-arrow" /></Link>
          </div>
          <Link to={user ? "/dashboard" : "/login"} onClick={() => setOpen(false)} className="landing-side-nav-account">{user ? "Go to Dashboard" : "Sign in"}<ArrowRight size={16} /></Link>
        </nav>
      )}
    </div>
  );
}

export default function App() {
  useEffect(() => {
    let frame: number | undefined;

    function scrollAfterSubmit(event: SubmitEvent) {
      if (!(event.target instanceof HTMLFormElement)) return;
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
      });
    }

    document.addEventListener("submit", scrollAfterSubmit, true);
    return () => {
      document.removeEventListener("submit", scrollAfterSubmit, true);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <BrowserRouter>
        <SeoMetadata />
        <SiteVisitTracker />
        <AuthProvider>
          <PublicPageNavigation />
          <Suspense fallback={<LoadingScreen />}>
            <Routes>

          {/* ============================================
              PUBLIC ROUTES
          ============================================ */}

          <Route
            path="/"
            element={<LandingPage />}
          />

          <Route
            path="/login"
            element={<Login />}
          />

          <Route
            path="/live-results"
            element={<LiveResults />}
          />

          <Route path="/trending" element={<Trending />} />
          <Route path="/find-polling-unit" element={<FindPollingUnit />} />
          <Route path="/submit-result" element={<PublicResultSubmission />} />
          <Route path="/report-incident" element={<PublicIncidentReport />} />

          <Route
            path="/activate-agent"
            element={<ActivateAgent />}
          />
          <Route path="/apply/agent/:token" element={<AgentApplicationForm />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* ============================================
              AUTHENTICATED ROUTES
          ============================================ */}

          <Route element={<ProtectedRoute />}>
            <Route path="/change-password" element={<MandatoryPasswordChange />} />
            <Route element={<AppLayout />}>

              {/* Dashboard */}
              <Route
                path="/dashboard"
                element={<Dashboard />}
              />

              {/* Existing Polling Units page */}
              <Route
                path="/polling-units"
                element={<PollingUnits />}
              />

              {/* Agent result submission */}
              <Route
                path="/agent-results"
                element={<AgentResults />}
              />

              {/* Polling-unit results */}
              <Route
                path="/results"
                element={<ResultDetails />}
              />

              <Route
                path="/incidents"
                element={<Incidents />}
              />

              {/* Analytics */}
              <Route
                path="/analytics"
                element={<Analytics />}
              />

              {/* ========================================
                  SETTINGS — ALL AUTHENTICATED USERS
              ======================================== */}

              <Route
                path="/settings"
                element={<Settings />}
              />

              {/* ========================================
                  ADMINISTRATOR-ONLY ROUTES
              ======================================== */}

              <Route element={<AdminRoute />}>

                {/* Election Administration */}
                <Route
                  path="/admin/elections"
                  element={<AdminElections />}
                />

                {/* Ward Management */}
                <Route
                  path="/admin/wards"
                  element={<WardManagement />}
                />

                {/* Polling Unit Management */}
                <Route
                  path="/admin/polling-units"
                  element={<PollingUnitManagement />}
                />

                {/* Bulk Import Dashboard */}
                <Route
                  path="/admin/import"
                  element={<BulkImport />}
                />
                <Route path="/admin/agent-imports" element={<BulkAgentRegistration />} />
                <Route path="/admin/agent-applications" element={<AdminAgentApplications />} />
                <Route path="/admin/agent-data-quality" element={<AgentDataQuality />} />
                <Route path="/admin/mfa" element={<AdminMfa />} />
                <Route path="/admin/sms" element={<AdminSms />} />
                <Route path="/admin/irev-comparisons" element={<AdminIrevComparisons />} />
                <Route path="/admin/irev-monitoring" element={<AdminIrevMonitoring />} />
                <Route path="/admin/polling-unit-coordinates" element={<AdminCoordinateImport />} />

                {/* User Management */}
                <Route
                  path="/admin/users"
                  element={<UserManagement />}
                />

                {/* Agent Assignments */}
                <Route
                  path="/admin/assignments"
                  element={<AgentAssignments />}
                />

                <Route
                  path="/admin/notifications"
                  element={<AdminNotifications />}
                />

              </Route>

            </Route>
          </Route>

          {/* ============================================
              UNKNOWN ROUTES
          ============================================ */}

          <Route
            path="*"
            element={<Navigate to="/login" replace />}
          />

            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </>
  );
}

function LoadingScreen() {
  return (
    <main
      role="status"
      aria-live="polite"
      className="app-loading-screen fixed inset-0 z-[200] flex min-h-screen items-center justify-center px-5"
    >
      <div className="flex flex-col items-center text-center">
        <p className="app-loading-name text-sm font-extrabold uppercase tracking-[0.12em] text-slate-900">
          VoteWatch
        </p>
        <p className="app-loading-subtitle mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-800">
          Election Monitoring System
        </p>
        <div
          className="app-loading-track mt-6 h-1.5 w-48 overflow-hidden rounded-full bg-emerald-100"
          role="progressbar"
          aria-label="Loading application"
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span className="loading-progress block h-full w-full origin-left rounded-full bg-emerald-700" />
        </div>
        <span className="sr-only">Loading application…</span>
      </div>
    </main>
  );
}
