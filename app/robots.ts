import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// The city's data routes stay crawlable: search engines need them to render the page.
// They are kept out of results by the X-Robots-Tag header in next.config.ts.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/rpc", "/api/stream", "/api/call", "/api/player/", "/api/wallet/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
