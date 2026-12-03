import { useEffect, useRef } from 'react';
import type { HelpContent } from '../data/explanations';

interface HelpDialogProps {
  content: HelpContent | null;
  onClose: () => void;
}

export function HelpDialog({ content, onClose }: HelpDialogProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!content) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [content, onClose]);

  if (!content) return null;

  return (
    <div
      className="tco-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="tco-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tco-help-title"
      >
        <div className="tco-modal__head">
          <h3 id="tco-help-title">{content.title}</h3>
          <button
            ref={closeBtnRef}
            type="button"
            className="tco-modal__close"
            onClick={onClose}
            aria-label="Close explanation"
          >
            ×
          </button>
        </div>
        <div className="tco-modal__body">
          {content.paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
