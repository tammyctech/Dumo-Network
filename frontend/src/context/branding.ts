import { useEffect, useState } from "react";

const API_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "")
  : "";

export const DEFAULT_LOGO_URL = "/logos/polleye-primary.svg";
export const DEFAULT_ICON_URL = "/logos/polleye-favicon.svg";

export type Branding = {
  organization_name: string;
  logo_data_url: string | null;
  logo_title: string;
  logo_subtitle: string;
  login_heading: string;
  login_description: string;
  primary_color: string;
  background_color: string;
  text_color: string;
  font_family: string;
  font_size: number;
  font_style: string;
  background_image_data_url: string | null;
  favicon_data_url: string | null;
  landing_text: Record<string, { text: string; color: string }>;
};

export const defaultLandingText: Record<string, { text: string; color: string }> = {
  nav_results:{text:"Live results",color:"#64748B"}, nav_updates:{text:"Updates",color:"#64748B"}, nav_methodology:{text:"Methodology",color:"#64748B"}, nav_login:{text:"Monitor login",color:"#FFFFFF"},
  hero_line_1:{text:"Eyes On",color:"#12233D"}, hero_line_2:{text:"Every Polling Unit",color:"#25B7A2"}, hero_line_3:{text:"",color:"#25B7A2"}, hero_description:{text:"Follow unofficial reports submitted by assigned monitors across all 23 local government areas.",color:"#64748B"}, hero_results_button:{text:"Explore the results",color:"#FFFFFF"}, hero_login_button:{text:"Monitor sign in",color:"#12233D"}, hero_disclaimer:{text:"PollEye does not declare election winners; only INEC does.",color:"#64748B"},
  map_eyebrow:{text:"Rivers State · LGA overview",color:"#12233D"}, map_heading:{text:"See where submitted results currently lead.",color:"#12233D"}, map_description:{text:"Map colors show the party currently leading from reports received in each LGA. Always check the reporting coverage percentage before interpreting the result.",color:"#12233D"},
  totals_eyebrow:{text:"Statewide totals",color:"#25B7A2"}, totals_heading:{text:"Reported vote position",color:"#12233D"}, totals_description:{text:"Totals update as monitors submit polling-unit records. These figures remain provisional and unofficial.",color:"#64748B"},
  updates_eyebrow:{text:"Election updates",color:"#12233D"}, updates_heading:{text:"Latest field reports",color:"#12233D"}, updates_description:{text:"A privacy-safe stream of the newest polling-unit submissions. Agent identities are not published.",color:"#64748B"},
  method_eyebrow:{text:"How it works",color:"#25B7A2"}, method_heading:{text:"Transparent from field report to public view.",color:"#12233D"}, method_description:{text:"Follow each result through a clear, structured process—from an assigned monitor's submission to the public dashboard.",color:"#12233D"},
  cta_label:{text:"Part of the monitoring network?",color:"#FFFFFF"}, cta_heading:{text:"Sign in to your command center.",color:"#FFFFFF"}, cta_button:{text:"Open monitoring workspace",color:"#FFFFFF"}, footer_notice:{text:"Unofficial",color:"#64748B"},
};

export const defaultBranding: Branding = {
  organization_name: "PollEye",
  logo_data_url: DEFAULT_LOGO_URL,
  logo_title: "PollEye",
  logo_subtitle: "Election Monitoring System",
  login_heading: "Welcome back.",
  login_description: "Enter your registered email or phone number to continue to your monitoring dashboard.",
  primary_color: "#25B7A2",
  background_color: "#FFFFFF",
  text_color: "#12233D",
  font_family: "Inter",
  font_size: 16,
  font_style: "normal",
  background_image_data_url: null,
  favicon_data_url: null,
  landing_text: defaultLandingText,
};

function renamePreviousBrand(value: Partial<Branding>): Partial<Branding> {
  const rename = (text?: string) => text?.replaceAll("VoteWatch", "PollEye");
  return {
    ...value,
    ...(value.organization_name ? { organization_name: rename(value.organization_name) } : {}),
    ...(value.logo_title ? { logo_title: rename(value.logo_title) } : {}),
    ...(value.landing_text
      ? { landing_text: Object.fromEntries(Object.entries(value.landing_text).map(([key, item]) => [key, { ...item, text: rename(item.text) || "" }])) }
      : {}),
  };
}

