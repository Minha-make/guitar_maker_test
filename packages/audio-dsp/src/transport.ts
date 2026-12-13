import type { AudioTransportMode } from './types.js';

/**
 * Select SharedArrayBuffer only when cross-origin isolation is active;
 * otherwise fall back to direct Worklet <-> Worker MessagePort transport.
 */
export function detectPreferredTransportMode(): AudioTransportMode {
  const isolated =
    typeof globalThis !== 'undefined' &&
    'crossOriginIsolated' in globalThis &&
    (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;

  if (isolated && typeof SharedArrayBuffer !== 'undefined') {
    return 'shared-array-buffer';
  }
  return 'message-port';
}
