export type PageMetadata = {
  title: string;
  description: string;
  indexable: boolean;
  canonicalPath: string;
  structuredType?: "WebPage" | "CollectionPage";
};

export const SITE_URL = "https://dumo-network.vercel.app";
export const SOCIAL_IMAGE = `${SITE_URL}/logos/polleye-preview.png`;

export const SEO_PAGES: Record<string, PageMetadata> = {
  "/": {
    title: "Rivers State Election Monitoring | PollEye",
    description: "PollEye shares unofficial election monitoring updates, agent reports, and civic information for Rivers State, Nigeria.",
    indexable: true,
    canonicalPath: "/",
  },
  "/live-results": {
    title: "Rivers State Live Results | PollEye",
    description: "View unofficial agent-submitted results and polling-unit reporting coverage across wards and local government areas in Rivers State.",
    indexable: true,
    canonicalPath: "/live-results",
    structuredType: "CollectionPage",
  },
  "/submit-result": {
    title: "Submit a Result Sheet | PollEye",
    description: "Upload a polling-unit result sheet, review scanned party votes and voter counts, and send an unverified public report without an account.",
    indexable: true,
    canonicalPath: "/submit-result",
    structuredType: "WebPage",
  },
  "/login": {
    title: "Sign In | PollEye",
    description: "Sign in to the PollEye election monitoring platform to access authorized polling-unit tools and your account settings.",
    indexable: false,
    canonicalPath: "/login",
    structuredType: "WebPage",
  },
  "/activate-agent": {
    title: "Activate Agent Account | PollEye",
    description: "Create a secure password to activate your PollEye polling-unit agent account and access the election monitoring platform.",
    indexable: false,
    canonicalPath: "/activate-agent",
    structuredType: "WebPage",
  },
  "/apply/agent": {
    title: "Polling-Unit Agent Application | PollEye",
    description: "Apply to become a PollEye polling-unit agent, choose a permanent unit, and send your application to an administrator for approval.",
    indexable: false,
    canonicalPath: "/apply/agent",
    structuredType: "WebPage",
  },
  "/forgot-password": {
    title: "Password Help | PollEye",
    description: "Request an email link to reset your PollEye account password. Reset links expire after 30 minutes for account security.",
    indexable: false,
    canonicalPath: "/forgot-password",
    structuredType: "WebPage",
  },
  "/reset-password": {
    title: "Create a New Password | PollEye",
    description: "Use your password reset link to create a new PollEye account password and return to the secure PollEye sign-in page.",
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
