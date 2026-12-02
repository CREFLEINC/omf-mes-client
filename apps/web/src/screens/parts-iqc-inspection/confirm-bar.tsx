import { Button, Dialog, Icon, useToast } from '@crefle/web-ui';
import type { InspectionConfirmBlockerCode } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useSession } from '../../patterns/session';
import { toApiError } from '../../patterns/request';
import {
  CancelBlockedDialog,
  CancelConfirmDialog,
  type ConfirmBlocker,
} from './cancel-confirm-dialog';
import {
  cancelConfirmInspection,
  confirmInspection,
  useInboundRefresh,
  type InboundInspection,
} from './inbound-queries';
import { judgmentText } from './result-list';

const t = messages.iqcInboundLot.confirm;
const tc = messages.iqcInboundLot.cancel;

/** 확정 · 확정 취소 권한 — 화면이 아닌 동작 권한(D-11 · D-20, W-03-14 선례). */
export const CONFIRM_PERMISSION = 'W-01-15';

const BLOCKER_CODES: readonly InspectionConfirmBlockerCode[] = [
  'INBOUND_LOT_FINALIZED',
  'GOODS_RECEIVED',
  'DISPOSITION_STARTED',
  'CONCESSION_EXISTS',
  'LOT_STATUS_CHANGED',
];

/** 오류 줄의 LOT 번호 — `lotNos` 또는 `details.lotNos`(G2 L12 — 서버가 실는다). */
const lotNosOf = (item: unknown): string[] | undefined => {
  if (typeof item !== 'object' || item === null) return undefined;
  const record = item as { lotNos?: unknown; details?: { lotNos?: unknown } | null };
  const raw = Array.isArray(record.lotNos) ? record.lotNos : record.details?.lotNos;
  return Array.isArray(raw) ? raw.filter((no): no is string => typeof no === 'string') : undefined;
};

/** 판정 확정이 잠기는 까닭(US4-6) — 결과 0건, 판정이 빈 결과. 없으면 null. */
export const confirmLockOf = (inspection: InboundInspection): string | null => {
  const results = inspection.results ?? [];

  if (results.length === 0) return t.lockedNoResults;
  /* 재작업으로 다시 연 뒤 앞 확정 결과(CONFIRMED)만 남았으면 새 결과가 없다 — 서버도 400(G2 L2). */
  if (!results.some((result) => result.statusCode === 'DRAFT')) return t.lockedNoNewResult;
  if (results.some((result) => result.overallJudgmentCode == null)) return t.lockedNoJudgment;

  return null;
};

export const useCanConfirm = (): boolean => {
  const { session } = useSession();

  return session?.permissions?.includes(CONFIRM_PERMISSION) ?? false;
};

/** 권한이 없으면 머리 아래 한 줄(US4-7) — 단추는 그리지 않는다. */
export const ConfirmPermissionNote = () =>
  useCanConfirm() ? null : (
    <p className="iqc-inspection-action-note" data-tone="info">
      <Icon name="lock" size={14} aria-hidden />
      {t.noPermission}
    </p>
  );

/**
 * 판정 확정 · 확정 취소 단추와 창(screens/W-01-01.md · US4 · US5, C4). `session.permissions` 에 W-01-15 가 있을 때만 단추를 그린다.
 * 확정 전이면 [판정 확정](잠김 까닭은 단추 설명), 확정 뒤면 [확정 취소].
 *
 * ⭐ [판정 확정]은 확인 창 없이 바로 확정한다(사용자 지시 2026-11-30 「판정 확정 후 확인 팝업 제거해」) — 결과 입력 창의
 *    [판정 확정]도 같다. 잘못 확정했으면 [확정 취소]로 되돌린다. 확정 취소는 종전처럼 확인 창을 거친다.
 */
