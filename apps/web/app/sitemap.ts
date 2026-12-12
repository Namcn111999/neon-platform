import type { MetadataRoute } from 'next';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

// SEO-02: sitemap updates itself from published courses.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const base: MetadataRoute.Sitemap = [
    { url: `${site}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${site}/khoa-hoc`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${site}/thu-vien`, changeFrequency: 'daily', priority: 0.8 },
  ];
  try {
    const res = await fetch(`${API}/v1/sitemap/courses`, { next: { revalidate: 3600 } });
    if (!res.ok) return base;
    const courses = (await res.json()) as { slug: string; publishedAt: string }[];
    const docs = await fetch(`${API}/v1/documents?limit=60`, { next: { revalidate: 3600 } })
      .then((r) =>
        r.ok
          ? (r.json() as Promise<{
              items: { slug: string; publishedAt: string; accessLevel: string }[];
            }>)
          : { items: [] },
      )
      .catch(() => ({ items: [] }));
    return [
      ...base,
      ...docs.items.map((d) => ({
        url: `${site}/thu-vien/${d.slug}`,
        lastModified: d.publishedAt,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
      })),
      ...courses.map((c) => ({
        url: `${site}/khoa-hoc/${c.slug}`,
        lastModified: c.publishedAt,
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      })),
    ];
  } catch {
    return base;
  }
}
