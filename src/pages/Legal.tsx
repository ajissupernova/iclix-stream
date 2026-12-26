import { useDocumentTitle } from "../hooks/useDocumentTitle";

type LegalKind = "privacy" | "terms";

type LegalSection = {
  title: string;
  paragraphs: string[];
};

const documents: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        title: "Data stored in your browser",
        paragraphs: [
          "iClix stores your watchlist, playback progress, and up to five recent searches in your browser's local storage. These items stay in that browser and are not synced to an iClix viewer account.",
          "Clear iClix site data in your browser settings to remove them.",
        ],
      },
      {
        title: "Requests and service providers",
        paragraphs: [
          "Searches and catalog requests pass through iClix server functions to The Movie Database (TMDB). TMDB supplies catalog information and images.",
          "When Indonesian translation is needed, English synopsis or episode text may be sent to Google Translate if configured, or otherwise to MyMemory. Translation results are cached by the server.",
          "Cloudflare hosts the site and its server functions. It stores published site content, uploaded images, translation cache entries, and temporary rate-limit counters.",
        ],
      },
      {
        title: "Embedded players and trailers",
        paragraphs: [
          "Movie playback is embedded from EmbedMaster. Trailers are embedded from YouTube. Loading an embed connects your browser to that provider, which may receive connection and device information under its own privacy practices.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of Use",
    sections: [
      {
        title: "Using iClix",
        paragraphs: [
          "iClix provides movie and TV information, browsing tools, a locally stored watchlist and playback progress, and links to embedded third-party players and trailers.",
          "Use the site lawfully. Do not attempt to access the admin panel without permission or interfere with the site's operation.",
        ],
      },
      {
        title: "Third-party content and services",
        paragraphs: [
          "Catalog information and images are supplied by TMDB. Playback and trailer embeds are supplied by third parties. Their content, availability, and terms are controlled by those providers and applicable rights holders.",
          "Your use of an embedded player or trailer may also be subject to that provider's terms and privacy practices.",
        ],
      },
      {
        title: "Accuracy and availability",
        paragraphs: [
          "Information, translations, and external services can be incomplete, change, or become unavailable. Check details with the relevant provider before relying on them.",
        ],
      },
    ],
  },
};

export default function LegalPage({ kind }: { kind: LegalKind }) {
  const document = documents[kind];
  useDocumentTitle(document.title);

  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
      <header className="max-w-3xl py-8 sm:py-10">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          {document.title}
        </h1>
      </header>

      <article className="glass max-w-3xl divide-y divide-white/10 rounded-panel px-5 sm:px-7">
        {document.sections.map((section) => (
          <section key={section.title} className="py-5">
            <h2 className="font-display text-lg font-bold text-paper">{section.title}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="mt-2 text-sm leading-relaxed text-mist">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}
