import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { SEO_PAGES, SITE_URL, SOCIAL_IMAGE } from "./src/seoPages.js";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function routeHtmlPages(): Plugin {
  return {
    name: "route-html-pages",
    enforce: "post",
    generateBundle(_, bundle) {
      const home = bundle["index.html"];
      if (!home || home.type !== "asset" || typeof home.source !== "string") return;
      const organization = {
        "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: "PollEye",
        url: `${SITE_URL}/`, logo: { "@type": "ImageObject", url: `${SITE_URL}/logos/polleye-icon.svg` },
        areaServed: { "@type": "AdministrativeArea", name: "Rivers State, Nigeria" },
      };
      const website = {
        "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`,
        name: "PollEye Election Monitoring System", publisher: { "@id": `${SITE_URL}/#organization` }, inLanguage: "en-NG",
      };
      for (const [path, page] of Object.entries(SEO_PAGES)) {
        if (path === "/") continue;
        const canonical = `${SITE_URL}${page.canonicalPath}`;
        const jsonLd = {
          "@context": "https://schema.org",
          "@graph": [{
            "@type": page.structuredType || "WebPage", "@id": `${canonical}#webpage`, url: canonical,
            name: page.title, description: page.description, isPartOf: { "@id": `${SITE_URL}/#website` }, inLanguage: "en-NG",
          }, organization, website],
        };
        let html = home.source;
        html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(page.title)}</title>`);
        const updateMeta = (selector: string, content: string) => {
          const escaped = escapeHtml(content);
          const regex = new RegExp(`(<meta\\b(?=[^>]*\\b${selector})[^>]*\\bcontent=")[^"]*("[^>]*>)`, "i");
          html = html.replace(regex, `$1${escaped}$2`);
        };
        updateMeta('name="description"', page.description);
        updateMeta('name="robots"', page.indexable ? "index, follow, max-image-preview:large" : "noindex, nofollow, noarchive");
        for (const [key, value] of Object.entries({
          "og:type": "website", "og:site_name": "PollEye", "og:title": page.title,
          "og:description": page.description, "og:url": canonical, "og:image": SOCIAL_IMAGE,
          "og:image:alt": "PollEye election monitoring", "og:image:width": "1200", "og:image:height": "630",
          "twitter:card": "summary_large_image", "twitter:title": page.title,
          "twitter:description": page.description, "twitter:image": SOCIAL_IMAGE,
        })) updateMeta(`${key.startsWith("og:") ? "property" : "name"}="${key}"`, value);
        html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/i, `<link rel="canonical" href="${canonical}" />`);
        html = html.replace(/<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/i,
          `<script id="seo-structured-data" type="application/ld+json">${JSON.stringify(jsonLd)}</script>`);
        this.emitFile({ type: "asset", fileName: `${path.slice(1)}/index.html`, source: html });
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    routeHtmlPages(),
    tailwindcss(),

    VitePWA({
      // Use our custom service worker for push notifications
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",

      // Automatically update the installed application
      registerType: "autoUpdate",

      // Include the PollEye logo assets in the offline cache.
      includeAssets: [
        "logos/polleye-icon.svg",
        "logos/polleye-favicon.svg",
        "logos/polleye-icon.png",
        "logos/polleye-primary.svg",
        "logos/polleye-dark.svg",
        "logos/polleye-reversed.svg",
        "logos/polleye-stacked.svg",
        "logos/polleye-icon-light.svg",
      ],

      // PollEye Election Monitoring System app configuration
      manifest: {
        id: "/",
        name: "PollEye Election Monitoring System",
        short_name: "PollEye",
        description:
          "PollEye Election Monitoring System",

        theme_color: "#12233D",
        background_color: "#FFFFFF",

        display: "standalone",
        orientation: "any",

        start_url: "/",
        scope: "/",

        icons: [
          {
            src: "/logos/polleye-icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
          {
            src: "/logos/polleye-icon.png",
            sizes: "1024x1024",
            type: "image/png",
            purpose: "any",
          },
        ],
      },

      // Custom service worker build configuration
      injectManifest: {
        globIgnores: ["app/**"],
        globPatterns: [
          "**/*.{js,css,html,svg,png,ico,woff2}",
        ],

        maximumFileSizeToCacheInBytes:
          3 * 1024 * 1024,
      },

      devOptions: {
        enabled: false,
      },
    }),
  ],
});
