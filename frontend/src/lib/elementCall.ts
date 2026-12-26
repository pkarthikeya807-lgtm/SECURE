/**
 * Builds the URL for embedding a self-hosted Element Call (MatrixRTC) instance.
 * Only permits HTTPS (or localhost for dev) URLs matching the configured origin.
 */

import { isSecureEndpoint } from './config';

export interface ElementCallParams {
  elementCallUrl: string;
  roomId: string;
  userId: string;
  deviceId: string;
  displayName: string;
  theme: 'dark' | 'light';
  video: boolean;
}

export function buildElementCallEmbedUrl(params: ElementCallParams): string | null {
  if (!params.elementCallUrl || !isSecureEndpoint(params.elementCallUrl)) {
    return null;
  }

  let base: URL;
  try {
    base = new URL(params.elementCallUrl);
  } catch {
    return null;
  }

  // Element Call widget / embedded room URL parameters
  const query = new URLSearchParams({
    roomId: params.roomId,
    userId: params.userId,
    deviceId: params.deviceId,
    displayName: params.displayName,
    theme: params.theme,
    perParticipantE2EE: 'true',
    skipLobby: 'false',
    hideHeader: 'false',
    hideScreensharing: 'true',
    intent: params.video ? 'start_call' : 'start_call_audio',
  });

  // Pass fragment parameters as supported by Element Call SPA mode
  base.hash = `/room/#?${query.toString()}`;
  return base.toString();
}
