import type { Metadata } from "next";

const LIVE_URL = "https://solana-capital-city-production.up.railway.app";
const DEV_URL = "http://localhost:3000";

const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
const isLocal = !configured || /^https?:\/\/(localhost|127\.0\.0\.1)/.test(configured);

/** Public address of the site. A production build never falls back to localhost, so canonical and share links stay valid. */
export const SITE_URL = !isLocal ? configured! : process.env.NODE_ENV === "production" ? LIVE_URL : configured || DEV_URL;

export const SITE_NAME = "Capital City";
export const SITE_TITLE = "Capital City · Watch Solana's capital move";
export const SITE_DESCRIPTION =
  "A live 3D city of Solana narratives. See which district gained or lost market cap share today, and watch DEX trades walk the streets. Data from CoinGecko.";

const OG_IMAGE = {
  url: "/og.jpg",
  width: 1200,
  height: 630,
  alt: "Capital City: an isometric city with AI Row, Stake Hill and DeFi Docks around a glowing gold Exchange Square",
};

/** Title, description, canonical link and share card for one page. A page's openGraph replaces the layout's, so each page sets all of it. */
export function pageMetadata(path: string, title: string, description: string): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, locale: "en_US", url: path, title, description, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE] },
  };
}
