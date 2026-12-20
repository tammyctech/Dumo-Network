import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { pageMetadata, SITE_URL, SOCIAL_IMAGE, type PageMetadata } from "../seoPages";

function setMeta(selector: string, attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

function setJsonLd(pathname: string, page: PageMetadata) {
  let script = document.head.querySelector<HTMLScriptElement>("script#seo-structured-data");
  if (!script) {
    script = document.createElement("script");
    script.id = "seo-structured-data";
    script.type = "application/ld+json";
    document.head.appendChild(script);
  }

  const organization = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: "Dumo Youth Network",
    url: `${SITE_URL}/`,
    logo: { "@type": "ImageObject", url: `${SITE_URL}/dyn-favicon-512.png` },
    areaServed: { "@type": "AdministrativeArea", name: "Rivers State, Nigeria" },
  };
  const website = {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: `${SITE_URL}/`,
    name: "Dumo Youth Network Election Monitoring System",
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage: "en-NG",
  };

  const graph = pathname === "/"
    ? [organization, website]
    : [
        {
          "@type": page.structuredType || "WebPage",
          "@id": `${SITE_URL}${page.canonicalPath}#webpage`,
          url: `${SITE_URL}${page.canonicalPath}`,
          name: page.title,
          description: page.description,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          inLanguage: "en-NG",
        },
      ];
  script.textContent = JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
}

export default function SeoMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const page = pageMetadata(pathname) || {
      title: "Dumo Network Secure Workspace",
      description: "Secure election monitoring tools for authorized Dumo Network personnel.",
      indexable: false,
      canonicalPath: pathname,
      structuredType: "WebPage" as const,
    };
    const canonical = `${SITE_URL}${page.canonicalPath}`;
    document.title = page.title;
    setMeta('meta[name="description"]', "name", "description", page.description);
    setMeta("meta[name=\"robots\"]", "name", "robots", page.indexable ? "index, follow, max-image-preview:large" : "noindex, nofollow, noarchive");
    setMeta('meta[property="og:type"]', "property", "og:type", "website");
    setMeta('meta[property="og:site_name"]', "property", "og:site_name", "Dumo Youth Network");
    setMeta('meta[property="og:title"]', "property", "og:title", page.title);
    setMeta('meta[property="og:description"]', "property", "og:description", page.description);
    setMeta('meta[property="og:url"]', "property", "og:url", canonical);
    setMeta('meta[property="og:image"]', "property", "og:image", SOCIAL_IMAGE);
    setMeta('meta[property="og:image:alt"]', "property", "og:image:alt", "Dumo Youth Network logo");
    setMeta('meta[property="og:image:width"]', "property", "og:image:width", "1200");
    setMeta('meta[property="og:image:height"]', "property", "og:image:height", "630");
    setMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary_large_image");
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", page.title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description", page.description);
    setMeta('meta[name="twitter:image"]', "name", "twitter:image", SOCIAL_IMAGE);

    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = canonical;
    setJsonLd(pathname, page);
  }, [pathname]);

  return null;
}
