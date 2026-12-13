import type { TranslationRequest } from '../types';

export interface CacheEntry {
  value: string;
  updatedAt: number;
}

export const CACHE_LIMIT = 1500;

export function translationCacheKey(
  engineId: string,
  request: TranslationRequest,
): string {
  const context = request.mode === 'word' ? (request.context ?? '') : '';
  return [
    engineId,
    request.mode,
    request.sourceLang,
    request.targetLang,
    context,
    request.text,
  ].join('\u0000');
}

export function engineCacheId(engine: string, openaiModel: string): string {
  return engine === 'openai' ? `openai:${openaiModel}` : engine;
}

export class MemoryTranslationCache {
  private readonly map = new Map<string, CacheEntry>();

  constructor(
    initial?: Record<string, CacheEntry>,
    private readonly limit = CACHE_LIMIT,
    private readonly now: () => number = Date.now,
  ) {
    if (!initial) return;
    for (const [key, entry] of Object.entries(initial)) {
      if (!entry || typeof entry.value !== 'string') continue;
      this.map.set(key, {
        value: entry.value,
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
      });
    }
    this.prune();
  }

  static from(
    initial: Record<string, CacheEntry> | undefined,
    limit = CACHE_LIMIT,
    now?: () => number,
  ): MemoryTranslationCache {
    return new MemoryTranslationCache(initial, limit, now);
  }

  get(key: string): string | null {
    const hit = this.map.get(key);
    if (!hit) return null;
    hit.updatedAt = this.now();
    return hit.value;
  }

  set(key: string, value: string): void {
    this.map.set(key, { value, updatedAt: this.now() });
    this.prune();
  }

  size(): number {
    return this.map.size;
  }

  toJSON(): Record<string, CacheEntry> {
    return Object.fromEntries(this.map);
  }

  private prune(): void {
    if (this.map.size <= this.limit) return;
    const oldest = [...this.map.entries()].sort(
      (a, b) => a[1].updatedAt - b[1].updatedAt,
    );
    const extra = this.map.size - this.limit;
    for (let index = 0; index < extra; index += 1) {
      const key = oldest[index]?.[0];
      if (key) this.map.delete(key);
    }
  }
}
