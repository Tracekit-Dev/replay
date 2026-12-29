/**
 * TraceKit Replay - Recording Notice
 * @package @tracekit/replay
 *
 * Tells the visitor that the session is recorded. It is on by default.
 */

import type { ReplayNotice } from './types';

const DISMISSED_KEY = 'tracekit_replay_notice';

function dismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false; // Storage is blocked: show the notice again.
  }
}

/**
 * Show the notice until the visitor closes it.
 * Styles are set through the style object, because a strict CSP blocks style elements.
 *
 * @returns A function that removes the notice
 */
export function showRecordingNotice(notice: Required<ReplayNotice>): () => void {
  let host: HTMLElement | null = null;
  let removed = false;

  const remove = () => {
    removed = true;
    window.removeEventListener('load', render);
    host?.remove();
    host = null;
  };

  function render(): void {
    try {
      if (removed || host || dismissed()) return;
      host = document.createElement('div');
      host.className = 'rr-block'; // The recorder ignores the notice.
      host.setAttribute('data-tracekit-replay-notice', '');
      Object.assign(host.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147483647' });

      const box = document.createElement('div');
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', notice.text);
      Object.assign(box.style, {
        display: 'flex', alignItems: 'center', gap: '12px', boxSizing: 'border-box', maxWidth: 'min(400px, calc(100vw - 32px))', padding: '12px 14px',
        font: '14px/1.4 system-ui, sans-serif', color: '#fff', background: '#18181b', border: '1px solid #52525b', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.3)',
      });

      const text = document.createElement('span');
      text.textContent = notice.text;
      if (notice.privacyUrl) {
        const link = document.createElement('a');
        link.href = notice.privacyUrl;
        link.textContent = notice.privacyLabel;
        Object.assign(link.style, { color: '#93c5fd', textDecoration: 'underline' });
        text.append(' ', link);
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = notice.button;
      Object.assign(button.style, {
        flex: 'none', minWidth: '44px', minHeight: '36px', padding: '0 12px', font: 'inherit', fontWeight: '600', color: '#18181b', background: '#fff', border: '0', borderRadius: '6px', cursor: 'pointer',
      });
      button.addEventListener('click', () => {
        try {
          localStorage.setItem(DISMISSED_KEY, '1');
        } catch {
          // Storage is blocked: the notice shows again on the next page.
        }
        remove();
      });

      box.append(text, button);
      // The shadow root keeps the styles of the page away from the notice.
      host.attachShadow({ mode: 'open' }).append(box);
      document.body.append(host);
    } catch {
      // Never crash the host application
    }
  }

  // Frameworks can replace the body while the page loads.
  if (document.readyState === 'complete') render();
  else window.addEventListener('load', render, { once: true });
  return remove;
}
