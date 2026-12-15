import { Button, Icon, SearchInput } from '@crefle/web-ui';
import { DatePicker } from '../date-picker';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { PartnerSelect } from '../partner-select';
import type { ListCondition } from './lot-list-state';
import { validatePeriod, type Period } from './period';
import type { TraceDirection } from './types';

const t = messages.traceTree;

export interface TraceFilterBarProps {
  direction: TraceDirection;
  scanning: boolean;
  onScan: (q: string) => void;
  condition: ListCondition | null;
  defaultPeriod: Period;
  partnerRole: 'SUPPLIER' | 'CUSTOMER';
  onSearch: (condition: ListCondition) => void;
  canReset: boolean;
  onReset: () => void;
}

export const TraceFilterBar = ({
  direction,
  scanning,
  onScan,
  condition,
  defaultPeriod,
  partnerRole,
  onSearch,
  canReset,
  onReset,
}: TraceFilterBarProps) => {
  const words = direction === 'FORWARD' ? t.material : t.product;
  const [q, setQ] = useState('');
  const scanRef = useRef<HTMLInputElement>(null);
  const [partner, setPartner] = useState('');
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const [periodError, setPeriodError] = useState<string | null>(null);
  const periodId = useId();
  const periodErrorId = useId();
  const partnerErrorId = useId();
  const partnerFieldId = useId();

  const appliedKey = JSON.stringify(condition);
  useEffect(() => {
    const applied = JSON.parse(appliedKey) as ListCondition | null;
    setPartner(applied === null ? '' : String(applied.partnerId));
    setPeriod(applied === null ? defaultPeriod : { from: applied.from, to: applied.to });
    setPartnerError(null);
    setPeriodError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 적용된 조건이 바뀔 때만 맞춘다
  }, [appliedKey]);

  const scan = (raw: string) => {
    const value = raw.trim();
    if (value === '' || scanning) return;
    onScan(value);
    scanRef.current?.select();
  };

  const search = () => {
    const reason = validatePeriod(period);
    setPeriodError(reason);
    setPartnerError(partner === '' ? words.partnerRequired : null);
    if (reason !== null || partner === '') return;
    onSearch({ partnerId: Number(partner), from: period.from, to: period.to });
  };

  const isChanged =
    canReset ||
    q !== '' ||
    partner !== '' ||
    period.from !== defaultPeriod.from ||
    period.to !== defaultPeriod.to;

  const reset = () => {
    setQ('');
    setPartner('');
    setPeriod(defaultPeriod);
    setPartnerError(null);
    setPeriodError(null);
    onReset();
  };

  return (
    <div className="filter-bar trace-tree-filter" role="search" aria-label={t.filterPane}>
      <div className="field-cell trace-tree-filter-scan">
        <SearchInput
          ref={scanRef}
          fullWidth
          label={words.scanLabel}
          placeholder={words.scanPlaceholder}
          value={q}
          loading={scanning}
          clearLabel={messages.common.clear}
          onChange={(event) => setQ(event.target.value)}
          onSearch={scan}
          onClear={() => setQ('')}
        />
      </div>
      <span className="trace-tree-filter-divider" aria-hidden="true" />
      <div className="field-cell trace-tree-filter-partner">
        <label className="field-label" htmlFor={partnerFieldId}>
          {words.partner}
          <span className="required-mark" aria-hidden="true">
            {' '}
            *
          </span>
        </label>
        <PartnerSelect
          id={partnerFieldId}
          includeInactive
          roleTypeCode={partnerRole}
          placeholder={words.partnerPlaceholder}
          value={partner === '' ? null : partner}
          aria-required
          invalid={partnerError !== null}
          aria-describedby={partnerError === null ? undefined : partnerErrorId}
          onChange={(value) => {
            setPartner(value);
            setPartnerError(null);
          }}
        />
        {partnerError !== null && (
          <span id={partnerErrorId} className="field-error" role="alert">
            {partnerError}
          </span>
        )}
      </div>
      <div className="field-cell trace-tree-filter-period">
        <label className="field-label" htmlFor={periodId}>
          {words.period}
          <span className="required-mark" aria-hidden="true">
            {' '}
            *
          </span>
        </label>
        <DatePicker
          id={periodId}
          mode="range"
          value={[period.from === '' ? null : period.from, period.to === '' ? null : period.to]}
          placeholder={t.periodPlaceholder}
          aria-required
          invalid={periodError !== null}
          aria-describedby={periodError === null ? undefined : periodErrorId}
          onChange={(value) => {
            setPeriod(value === null ? { from: '', to: '' } : { from: value[0], to: value[1] });
            setPeriodError(null);
          }}
        />
        {periodError !== null && (
          <span id={periodErrorId} className="field-error" role="alert">
            {periodError}
          </span>
        )}
      </div>
      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button leadingIcon={<Icon name="search" size={18} />} onClick={search}>
            {messages.common.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
