import { AlertBanner, Button, Dialog, Icon, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { SaveErrorBanner } from '../../patterns/master';
import { useIssueReasonCodes, useIssueTypeCodes, useItemNames, useUomLookup } from './lookups';
import {
  useDisposalBatchRequest,
  useDisposalRequestMutation,
  type DisposalBatchItem,
  type DisposalBatchOutcome,
} from './mutations';
import { resolvePlacements } from './placement';
import {
  useApprovalRoute,
  useDisposalPartners,
  useDisposalTargets,
  useLotPlacements,
} from './queries';
import {
  EMPTY_DRAFT,
  confirmSummary,
  requestLockReason,
  toApprovalRequestCreate,
  toGoodsIssueCreate,
  type DisposalDraft,
} from './request-draft';
import { RequestPane } from './request-pane';
import { SubmitConfirmDialog } from './submit-confirm-dialog';
import { TargetList } from './target-list';
import { quotedReason } from './types';

const t = messages.productDisposalRequest;

/** 같은 판정에 살아 있는 폐기 요청이 이미 있다(409 · omf-all-around#375) — 공용 충돌 문구로는 할 일이 안 보인다. */
const isAlreadyRequested = (error: ApiError | null): boolean =>
  error !== null && error.kind === 'conflict' && error.code === 'DISPOSAL_ALREADY_REQUESTED';

/** 여러 판정 요청의 실패 한 줄 — 서버 사유를 짧게(전체 배너 대신 판정마다). */
const failureText = (outcome: DisposalBatchOutcome): string => {
  if (outcome.kind === 'done') return '';
  if (outcome.kind === 'submitFailed') return t.batch.submitFailed(outcome.goodsIssueNo);
  const { error } = outcome;
  if (isAlreadyRequested(error)) return t.errors.alreadyRequested;
  switch (error.kind) {
    case 'conflict':
      return messages.conflict[error.cause];
    case 'validation':
    case 'stateLocked':
      return error.errors.map((item) => item.message).join(' ') || t.batch.createFailed;
    case 'http':
      return error.message === undefined || error.message === ''
        ? t.batch.createFailed
        : error.message;
    case 'network':
      return messages.httpError.offline;
  }
};

export interface DisposalRequestDialogProps {
  open: boolean;
  /** 메뉴 범위의 품목유형 — 처리 대기 폐기 판정을 이 범위로 좁힌다. */
  itemTypeCodes?: readonly string[];
  /**
   * 현황 관리의 [폐기 요청]이 고른 LOT 의 판정 — 있으면 그 판정 하나로 연다(대상 목록을 보이지 않는다).
   * 없으면 [일괄 폐기] 팝업의 [폐기 요청]이다 — 처리 대기 폐기 판정 목록에서 고르고, 판정마다 전표를 만든다(omf-all-around#395).
   */
  decisionId?: number | null;
  /** 그 판정의 LOT — 대상 조회를 이 LOT 으로 좁혀, 판정이 목록 첫 쪽 밖에 있어도 찾는다. */
  lotId?: number | null;
  onClose: () => void;
  /** 요청이 올라간 뒤 — 부른 화면이 목록을 다시 부른다. */
  onDone: () => void;
  /** 여러 판정 요청이 일부만 됐을 때 — 창은 열어 두고 부르는 쪽이 이력 · 잔액을 다시 부른다. */
  onChanged?: () => void;
}

/**
 * 폐기 요청 창(omf-all-around#375) — 반품·클레임 「제품 폐기 요청」 탭의 ① 폐기 대상 · ② 요청 입력을 그대로 옮겼다.
 * [승인 요청] 뒤 확인 창이 한 번 더 묻는 흐름, 전표 생성 + 상신의 두 호출, 판정 수량 전량 요청도 그대로다.
 * 승인 뒤 기타출고는 현황 관리 「폐기」 탭 또는 [일괄 폐기] 팝업에서 한다(omf-all-around#395).
 */
export const DisposalRequestDialog = ({
  open,
  itemTypeCodes,
  decisionId = null,
  lotId = null,
  onClose,
  onDone,
  onChanged,
}: DisposalRequestDialogProps) => {
  const toast = useToast();
  const [selected, setSelected] = useState<number[]>([]);
  const [draft, setDraft] = useState<DisposalDraft>(EMPTY_DRAFT);
  const [showError, setShowError] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isReasonTouched, setIsReasonTouched] = useState(false);

  const list = useDisposalTargets(1, itemTypeCodes, decisionId === null ? null : lotId, open);
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  /*
   * 품목 이름은 **표에 선 번호마다** 묻는다 — 목록 첫 쪽으로 풀면 그 쪽 밖의 품목이
   * 전부 「알 수 없음」으로 선다(`lookups.ts`의 ⛔ 첫째).
   */
  const items = useItemNames(rows.map((row) => row.itemId));
  const uoms = useUomLookup();
  const partners = useDisposalPartners();
  const issueTypes = useIssueTypeCodes();
  const issueReasons = useIssueReasonCodes();
  const route = useApprovalRoute();

  /* 창을 열 때마다 새로 쓴다 — 고른 LOT 의 판정으로 열었으면 그 판정 하나를 고른 채로 연다. */
  useEffect(() => {
    if (!open) return;
    setSelected(decisionId === null ? [] : [decisionId]);
    setDraft(EMPTY_DRAFT);
    setShowError(false);
    setIsConfirming(false);
    setIsReasonTouched(false);
  }, [open, decisionId]);

  /*
   * 고를 폐기 업체가 없으면 자체 폐기밖에 없다 — 체크를 켠 채로 둔다(사용자 지시 2026-12-02).
   * 창을 열 때 비운 초안 뒤에도 다시 켜지도록 체크 값까지 지켜본다.
   */
  const hasNoPartner = partners.isSuccess && partners.data.length === 0;
  useEffect(() => {
    if (!open || !hasNoPartner || draft.isSelfDisposal) return;
    setDraft((current) => ({ ...current, isSelfDisposal: true, partnerId: '' }));
  }, [open, hasNoPartner, draft.isSelfDisposal]);

  const targets = useMemo(
    () => rows.filter((row) => selected.includes(row.dispositionDecisionId)),
    [rows, selected],
  );

  /*
   * ⭐ **처분 사유를 요청 사유의 기본값으로 옮긴다**(§5-5). 사용자가 한 번이라도 손대면 그 뒤로는
   * 덮지 않는다 — 고쳐 쓴 문장을 선택 하나 바꿨다고 되돌리면 쓴 사람이 다시 쓴다.
   */
  useEffect(() => {
    if (isReasonTouched) return;
    setDraft((current) => ({ ...current, reason: quotedReason(targets) }));
  }, [targets, isReasonTouched]);

  /* 조회를 다시 하면 고른 건이 사라질 수 있다 — 남은 것만 들고 간다. */
  useEffect(() => {
    if (list.data === undefined) return;
    const present = new Set(rows.map((row) => row.dispositionDecisionId));
    setSelected((current) => current.filter((id) => present.has(id)));
  }, [rows, list.data]);

  /*
   * ⭐ **고른 것의 자리만 묻는다** — 목록 전체를 미리 부르면 고르지도 않은 LOT 의 재고를 쪽마다
   * 훑는다. 대상이 바뀌면 그때 묻는다.
   */
  const lotIds = useMemo(
    () => targets.map((target) => target.lotId).filter((id): id is number => id !== null),
    [targets],
  );
  const placements = useLotPlacements(lotIds);
  const placement = resolvePlacements(targets, placements.entriesOf);

  const write = useDisposalRequestMutation({
    onSuccess: () => {
      setSelected([]);
      setDraft(EMPTY_DRAFT);
      setShowError(false);
      setIsReasonTouched(false);
      toast.show({ variant: 'success', description: t.request.submitted });
      void list.refetch();
      onDone();
    },
  });

  /*
   * 대상 목록에서 고른 요청(decisionId 없이 연 창 · [일괄 폐기])은 판정마다 전표를 따로 만들어 차례로 상신한다
   * (omf-all-around#395 · 명세 5-2). 전표 하나에 여러 판정을 담으면 둘째 판정부터 연결이 빠진다.
   */
  const isBatch = decisionId === null;
  const batch = useDisposalBatchRequest();
  const batchFailures = (batch.outcomes ?? []).filter((outcome) => outcome.kind !== 'done');
  const batchDone = (batch.outcomes ?? []).length - batchFailures.length;

  /* 이미 요청된 판정이면 대상 목록을 다시 부른다 — 처리 대기에서 빠져 있다. */
  useEffect(() => {
    if (isAlreadyRequested(write.error)) void list.refetch();
  }, [write.error]);

  const gate = { targets, draft, route, isSaving: write.isSaving || batch.isRunning };
  /*
   * ⛔ **본문이 못 만들어지는 사유를 «전부» 여기서 낸다.** 하나라도 빠지면 버튼이 열린 채
   * 눌러도 아무 일이 없다 — 사용자는 화면이 고장 났다고 읽는다.
   *
   * 자리 판정을 뒤에 두는 이유는 «먼저 채울 것»을 먼저 말하기 위해서다. 대상을 고르기 전에
   * 「재고 위치를 확인하는 중」이라고 하면 무엇을 해야 할지 알 수 없다.
   */
  const submitLock =
    requestLockReason(gate) ?? (placement.kind === 'blocked' ? placement.reason : undefined);

  /* ⭐ 「셀 수 없으면 수를 적지 않는다」 규칙이 한 곳에 있다 — 두 벌이면 화면과 창이 갈린다. */
  const qtyText = confirmSummary(targets);

  const submitRequest = (): void => {
    if (placement.kind !== 'resolved') return;

    /*
     * ⛔ **여기서 시각을 찍지 않는다.** 찍어 넘기면 그 값이 멱등 지문에 실려 누를 때마다
     * 지문이 달라지고, 재시도가 «새 폐기 전표»가 된다. 시각은 보내는 자리가 얹는다.
     */
    const issue = toGoodsIssueCreate({ ...gate, placement });
    const approval = toApprovalRequestCreate(draft);

    /* 게이트가 열려 있어도 본문이 없으면 멈춘다 — 반쪽짜리 전표를 만들지 않는다. */
    if (issue === null || approval === null) return;

    if (!isBatch) {
      write.write({ issue, approval });
      return;
    }

    /* 판정마다 본문 하나 — 줄 · 출발 자리는 그 판정의 LOT 것만. 본문을 하나라도 못 만들면 아무것도 보내지 않는다. */
    const items: DisposalBatchItem[] = [];
    for (const target of targets) {
      const seat = resolvePlacements([target], placements.entriesOf);
      const one =
        seat.kind === 'resolved'
          ? toGoodsIssueCreate({ ...gate, isSaving: false, targets: [target], placement: seat })
          : null;
      if (one === null) return;
      items.push({
        decisionId: target.dispositionDecisionId,
        label: target.lotNo ?? target.nonconformanceNo ?? String(target.dispositionDecisionId),
        payload: { issue: one, approval },
      });
    }

    void batch.run(items).then((results) => {
      void list.refetch();
      const failed = results.filter((outcome) => outcome.kind !== 'done');
      if (failed.length === 0) {
        setSelected([]);
        setDraft(EMPTY_DRAFT);
        setShowError(false);
        setIsReasonTouched(false);
        batch.reset();
        toast.show({ variant: 'success', description: t.batch.allDone(results.length) });
        onDone();
        return;
      }
      /* 전표를 못 만든 판정만 고른 채로 둔다 — [실패한 것만 다시 요청]이 그것만 보낸다. */
      setSelected(
        failed
          .filter((outcome) => outcome.kind === 'createFailed')
          .map((outcome) => outcome.decisionId),
      );
      onChanged?.();
    });
  };

  const close = (): void => {
    if (write.isSaving || batch.isRunning) return;
    write.reset();
    onClose();
  };

  /* 고른 LOT 의 판정이 처리 대기 목록에 없다 — 이미 요청했거나 범위 밖이다. */
  const fixedTargetMissing = decisionId !== null && list.data !== undefined && targets.length === 0;

  return (
    <>
      <Dialog
        className="dialog-icon-send"
        size="lg"
        open={open && !isConfirming}
        onClose={close}
        title={t.panes.request}
        closeOnBackdropClick={false}
        footer={
          <>
            {/* 요청하면 되돌릴 수 없다는 주의 — 닫기 왼쪽에 글 길이만큼(사용자 지시 2026-12-02). */}
            <p
              className="iqc-inspection-action-note disposal-request-no-undo"
              data-tone="warning"
              role="note"
            >
              <Icon name="warning" size={16} aria-hidden />
              {t.request.noUndo}
            </p>
            <Button variant="outlined" disabled={write.isSaving || batch.isRunning} onClick={close}>
              {t.request.close}
            </Button>
            <Button
              disabled={submitLock !== undefined}
              /*
               * 대상 목록에서 고를 때는 «누르기 전»에 한 겹을 둔다 — 무엇이 나가는지 보인다. 현황 관리에서 판정 하나로
               * 연 창은 대상이 이미 정해져 있어 확인 창 없이 바로 올린다(사용자 지시 2026-12-02).
               */
              onClick={() => {
                setShowError(true);
                if (decisionId === null) setIsConfirming(true);
                else submitRequest();
              }}
            >
              {t.request.submit}
            </Button>
          </>
        }
      >
        {decisionId === null ? (
          <>
            {/* §5-2 — 판정이 선행이라는 사실은 제목 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */}
            <h3>
              <span className="info-label">
                {t.panes.targets}
                <InfoTip text={t.targets.judgmentRequired} />
              </span>
            </h3>
            <TargetList
              rows={rows}
              selected={selected}
              isLoading={list.isPending}
              error={
                list.isError ? (
                  <AlertBanner
                    variant="error"
                    action={
                      <Button variant="outlined" size="sm" onClick={() => void list.refetch()}>
                        {messages.common.retry}
                      </Button>
                    }
                  >
                    {t.targets.loadFailed}
                  </AlertBanner>
                ) : null
              }
              items={items}
              uoms={uoms}
              onToggle={(id) =>
                setSelected((current) =>
                  current.includes(id) ? current.filter((one) => one !== id) : [...current, id],
                )
              }
              onToggleAll={() =>
                setSelected((current) =>
                  current.length > 0 ? [] : rows.map((row) => row.dispositionDecisionId),
                )
              }
            />
          </>
        ) : (
          fixedTargetMissing && <AlertBanner variant="info">{t.request.notPending}</AlertBanner>
        )}
        {/* 고른 건수 · 합계는 대상 목록을 고를 때만(사용자 지시 2026-12-02 — 판정 하나로 열면 두지 않는다). */}
        {decisionId === null && (
          <p className="field-note">{t.targets.selected(targets.length, qtyText)}</p>
        )}

        <RequestPane
          draft={draft}
          showError={showError}
          route={route}
          qtyText={qtyText}
          partners={partners.data ?? []}
          isPartnersError={partners.isError}
          hasNoPartner={hasNoPartner}
          issueTypes={issueTypes}
          issueReasons={issueReasons}
          fieldErrors={write.fieldErrors}
          onChange={(patch) => {
            if (patch.reason !== undefined) setIsReasonTouched(true);
            setDraft((current) => ({ ...current, ...patch }));

            /*
             * ⛔ **고친 칸의 서버 오류를 함께 지운다.** 화면이 잡은 사정은 입력에서 파생되지만
             * **서버가 준 오류는 다음 저장까지 남는다** — 지우지 않으면 400 을 받은 칸을 고치는
             * 순간에도 붉은 글씨가 그 자리에 남아, 사용자는 무엇을 더 고쳐야 하는지 모른다.
             */
            for (const field of Object.keys(patch)) write.clearFieldError(field);
            /* 폐기 사유는 초안의 이름과 계약의 필드 이름이 다르다 — 그 짝을 여기서 잇는다. */
            if (patch.issueReasonCode !== undefined) write.clearFieldError('reasonCode');
          }}
        />

        {batch.outcomes !== null && batchFailures.length > 0 && (
          <div className="banner-slot">
            <AlertBanner
              variant="error"
              title={t.batch.summary(batchDone, batchFailures.length)}
              action={
                batchFailures.some((outcome) => outcome.kind === 'createFailed') &&
                submitLock === undefined ? (
                  <Button variant="outlined" size="sm" onClick={submitRequest}>
                    {t.batch.retryFailed}
                  </Button>
                ) : undefined
              }
            >
              <p>{t.batch.failedTitle}</p>
              <ul>
                {batchFailures.map((outcome) => (
                  <li key={outcome.decisionId}>{`${outcome.label} — ${failureText(outcome)}`}</li>
                ))}
              </ul>
            </AlertBanner>
          </div>
        )}
        {batch.isRunning && (
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={16} aria-hidden />
            {t.batch.running}
          </p>
        )}
        {isAlreadyRequested(write.error) ? (
          <div className="banner-slot">
            <AlertBanner variant="error">{t.errors.alreadyRequested}</AlertBanner>
          </div>
        ) : (
          <SaveErrorBanner error={write.error} onReload={() => void list.refetch()} />
        )}
        {/*
         * 「OO을 고르세요」 같은 채울 칸 안내는 두지 않는다(사용자 지시 2026-12-02) — [승인 요청]이 잠겨 있고 칸의 필수
         * 표시가 할 일을 말한다. 칸을 다 채워도 막히는 사정(재고 위치)만 알리고, 다시 부를 수 있으면 그 길을 낸다.
         */}
        {requestLockReason(gate) === undefined && placement.kind === 'blocked' && (
          <div className="banner-slot">
            <AlertBanner
              variant={placement.isRetryable === true ? 'error' : 'info'}
              action={
                placement.isRetryable === true ? (
                  <Button variant="outlined" size="sm" onClick={placements.refetch}>
                    {messages.common.retry}
                  </Button>
                ) : undefined
              }
            >
              {placement.reason}
            </AlertBanner>
          </div>
        )}
      </Dialog>
      {open && isConfirming && (
        <SubmitConfirmDialog
          count={targets.length}
          qtyText={qtyText}
          onClose={() => setIsConfirming(false)}
          onConfirm={() => {
            setIsConfirming(false);
            submitRequest();
          }}
        />
      )}
    </>
  );
};
