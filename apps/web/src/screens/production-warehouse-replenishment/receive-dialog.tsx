import { AlertBanner, Button, Checkbox, Dialog, TextField, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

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

/**
 * 줄 검사 — 0 ≤ 받은 ≤ 출고, 받은 수량이 다르면 차이 사유(사유 목록이 있을 때) 필수(US2-5, 계약 §2).
 * 차이 사유는 고객이 늘리는 값이라 비어 올 수 있다 — 그때는 요구하지 않는다(M-01-09 와 같은 규칙).
 */
export const receiveProblem = (
  label: string,
  issued: number,
  uom: string,
  draft: DraftLine,
  hasReasons: boolean,
): ReceiveProblem => {
  const received = parseQty(draft.received);
  if (received === null || received < 0 || received > issued) {
    return { kind: 'qty', text: tr.qtyInvalid(label, qtyWithUom(issued, uom)) };
  }
  if (received !== issued && hasReasons && draft.reason === '') {
    return { kind: 'reason', text: tr.reasonRequired(label) };
  }
  return null;
};

export interface ReceiveDialogProps {
  arrival: ReplenishmentArrival;
  onClose: () => void;
  /** 그사이 이미 받은 출고(409) — 목록을 다시 받게 한다. */
  onStale: () => void;
}

/**
 * 하나씩 받기 창(screens/W-02-12.md 보기 3). 줄마다 받은 수량과 차이 사유. 저장은 웹 개별 수령 경로 —
 * 도착 위치 · W/O 는 서버가 채운다. 수령은 기록만 하고 재고는 바꾸지 않는다.
 *
 * 수령은 현장 PDA 가 원칙이라 이 창은 예외다(사용자 결정 2026-12-08 · omf-all-around#472) — 받은 수량은 비워 두어 직접 넣게 하고,
 * 「PDA로 받을 수 없어 관리웹에서 처리합니다」를 체크해야 [수령]이 켜진다.
 */
export const ReceiveDialog = ({ arrival, onClose, onStale }: ReceiveDialogProps) => {
  const toast = useToast();
  const blockId = useId();
  const reasons = useVarianceReasons();
  const hasReasons = reasons.isPending || (reasons.data ?? []).length > 0;
  const [drafts, setDrafts] = useState<ReadonlyMap<number, DraftLine>>(
    () =>
      new Map(arrival.lines.map((line) => [line.goodsIssueLineId, { received: '', reason: '' }])),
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

  const labelOf = (line: ReplenishmentArrival['lines'][number]): string =>
    `${line.itemCode} ${line.itemName}`;
  const draftOf = (id: number): DraftLine => drafts.get(id) ?? { received: '', reason: '' };
  const hasShortage = arrival.lines.some((line) => {
    const received = parseQty(draftOf(line.goodsIssueLineId).received);
    return received !== null && received >= 0 && received < line.issueQty;
  });
  const needsReason = arrival.lines.some((line) => {
    const received = parseQty(draftOf(line.goodsIssueLineId).received);
    return received !== null && received !== line.issueQty;
  });
  const problems = arrival.lines.map((line) =>
    receiveProblem(
      labelOf(line),
      line.issueQty,
      line.uomCode,
      draftOf(line.goodsIssueLineId),
      hasReasons,
    ),
  );
  const [isConfirmed, setConfirmed] = useState(false);
  const lineProblem = problems.find((problem) => problem !== null) ?? null;
  /* 줄 문제가 먼저다 — 체크는 다 적은 뒤에 하는 마지막 단계다. */
  const blockText = lineProblem?.text ?? (isConfirmed ? null : tr.exceptionRequired);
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
      /* 전 줄 필수(계약 §2) — 적지 않은 줄을 빼지 않는다. */
      lines: arrival.lines.map((line) => {
        const draft = draftOf(line.goodsIssueLineId);
        const received = parseQty(draft.received) ?? 0;
        return {
          goodsIssueLineId: line.goodsIssueLineId,
          itemId: line.itemId,
          lotId: line.lotId,
          issuedQty: line.issueQty,
          receivedQty: received,
          uomId: line.uomId,
          varianceReasonCode:
            received === line.issueQty || draft.reason === '' ? null : draft.reason,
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
          {tr.title} <span className="replenishment-dialog-title-no">{arrival.goodsIssueNo}</span>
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
                <th scope="col">{tr.columns.lot}</th>
                <th scope="col" className="is-number">
                  {tr.columns.issued}
                </th>
                <th scope="col">
                  {tr.columns.received}
                  <span className="required-mark" aria-hidden="true">
                    {' *'}
                  </span>
                </th>
                <th scope="col">
                  {tr.columns.reason}
                  {/* 받은 수량이 출고 수량과 다른 줄이 있으면 사유가 필수다(사용자 지시 2026-12-08 · #472). */}
                  {needsReason ? (
                    <span className="required-mark" aria-hidden="true">
                      {' *'}
                    </span>
                  ) : null}
                </th>
              </tr>
            </thead>
            {arrival.lines.map((line, index) => {
              const draft = draftOf(line.goodsIssueLineId);
              const received = parseQty(draft.received);
              const diff =
                received !== null && received >= 0 && received < line.issueQty
                  ? line.issueQty - received
                  : 0;
              /* 받은 수량을 아직 적지 않은 줄은 빨간 안내를 띄우지 않는다 — [수령]은 그대로 잠겨 있다(#472, 수량을 비워 연다). */
              const reasonRequired = received !== null && received !== line.issueQty;
              const problem =
                problems[index]?.kind === 'qty' && draft.received.trim() === ''
                  ? null
                  : (problems[index] ?? null);
              return (
                <tbody key={line.goodsIssueLineId} className="replenishment-line">
                  <tr>
                    <td className="replenishment-code">{line.itemCode}</td>
                    <td className="is-wrap">{line.itemName}</td>
                    <td className="replenishment-code">{line.lotNo}</td>
                    <td data-align="end" className="is-number">
                      {qtyWithUom(line.issueQty, line.uomCode)}
                    </td>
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
                      {/* 시안(#472) — 수량 칸 바로 아래에 부족 수량 · 수량 오류. 차이 사유 안내 문장은 두지 않는다(빈 칸 빨간 바탕으로 알린다). */}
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
        {hasShortage ? (
          <AlertBanner variant="info" title={tr.diffNoticeTitle}>
            {tr.diffNotice}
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
