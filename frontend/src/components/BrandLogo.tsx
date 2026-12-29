import type { ImgHTMLAttributes } from "react";
import { DEFAULT_LOGO_URL } from "../context/branding";

const DARK_LOGO_URL = "/logos/polleye-dark.svg";

// The default logo has navy lettering, so dark mode needs its light counterpart.
export default function BrandLogo({ className = "", ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src">) {
  return (
    <>
      <img {...props} src={DEFAULT_LOGO_URL} className={`brand-logo-light ${className}`} />
      <img {...props} src={DARK_LOGO_URL} className={`brand-logo-dark ${className}`} />
    </>
  );
}
