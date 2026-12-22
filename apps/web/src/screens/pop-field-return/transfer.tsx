import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopOnline } from '../../patterns/pop-online';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuKv,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  applyKeypadKey,
  puPadInputProps,
  type PuChipTone,
  type PuKey,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import {
  defaultTransferQtyText,
  parseReturnQty,
  returnQtyProblemOf,
  type IssuedLotRow,
  type TransferTarget,
} from './lines';
import { useTransferCreate } from './mutations';
import { useTransferTargets } from './queries';

const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string | undefined): string =>
  uom === undefined || uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

export const TARGET_STATUS: Readonly<
  Record<string, { key: 'released' | 'inProgress' | 'suspended'; tone: PuChipTone }>
> = {
  RELEASED: { key: 'released', tone: 'idle' },
  IN_PROGRESS: { key: 'inProgress', tone: 'info' },
  SUSPENDED: { key: 'suspended', tone: 'warn' },
};

export interface Transferred {
  adjustmentId: number;
  lotNo: string;
  qty: number;
  uomCode: string;
  workOrderNo: string;
}

export const TransferTo = ({
  workOrderId,
  lot,
  band,
  onBack,
  onDone,
  errorText,
}: {
  workOrderId: number;
  lot: IssuedLotRow;
  band: React.ReactNode;
  onBack: () => void;
  onDone: (record: Transferred) => void;
  errorText: (cause: unknown, fallback: string) => string;
}) => {
  const t = words();
  const tt = t.transfer;
  const { workerNo } = usePopIdentity();
  const isOnline = usePopOnline();
  const targets = useTransferTargets(workOrderId, lot.lotId);
  const create = useTransferCreate();

  const [picked, setPicked] = useState<number | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items = targets.data?.items ?? [];
  const only = items.length === 1 ? (items[0]?.workOrderId ?? null) : null;
  const target = items.find((item) => item.workOrderId === (picked ?? only)) ?? null;
  const qtyText =
    typed ??
    (targets.data === undefined
      ? ''
      : defaultTransferQtyText(targets.data.surplusQty, lot.remainingQty));
  const problem = returnQtyProblemOf(qtyText, lot.remainingQty);
  const canSubmit =
    target !== null && problem === null && workerNo !== null && isOnline && !create.isPending;

  const submit = (): void => {
    const qty = parseReturnQty(qtyText);
    if (target === null || qty === null || workerNo === null || !canSubmit) return;
    create.mutate(
      { workOrderId, lotId: lot.lotId, qty, toWorkOrderId: target.workOrderId, workerNo },
      {
        onSuccess: (record) => {
          onDone({
            adjustmentId: record.adjustmentId,
            lotNo: lot.lotNo,
            qty,
            uomCode: lot.uomCode,
            workOrderNo: target.workOrderNo,
          });
        },
        onError: (cause) => {
          setError(errorText(cause, tt.failed));
        },
      },
    );
  };

  const actionBar = (
    <PuActionBar
      label={tt.title}
      lead={
        <PuButton icon="swap" disabled={create.isPending} onClick={onBack}>
          {tt.back}
        </PuButton>
      }
    >
      <PuButton variant="primary" icon="check" disabled={!canSubmit} onClick={submit}>
        {create.isPending ? tt.submitting : tt.submit}
      </PuButton>
    </PuActionBar>
  );

  const pressQtyKey = (key: PuKey): void => {
    setTyped((text) =>
      applyKeypadKey(text ?? (key === 'back' ? qtyText : ''), key, { decimal: true }),
    );
    setError(null);
  };
  const clearQty = (): void => {
    setTyped('');
  };

  return (
    <>
      <PopWorkerMissingBanner workerNo={workerNo} />
      <PuScreen className="pfr-body" band actionBar={actionBar}>
        {band}
        <PuCols variant="k2">
          <PuSection title={tt.title} className="pfr-work" bodyClassName="pfr-work-body">
            <PuKv
              items={[
                { label: tt.lotLabel, value: lot.lotNo },
                { label: tt.lotItem, value: `${lot.itemCode} ${lot.itemName}` },
                { label: tt.remaining, value: withUnit(lot.remainingQty, lot.uomCode) },
              ]}
            />
            {!isOnline && (
              <PuNote tone="bad">
                {t.offline} <small>{t.offlineDetail}</small>
              </PuNote>
            )}
            {error !== null && <PuNote tone="bad">{error}</PuNote>}
            {targets.isPending ? (
              <PuNote live>{tt.loading}</PuNote>
            ) : targets.isError ? (
              <PuNote tone="bad">{errorText(targets.error, tt.loadFailed)}</PuNote>
            ) : items.length === 0 ? (
              <PuEmpty title={tt.empty} hint={tt.emptyHint} />
            ) : (
              <PuScrollList label={tt.title} revealKey={target?.workOrderId ?? null}>
                <ul className="pu-list pfr-list" aria-label={tt.title}>
                  {items.map((item) => (
                    <li key={item.workOrderId} data-scroll-row={item.workOrderId}>
                      <TargetRow
                        item={item}
                        uomCode={targets.data.uomCode}
                        selected={target?.workOrderId === item.workOrderId}
                        disabled={create.isPending}
                        onPick={() => {
                          setPicked(item.workOrderId);
                          setError(null);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </PuScrollList>
            )}
          </PuSection>

          <PuSection title={tt.qtyLabel} className="pfr-qty" split>
            <div className="pfr-qty-main">
              <PuField label={tt.qtyLabel} required>
                <div className="pu-row">
                  <PuInput
                    value={qtyText}
                    aria-label={tt.qtyLabel}
                    numeric
                    target
                    need={qtyText === ''}
                    {...puPadInputProps({
                      onKey: pressQtyKey,
                      onClearAll: clearQty,
                      disabled: create.isPending,
                    })}
                  />
                  <span className="pu-unit">{lot.uomCode}</span>
                </div>
              </PuField>
              <span className="pfr-hint">
                {tt.qtyHint(withUnit(lot.remainingQty, lot.uomCode))}
              </span>
              {problem === 'over' && (
                <PuNote tone="bad">{tt.over(qtyFormat.format(lot.remainingQty))}</PuNote>
              )}
            </div>
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={tt.qtyLabel}
                showTarget={false}
                decimal
                disabled={create.isPending}
                onKey={pressQtyKey}
                onClearAll={clearQty}
              />
            </div>
          </PuSection>
        </PuCols>
      </PuScreen>
    </>
  );
};

export const TargetRow = ({
  item,
  uomCode,
  selected,
  disabled,
  onPick,
}: {
  item: TransferTarget;
  uomCode: string;
  selected: boolean;
  disabled: boolean;
  onPick: () => void;
}) => {
  const t = words().transfer;
  const status = TARGET_STATUS[item.statusCode];
  const start = formatPlantDateTime(item.plannedStartAt);

  return (
    <button
      type="button"
      className={`pu-item${selected ? ' is-selected' : ''}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onPick}
    >
      <span className="pu-item-top">
        <b className="name">{item.itemName}</b>
        <span className="chips">
          {status !== undefined && (
            <PuChip tone={status.tone}>{messages.workStart.list.status[status.key]}</PuChip>
          )}
        </span>
      </span>
      <span className="pu-item-sub pfr-target-sub">
        <span>{item.itemCode}</span>
        <span className="pfr-target-item">{item.workOrderNo}</span>
        {start !== null && <span>{t.plannedStart(start)}</span>}
        <span className="pfr-returnable">{t.required(withUnit(item.requiredQty, uomCode))}</span>
      </span>
    </button>
  );
};
