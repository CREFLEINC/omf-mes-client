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

export const CONFIRM_PERMISSION = 'W-01-15';

const BLOCKER_CODES: readonly InspectionConfirmBlockerCode[] = [
  'INBOUND_LOT_FINALIZED',
  'GOODS_RECEIVED',
  'STOCK_MOVED',
  'DISPOSITION_STARTED',
  'CONCESSION_EXISTS',
  'LOT_STATUS_CHANGED',
];

const lotNosOf = (item: unknown): string[] | undefined => {
  if (typeof item !== 'object' || item === null) return undefined;
  const record = item as { lotNos?: unknown; details?: { lotNos?: unknown } | null };
  const raw = Array.isArray(record.lotNos) ? record.lotNos : record.details?.lotNos;
  return Array.isArray(raw) ? raw.filter((no): no is string => typeof no === 'string') : undefined;
};

export const confirmLockOf = (inspection: InboundInspection): string | null => {
  const results = inspection.results ?? [];

  if (results.length === 0) return t.lockedNoResults;
  if (!results.some((result) => result.statusCode === 'DRAFT')) return t.lockedNoNewResult;
  if (results.some((result) => result.overallJudgmentCode == null)) return t.lockedNoJudgment;

  return null;
};

export const useCanConfirm = (): boolean => {
  const { session } = useSession();

  return session?.permissions?.includes(CONFIRM_PERMISSION) ?? false;
};

export const ConfirmPermissionNote = () =>
  useCanConfirm() ? null : (
    <p className="iqc-inspection-action-note" data-tone="info">
      <Icon name="lock" size={14} aria-hidden />
      {t.noPermission}
    </p>
  );

export const ConfirmActions = ({
  inspection,
  confirmed,
  onConfirmed,
  askSignal = 0,
  onAskSettled,
}: {
  inspection: InboundInspection;
  confirmed: boolean;
  onConfirmed?: () => void;
  askSignal?: number;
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
  const fromSignal = useRef(false);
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
