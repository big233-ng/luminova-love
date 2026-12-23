import type { MetadataRoute } from 'next';

/** Public pages; the origin comes from PUBLIC_APP_URL (render.yaml sets it). */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.PUBLIC_APP_URL || 'https://luminova-love.onrender.com').replace(/\/$/, '');
  const now = new Date();
  return (['/', '/download', '/privacy', '/terms', '/legal'] as const).map((path) => ({
    url: `${base}${path}`,
    lastModified: now,
    changeFrequency: path === '/' ? 'daily' : 'monthly',
    priority: path === '/' ? 1 : 0.5,
  }));
}
