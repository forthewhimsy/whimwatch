import { isChallengeResponse, pageAddress } from './request-filter.js';

/**
 * Which windows are showing a Cloudflare challenge, so nothing is ever run in
 * one: a script that reads a challenge page makes it fail.
 *
 * Known by address, because a site's service worker fetches pages on a window's
 * behalf and only that fetch, which names no window, shows the headers. A record
 * is used up by the window that lands on that address, so one that never gets
 * used (a challenge fetched in the background) cannot flag a later page.
 */
export class ChallengeTracker<W extends object> {
  private readonly addresses = new Set<string>();
  private readonly windows = new WeakSet<W>();

  /** A response came back for this address. */
  responded(url: string, headers: Record<string, string[]> | undefined): void {
    if (isChallengeResponse(headers)) this.addresses.add(pageAddress(url));
    else this.addresses.delete(pageAddress(url));
  }

  /** The window finished navigating to this address. */
  committed(window: W, url: string): void {
    if (this.addresses.delete(pageAddress(url))) this.windows.add(window);
    else this.windows.delete(window);
  }

  isChallenged(window: W): boolean {
    return this.windows.has(window);
  }

  clear(): void {
    this.addresses.clear();
  }
}

/** The part of a window that waiting for a load needs. */
export interface Loading {
  isDestroyed(): boolean;
  isLoadingMainFrame(): boolean;
  on(event: 'did-stop-loading' | 'destroyed', listener: () => void): unknown;
  off(event: 'did-stop-loading' | 'destroyed', listener: () => void): unknown;
}

/**
 * Waits out a load in progress, up to `timeoutMs`; false if it is still going.
 * Electron would hold a script until then anyway, and run it in whatever the
 * window ended up on, a challenge included. A page that never stops loading
 * (a dead embed) must not hold the site's queue for good.
 */
export function settled(wc: Loading, timeoutMs: number): Promise<boolean> {
  if (wc.isDestroyed() || !wc.isLoadingMainFrame()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const finish = (stopped: boolean): void => {
      clearTimeout(timer);
      wc.off('did-stop-loading', onStop);
      wc.off('destroyed', onStop);
      resolve(stopped);
    };
    const onStop = (): void => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    wc.on('did-stop-loading', onStop);
    wc.on('destroyed', onStop);
  });
}
