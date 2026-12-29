import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type ThemeMode = "light" | "dark";

const THEME_KEY = "polleye-theme";
const USER_SET_KEY = "polleye-theme-user-set";

function readStored(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function systemTheme(): ThemeMode {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function setTheme(mode: ThemeMode, remember = true): void {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "dark" ? "#0B1526" : "#12233D");
  if (remember) {
    try {
      window.localStorage.setItem(THEME_KEY, mode);
      window.localStorage.setItem(USER_SET_KEY, "true");
    } catch { /* the choice still applies to this visit */ }
  }
}

export function initializeTheme(): ThemeMode {
  const saved = readStored(THEME_KEY);
  const userSelected = readStored(USER_SET_KEY) === "true";
  const mode = userSelected && (saved === "light" || saved === "dark") ? saved : systemTheme();
  setTheme(mode, false);
  return mode;
}

type ThemeContextValue = {
  mode: ThemeMode;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light"
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const followSystem = (event: MediaQueryListEvent) => {
      if (readStored(USER_SET_KEY) === "true") return;
      const next = event.matches ? "dark" : "light";
      setTheme(next, false);
      setMode(next);
    };
    media.addEventListener("change", followSystem);
    return () => media.removeEventListener("change", followSystem);
  }, []);

  const value = useMemo(() => ({
    mode,
    toggleTheme: () => {
      const next = mode === "dark" ? "light" : "dark";
      setTheme(next);
      setMode(next);
    },
  }), [mode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
