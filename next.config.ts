import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return ["/postavi-lozinku", "/admin/bezbjednost", "/agencija/podesavanja/bezbjednost", "/potvrda-prijave"].map(source => ({
      source,
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin" },
        { key: "Cache-Control", value: "private, no-store" }
      ]
    }));
  },
  experimental: { cpus: 3 },
  // Keep the IMAP protocol parser in native Node modules, including during development.
  outputFileTracingIncludes: {
    "/pomoc/**": ["./upustva/**/*.pdf", "./upustva/**/*.html"],
    "/uputstva-administratora/fajl": ["./upustva/admin/*.pdf", "./upustva/admin/*.html"],
    "/admin/pretplate/uputstvo/fajl": ["./upustva/admin/UP-051_*.pdf", "./upustva/admin/UP-051_*.html"],
    "/stampa/**/pdf": ["./src/app/globals.css", "./src/app/stampa/dnevnik-knjizenja/print.css", "./node_modules/react-dom/server.node.js", "./node_modules/react-dom/cjs/react-dom-server*.js"]
  },
  serverExternalPackages: ["imapflow", "puppeteer"],
};

export default nextConfig;
