import { ChartNoAxesColumn, Flag, House, Plus } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";

const items = [
  { label: "Home", to: "/", icon: House, active: (path: string) => path === "/" || path === "/public-app" },
  { label: "Results", to: "/public-results", icon: ChartNoAxesColumn, active: (path: string) => path === "/public-results" || path.startsWith("/live-results") },
  { label: "Submit", to: "/submit-result", icon: Plus, active: (path: string) => path.startsWith("/submit-result") },
  { label: "Report", to: "/report-incident", icon: Flag, active: (path: string) => path.startsWith("/report-incident") },
];

export default function PublicMobileNav() {
  const { pathname } = useLocation();
  return <nav aria-label="Public app navigation" className="public-mobile-nav fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/95 px-2 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur md:hidden">
    <div className="mx-auto grid max-w-xl grid-cols-4">
      {items.map(({ label, to, icon: Icon, active }) => {
        const selected = active(pathname);
        return <NavLink key={to} to={to} aria-current={selected ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition ${selected ? "text-[#147d72]" : "text-slate-500 hover:text-slate-800"}`}>
          <Icon size={22} strokeWidth={selected ? 2.5 : 1.9}/>
          <span>{label}</span>
        </NavLink>;
      })}
    </div>
  </nav>;
}
