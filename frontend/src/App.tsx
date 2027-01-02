import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";

// Authentication
import { AuthProvider } from "./context/AuthContext";

// Route protection
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import SiteVisitTracker from "./components/SiteVisitTracker";
import SeoMetadata from "./components/SeoMetadata";
import ScrollToTop from "./components/ScrollToTop";
import BrandLogo from "./components/BrandLogo";

// Shared application layout
const AppLayout = lazy(() => import("./layouts/AppLayout"));

// Public pages (lazy-loaded to keep the initial bundle small)
const Login = lazy(() => import("./pages/Login"));
const ActivateAgent = lazy(() => import("./pages/ActivateAgent"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const LiveResults = lazy(() => import("./pages/LiveResults"));
const PublicAppHome = lazy(() => import("./pages/PublicAppHome"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const PublicResults = lazy(() => import("./pages/PublicResults"));
import LgaResults from "./pages/LgaResults";
import WardResults from "./pages/WardResults";
import PollingUnitResults from "./pages/PollingUnitResults";
// Public Trending feed: keep this import on its own line for TypeScript.
const Trending = lazy(() => import("./pages/Trending"));
const PublicResultSubmission = lazy(() => import("./pages/PublicResultSubmission"));
const PublicIncidentReport = lazy(() => import("./pages/PublicIncidentReport"));
const AgentApplicationForm = lazy(() => import("./pages/AgentApplicationForm"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

// Application pages
const Dashboard = lazy(() => import("./pages/Dashboard"));
const PollingUnits = lazy(() => import("./pages/PollingUnits"));
const Analytics = lazy(() => import("./pages/Analytics"));
const AgentResults = lazy(() => import("./pages/AgentResults"));
const AdminResultCentre = lazy(() => import("./pages/AdminResultCentre"));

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


function RouteLoadingBoundary({ splash, children }: { splash: boolean; children: React.ReactNode }) {
  const { pathname } = useLocation();
  const isGeography = /^\/live-results\/lga\//.test(pathname);
  return <>
    {splash && !isGeography && <LoadingScreen />}
    <Suspense fallback={isGeography ? null : <LoadingScreen />}>{children}</Suspense>
  </>;
}

// The loading screen stays at least this long when the site is first opened.
const SPLASH_MS = 2000;

export default function App() {
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplash(false), SPLASH_MS);
    return () => window.clearTimeout(timer);
  }, []);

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
        <ScrollToTop />
        <SeoMetadata />
        <SiteVisitTracker />
        <AuthProvider>
          <RouteLoadingBoundary splash={splash}>
            <Routes>

          {/* ============================================
              PUBLIC ROUTES
          ============================================ */}

          <Route
            path="/"
            element={<PublicAppHome />}
          />
          <Route path="/public-app" element={<PublicAppHome />} />
          <Route path="/welcome" element={<LandingPage />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/public-results" element={<PublicResults />} />

          <Route
            path="/login"
            element={<Login />}
          />

          <Route
            path="/live-results"
            element={<LiveResults />}
          />
          <Route path="/live-results/lga/:lgaSlug" element={<LgaResults />} />
          <Route path="/live-results/lga/:lgaSlug/ward/:wardId" element={<WardResults />} />
          <Route path="/live-results/lga/:lgaSlug/ward/:wardId/unit/:unitId" element={<PollingUnitResults />} />

          <Route path="/trending" element={<Trending />} />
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
                element={<AdminResultCentre />}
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

              <Route path="/results/lga/:lgaSlug" element={<AdminResultCentre />} />
              <Route path="/results/lga/:lgaSlug/ward/:wardId" element={<AdminResultCentre />} />
              <Route path="/results/lga/:lgaSlug/ward/:wardId/unit/:unitId" element={<AdminResultCentre />} />
              <Route element={<AdminRoute />}>

                <Route path="/admin/result-submissions" element={<AdminResultCentre />} />
                <Route path="/admin/result-submissions/lga/:lgaSlug" element={<AdminResultCentre />} />
                <Route path="/admin/result-submissions/lga/:lgaSlug/ward/:wardId" element={<AdminResultCentre />} />
                <Route path="/admin/result-submissions/lga/:lgaSlug/ward/:wardId/unit/:unitId" element={<AdminResultCentre />} />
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
          </RouteLoadingBoundary>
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
        <BrandLogo alt="PollEye" className="h-16 w-64 max-w-[75vw] object-contain" />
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
