import type { BrowserSite } from '../shared/api.js';

/** Domains each site serves its own pages, scripts and files from. */
export const SITE_DOMAINS: Record<BrowserSite, string[]> = {
  loverslab: ['loverslab.com'],
  patreon: ['patreon.com', 'patreonusercontent.com'],
};

/** Cloudflare's "are you human" check loads from here on both sites. */
const CHALLENGE_HOST = 'challenges.cloudflare.com';
const HEAVY = new Set(['image', 'media', 'font', 'subFrame']);

/**
 * Whether a hidden (checking) window may load a request: the page itself, the
 * site's own scripts and data, and Cloudflare's challenge. Ads, analytics and
 * embeds from other companies never load, and nothing heavy loads at all.
 */
export function allowHiddenRequest(site: BrowserSite, url: string, resourceType: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  if (host === CHALLENGE_HOST || resourceType === 'mainFrame') return true;
  if (!SITE_DOMAINS[site].some((d) => host === d || host.endsWith(`.${d}`))) return false;
  return !HEAVY.has(resourceType);
}

/**
 * Electron's own user agent with only the app's name taken out, so sites aren't
 * told who uses WhimWatch. No claim to be Chrome: Cloudflare's check
 * loops for a browser that says so and doesn't behave like said browser.
 */
export function siteUserAgent(electronUserAgent: string): string {
  return electronUserAgent.replace(/(\(KHTML, like Gecko\) ).*?(?=Chrome\/)/, '$1');
}

/** An address as a response names it: without the part after `#`, which is never sent. */
export function pageAddress(url: string): string {
  return url.split('#', 1)[0]!;
}

/** Whether a response is a Cloudflare challenge, by the header it puts on every one of them. */
export function isChallengeResponse(headers: Record<string, string[]> | undefined): boolean {
  return Object.entries(headers ?? {}).some(
    ([name, values]) => name.toLowerCase() === 'cf-mitigated' && values.some((v) => v.trim().toLowerCase() === 'challenge'),
  );
}
