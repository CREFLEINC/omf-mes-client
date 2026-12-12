import { Chip, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import type { SectionCheck, SummaryPart } from './release-checks';
import './release-check.css';

const c = messages.erpWorkOrderFlow.process.release.checks;

export const CheckMark = ({
  check,
  title,
}: {
  check: SectionCheck | undefined;
  title?: string;
}) => {
  const label = (text: string): string => (title === undefined ? text : `${title} ${text}`);
  if (check === undefined) return <span className="release-check-mark" aria-hidden="true" />;
  if (check.state === 'ok') {
    return (
      <Icon
        className="release-check-mark is-ok"
        name="check_circle"
        size={20}
        label={label(c.ok)}
      />
    );
  }
  if (check.state === 'warn') {
    return (
      <Icon className="release-check-mark is-warn" name="warning" size={20} label={label(c.warn)} />
    );
  }
  if (check.state === 'none') {
    return (
      <Icon
        className="release-check-mark is-none"
        name="do_not_disturb_on"
        size={20}
        label={label(c.none)}
      />
    );
  }
  return (
    <span className="release-check-mark" role="img" aria-label={label(c.pending)}>
      …
    </span>
  );
};

export const SummaryParts = ({ parts }: { parts: readonly SummaryPart[] }) => (
  <>
    {parts.map((part, at) =>
      typeof part === 'string' ? (
        <span key={at}>{part}</span>
      ) : (
        <span key={at}>
          <span className="release-check-summary-label">{part[0]}</span> {part[1]}
        </span>
      ),
    )}
  </>
);

export const CheckRow = ({
  title,
  check,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  check: SectionCheck | undefined;
  summary?: readonly SummaryPart[];
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) =>
  check?.state === 'none' ? (
    <section className="release-check-row" aria-label={title}>
      <h4 className="release-check-row-heading">
        <span className="release-check-row-head is-static">
          <CheckMark check={check} />
          <span className="release-check-row-title">{title}</span>
          {(summary ?? check.summary).map((part, at) => (
            <Chip key={at} variant="status" status="idle" size="sm">
              {typeof part === 'string' ? part : `${part[0]} ${part[1]}`}
            </Chip>
          ))}
        </span>
      </h4>
    </section>
  ) : (
    <section className="release-check-row" aria-label={title}>
      <h4 className="release-check-row-heading">
        <button
          type="button"
          className="release-check-row-head"
          aria-expanded={open}
          onClick={onToggle}
        >
          <CheckMark check={check} />
          <span className="release-check-row-title">{title}</span>
          {!open && (summary ?? check?.summary ?? []).length > 0 && (
            <span className="release-check-row-summary">
              <SummaryParts parts={summary ?? check?.summary ?? []} />
            </span>
          )}
          {(check?.alerts ?? []).map((alert) => (
            <Chip key={alert} variant="status" status="warning" size="sm">
              {alert}
            </Chip>
          ))}
          <Icon
            className="release-check-row-toggle"
            name={open ? 'expand_less' : 'expand_more'}
            size={20}
            aria-hidden
          />
        </button>
      </h4>
      {open && <div className="release-check-row-body">{children}</div>}
    </section>
  );
