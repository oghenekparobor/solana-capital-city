import CityApp from "@/components/CityApp";
import { PRIMARY_DISTRICTS } from "@/lib/districts";
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

export const metadata = pageMetadata("/", SITE_TITLE, SITE_DESCRIPTION);

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  description: SITE_DESCRIPTION,
  image: `${SITE_URL}/og.jpg`,
  applicationCategory: "FinanceApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript and WebGL",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {/* The city is drawn on a canvas; this is the same introduction for screen readers and crawlers. */}
      <header className="sr-only">
        <h1>{SITE_TITLE}</h1>
        <p>
          Capital City is a live 3D map of Solana. Each district is a narrative, building height is market cap, and DEX trades travel the
          streets between Exchange Square and each token&apos;s building. The daily headline shows which narratives gained or lost share of
          market cap in the last 24 hours.
        </p>
        <p>Districts: {PRIMARY_DISTRICTS.map((d) => d.name).join(", ")}.</p>
      </header>
      <CityApp />
    </>
  );
}
