import { messages } from '@omf-mes/i18n';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { PopMissedScans } from '../../patterns/pop-missed-scans';
import { popScanPendingText, usePopScanQueue } from '../../patterns/pop-scan-queue';
import { scanFailureText, withinScanTimeout } from '../../patterns/pop-scan-timeout';
import {
  PuButton,
  PuDialog,
  PuEmpty,
  PuRemoveButton,
  PuScanField,
  PuScrollList,
  puCx,
} from '../../patterns/pop-uniform';
import { useSerialLookup, type SerialLookup } from '../oqc-inspection/queries';
import {
  checkScannedSerial,
  isNgLocked,
  toSerialRow,
  type SerialJudgment,
  type SerialRow,
} from '../oqc-inspection/serials';

const shared = messages.oqcInspection.serials;
const t = messages.popOqcInspection.serial;
const dialog = messages.popUniform.dialog;

const ngCount = (rows: readonly SerialRow[]): number =>
  rows.filter((row) => row.judgment === 'NG').length;

export const PopSerialSummary = ({
  rows,
  disabled,
  onOpen,
}: {
  rows: readonly SerialRow[];
  disabled: boolean;
  onOpen: () => void;
}) => (
  <div className="oqc-sersum">
    <span className="t">
      {t.summary(rows.length, ngCount(rows))}
      <small>{t.summaryHint}</small>
    </span>
    <PuButton disabled={disabled} onClick={onOpen}>
      {t.open}
    </PuButton>
  </div>
);

export interface PopSerialDialogProps {
  inspectionRequestId: number;
  itemId: number;
  rows: SerialRow[];
  onChange: (rows: SerialRow[]) => void;
  serverError?: string;
  disabled: boolean;
  onClose: () => void;
}

export const PopSerialDialog = ({
  inspectionRequestId,
  itemId,
  rows,
  onChange,
  serverError,
  disabled,
  onClose,
}: PopSerialDialogProps) => {
  const lookUp = useSerialLookup();
  const lookup = useMutation<SerialLookup, Error, string>({
    mutationFn: (serialNo) =>
      withinScanTimeout(async (signal) => {
        const found = await lookUp(serialNo, signal);
        if (found.kind === 'failed') throw new Error(shared.lookupFailed);
        return found;
      }),
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const [kept] = useState(rows);
  const [value, setValue] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [lastOk, setLastOk] = useState(false);

  const scans = usePopScanQueue({
    lookup,
    isTyping: value !== '',
    onStart: () => {
      setScanError(null);
      setLastOk(false);
    },
    onFound: (found, serialNo) => {
      if (found.kind !== 'found') {
        setScanError(shared.notFound(serialNo));
        return false;
      }
      const blocked = checkScannedSerial(found.scan, { inspectionRequestId, itemId, rows });
      setScanError(blocked);
      if (blocked !== null)
        return rows.some((row) => row.serialNumberId === found.scan.serialNumberId);
      onChange([...rows, toSerialRow(found.scan)]);
      setLastOk(true);
      return true;
    },
    onFailed: (cause) => {
      setScanError(scanFailureText(cause, shared.lookupFailed));
    },
    stopsQueue: () => true,
  });

  const send = (raw: string): void => {
    const serialNo = raw.trim();
    if (serialNo === '') return;
    setValue('');
    scans.enqueue(serialNo);
    inputRef.current?.focus();
  };

  const setJudgment = (serialNumberId: number, judgment: SerialJudgment): void => {
    onChange(
      rows.map((row) => (row.serialNumberId === serialNumberId ? { ...row, judgment } : row)),
    );
  };

  return (
    <PuDialog
      title={t.open}
      wide
      onClose={() => {
        onChange(kept);
        onClose();
      }}
      footer={
        <>
          <PuButton
            onClick={() => {
              onChange(kept);
              onClose();
            }}
          >
            {dialog.cancel}
          </PuButton>
          <PuButton variant="primary" disabled={scans.isWorking} onClick={onClose}>
            {dialog.confirm}
          </PuButton>
        </>
      }
    >
      <div className="oqc-ser">
        <PuScanField
          label={
            <>
              {t.label}
              <span className="oqc-ser-count">{t.count(rows.length, ngCount(rows))}</span>
            </>
          }
          ariaLabel={shared.scanLabel}
          value={value}
          onChange={(next) => {
            setValue(next);
            setLastOk(false);
          }}
          onSubmit={send}
          done={lastOk}
          pendingText={popScanPendingText(scans)}
          error={scans.isWorking ? null : (scanError ?? serverError ?? null)}
          manual={{ label: t.manualLabel }}
          disabled={disabled}
          inputRef={inputRef}
          autoFocus
        />
        <PopMissedScans codes={scans.missedCodes} onDismiss={scans.dismissMissed} />
        {rows.length === 0 ? (
          <PuEmpty icon="scan" title={t.emptyTitle} hint={t.emptyHint} />
        ) : (
          <PuScrollList
            className="table"
            label={t.open}
            revealKey={rows.at(-1)?.serialNumberId ?? null}
          >
            {rows.map((row) => (
              <div
                key={row.serialNumberId}
                data-scroll-row={row.serialNumberId}
                className="oqc-serial"
              >
                <div className="n">
                  <b>{row.serialNo}</b>
                  <span>
                    {row.lotNo}
                    {row.previous !== undefined &&
                      ` ${shared.previous(row.previous.firstJudgmentCode, row.previous.finalJudgmentCode)}`}
                  </span>
                </div>
                <span className="pu-judge-pair" role="group" aria-label={shared.columns.judgment}>
                  {(['OK', 'NG'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={puCx(
                        'pu-judge',
                        code === 'OK' ? 'j-ok' : 'j-ng',
                        row.judgment === code && 'is-on',
                      )}
                      aria-pressed={row.judgment === code}
                      disabled={disabled || (code === 'NG' && isNgLocked(row))}
                      title={code === 'NG' && isNgLocked(row) ? shared.firstOkLocked : undefined}
                      onClick={() => {
                        setJudgment(row.serialNumberId, code);
                      }}
                    >
                      {code === 'OK' ? shared.ok : shared.ng}
                    </button>
                  ))}
                </span>
                <PuRemoveButton
                  label={t.remove(row.serialNo)}
                  disabled={disabled}
                  onClick={() => {
                    onChange(rows.filter((other) => other.serialNumberId !== row.serialNumberId));
                  }}
                />
              </div>
            ))}
          </PuScrollList>
        )}
      </div>
    </PuDialog>
  );
};
