import './font.css';
import './index.css';
import { DESKTOP_QUERY } from './desktop.js';
import { initConsent } from './consent.js';
import { announceNewBuild } from './buildUpdate.js';

initConsent();

document.querySelector('link[data-deferred-css]')?.setAttribute('media', 'all');

const NO_TOUCH_CALLOUT =
  'button, a, .chip, .radio-seg label, .sort-seg label, .bottom-nav, .fab, .row-gesture, .well.live.stirring, img, svg, canvas';
document.addEventListener('contextmenu', (event) => {
  if (event.pointerType !== 'touch') return;
  if (!(event.target instanceof Element) || !event.target.closest(NO_TOUCH_CALLOUT)) return;
  event.preventDefault();
});

const loadApp = () => import('./App.jsx');
const isDesktop = typeof window !== 'undefined' && !!window.matchMedia?.(DESKTOP_QUERY).matches;

if (isDesktop) {
  import('./boot.jsx').then(({ mount }) => mount({ loadApp }));
} else {
  Promise.all([import('./boot.jsx'), loadApp()]).then(([{ mount }, { default: App }]) =>
    mount({ loadApp, preloadedApp: App })
  );
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const sw = navigator.serviceWorker;
  const UPDATE_CHECK_MS = 5 * 60 * 1000;
  const hadWorker = Boolean(sw.controller);
  let registration = null;
  let lastCheck = Date.now();
  let newBuildReady = false;

  sw.addEventListener('controllerchange', () => {
    if (!hadWorker) return;
    newBuildReady = true;
    announceNewBuild();
  });

  const TEXT_FIELDS = 'input:not([type=radio]):not([type=checkbox]):not([type=file]), textarea';
  const busy = () =>
    Boolean(document.querySelector('dialog[open], .undo-toast')) ||
    Boolean(document.activeElement?.matches?.('input, select, textarea')) ||
    Array.from(document.querySelectorAll(TEXT_FIELDS)).some(
      (el) => el.value !== el.defaultValue && !el.closest('dialog:not([open])')
    );

  const checkForNewBuild = () => {
    if (!registration) return;
    lastCheck = Date.now();
    registration.update().catch(() => {});
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return;
    if (newBuildReady && !busy()) {
      window.location.reload();
      return;
    }
    if (Date.now() - lastCheck >= UPDATE_CHECK_MS) checkForNewBuild();
  });

  setInterval(() => {
    if (document.visibilityState === 'visible') checkForNewBuild();
  }, UPDATE_CHECK_MS);

  window.addEventListener('load', () => {
    sw.register('./sw.js')
      .then((reg) => {
        registration = reg;
      })
      .catch((err) => {
        console.warn('SW registration failed:', err);
      });
  });
}
