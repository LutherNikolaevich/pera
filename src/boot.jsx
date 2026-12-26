import React from 'react';
import ReactDOM from 'react-dom/client';
import ConsentBanner from './ConsentBanner.jsx';
import DesktopGate, { useDesktopGate } from './DesktopGate.jsx';
import { downloadBackup, readSavedBackup } from './backup.js';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('App crash caught by ErrorBoundary:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      const saved = readSavedBackup();
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'grid',
            placeItems: 'center',
            padding: '24px',
            background: 'var(--ground, oklch(28% 0.037 166deg))',
            color: 'var(--fg, oklch(96% 0.017 92deg))',
            fontFamily: "'Bricolage Grotesque Variable', system-ui, sans-serif"
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: '400px',
              background: 'var(--panel, oklch(32% 0.042 166deg))',
              color: 'var(--fg, oklch(96% 0.017 92deg))',
              padding: '24px',
              borderRadius: '16px'
            }}
          >
            <h1 style={{ fontWeight: 700, fontSize: '1.75rem', marginBottom: '8px' }}>
              Something went wrong
            </h1>
            <p style={{ marginBottom: '16px', fontSize: '0.9375rem', color: 'var(--fg-muted, oklch(83% 0.03 110deg))' }}>
              {saved
                ? 'pera hit a problem it could not recover from. What you saved is still on this device. Save a copy of it before trying anything else.'
                : 'pera hit a problem it could not recover from.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {saved && (
                <button type="button" className="btn ink" onClick={() => downloadBackup(saved, 'pera-data-copy')}>
                  Save a copy of my data
                </button>
              )}
              <button type="button" className={`btn ${saved ? 'outline' : 'ink'}`} onClick={() => window.location.reload()}>
                Reload pera
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function mount({ loadApp, preloadedApp = null }) {
  const LazyApp = preloadedApp ? null : React.lazy(loadApp);

  function Root() {
    const desktop = useDesktopGate();
    if (desktop) return <DesktopGate />;
    const AppComponent = preloadedApp || LazyApp;
    return (
      <React.Suspense fallback={null}>
        <AppComponent />
        <ConsentBanner />
      </React.Suspense>
    );
  }

  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundary>
        <Root />
      </ErrorBoundary>
    </React.StrictMode>
  );
}
