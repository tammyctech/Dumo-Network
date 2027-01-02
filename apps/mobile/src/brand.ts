import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Updates from "expo-updates";

// The colours and font the administrator chooses. Every screen reads them from C.
export type Brand = { primary: string; header: string; background: string; font: "roboto" | "system" | "serif" | "condensed"; textScale: number };
export const DEFAULT_BRAND: Brand = { primary: "#0F766E", header: "#132440", background: "#F2F4F5", font: "roboto", textScale: 1 };
export const C: Brand = { ...DEFAULT_BRAND };
// The one shadow every card casts.
export const SHADOW = { elevation: 2, shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } };

const STORE_NAME = "polleye.brand.v1";
const API = process.env.EXPO_PUBLIC_API_URL || "https://dumo-network.vercel.app";

const clean = (value: Partial<Brand> | null | undefined): Brand => {
  const next = { ...DEFAULT_BRAND };
  if (!value) return next;
  for (const key of ["primary", "header", "background"] as const) if (/^#[0-9A-Fa-f]{6}$/.test(String(value[key]))) next[key] = String(value[key]);
  // Earlier defaults count as no choice, so phones that saved them get the new one.
  if (["#F5F6F7", "#E4E8ED"].includes(next.background.toUpperCase())) next.background = DEFAULT_BRAND.background;
  if (["roboto", "system", "serif", "condensed"].includes(String(value.font))) next.font = value.font as Brand["font"];
  const scale = Number(value.textScale);
  if (scale >= 0.9 && scale <= 1.15) next.textScale = scale;
  return next;
};

export const saveBrand = async (value: Brand | null) => AsyncStorage.setItem(STORE_NAME, JSON.stringify(clean(value)));

// Fetches the latest choice and keeps it for the next time the app opens.
const syncBrand = async () => {
  try {
    const response = await fetch(API + "/api/app-config");
    if (response.ok) await saveBrand((await response.json()).theme);
  } catch {}
};

export async function loadBrand() {
  try { Object.assign(C, clean(JSON.parse((await AsyncStorage.getItem(STORE_NAME)) || "null"))); } catch {}
  void syncBrand();
}

// Restarts the app so a new choice shows at once on the admin's phone.
export async function applyBrand(value: Brand | null) {
  await saveBrand(value);
  await Updates.reloadAsync();
}
