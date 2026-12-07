import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChallengeTracker, type Loading, settled } from '../src/main/challenge.js';

const CHALLENGE = { 'cf-mitigated': ['challenge'] };
const PLAIN = { 'content-type': ['text/html'] };
const PAGE = 'https://www.example.test/creator/page';

describe('ChallengeTracker', () => {
  it('flags the window that lands on an address answered with a challenge', () => {
    const tracker = new ChallengeTracker<object>();
    const win = {};
    tracker.responded(PAGE, CHALLENGE);
    expect(tracker.isChallenged(win)).toBe(false);
    tracker.committed(win, PAGE);
    expect(tracker.isChallenged(win)).toBe(true);
  });

  it('lets go once the same address answers with a page', () => {
    const tracker = new ChallengeTracker<object>();
    const win = {};
    tracker.responded(PAGE, CHALLENGE);
    tracker.committed(win, PAGE);
    tracker.responded(PAGE, PLAIN);
    tracker.committed(win, PAGE);
    expect(tracker.isChallenged(win)).toBe(false);
  });

  it('never stays flagged when the page after a pass arrives with no response seen (a cache, a worker)', () => {
    const tracker = new ChallengeTracker<object>();
    const win = {};
    tracker.responded(PAGE, CHALLENGE);
    tracker.committed(win, PAGE);
    tracker.committed(win, PAGE);
    expect(tracker.isChallenged(win)).toBe(false);
  });

  it('does not flag a window for a challenge fetched in the background for another address', () => {
    const tracker = new ChallengeTracker<object>();
    const win = {};
    tracker.responded('https://www.example.test/api', CHALLENGE);
    tracker.committed(win, PAGE);
    expect(tracker.isChallenged(win)).toBe(false);
  });

  it('keeps windows apart, ignores the part after #, and can be cleared', () => {
    const tracker = new ChallengeTracker<object>();
    const [a, b] = [{}, {}];
    tracker.responded(PAGE, CHALLENGE);
    tracker.committed(a, `${PAGE}#top`);
    tracker.committed(b, PAGE);
    expect(tracker.isChallenged(a)).toBe(true);
    expect(tracker.isChallenged(b)).toBe(false);
    tracker.responded(PAGE, CHALLENGE);
    tracker.clear();
    tracker.committed(b, PAGE);
    expect(tracker.isChallenged(b)).toBe(false);
  });
});

describe('settled', () => {
  afterEach(() => vi.useRealTimers());

  const fake = (loading: boolean) => {
    const events = new EventEmitter();
    let destroyed = false;
    const wc: Loading = {
      isDestroyed: () => destroyed,
      isLoadingMainFrame: () => loading,
      on: (event, listener) => events.on(event, listener),
      off: (event, listener) => events.off(event, listener),
    };
    return { events, wc, destroy: () => (destroyed = true) };
  };

  it('does not wait when nothing is loading, or the window is gone', async () => {
    expect(await settled(fake(false).wc, 1000)).toBe(true);
    const gone = fake(true);
    gone.destroy();
    expect(await settled(gone.wc, 1000)).toBe(true);
  });

  it('waits for the load to stop, and tidies up after itself', async () => {
    const { events, wc } = fake(true);
    const waiting = settled(wc, 1000);
    expect(events.listenerCount('did-stop-loading')).toBe(1);
    events.emit('did-stop-loading');
    expect(await waiting).toBe(true);
    expect(events.listenerCount('did-stop-loading') + events.listenerCount('destroyed')).toBe(0);
  });

  it('is released when the window is destroyed mid-wait', async () => {
    const { events, wc } = fake(true);
    const waiting = settled(wc, 1000);
    events.emit('destroyed');
    expect(await waiting).toBe(true);
  });

  it('gives up on a page that never stops loading', async () => {
    vi.useFakeTimers();
    const { events, wc } = fake(true);
    const waiting = settled(wc, 5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await waiting).toBe(false);
    expect(events.listenerCount('did-stop-loading') + events.listenerCount('destroyed')).toBe(0);
  });
});
