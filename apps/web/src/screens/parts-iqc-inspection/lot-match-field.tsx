import { Button, Checkbox, Table, type Column } from '@crefle/web-ui';
import type { InspectionLotForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { ReactNode } from 'react';

import { formatPackage, formatQty } from '../../patterns/package-qty';

const t = messages.iqcInboundLot.drawer;
const tc = messages.iqcInboundLot.detail.columns;

export interface LotMatchText {
  matchHeading: string;
  selectAll: string;
  selectNone: string;
}

export interface LotMatchFieldProps {
  lots: readonly InspectionLotForward[];
  uomCode: string;
  value: readonly number[];
  disabled?: boolean;
  heading?: string;
  required?: boolean;
  error?: string | null;
  onChange: (next: number[]) => void;
  text?: LotMatchText;
  renderExtra?: (lot: InspectionLotForward) => ReactNode;
  layout?: 'list' | 'table';
}

export const LotNo = ({ lotNo }: { lotNo: string }) => {
  const cut = lotNo.lastIndexOf('|') + 1;

  return cut > 0 && cut < lotNo.length ? (
    <span className="iqc-inbound-lot-no" title={lotNo}>
      {lotNo.slice(0, cut)}
      <strong>{lotNo.slice(cut)}</strong>
    </span>
  ) : (
    <span className="iqc-inbound-lot-no">{lotNo}</span>
  );
};

export const LotMatchField = (props: LotMatchFieldProps) =>
  props.layout === 'table' ? <LotMatchTable {...props} /> : <LotMatchList {...props} />;

const toggled = (
  lots: readonly InspectionLotForward[],
  value: readonly number[],
  lotId: number,
): number[] =>
  value.includes(lotId)
    ? value.filter((id) => id !== lotId)
    : lots.map((each) => each.lotId).filter((id) => id === lotId || value.includes(id));

const MatchHeading = ({ heading, required }: { heading: string; required: boolean }) => (
  <h3 id="iqc-inbound-match-head" className="parts-iqc-sub-title">
    {heading}
    {required ? (
      <>
        {' '}
        <span className="required-mark" aria-hidden="true">
          *
        </span>
      </>
    ) : null}
  </h3>
);

const LotMatchTable = ({
  lots,
  uomCode,
  value,
  text = t,
  heading = text.matchHeading,
  required = true,
  disabled = false,
  error = null,
  onChange,
  renderExtra,
}: LotMatchFieldProps) => {
  const all = lots.length > 0 && value.length === lots.length;
  const columns: Column<InspectionLotForward>[] = [
    {
      key: 'pick',
      align: 'center',
      width: '44px',
      header: (
        <Checkbox
          checked={all}
          indeterminate={value.length > 0 && !all}
          disabled={disabled || lots.length === 0}
          aria-label={all ? text.selectNone : text.selectAll}
          onChange={() => onChange(all ? [] : lots.map((lot) => lot.lotId))}
        />
      ),
      render: (lot) => (
        <Checkbox
          checked={value.includes(lot.lotId)}
          disabled={disabled}
          aria-label={lot.lotNo}
          onChange={() => onChange(toggled(lots, value, lot.lotId))}
        />
      ),
    },
    {
      key: 'lotNo',
      header: tc.lotNo,
      align: 'center',
      render: (lot) => <LotNo lotNo={lot.lotNo} />,
    },
    {
      key: 'qty',
      header: tc.qty,
      align: 'center',
      width: '220px',
      render: (lot) => (
        <>
          {`${formatQty(lot.lotQty)} ${uomCode}`}
          {lot.package === null ? null : (
            <span className="parts-iqc-muted">{` / ${formatPackage(lot.package)}`}</span>
          )}
        </>
      ),
    },
    ...(renderExtra === undefined
      ? []
      : [
          {
            key: 'extra',
            header: '',
            width: '120px',
            align: 'center' as const,
            render: renderExtra,
          },
        ]),
  ];
  return (
    <section
      className="parts-iqc-card iqc-inbound-match is-table"
      aria-labelledby="iqc-inbound-match-head"
    >
      <MatchHeading heading={heading} required={required} />
      <div className="inspection-queue-table iqc-inbound-match-table">
        <Table
          density="compact"
          zebra={false}
          columns={columns}
          rows={[...lots]}
          getRowId={(lot) => String(lot.lotId)}
        />
      </div>
      {error === null ? null : (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
};

const LotMatchList = ({
  lots,
  uomCode,
  value,
  text = t,
  heading = text.matchHeading,
  required = true,
  disabled = false,
  error = null,
  onChange,
  renderExtra,
}: LotMatchFieldProps) => (
  <section className="parts-iqc-card iqc-inbound-match" aria-labelledby="iqc-inbound-match-head">
    <div className="parts-iqc-block-head">
      <MatchHeading heading={heading} required={required} />
      <span className="parts-iqc-footer-gap" />
      <Button
        variant="outlined"
        size="sm"
        disabled={disabled || lots.length === 0 || value.length === lots.length}
        onClick={() => onChange(lots.map((lot) => lot.lotId))}
      >
        {text.selectAll}
      </Button>
      <Button
        variant="outlined"
        size="sm"
        disabled={disabled || value.length === 0}
        onClick={() => onChange([])}
      >
        {text.selectNone}
      </Button>
    </div>
    <ul className="iqc-inbound-match-list">
      {lots.map((lot) => {
        const checked = value.includes(lot.lotId);

        return (
          <li key={lot.lotId}>
            <Checkbox
              checked={checked}
              disabled={disabled}
              aria-label={lot.lotNo}
              onChange={() => onChange(toggled(lots, value, lot.lotId))}
            />
            <LotNo lotNo={lot.lotNo} />
            <span>{`${formatQty(lot.lotQty)} ${uomCode}`}</span>
            {lot.package === null ? null : (
              <span className="parts-iqc-muted">{formatPackage(lot.package)}</span>
            )}
            {renderExtra?.(lot)}
          </li>
        );
      })}
    </ul>
    {error === null ? null : (
      <p className="field-error" role="alert">
        {error}
      </p>
    )}
  </section>
);
