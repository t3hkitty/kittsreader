import { recordPluginFailure } from '@hooks/persisted/useKittSettings';

export interface CloudflareChallengeEvent {
  pluginId: string;
  sourceName: string;
  url: string;
  detectedAt: string;
  status: number;
  reason: string;
  bannerText: string;
}

const CF_BODY_MARKERS = [
  'cf-ray',
  'cf-challenge',
  'just a moment...',
  'attention required! | cloudflare',
  '__cf_bm',
];

export function detectCloudflareChallenge(input: {
  pluginId: string;
  sourceName?: string;
  url: string;
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  nowIso?: string;
}): CloudflareChallengeEvent | null {
  const status = input.status ?? 0;
  const isCfStatus = status === 403 || status === 503 || status === 429;
  const headerEntries = Object.entries(input.headers ?? {});
  const hasCfHeader = headerEntries.some(
    ([k, v]) =>
      k.toLowerCase().includes('cf-ray') ||
      k.toLowerCase() === 'cf-mitigated' ||
      v.toLowerCase().includes('__cf_bm'),
  );
  const lowerBody = (input.body ?? '').toLowerCase();
  const matchedMarker = CF_BODY_MARKERS.find(m => lowerBody.includes(m));

  if (!isCfStatus && !hasCfHeader && !matchedMarker) {
    return null;
  }

  const reasons: string[] = [];
  if (isCfStatus) reasons.push(`HTTP ${status}`);
  if (hasCfHeader) reasons.push('CF header');
  if (matchedMarker) reasons.push(`marker:${matchedMarker}`);

  const sourceName = input.sourceName ?? input.pluginId;
  return {
    pluginId: input.pluginId,
    sourceName,
    url: input.url,
    detectedAt: input.nowIso ?? new Date().toISOString(),
    status,
    reason: reasons.join(' + '),
    bannerText: `Cloudflare detected on ${sourceName} — Open WebView`,
  };
}

export class CloudflareChallengeRegistry {
  private readonly active = new Map<string, CloudflareChallengeEvent>();
  private readonly listeners = new Set<
    (events: CloudflareChallengeEvent[]) => void
  >();

  public emit(event: CloudflareChallengeEvent): void {
    this.active.set(event.pluginId, event);
    recordPluginFailure(event.pluginId, event.reason);
    this.notify();
  }

  public clear(pluginId: string): void {
    if (this.active.delete(pluginId)) {
      this.notify();
    }
  }

  public getActive(): CloudflareChallengeEvent[] {
    return [...this.active.values()];
  }

  public subscribe(
    listener: (events: CloudflareChallengeEvent[]) => void,
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.getActive();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const cloudflareChallengeRegistry = new CloudflareChallengeRegistry();

export async function retryAfterWebViewClear<T>(
  retryFn: () => Promise<T>,
): Promise<T> {
  return retryFn();
}
