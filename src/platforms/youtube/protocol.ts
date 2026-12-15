import type { CaptionLoadResult } from '../types';

export const BRIDGE_SOURCE = 'dualsubs';

export interface BridgeRequest {
  source: typeof BRIDGE_SOURCE;
  kind: 'request';
  requestId: string;
  videoId: string;
  sourceLang: string;
  targetLang: string;
}

export interface BridgePresenceMessage {
  source: typeof BRIDGE_SOURCE;
  kind: 'hello' | 'heartbeat' | 'bye';
}

export interface BridgeResponse {
  source: typeof BRIDGE_SOURCE;
  kind: 'response';
  requestId: string;
  result: CaptionLoadResult;
}
