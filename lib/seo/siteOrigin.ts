import { getTenantDomainFromRequest } from '@/lib/tenant';

/**
 * The address search engines should read a site under: the one they asked at.
 * The stored domain only stands in on our own hosts (the hosting address, the
 * staff host, a local copy), where the visitor's address is no brand's.
 */
export async function siteOrigin(storedDomain?: string | null): Promise<string> {
  const host = (await getTenantDomainFromRequest()).split(':')[0].toLowerCase().replace(/^www\./, '');
  const isBrandHost = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host)
    && !host.endsWith('.netlify.app')
    && !/^(dashboard2?|admin)\./.test(host);
  if (isBrandHost) return `https://${host}`;
  return storedDomain
    ? `https://${storedDomain}`
    : process.env.NEXT_PUBLIC_APP_URL || 'https://egypt-excursionsonline.com';
}
