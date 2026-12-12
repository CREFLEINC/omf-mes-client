import { Button, EmptyState, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { lookupDisplayLabelWithInactive } from '../../patterns/lookup-display';

import { endAvailability } from './end-policy';
import { PolicyStatusChip } from './policy-list-pane';
import { parseQuantity, shotCount } from './preview';
import { axisValue, formulaText, policyStatus, scopeLevelText, type ScopeLookups } from './scope';
import { SCOPE_AXES, type OperationPolicy } from './types';

const t = messages.shotConversion;

export interface PolicyDetailPaneProps {
  policy: OperationPolicy;
  lookups: ScopeLookups;
  today: string;
  actionsReady: boolean;
  onEdit: () => void;
  onEnd: () => void;
}

export const PolicyDetailPane = ({
  policy,
  lookups,
  today,
  actionsReady,
  onEdit,
  onEnd,
}: PolicyDetailPaneProps) => {
  const quantityId = useId();
  const [quantity, setQuantity] = useState('');
  const end = endAvailability(policy);
  const ratio = policy.valueNumeric ?? null;
  const parsed = parseQuantity(quantity);
  const shots = shotCount(parsed, ratio);

  const axisCells: DetailHeadCell[] = SCOPE_AXES.map((axis) => {
    const value = axisValue(policy, axis);
    return {
      key: axis,
      label: t.scope[axis],
      value:
        value === null ? t.scope.all : lookupDisplayLabelWithInactive(lookups[axis], String(value)),
      size: axis === 'itemId' ? 'wide' : undefined,
    };
  });

  const cells: DetailHeadCell[] = [
    {
      key: 'status',
      label: t.board.columns.status,
      value: <PolicyStatusChip status={policyStatus(policy, today)} />,
    },
    { key: 'scope', label: t.board.columns.scope, value: scopeLevelText(policy) },
    { key: 'ratio', label: t.board.columns.ratio, value: ratio ?? t.fields.notRecorded },
    ...axisCells,
    { key: 'formula', label: t.fields.formula, value: formulaText(policy) ?? t.fields.notRecorded },
    { key: 'effectiveFrom', label: t.board.columns.effectiveFrom, value: policy.effectiveFrom },
    {
      key: 'effectiveTo',
      label: t.board.columns.effectiveTo,
      value: policy.effectiveTo ?? t.board.noEnd,
    },
  ];

  return (
    <div className="shot-conversion-detail">
      <div className="shot-conversion-detail-actions">
        {!end.can && end.reason !== null && <span className="field-note">{end.reason}</span>}
        <Button
          variant="outlined"
          size="sm"
          disabled={!actionsReady || !end.can}
          leadingIcon={<Icon name="event_busy" size={16} aria-hidden />}
          onClick={onEnd}
        >
          {t.end.action}
        </Button>
        <Button
          variant="outlined"
          size="sm"
          disabled={!actionsReady}
          leadingIcon={<Icon name="edit" size={16} aria-hidden />}
          onClick={onEdit}
        >
          {t.board.edit}
        </Button>
      </div>

      <DetailHead label={t.board.detailLabel} cells={cells} />

      {ratio !== null && (
        <section className="shot-conversion-calc" aria-label={t.board.calcTitle}>
          <h3 className="shot-conversion-section-title">{t.board.calcTitle}</h3>
          <div className="shot-conversion-calc-row">
            <label htmlFor={quantityId}>{t.board.calcQuantity}</label>
            <TextField
              id={quantityId}
              inputMode="decimal"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder={t.preview.quantityPlaceholder}
            />
            {shots !== null && parsed !== null && (
              <output className="shot-conversion-calc-result">
                {t.board.calcResult(parsed, ratio, shots)}
              </output>
            )}
            {parsed === null && quantity.trim() !== '' && (
              <span className="field-note">{t.preview.quantityNumber}</span>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export const PolicyDetailEmpty = () => (
  <EmptyState
    size="sm"
    title={t.board.detailEmptyTitle}
    description={t.board.detailEmptyDescription}
  />
);
