import type { Platform } from './types';
import { youtubePlatform } from './youtube/adapter';

/** Register new sites here. Each adapter stays behind the Platform interface. */
export const platforms: readonly Platform[] = [youtubePlatform];

export function platformFor(url: URL): Platform | null {
  return platforms.find((platform) => platform.matches(url)) ?? null;
}
