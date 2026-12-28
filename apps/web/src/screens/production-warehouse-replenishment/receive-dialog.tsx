import { AlertBanner, Button, Checkbox, Dialog, TextField, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { ItemSpec } from '../../patterns/item-spec';
import { SaveErrorBanner } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import type { ReplenishmentArrival } from './api-types';
import { useReceiveArrival } from './mutations';
import { useVarianceReasons } from './queries';
import { hasErrorCode, parseQty, qtyWithUom } from './types';

const t = messages.productionWarehouseReplenishment;
const tr = t.receiveDialog;

export const ALREADY_RECEIVED = 'ALREADY_RECEIVED';

interface DraftLine {
  received: string;
  reason: string;
}

export type ReceiveProblem = { kind: 'qty' | 'reason'; text: string } | null;

type ArrivalLine = ReplenishmentArrival['lines'][number];

export const remainingOf = (line: ArrivalLine): number => line.remainingQty ?? line.issueQty;

export const receivableLinesOf = (arrival: ReplenishmentArrival): ArrivalLine[] =>
  arrival.lines.filter((line) => remainingOf(line) > 0);

export const receiveProblem = (
  label: string,
  issued: number,
  uom: string,
  draft: DraftLine,
  hasReasons: boolean,
  remainder = false,
): ReceiveProblem => {
  const received = parseQty(draft.received);
  if (received === null || received < 0 || received > issued) {
    return {
      kind: 'qty',
      text: (remainder ? tr.qtyInvalidRemainder : tr.qtyInvalid)(label, qtyWithUom(issued, uom)),
    };
  }
  if (received !== issued && hasReasons && draft.reason === '') {
    return { kind: 'reason', text: tr.reasonRequired(label) };
  }
  return null;
};

export interface ReceiveDialogProps {
  arrival: ReplenishmentArrival;
  remainder?: boolean;
  onClose: () => void;
  onStale: () => void;
}

export const ReceiveDialog = ({
  arrival,
  remainder = false,
  onClose,
  onStale,
}: ReceiveDialogProps) => {
  const toast = useToast();
  const blockId = useId();
  const reasons = useVarianceReasons();
  const hasReasons = reasons.isPending || (reasons.data ?? []).length > 0;
  const lines = receivableLinesOf(arrival);
  const tracksRemaining = arrival.lines.some((line) => line.remainingQty !== undefined);
  const [drafts, setDrafts] = useState<ReadonlyMap<number, DraftLine>>(
    () => new Map(lines.map((line) => [line.goodsIssueLineId, { received: '', reason: '' }])),
  );

  const receive = useReceiveArrival(arrival.goodsIssueId, (saved) => {
    const count = saved.shopfloorReceipt.putawayTaskIds?.length ?? 0;
    toast.show({
      variant: 'success',
      description:
        count > 0
          ? t.receiveToast.putaway(arrival.goodsIssueNo, count)
          : t.receiveToast.received(arrival.goodsIssueNo),
    });
    onClose();
  });

  const labelOf = (line: ArrivalLine): string => `${line.itemCode} ${line.itemName}`;
  const draftOf = (id: number): DraftLine => drafts.get(id) ?? { received: '', reason: '' };
  const hasShortage = lines.some((line) => {
    const received = parseQty(draftOf(line.goodsIssueLineId).received);
    return received !== null && received >= 0 && received < remainingOf(line);
  });
  const needsReason = lines.some((line) => {
    const received = parseQty(draftOf(line.goodsIssueLineId).received);
    return received !== null && received !== remainingOf(line);
  });
  const problems = lines.map((line) =>
    receiveProblem(
      labelOf(line),
      remainingOf(line),
      line.uomCode,
      draftOf(line.goodsIssueLineId),
      hasReasons,
      remainder,
    ),
  );
  const [isConfirmed, setConfirmed] = useState(false);
  const lineProblem = problems.find((problem) => problem !== null) ?? null;
  const receivesNothing =
    remainder &&
    lineProblem === null &&
    lines.every((line) => parseQty(draftOf(line.goodsIssueLineId).received) === 0);
  const blockText =
    lineProblem?.text ??
    (receivesNothing ? tr.nothingReceived : isConfirmed ? null : tr.exceptionRequired);
  const already = hasErrorCode(receive.error, ALREADY_RECEIVED);

  const update = (id: number, patch: Partial<DraftLine>): void => {
    receive.reset();
    setDrafts((prev) => new Map(prev).set(id, { ...draftOf(id), ...patch }));
  };

  const submit = (): void => {
    const now = new Date().toISOString();
    receive.write({
      businessDate: plantToday(),
      receivedAt: now,
      occurredAt: now,
      lines: lines.map((line) => {
        const draft = draftOf(line.goodsIssueLineId);
        const received = parseQty(draft.received) ?? 0;
        return {
          goodsIssueLineId: line.goodsIssueLineId,
          itemId: line.itemId,
          lotId: line.lotId,
          issuedQty: remainingOf(line),
          receivedQty: received,
          uomId: line.uomId,
          varianceReasonCode:
            received === remainingOf(line) || draft.reason === '' ? null : draft.reason,
        };
      }),
    });
  };

  return (
    <Dialog
      className="dialog-icon-check replenishment-receive-dialog"
      open
      onClose={onClose}
      title={
        <>
          {remainder ? tr.titleRemainder : tr.title}{' '}
          <span className="replenishment-dialog-title-no">{arrival.goodsIssueNo}</span>
        </>
      }
      size="lg"
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {tr.cancel}
          </Button>
          <Button
            disabled={blockText !== null || already}
            aria-describedby={blockText !== null ? blockId : undefined}
            loading={receive.isSaving}
            onClick={submit}
          >
            {tr.submit}
          </Button>
        </>
      }
    >
      <div className="replenishment-form">
        <AlertBanner variant="info" title={tr.exceptionTitle}>
          {tr.exceptionWarning}
        </AlertBanner>
        {already ? (
          <AlertBanner
            variant="warning"
            action={
              <Button variant="outlined" size="sm" onClick={onStale}>
                {t.common.reload}
              </Button>
            }
          >
            {tr.already}
          </AlertBanner>
        ) : (
          receive.error !== null && <SaveErrorBanner error={receive.error} />
        )}
        <div className="replenishment-table-scroll">
          <table className="replenishment-table" aria-label={tr.linesLabel}>
            <thead>
              <tr>
                <th scope="col">{tr.columns.itemCode}</th>
                <th scope="col">{tr.columns.itemName}</th>
                <th scope="col">{messages.common.itemSpec}</th>
                <th scope="col">{tr.columns.lot}</th>
                <th scope="col" className="is-number">
                  {remainder ? tr.columns.remaining : tr.columns.issued}
                </th>
                <th scope="col">
                  {tr.columns.received}
                  <span className="required-mark" aria-hidden="true">
                    {' *'}
                  </span>
                </th>
                <th scope="col">
                  {tr.columns.reason}
                  {needsReason ? (
                    <span className="required-mark" aria-hidden="true">
                      {' *'}
                    </span>
                  ) : null}
                </th>
              </tr>
            </thead>
            {lines.map((line, index) => {
              const draft = draftOf(line.goodsIssueLineId);
              const received = parseQty(draft.received);
              const limit = remainingOf(line);
              const diff =
                received !== null && received >= 0 && received < limit ? limit - received : 0;
              const reasonRequired = received !== null && received !== limit;
              const problem =
                problems[index]?.kind === 'qty' && draft.received.trim() === ''
                  ? null
                  : (problems[index] ?? null);
              return (
                <tbody key={line.goodsIssueLineId} className="replenishment-line">
                  <tr>
                    <td data-align="start" className="replenishment-code">
                      {line.itemCode}
                    </td>
                    <td data-align="start" className="is-wrap">
                      {line.itemName}
                    </td>
                    <td data-align="start" className="is-wrap">
                      <ItemSpec of={{ itemId: line.itemId }} />
                    </td>
                    <td className="replenishment-code">{line.lotNo}</td>
                    <td data-align="center">{qtyWithUom(limit, line.uomCode)}</td>
                    <td>
                      <TextField
                        size="sm"
                        inputMode="decimal"
                        aria-label={tr.receivedLabel(labelOf(line))}
                        placeholder={tr.receivedPlaceholder}
                        trailingIcon={<span>{line.uomCode}</span>}
                        aria-required="true"
                        value={draft.received}
                        onChange={(event) =>
                          update(line.goodsIssueLineId, { received: event.target.value })
                        }
                      />
                      {problem?.kind === 'qty' ? (
                        <span className="field-error" role="alert">
                          {problem.text}
                        </span>
                      ) : diff > 0 ? (
                        <span className="field-error">
                          {tr.shortage(qtyWithUom(diff, line.uomCode))}
                        </span>
                      ) : null}
                    </td>
                    <td
                      data-align="start"
                      className={`replenishment-source-cell${
                        reasonRequired && draft.reason === '' ? ' replenishment-required-empty' : ''
                      }`}
                    >
                      <Select
                        aria-label={tr.reasonLabel(labelOf(line))}
                        aria-required={reasonRequired}
                        placeholder={tr.reasonPlaceholder}
                        value={draft.reason === '' ? null : draft.reason}
                        invalid={problem?.kind === 'reason'}
                        disabled={!reasonRequired}
                        options={reasons.data ?? []}
                        onChange={(value) => update(line.goodsIssueLineId, { reason: value })}
                      />
                    </td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
        {receivesNothing ? (
          <p className="field-error" role="alert">
            {tr.nothingReceived}
          </p>
        ) : null}
        {hasShortage ? (
          <AlertBanner variant="info" title={tr.diffNoticeTitle}>
            {tracksRemaining ? tr.diffNoticeInTransit : tr.diffNotice}
          </AlertBanner>
        ) : null}
        <Checkbox checked={isConfirmed} onChange={(event) => setConfirmed(event.target.checked)}>
          {tr.exceptionConfirm}
        </Checkbox>
        {blockText !== null && (
          <p id={blockId} className="visually-hidden">
            {blockText}
          </p>
        )}
      </div>
    </Dialog>
  );
};
