import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { PopSelect as Select } from '../../patterns/pop-select';
import {
  PuButton,
  PuChip,
  PuField,
  PuInput,
  PuNote,
  PuSection,
  PuTiles,
  PuUnit,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { toLookupDisplayState, type LookupSource } from '../../patterns/lookup-display';
import { validateQty, type QtyDraft, type QtyProblem } from './input-qty';
import type { ReferenceLabels } from './reference-labels';
import type { ScannedPart } from './scan';
import type { PopGateVerdict as GateVerdict } from '../../patterns/pop-process-gate';
import type { CurrentInputView } from './types';

const t = messages.runningChange;

export type BlockReason =
  | GateVerdict
  | 'workerMissing'
  | 'workOrderMissing'
  | 'partMissing'
  | 'targetMissing'
  | 'qtyInvalid'
  | null;

export interface ReplacePanelProps {
  gate: GateVerdict;
  gateDeniedText: string;
  gateUnidentifiedText: string;
  hasWorkOrder: boolean;
  hasWorker: boolean;
  part: ScannedPart | null;
  targets: readonly CurrentInputView[];
  selectedTargetId: number | null;
  qty: QtyDraft;
  onQtyKey: (key: PuKey) => void;
  onQtyClear: () => void;
  labels: ReferenceLabels;
  lotStatuses: LookupSource;
  reasons: readonly { code: string; codeName: string }[];
  reasonsPending: boolean;
  reasonsFailed: boolean;
  reasonCode: string | null;
  onReasonChange: (code: string) => void;
  rejection: string | null;
  notes?: ReactNode;
  scan: ReactNode;
  onClearPart: () => void;
  onSelectTarget: (materialConsumptionId: number) => void;
  onRetryGate: () => void;
}

export const statusText = (source: LookupSource, statusCode: string): string => {
  const state = toLookupDisplayState(source, statusCode);

  switch (state.kind) {
    case 'named':
      return state.label;
    case 'loading':
      return t.replace.statusLoading;
    case 'failed':
      return t.replace.statusFailed;
    case 'empty':
      return t.replace.statusEmpty;
    case 'unknown':
      return t.replace.statusUnknown(statusCode);
  }
};

export const toBlockReason = (props: {
  gate: GateVerdict;
  hasWorkOrder: boolean;
  hasWorker: boolean;
  part: ScannedPart | null;
  selectedTargetId: number | null;
  qty: QtyDraft;
}): BlockReason => {
  if (props.gate !== 'allowed') return props.gate;
  if (!props.hasWorkOrder) return 'workOrderMissing';
  if (!props.hasWorker) return 'workerMissing';
  if (props.part === null) return 'partMissing';
  if (props.selectedTargetId === null) return 'targetMissing';
  return validateQty(props.qty) === null ? null : 'qtyInvalid';
};

export const toQtyProblem = (props: {
  qty: QtyDraft;
  part: ScannedPart | null;
  selectedTargetId: number | null;
}): QtyProblem | null => {
  const entered = props.qty.trim() !== '';
  const ready = props.part !== null && props.selectedTargetId !== null;

  return entered || ready ? validateQty(props.qty) : null;
};

const describeBlock = (
  reason: BlockReason,
  gateDeniedText: string,
  gateUnidentifiedText: string,
): string | null => {
  switch (reason) {
    case null:
    case 'allowed':
    case 'qtyInvalid':
    case 'workerMissing':
    case 'workOrderMissing':
    case 'partMissing':
    case 'targetMissing':
      return null;
    case 'checking':
      return t.disabled.checking;
    case 'denied':
      return gateDeniedText;
    case 'unavailable':
      return t.disabled.unavailable;
    case 'unidentified':
      return gateUnidentifiedText;
  }
};

const REASON_TILE_MAX = 6;

export const ReplacePanel = ({
  gate,
  gateDeniedText,
  gateUnidentifiedText,
  hasWorkOrder,
  hasWorker,
  part,
  targets,
  selectedTargetId,
  qty,
  onQtyKey,
  onQtyClear,
  reasons,
  reasonsPending,
  reasonsFailed,
  reasonCode,
  onReasonChange,
  labels,
  lotStatuses,
  rejection,
  notes,
  scan,
  onClearPart,
  onSelectTarget,
  onRetryGate,
}: ReplacePanelProps) => {
  const targetId = useId();
  const qtyId = useId();
  const reasonId = useId();
  const qtyProblem = toQtyProblem({ qty, part, selectedTargetId });
  const blocked = toBlockReason({ gate, hasWorkOrder, hasWorker, part, selectedTargetId, qty });
  const blockText = describeBlock(
    blocked === 'workerMissing'
      ? toBlockReason({ gate, hasWorkOrder, hasWorker: true, part, selectedTargetId, qty })
      : blocked,
    gateDeniedText,
    gateUnidentifiedText,
  );
  const uom = part === null ? '' : labels.describeUom(part.uomId);
  const useTiles = reasons.length > 0 && reasons.length <= REASON_TILE_MAX;

  return (
    <PuSection title={t.panes.replace} className="rc-work">
      {notes}
      {blockText !== null && (
        <PuNote
          tone="warn"
          action={
            blocked === 'unavailable' ? (
              <PuButton size="sm" onClick={onRetryGate}>
                {t.retry}
              </PuButton>
            ) : undefined
          }
        >
          {blockText}
        </PuNote>
      )}
      {rejection !== null && (
        <PuNote tone="bad">
          <b>{t.replace.rejected}</b> {rejection}
        </PuNote>
      )}

      {scan}

      {part !== null && (
        <div className="rc-part">
          <span className="lbl">{t.replace.partLabel}</span>
          <span>
            {labels.describeItem(part.itemId)} <b className="pu-mono">{part.lotNo}</b>
          </span>
          {part.isHeld && <PuChip tone="warn">{statusText(lotStatuses, part.statusCode)}</PuChip>}
          <PuButton size="sm" variant="ghost" onClick={onClearPart}>
            {t.replace.clearPart}
          </PuButton>
        </div>
      )}

      <div className="rc-pair">
        <PuField label={t.replace.targetLabel} required htmlFor={targetId}>
          <Select
            id={targetId}
            aria-label={t.replace.targetLabel}
            placeholder={t.replace.targetPlaceholder}
            value={selectedTargetId === null ? null : String(selectedTargetId)}
            options={targets.map((row) => ({
              value: String(row.materialConsumptionId),
              label: t.replace.targetOption(
                labels.describeItem(row.itemId),
                labels.describeLot(row.lotId),
              ),
            }))}
            disabled={targets.length === 0}
            invalid={targets.length > 0 && selectedTargetId === null}
            onChange={(value) => {
              onSelectTarget(Number(value));
            }}
          />
        </PuField>
        <PuField label={t.replace.qtyLabel} required htmlFor={qtyId}>
          <div className="pu-row">
            <PuInput
              id={qtyId}
              numeric
              target
              {...puPadInputProps({ onKey: onQtyKey, onClearAll: onQtyClear })}
              placeholder="0"
              value={qty}
              need={qtyProblem !== null}
              autoComplete="off"
            />
            <PuUnit>{uom === '' ? '—' : uom}</PuUnit>
          </div>
        </PuField>
      </div>
      {qtyProblem !== null && <PuNote tone="bad">{t.replace.qtyProblems[qtyProblem]}</PuNote>}

      <PuField
        label={t.replace.reasonLabel}
        optional={t.replace.optional}
        htmlFor={useTiles ? undefined : reasonId}
      >
        {useTiles ? (
          <PuTiles
            label={t.replace.reasonLabel}
            cols={4}
            options={reasons.map((reason) => ({ value: reason.code, label: reason.codeName }))}
            value={reasonCode}
            onChange={onReasonChange}
          />
        ) : (
          <Select
            id={reasonId}
            aria-label={t.replace.reasonLabel}
            placeholder={t.replace.reasonPlaceholder}
            value={reasonCode}
            options={reasons.map((reason) => ({ value: reason.code, label: reason.codeName }))}
            disabled={reasons.length === 0}
            onChange={onReasonChange}
          />
        )}
      </PuField>
      {reasonsPending && <p className="pu-help">{t.replace.reasonLoading}</p>}
      {!reasonsPending && reasonsFailed && <p className="pu-help">{t.replace.reasonFailed}</p>}
      {!reasonsPending && !reasonsFailed && reasons.length === 0 && (
        <p className="pu-help">{t.replace.reasonEmpty}</p>
      )}
    </PuSection>
  );
};