function normalizeLegacyBranding(value: Partial<Branding>): Partial<Branding> {
  const legacyNames = ["Dumo Youth Network", "Dumo Network", "VoteChecker"];
  const isLegacyBrand = legacyNames.includes(value.organization_name || "") || legacyNames.includes(value.logo_title || "");

  const legacyColors: Record<string, string> = {
    "#0f172a": "#12233D",
    "#1e293b": "#12233D",
    "#0c4a6e": "#12233D",
    "#0284c7": "#25B7A2",
    "#0369a1": "#25B7A2",
    "#475569": "#64748B",
  };
  const legacyHero: Record<string, string> = { hero_line_1: "See what’s", hero_line_2: "happening at", hero_line_3: "the polling unit." };
  const newHero: Record<string, string> = { hero_line_1: "Eyes On", hero_line_2: "Every Polling Unit", hero_line_3: "" };
  const previousNewHero: Record<string, string> = { hero_line_1: "Eyes On", hero_line_2: "Every Unit", hero_line_3: "" };
  const previousPollingUnitHero: Record<string, string> = { hero_line_1: "Eyes On", hero_line_2: "Every Polling Unit.", hero_line_3: "" };
  const heroKeys = Object.keys(legacyHero);
  const previousHero: Record<string, string> = { hero_line_1: "Watch Your Vote", hero_line_2: "Count Live", hero_line_3: "" };
  const previousPhrase: Record<string, string> = { hero_line_1: "Watch your vote", hero_line_2: "count live from", hero_line_3: "the polls." };
  const normalizeHeroPhrase = (parts: string[]) => parts.join("").toLowerCase().replace(/[^a-z0-9]/g, "");
  const currentHeroPhrase = normalizeHeroPhrase(heroKeys.map((key) => value.landing_text?.[key]?.text || ""));
  const useNewHero = [legacyHero, previousHero, previousPhrase, previousNewHero, previousPollingUnitHero].some((preset) =>
    currentHeroPhrase === normalizeHeroPhrase(heroKeys.map((key) => preset[key]))
  );
  if (!isLegacyBrand) {
    return {
      ...value,
      landing_text: useNewHero
        ? { ...value.landing_text, hero_line_1: defaultLandingText.hero_line_1, hero_line_2: defaultLandingText.hero_line_2, hero_line_3: defaultLandingText.hero_line_3 }
        : value.landing_text,
    };
  }
  const landingText = Object.fromEntries(
    Object.entries(value.landing_text || {}).map(([key, item]) => [
      key,
      {
        ...item,
        text: (useNewHero && key in newHero ? newHero[key] : item.text)
          .replaceAll("Dumo Youth Network", "PollEye")
          .replaceAll("Dumo Network", "PollEye")
          .replaceAll("VoteChecker", "PollEye"),
        color: legacyColors[item.color.toLowerCase()] || item.color,
      },
    ])
  );

  return {
    ...value,
    organization_name: defaultBranding.organization_name,
    logo_title: defaultBranding.logo_title,
    logo_data_url: null,
    favicon_data_url: null,
    background_image_data_url: null,
    primary_color: defaultBranding.primary_color,
    background_color: defaultBranding.background_color,
    text_color: defaultBranding.text_color,
    landing_text: landingText,
  };
}

let currentBranding = defaultBranding;
const BRANDING_EVENT = "votewatch-branding-change";

export function applyBranding(value: Partial<Branding>) {
  const normalized = normalizeLegacyBranding(renamePreviousBrand(value));
  currentBranding = {
    ...defaultBranding,
    ...normalized,
    logo_data_url: normalized.logo_data_url || DEFAULT_LOGO_URL,
    landing_text: {
      ...defaultLandingText,
      ...(normalized.landing_text || {}),
      map_eyebrow: { ...(normalized.landing_text?.map_eyebrow || defaultLandingText.map_eyebrow), color: "#12233D" },
      totals_heading: { ...(normalized.landing_text?.totals_heading || defaultLandingText.totals_heading), color: "#12233D" },
      updates_eyebrow: { ...(normalized.landing_text?.updates_eyebrow || defaultLandingText.updates_eyebrow), color: "#12233D" },
      hero_disclaimer: { ...(normalized.landing_text?.hero_disclaimer || defaultLandingText.hero_disclaimer), text: "PollEye does not declare election winners; only INEC does." },
    },
  };
  const root = document.documentElement;
  root.dataset.customBrand = "true";
  root.style.setProperty("--brand-primary", currentBranding.primary_color);
  root.style.setProperty("--brand-background", currentBranding.background_color);
  root.style.setProperty("--brand-text", currentBranding.text_color);
  root.style.setProperty("--brand-font-size", `${currentBranding.font_size}px`);
  root.style.setProperty("--brand-font-family", `"${currentBranding.font_family}", sans-serif`);
  root.style.setProperty("--brand-font-style", currentBranding.font_style);
  root.style.setProperty("--brand-background-image", currentBranding.background_image_data_url ? `url("${currentBranding.background_image_data_url}")` : "none");
  document.title = "PollEye - Rivers People Votes Must Count";

  let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!favicon) {
    favicon = document.createElement("link");
    favicon.rel = "icon";
    document.head.appendChild(favicon);
  }
  favicon.href = currentBranding.favicon_data_url || DEFAULT_ICON_URL;
  window.dispatchEvent(new CustomEvent(BRANDING_EVENT, { detail: currentBranding }));
  return currentBranding;
}

export async function loadBranding() {
  try {
    const response = await fetch(`${API_URL}/api/admin/organization/branding`);
    if (response.ok) applyBranding(await response.json());
  } catch {
    applyBranding(defaultBranding);
  }
}

export function useBranding() {
  const [branding, setBranding] = useState(currentBranding);
  useEffect(() => {
    const update = (event: Event) => setBranding((event as CustomEvent<Branding>).detail);
    window.addEventListener(BRANDING_EVENT, update);
    return () => window.removeEventListener(BRANDING_EVENT, update);
  }, []);
  return branding;
}
