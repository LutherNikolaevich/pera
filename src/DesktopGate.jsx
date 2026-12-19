import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { DESKTOP_QUERY, stayGated } from './desktop.js';

export { DESKTOP_QUERY, stayGated };

export const useDesktopGate = (query = DESKTOP_QUERY) => {
  const [gated, setGated] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return undefined;
    const onChange = () => setGated((prev) => stayGated(prev, mql.matches));
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return gated;
};

export default function DesktopGate() {
  return (
    <main className="desktop-gate">
      <div className="desktop-gate-card">
        <div className="desktop-gate-top">
          <span className="desktop-gate-mark" aria-hidden="true">
            <Smartphone size={28} strokeWidth={2} />
          </span>
          <span className="brand">pera</span>
        </div>
        <h1>Open pera on your phone</h1>
        <section className="desktop-gate-how" aria-labelledby="desktop-gate-how-title">
          <h2 id="desktop-gate-how-title">Or emulate one in your browser</h2>
          <dl>
            <div>
              <dt>Chrome, Edge, Firefox</dt>
              <dd>
                <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> (<kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> on a Mac)
              </dd>
            </div>
            <div>
              <dt>Safari</dt>
              <dd>Develop &rarr; Enter Responsive Design Mode</dd>
            </div>
          </dl>
        </section>
      </div>
    </main>
  );
}
