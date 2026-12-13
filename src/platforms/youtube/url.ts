const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

export function isYouTubeHost(url: URL): boolean {
  return url.hostname === 'www.youtube.com';
}

export function getYouTubeVideoId(url: URL): string | null {
  if (!isYouTubeHost(url) || url.pathname !== '/watch') return null;
  const id = url.searchParams.get('v');
  if (!id || !VIDEO_ID.test(id)) return null;
  return id;
}

export function canonicalWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function watchUrlAt(videoId: string, timestampSec: number): string {
  const seconds = Math.max(0, Math.floor(timestampSec));
  return `${canonicalWatchUrl(videoId)}&t=${seconds}s`;
}
