import { demandLineCodes, mergeDemandWorkOrders, type DemandWorkOrder } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { PuButton, PuChip, PuDialog, type PuToastTone } from '../../patterns/pop-uniform';
import type { useReissueReasons } from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import type { LabelPrintResult } from './label-print-run';
import { PRINT_FAILED, type SplitMaterialLot } from './split-lots';

const t = messages.goodsIssueQr;

export const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

const SYSTEM_ROLE_NAMES = messages.warehouseLocation.values.systemRoles;

export const destinationLocationOf = (
  destination: NonNullable<SplitMaterialLot['destination']>,
): string =>
  destination.systemRoleCode === null
    ? destination.locationCode
    : SYSTEM_ROLE_NAMES[destination.systemRoleCode];

export const destinationOf = (destination: SplitMaterialLot['destination']): string => {
  if (destination === null) return '';

  return `${destination.warehouseCode} ${destinationLocationOf(destination)}`;
};

export const demandLinesOf = (lists: readonly (readonly DemandWorkOrder[] | undefined)[]): string =>
  demandLineCodes(mergeDemandWorkOrders(lists)).join(', ');

export const DemandWorkOrderRows = ({
  workOrders,
}: {
  workOrders: readonly DemandWorkOrder[] | undefined;
}) =>
  workOrders === undefined || workOrders.length === 0 ? null : (
    <>
      <dt>{t.preview.workOrders}</dt>
      <dd>
        <ul className="giq-bundle-lots" aria-label={t.preview.workOrders}>
          {workOrders.map((workOrder) => (
            <li key={workOrder.workOrderId}>
              <span className="pu-mono">{workOrder.workOrderNo}</span>
              {workOrder.productionLine === null ? null : (
                <span>{t.group.productionLine(workOrder.productionLine.lineCode)}</span>
              )}
            </li>
          ))}
        </ul>
      </dd>
    </>
  );

interface ResultView {
  tone: PuToastTone;
  text: string;
}

export const toResultView = (
  results: readonly LabelPrintResult[],
  printedText: (count: number) => string,
  partialText: (total: number, printed: number, failed: number) => string = t.result.partial,
): ResultView => {
  const count = (outcome: LabelPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');

  if (count('issueForbidden') > 0) return { tone: 'bad', text: t.result.forbidden };

  const tail = [
    issueFailed.length > 0
      ? t.result.issueFailed(issueFailed.length, issueFailed[0]?.message ?? '')
      : '',
    notSent > 0 ? t.result.notSent(notSent) : '',
  ].join('');

  if (failed > 0) {
    return { tone: 'warn', text: partialText(results.length, printed, failed) + tail };
  }

  if (printed === 0) return { tone: 'bad', text: tail.trim() };

  return {
    tone: tail === '' ? 'ok' : 'warn',
    text: printedText(printed) + tail,
  };
};

export const LotNoText = ({ lotNo, className }: { lotNo: string; className?: string }) => {
  const parts = lotNo.split('|');

  return (
    <span className={className} title={lotNo}>
      {parts.map((part, index) => (
        <span key={`${String(index)}-${part}`}>
          <span className="giq-seg">{index < parts.length - 1 ? `${part}|` : part}</span>
          {index < parts.length - 1 ? <wbr /> : null}
        </span>
      ))}
    </span>
  );
};

export const LabelStatus = ({ issue }: { issue: SplitMaterialLot['labelIssue'] }) => {
  if (issue === null) return null;

  if (issue.lastPrintOutcomeCode === PRINT_FAILED) {
    return <span className="giq-sub giq-failed">{t.status.failed(issue.issueCount)}</span>;
  }

  return (
    <span className="giq-sub">
      {issue.lastPrintOutcomeCode === 'PENDING'
        ? t.status.pending(issue.lastIssueSeq)
        : t.status.printed(issue.lastIssueSeq)}{' '}
      {shortAt(issue.lastIssuedAt)}
    </span>
  );
};

export const ReasonDialog = ({
  reasons,
  need,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  need: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null}
            onClick={() => {
              if (code !== null) onConfirm(code);
            }}
          >
            {confirmLabel}
          </PuButton>
        </>
      }
    >
      <div className="giq-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={code === null ? <PuChip tone="bad">{need}</PuChip> : undefined}
        />
      </div>
    </PuDialog>
  );
};
