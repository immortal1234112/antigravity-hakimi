import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { QUOTE_CATEGORY_META } from '../data/quotes';
import type { QuoteItem } from '../types/supervisor';

interface QuoteBubbleProps {
  quote: QuoteItem | null;
  onClose: () => void;
  onNext: () => void;
  compact?: boolean;
  onInteractiveEnter?: () => void;
  onInteractiveLeave?: () => void;
}

export const QuoteBubble: React.FC<QuoteBubbleProps> = ({
  quote,
  onClose,
  onNext,
  compact = false,
  onInteractiveEnter,
  onInteractiveLeave,
}) => {
  if (!quote) return null;
  const meta = QUOTE_CATEGORY_META[quote.category];

  return (
    <div
      className={`quote-bubble ${compact ? 'is-compact' : ''}`}
      onMouseEnter={onInteractiveEnter}
      onMouseLeave={onInteractiveLeave}
      onClick={onNext}
      role="status"
      title="点击切换下一句"
    >
      <div className="quote-bubble-header">
        <span
          className="quote-cat-badge"
          style={{ color: meta.color, backgroundColor: meta.bg, borderColor: `${meta.color}44` }}
        >
          {meta.label}
        </span>

        <div className="quote-bubble-actions">
          <button
            type="button"
            className="quote-mini-btn"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            title="换一句"
          >
            <RefreshCw size={11} />
          </button>
          <button
            type="button"
            className="quote-mini-btn"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            title="收起气泡"
          >
            <X size={11} />
          </button>
        </div>
      </div>

      <p className="quote-bubble-text">{quote.text}</p>
      <div className="quote-bubble-tail" />
    </div>
  );
};
