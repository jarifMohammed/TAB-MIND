import type { PopupRequest, PopupResponse } from '../shared/messages.js';

export async function sendPopupRequest(request: PopupRequest): Promise<PopupResponse> {
  const response: unknown = await chrome.runtime.sendMessage(request);
  if (
    typeof response === 'object' &&
    response !== null &&
    'ok' in response &&
    typeof response.ok === 'boolean'
  ) {
    return response as PopupResponse;
  }
  return { ok: false, error: 'Invalid response from background service worker' };
}