export const ConfirmActions = ({
  inspection,
  confirmed,
  onConfirmed,
  askSignal = 0,
  onAskSettled,
}: {
  inspection: InboundInspection;
  confirmed: boolean;
  /** 판정 확정이 성공한 뒤(확정 취소 뒤에는 부르지 않는다). */
  onConfirmed?: () => void;
  /**
   * 바뀔 때마다 판정을 확정한다 — 결과 입력 창의 [판정 확정]이 결과를 저장한 뒤 올린다(사용자 지시 2026-11-30).
   * 처음 값(0)은 건드리지 않는다. 잠겨 있으면(결과 없음 등) 확정하지 않고 곧바로 `onAskSettled` 를 부른다.
   */
  askSignal?: number;
  /** 그렇게 시작한 확정이 끝났을 때(확정됨 · 실패 알림을 닫음) — 화면이 LOT 스캔 칸으로 커서를 옮긴다. */
  onAskSettled?: () => void;
}) => {
  const canConfirm = useCanConfirm();
  const { client } = useApiClient();
  const toast = useToast();
  const refresh = useInboundRefresh();
  const lockId = useId();
  const [asking, setAsking] = useState<'cancel' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; reload: boolean } | null>(null);
  const [blockers, setBlockers] = useState<ConfirmBlocker[] | null>(null);
  /* 결과 입력 창이 시작한 확정인가 — 끝나면 한 번 알린다. */
  const fromSignal = useRef(false);
  /* 신호로 부를 확정 — 아래에서 만든 `confirm`(그때의 판 번호)을 가리킨다. */
  const confirmRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const lastSignal = useRef(askSignal);
  const settle = (): void => {
    if (!fromSignal.current) return;
    fromSignal.current = false;
    onAskSettled?.();
  };
  useEffect(() => {
    if (askSignal === lastSignal.current) return;
    lastSignal.current = askSignal;
    if (!canConfirm || confirmed || confirmLockOf(inspection) !== null) {
      onAskSettled?.();
      return;
    }
    fromSignal.current = true;
    void confirmRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 신호가 바뀔 때만 확정한다(그때의 의뢰 상태로 판단).
  }, [askSignal]);

  if (!canConfirm) return null;

  const versionNo = inspection.versionNo ?? 0;
  const preview = inspection.previewJudgmentCode ?? null;
  const lock = confirmLockOf(inspection);

  const failure = (cause: unknown, fallback: string): { text: string; reload: boolean } => {
    const apiError = toApiError(cause);
    const conflict =
      apiError.kind === 'conflict' ||
      ((apiError.kind === 'validation' || apiError.kind === 'stateLocked') &&
        apiError.errors.some((item) => item.code === 'VERSION_CONFLICT'));

    if (conflict) return { text: t.conflict, reload: true };
    /* 400 등은 서버 문구를 덧붙인다 — 일반 실패 문구만으로는 다음에 할 일을 모른다(G2 L2). */
    const serverLines =
      apiError.kind === 'validation' || apiError.kind === 'stateLocked'
        ? apiError.errors.map((item) => item.message)
        : apiError.kind === 'http' && apiError.message !== undefined
          ? [apiError.message]
          : [];
    const text = [fallback, ...serverLines.filter((line) => line !== '')].join(' ');

    return { text, reload: false };
  };

  const confirm = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const done = await confirmInspection(client, inspection.inspectionRequestId, versionNo);

      onConfirmed?.();
      settle();
      toast.show({
        variant: 'success',
        description:
          done.overallJudgmentCode === 'REJECTED'
            ? t.doneRejected(done.nonconformanceNo ?? null)
            : t.done(judgmentText(done.overallJudgmentCode ?? preview)),
      });
    } catch (cause) {
      setError(failure(cause, t.failed));
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  confirmRef.current = confirm;

  const cancel = async (reason: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await cancelConfirmInspection(client, inspection.inspectionRequestId, versionNo, reason);
      setAsking(null);
      toast.show({ variant: 'success', description: tc.done });
    } catch (cause) {
      const apiError = toApiError(cause);
      const found =
        apiError.kind === 'validation' || apiError.kind === 'stateLocked'
          ? apiError.errors
              .filter((item) => (BLOCKER_CODES as readonly string[]).includes(item.code))
              .map((item) => ({
                code: item.code,
                message: item.message,
                lotNos: lotNosOf(item),
              }))
          : [];

      setAsking(null);
      if (found.length > 0) setBlockers(found);
      else setError(failure(cause, tc.failed));
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  return (
    <>
      {confirmed ? (
        <Button variant="outlined" size="md" onClick={() => setAsking('cancel')}>
          {tc.open}
        </Button>
      ) : (
        <>
          <Button
            size="md"
            loading={busy}
            disabled={lock !== null}
            aria-describedby={lock === null ? undefined : lockId}
            title={lock ?? undefined}
            onClick={() => void confirm()}
          >
            {t.open}
          </Button>
          {lock === null ? null : (
            <span id={lockId} className="visually-hidden">
              {lock}
            </span>
          )}
        </>
      )}

      {error === null ? null : (
        <Dialog
          className="dialog-icon-warning"
          open
          size="sm"
          title={t.errorTitle}
          onClose={() => {
            setError(null);
            settle();
          }}
          footer={
            <Button
              onClick={() => {
                setError(null);
                settle();
                void refresh();
              }}
            >
              {error.reload ? t.reload : tc.blockedOk}
            </Button>
          }
        >
          {/* 확인 팝업 시안(#360) — 짧은 제목, 서버 · 화면 문구는 본문 경고 줄. */}
          <div className="users-roles-worker-dialog">
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
              <Icon name="warning" size={16} aria-hidden />
              {error.text}
            </p>
          </div>
        </Dialog>
      )}

      {asking === 'cancel' && (
        <CancelConfirmDialog
          inspection={inspection}
          busy={busy}
          error={null}
          onBack={() => setAsking(null)}
          onProceed={(reason) => void cancel(reason)}
        />
      )}

      {blockers === null ? null : (
        <CancelBlockedDialog blockers={blockers} onClose={() => setBlockers(null)} />
      )}
    </>
  );
};
