import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../shared/constants.js';
import './App.css';

export function App() {
  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div className="popup-title-row">
          <h1 className="popup-title">{APP_NAME}</h1>
          <span className="popup-version">v{APP_VERSION}</span>
        </div>
        <p className="popup-subtitle">Local-first, context-aware tab organization</p>
      </header>

      <section className="popup-status" aria-label="Extension status">
        <div className="status-badge">
          <span className="status-dot" aria-hidden="true" />
          <span>Ready</span>
        </div>
        <p className="status-detail">{CURRENT_PHASE}</p>
      </section>
    </main>
  );
}
