import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import BrandLogo from "./BrandLogo";

type Props = { children?: ReactNode; className?: string };

export default function PublicPageHeader({ children, className = "" }: Props) {
  return (
    <header className={`flex items-center justify-between gap-3 border-b border-slate-200/80 pb-5 ${className}`}>
      <Link to="/" aria-label="PollEye home" className="inline-flex min-w-0 items-center">
        <BrandLogo alt="PollEye" className="h-9 w-auto max-w-[180px] object-contain object-left" />
      </Link>
      <div className="flex items-center gap-2 sm:gap-3">
        <Link to="/" className="inline-flex whitespace-nowrap text-xs font-medium text-slate-600 transition hover:text-slate-950 sm:text-sm">
          Back to public site <ArrowUpRight size={15} className="ml-1 inline" />
        </Link>
        <ThemeToggle />
        {children}
      </div>
    </header>
  );
}
