import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

const t = messages.inspectionResultInsights;

/** 말풍선이 떠 있는 시간 — 3초 뒤 저절로 닫힌다(사용자 2026-10-30). */
export const BASIS_TIP_MS = 3000;

/** 두 문장짜리 설명이 떠 있는 시간 — 한 줄 안내(3초)로는 다 읽기 어렵다. */
export const LONG_TIP_MS = 8000;

interface InfoTipProps {
  label: string;
  text: string;
  /** 저절로 닫히기까지. 기본 3초. */
  durationMs?: number;
}

/**
 * 「ⓘ 이름」 단추 — 누르면 설명을 말풍선으로 보인다. 늘 깔린 안내 줄 · 경고 줄을 대신한다.
 * 다시 누르거나 시간이 지나면 닫힌다.
 */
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

/**
 * 「ⓘ 집계 기준」 — 누르면 불량률 분모 안내를 말풍선으로 보인다(사용자 2026-10-30 · #217). 요약 아래에 늘 깔던 회색 안내 줄을
 * 대신한다. 다시 누르거나 3초가 지나면 닫힌다.
 */
export const AggregationBasis = () => (
  <InfoTip label={t.overview.basis} text={t.summary.defectRateNote} />
);
