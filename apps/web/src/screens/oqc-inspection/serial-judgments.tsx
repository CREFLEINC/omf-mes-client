import { Button, EmptyState, Icon, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useClientPage } from '../../patterns/client-page';
import { PageNav } from '../../patterns/page-nav';
import { useSerialLookup } from './queries';
import { SerialScanField } from './serial-scan-field';
import {
  checkScannedSerial,
  isNgLocked,
  toSerialRow,
  type SerialJudgment,
  type SerialRow,
} from './serials';

const t = messages.oqcInspection.serials;
const j = t.judge;

export interface SerialJudgmentsProps {
  inspectionRequestId: number;
  itemId: number;
  rows: SerialRow[];
  onChange: (rows: SerialRow[]) => void;
  serverError?: string;
  disabled: boolean;
}

export const SerialJudgments = ({
  inspectionRequestId,
  itemId,
  rows,
  onChange,
  serverError,
  disabled,
}: SerialJudgmentsProps) => {
  const lookup = useSerialLookup();
  const idPrefix = useId();
  const previousIdOf = (serialNumberId: number): string =>
    `${idPrefix}-previous-${String(serialNumberId)}`;
  const [scanError, setScanError] = useState<string | null>(null);
  const paging = useClientPage(rows);

  const scan = async (serialNo: string): Promise<boolean> => {
    const found = await lookup(serialNo);
    if (found.kind === 'notFound') {
      setScanError(j.notFound);
      return false;
    }
    if (found.kind === 'failed') {
      setScanError(t.lookupFailed);
      return true;
    }
    const blocked = checkScannedSerial(found.scan, { inspectionRequestId, itemId, rows });
    setScanError(blocked);
    if (blocked === null) {
      onChange([...rows, toSerialRow(found.scan)]);
      paging.nav.onChangePage(Math.ceil((rows.length + 1) / paging.nav.meta.size));
    }
    return true;
  };

  const okCount = rows.filter((row) => row.judgment === 'OK').length;
  const ngCount = rows.filter((row) => row.judgment === 'NG').length;

  const setJudgment = (serialNumberId: number, judgment: SerialJudgment): void =>
    onChange(
      rows.map((row) => (row.serialNumberId === serialNumberId ? { ...row, judgment } : row)),
    );

  const columns: Column<SerialRow>[] = [
    { key: 'serialNo', header: j.columns.serialNo, width: '168px', align: 'center' },
    { key: 'lotNo', header: j.columns.lotNo, align: 'center' },
    {
      key: 'previous',
      header: j.columns.previous,
      align: 'center',
      render: (row) =>
        row.previous === undefined ? (
          ''
        ) : (
          <span id={previousIdOf(row.serialNumberId)}>
            {t.previous(row.previous.firstJudgmentCode, row.previous.finalJudgmentCode)}
          </span>
        ),
    },
    {
      key: 'judgment',
      header: j.columns.judgment,
      align: 'center',
      width: '200px',
      render: (row) => (
        <span className="form-actions">
          {(['OK', 'NG'] as const).map((code) => (
            <Button
              key={code}
              type="button"
              size="sm"
              variant={row.judgment === code ? 'filled' : 'outlined'}
              aria-pressed={row.judgment === code}
              disabled={disabled || (code === 'NG' && isNgLocked(row))}
              title={code === 'NG' && isNgLocked(row) ? t.firstOkLocked : undefined}
              aria-describedby={
                code === 'NG' && isNgLocked(row) ? previousIdOf(row.serialNumberId) : undefined
              }
              onClick={() => setJudgment(row.serialNumberId, code)}
            >
              {code === 'OK' ? t.ok : t.ng}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="text"
            disabled={disabled}
            onClick={() =>
              onChange(rows.filter((other) => other.serialNumberId !== row.serialNumberId))
            }
          >
            {t.remove}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <section className="oqc-inspection-serial-box" aria-label={j.heading}>
      <div className="oqc-inspection-serial-box-head">
        <div className="oqc-inspection-serial-box-title">
          <h3>{j.heading}</h3>
        </div>
        <span className="oqc-inspection-guide-chips">
          <span>{j.inspected(rows.length)}</span>
          <span data-tone="accepted">{j.accepted(okCount)}</span>
          <span data-tone="rejected">{j.rejected(ngCount)}</span>
        </span>
      </div>
      <SerialScanField
        label={j.scanLabel}
        labelHint={j.scanHint}
        placeholder={j.scanPlaceholder}
        error={scanError ?? serverError ?? null}
        disabled={disabled}
        onScan={scan}
      />
      <div className="oqc-inspection-serial-box-table">
        <Table
          caption={<span className="oqc-inspection-visually-hidden">{j.heading}</span>}
          density="compact"
          columns={columns}
          rows={paging.rows}
          getRowId={(row) => String(row.serialNumberId)}
          empty={
            <EmptyState
              size="sm"
              icon={<Icon name="qr_code_scanner" size={32} />}
              title={j.emptyTitle}
              description={j.emptyDescription}
            />
          }
        />
      </div>
      <PageNav {...paging.nav} />
    </section>
  );
};
