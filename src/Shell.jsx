import { ArrowLeft, Settings } from 'lucide-react';

const IDLE_NAV_SWIPE = { scrubbing: false, previewIndex: null, handlers: {} };

export default function Shell({
  view,
  isSettings,
  scrolled,
  dateLabel,
  hideDate = false,
  moneyViews,
  onNavClick,
  navSwipe = IDLE_NAV_SWIPE,
  onBackClick,
  backHref,
  backLabel,
  fab = null,
  children
}) {
  const activeIndex = Math.max(
    0,
    moneyViews.findIndex((v) => v.id === view)
  );
  const pillIndex = navSwipe.previewIndex ?? activeIndex;

  return (
    <>
      <header className={`topbar ${scrolled ? 'is-scrolled' : ''}`} data-swipe-ignore>
        {isSettings ? (
          <a
            className="icon-btn back-btn"
            href={backHref}
            onClick={onBackClick}
            aria-label={backLabel}
            aria-keyshortcuts="Escape"
            title="Back (Esc)"
          >
            <ArrowLeft size={22} strokeWidth={2} aria-hidden="true" />
          </a>
        ) : (
          <span className="brand">pera</span>
        )}
        <span className={hideDate ? 'sr-only' : 'topbar-date'}>{dateLabel}</span>
        {!isSettings && (
          <a
            className="icon-btn settings-btn"
            href="#/settings"
            aria-label="Settings"
            aria-keyshortcuts=","
            title="Settings (,)"
          >
            <Settings size={22} strokeWidth={2} aria-hidden="true" />
          </a>
        )}
      </header>

      <div className="rail" data-swipe-ignore>
        {fab}
        <nav
          className={`bottom-nav ${navSwipe.scrubbing ? 'is-scrubbing' : ''}`}
          aria-label="Money"
          data-swipe-owner="nav"
          {...navSwipe.handlers}
        >
          <span className="nav-surface" aria-hidden="true" />
          <div
            className="nav-list"
            style={{ '--nav-count': String(moneyViews.length), '--nav-idx': String(pillIndex) }}
          >
            <span className="nav-ink" aria-hidden="true" />
            {moneyViews.map(({ id, label, Icon }, i) => (
              <a
                key={id}
                href={`#/${id}`}
                onClick={(e) => onNavClick(e, id)}
                aria-current={view === id ? 'page' : undefined}
                aria-keyshortcuts={String(i + 1)}
                aria-label={label}
                draggable={false}
                className={navSwipe.scrubbing && navSwipe.previewIndex === i ? 'is-scrub-target' : undefined}
              >
                <span className="nav-icon">
                  <Icon size={22} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="nav-label">{label}</span>
                <kbd className="nav-kbd" aria-hidden="true">{i + 1}</kbd>
              </a>
            ))}
          </div>
        </nav>
      </div>

      <main className="main">{children}</main>
    </>
  );
}
