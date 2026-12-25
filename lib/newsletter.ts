/**
 * There is no newsletter behind these sites: nothing stores an address or sends
 * anything. The sign-up form answered "Successfully subscribed!" all the same.
 * It stays hidden, and the address refuses, until a real service is connected
 * and proven; then build with NEXT_PUBLIC_NEWSLETTER_ENABLED=true.
 */
export function newsletterEnabled(): boolean {
  return process.env.NEXT_PUBLIC_NEWSLETTER_ENABLED === 'true';
}
