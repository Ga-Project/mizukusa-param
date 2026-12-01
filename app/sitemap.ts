import type { MetadataRoute } from "next";
import { GUIDE_URL, SITE_URL } from "./lib/site.mjs";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL }, { url: GUIDE_URL }];
}
