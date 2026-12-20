export type PageMetadata = {
  title: string;
  description: string;
  indexable: boolean;
  canonicalPath: string;
  structuredType?: "WebPage" | "CollectionPage";
};

export const SITE_URL = "https://dumo-network.vercel.app";
export const SOCIAL_IMAGE = `${SITE_URL}/seo-share.png`;

export const SEO_PAGES: Record<string, PageMetadata> = {
  "/": {
    title: "Rivers State Election Monitoring | Dumo Youth Network",
    description: "Dumo Youth Network shares unofficial election monitoring updates, agent reports, and civic information for Rivers State, Nigeria.",
    indexable: true,
    canonicalPath: "/",
  },
  "/live-results": {
    title: "Rivers State Live Results | Dumo Youth Network",
    description: "View unofficial agent-submitted results and polling-unit reporting coverage across wards and local government areas in Rivers State.",
    indexable: true,
    canonicalPath: "/live-results",
    structuredType: "CollectionPage",
  },
  "/submit-result": {
    title: "Submit a Result Sheet | Dumo Youth Network",
    description: "Upload a polling-unit result sheet, review scanned party votes and voter counts, and send an unverified public report without an account.",
    indexable: true,
    canonicalPath: "/submit-result",
    structuredType: "WebPage",
  },
  "/login": {
    title: "Sign In | Dumo Youth Network",
    description: "Sign in to the Dumo Youth Network election monitoring platform to access authorized polling-unit tools and your account settings.",
    indexable: false,
    canonicalPath: "/login",
    structuredType: "WebPage",
  },
  "/activate-agent": {
    title: "Activate Agent Account | Dumo Youth Network",
    description: "Create a secure password to activate your Dumo Youth Network polling-unit agent account and access the election monitoring platform.",
    indexable: false,
    canonicalPath: "/activate-agent",
    structuredType: "WebPage",
  },
  "/apply/agent": {
    title: "Polling-Unit Agent Application | Dumo Network",
    description: "Apply to become a Dumo polling-unit agent, choose a permanent unit, and send your application to an administrator for approval.",
    indexable: false,
    canonicalPath: "/apply/agent",
    structuredType: "WebPage",
  },
  "/forgot-password": {
    title: "Password Help | Dumo Youth Network",
    description: "Request an email link to reset your Dumo Youth Network account password. Reset links expire after 30 minutes for account security.",
    indexable: false,
    canonicalPath: "/forgot-password",
    structuredType: "WebPage",
  },
  "/reset-password": {
    title: "Create a New Password | Dumo Youth Network",
    description: "Use your password reset link to create a new Dumo Youth Network account password and return to the secure Dumo sign-in page.",
    indexable: false,
    canonicalPath: "/reset-password",
    structuredType: "WebPage",
  },
};

export function pageMetadata(pathname: string): PageMetadata | undefined {
  if (SEO_PAGES[pathname]) return SEO_PAGES[pathname];
  if (pathname.startsWith("/apply/agent/")) return SEO_PAGES["/apply/agent"];
  return undefined;
}
