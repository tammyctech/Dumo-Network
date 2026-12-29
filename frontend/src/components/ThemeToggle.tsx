import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/theme";

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const { mode, toggleTheme } = useTheme();
  const label = mode === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" onClick={toggleTheme} className={`theme-toggle ${className}`} aria-label={label} title={label}>
      {mode === "dark" ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
