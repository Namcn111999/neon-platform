import type { MetadataRoute } from 'next';

// Course, document and exam URLs are added from the catalog API in M2.
export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  return [{ url: `${site}/`, changeFrequency: 'weekly', priority: 1 }];
}
