import { useState } from 'react';

interface SiteHeaderProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function SiteHeader({ theme, onToggleTheme }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <nav className="site-nav" aria-label="Primary">
        <a className="site-nav__brand" href="/index.html">
          <span className="site-nav__brand-mark">DK</span>
          <span className="site-nav__brand-text">Darsh Kodwani</span>
        </a>

        <button
          type="button"
          className="theme-toggle"
          id="themeToggle"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
        >
          {theme === 'light' ? (
            <span aria-hidden="true">☀</span>
          ) : (
            <span aria-hidden="true">☾</span>
          )}
        </button>

        <button
          type="button"
          className={`site-nav__toggle${menuOpen ? ' is-open' : ''}`}
          aria-label="Toggle menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <span />
          <span />
          <span />
        </button>

        <div className={`site-nav__links${menuOpen ? ' is-open' : ''}`}>
          <a className="site-nav__link" href="/index.html" onClick={() => setMenuOpen(false)}>
            Home
          </a>
          <a className="site-nav__link" href="/about_me.html" onClick={() => setMenuOpen(false)}>
            About
          </a>
          <a className="site-nav__link" href="/research.html" onClick={() => setMenuOpen(false)}>
            Research
          </a>
          <a className="site-nav__link" href="/teaching.html" onClick={() => setMenuOpen(false)}>
            Teaching
          </a>
          <a className="site-nav__link" href="/media.html" onClick={() => setMenuOpen(false)}>
            Media
          </a>
          <a
            className="site-nav__link is-active"
            aria-current="page"
            href="/fde-toolkit.html"
            onClick={() => setMenuOpen(false)}
          >
            FDE Toolkit
          </a>
          <a className="site-nav__link" href="/agent.html" onClick={() => setMenuOpen(false)}>
            Ask My AI
          </a>
        </div>
      </nav>
    </header>
  );
}
