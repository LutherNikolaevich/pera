import { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { DESKTOP_QUERY, stayGated } from './desktop.js';
import { downloadBackup, prepareBackupPayload, readSavedBackup } from './backup.js';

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
  const [hasSaved, setHasSaved] = useState(() => Boolean(prepareBackupPayload(readSavedBackup())));
  const [exported, setExported] = useState(false);

  const handleExport = () => {
    const payload = prepareBackupPayload(readSavedBackup());
    if (!payload) {
      setHasSaved(false);
      return;
    }
    downloadBackup(payload, 'pera-backup');
    setExported(true);
  };

  return (
    <main className="desktop-gate">
      <div className="desktop-gate-card">
        <div className="desktop-gate-top">
          <span className="desktop-gate-mark" aria-hidden="true">
            <Smartphone size={28} strokeWidth={2} />
          </span>
          <span className="brand">pera</span>
        </div>
        <h1>pera is built for phones</h1>
        <p className="desktop-gate-copy">
          It&apos;s a one-handed spending notebook made for quick check-ins on a small screen. Open this page on your
          phone to track your daily allowance.
        </p>
        <p className="desktop-gate-note">
          Need a quick look from this computer? Make this window narrower and pera will open right away.
        </p>
        {hasSaved && (
          <section className="desktop-gate-backup" aria-labelledby="desktop-gate-backup-title">
            <h2 id="desktop-gate-backup-title">Saved data on this browser</h2>
            <p className="desktop-gate-backup-copy">
              Download a backup copy to move your entries to your phone.
            </p>
            <div className="desktop-gate-backup-actions">
              <button type="button" className="btn ink" onClick={handleExport}>
                <Download size={18} strokeWidth={2} aria-hidden="true" />
                Export saved backup
              </button>
              <p className="desktop-gate-status" role="status">
                {exported ? 'Backup downloaded.' : ''}
              </p>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
