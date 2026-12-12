import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

const t = messages.inspectionResultInsights;

export const BASIS_TIP_MS = 3000;

export const LONG_TIP_MS = 8000;

interface InfoTipProps {
  label: string;
  text: string;
  durationMs?: number;
}

export const InfoTip = ({ label, text, durationMs = BASIS_TIP_MS }: InfoTipProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const tipId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = window.setTimeout(() => setIsOpen(false), durationMs);
    return () => window.clearTimeout(timer);
  }, [isOpen, durationMs]);

  return (
    <span className="inspection-results-basis">
      <button
        type="button"
        className="inspection-results-basis-button"
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tipId : undefined}
        onClick={() => setIsOpen((open) => !open)}
      >
        <Icon name="info" size={16} aria-hidden />
        {label}
      </button>
      {isOpen && (
        <span id={tipId} role="tooltip" className="inspection-results-basis-tip">
          {text}
        </span>
      )}
    </span>
  );
};

export const AggregationBasis = () => (
  <InfoTip label={t.overview.basis} text={t.summary.defectRateNote} />
);
