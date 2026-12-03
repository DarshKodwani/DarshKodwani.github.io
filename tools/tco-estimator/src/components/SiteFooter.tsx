export function SiteFooter() {
  return (
    <footer className="tco-footer-panel">
      <div className="tco-footer-panel__copy">
        <div className="tco-kicker">Feedback</div>
        <h2>Want to walk through a GenAI business case together?</h2>
        <p>
          If you want to sense-check these assumptions for your organisation or suggest an
          addition to my FDE Toolkit, get in touch.
        </p>
      </div>
      <div className="tco-footer-panel__links">
        <a className="tco-link-cta" href="/agent.html">
          Ask My AI
        </a>
        <a className="tco-link-cta tco-link-cta--secondary" href="/fde-toolkit.html">
          FDE Toolkit
        </a>
        <a
          className="tco-link-cta tco-link-cta--secondary"
          href="https://www.linkedin.com/in/darsh-kodwani/"
          target="_blank"
          rel="noopener noreferrer"
        >
          LinkedIn
        </a>
        <a
          className="tco-link-cta tco-link-cta--secondary"
          href="https://github.com/DarshKodwani"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
        <a className="tco-link-cta tco-link-cta--secondary" href="mailto:darshkodwani13@gmail.com">
          Email
        </a>
      </div>
    </footer>
  );
}
