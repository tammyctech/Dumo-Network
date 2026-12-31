import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import BrandLogo from "./BrandLogo";

type Props = { children?: ReactNode; className?: string };

export default function PublicPageHeader({ children, className = "" }: Props) {
  return (
    <header className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-200/80 pb-5 ${className}`}>
      <Link to="/" aria-label="PollEye home" className="inline-flex min-w-0 items-center">
        <BrandLogo alt="PollEye" className="h-8 w-auto max-w-[min(38vw,160px)] object-contain object-left sm:h-9 sm:max-w-[180px]" />
      </Link>
      <div className="flex items-center gap-2 sm:gap-3">
        <Link to="/" className="hidden whitespace-nowrap text-xs font-medium text-slate-600 transition hover:text-slate-950 min-[380px]:inline-flex sm:text-sm">
          Website <ArrowUpRight size={15} className="ml-1 inline" />
        </Link>
        <ThemeToggle />
        {children}
      </div>
    </header>
  );
}
