import { AlertBanner, Button, Chip, Dialog, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import {
  EMERGENCY_WORK_ORDER_TYPE_CODE,
  OVERRIDE_REASON_CODE,
  UNRESOLVED_CONTROL_LEVEL,
  type ControlLevelCode,
  type DecisionCode,
} from './codes';
import {
  toControlLevel,
  toTypeWindows,
  useInspectionAssignments,
  useLatestInspections,
  useInspectionTypeNames,
  useOpenBreakdownCount,
  usePrecheckPolicy,
} from './queries';
import { useRecordDecision } from './mutations';
import { POP_TOUCH_SIZE } from './touch-spec';
import type { ControlOverride } from './types';
import { decide, type PrecheckTarget, type Verdict } from './verdict';

const t = messages.workPrecheckGate;

export interface PrecheckGateProps {
  workOrderId: number;
  workOrderNo: string;
  workOrderTypeCode?: string | null;
  equipmentId: number | null;
  equipmentCode: string | null;
  equipmentName: string | null;
  plantId: number | null;
  processId: number | null;
  workerNo: string;
  decidedAt: string;
  today: string;
  isOnline: boolean;
  onCleared: (override: ControlOverride | null) => void;
  onCancel: () => void;
}

const levelText = (
  level: ControlLevelCode,
  isResolved: boolean,
  matchedScopeCode: string | null | undefined,
): string => {
  if (!isResolved) return t.verdict.levelUnresolved;

  const base = level === 'BLOCK' ? t.verdict.levelBlock : t.verdict.levelWarn;
  const scope = matchedScopeCode == null ? undefined : t.verdict.scope[matchedScopeCode];

  return scope === undefined ? base : `${base}${t.verdict.scopeSuffix(scope)}`;
};

const typeLabel = (names: Map<string, string>, code: string): string => names.get(code) ?? code;

const typeList = (names: Map<string, string>, codes: readonly string[]): string =>
  codes.map((code) => typeLabel(names, code)).join(' · ');

const HISTORY_COLUMNS = (names: Map<string, string>): Column<PrecheckTarget>[] => [
  {
    key: 'type',
    header: t.history.columnType,
    width: '40%',
    align: 'center',
    render: (row) => typeLabel(names, row.inspectionTypeCode),
  },
  {
    key: 'result',
    header: t.history.columnResult,
    width: '25%',
    align: 'center',
    render: (row) =>
      row.latest === null ? (
        <Chip variant="status" size="sm" status="error">
          {t.history.none}
        </Chip>
      ) : (
        <Chip
          variant="status"
          size="sm"
          status={row.latest.overallResultCode === 'PASS' ? 'success' : 'error'}
        >
          {row.latest.overallResultCode === 'PASS' ? t.history.pass : t.history.fail}
        </Chip>
      ),
  },
  {
    key: 'detail',
    header: t.history.columnDetail,
    width: '35%',
    render: (row) =>
      row.latest === null
        ? ''
        : t.history.entry(
            row.latest.inspectedAt,
            row.latest.workerNo ?? '',
            row.latest.overallResultCode === 'PASS' ? t.history.pass : t.history.fail,
          ),
  },
];

export const PrecheckGate = ({
  workOrderId,
  workOrderNo,
  workOrderTypeCode,
  equipmentId,
  equipmentCode,
  equipmentName,
  plantId,
  processId,
  workerNo,
  decidedAt,
  today,
  isOnline,
  onCleared,
  onCancel,
}: PrecheckGateProps) => {
  const titleId = useId();
  const [confirming, setConfirming] = useState<'proceed' | 'override' | null>(null);

  const canAsk = isOnline && equipmentId !== null;

  const policy = usePrecheckPolicy(plantId, processId, canAsk);
  const assignments = useInspectionAssignments(equipmentId, canAsk);

  const windows = useMemo(() => toTypeWindows(assignments.data, today), [assignments.data, today]);

  const inspections = useLatestInspections(
    equipmentId,
    windows ?? [],
    canAsk && assignments.isSuccess && windows !== null,
  );
  const breakdowns = useOpenBreakdownCount(equipmentId, canAsk);
  const typeNames = useInspectionTypeNames(canAsk);

  const isEmergency = (workOrderTypeCode ?? '').trim() === EMERGENCY_WORK_ORDER_TYPE_CODE;
  const controlLevel =
    policy.data === undefined ? UNRESOLVED_CONTROL_LEVEL : toControlLevel(policy.data);

  const unavailable = ((): string | null => {
    if (!isOnline) return t.blocked.offline;
    if (equipmentId === null) return t.blocked.equipmentUnknown;
    if (workerNo.trim() === '') return t.blocked.workerMissing;
    if (policy.isError || assignments.isError || inspections.isError) return t.blocked.lookupFailed;
    if (assignments.isSuccess && windows === null) return t.blocked.lookupFailed;

    return null;
  })();

  const isChecking =
    unavailable === null && (policy.isPending || assignments.isPending || inspections.isPending);

  const verdict: Verdict | null =
    unavailable === null && !isChecking
      ? decide({ controlLevel, isEmergency, targets: inspections.targets })
      : null;

  const record = useRecordDecision({
    workerNo,
    onSuccess: () => {
      const settled = settledRef.current;

      if (settled === null || settled.stamp !== recordedRef.current) return;

      settledRef.current = null;
      onCleared(settled.override);
    },
  });

  const settledRef = useRef<{ stamp: string; override: ControlOverride | null } | null>(null);

  const recordedRef = useRef<string | null>(null);

  const send = (
    decisionCode: DecisionCode,
    override: ControlOverride | null,
    { force = false }: { force?: boolean } = {},
  ) => {
    const stamp = `${workOrderId}:${decidedAt}:${decisionCode}`;

    if (!force && recordedRef.current === stamp) return;

    recordedRef.current = stamp;
    settledRef.current = decisionCode === 'BLOCKED' ? null : { stamp, override };

    record.write({
      workOrderId,
      equipmentId: equipmentId ?? 0,
      decidedAt,
      controlLevelCode: controlLevel,
      decisionCode,
      basisInspectionId: verdict?.basisInspectionId ?? null,
      ...(override === null ? {} : { overrideReasonCode: override.reasonCode }),
    });
  };

  useEffect(() => {
    if (verdict === null) return;
    if (verdict.decisionCode === 'PASSED') {
      send('PASSED', null);

      return;
    }

    if (verdict.decisionCode === 'BLOCKED') send('BLOCKED', null);
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 판정 회차마다 한 번만 보낸다. */
  }, [verdict?.decisionCode, decidedAt]);

  const isRecordRetry = verdict !== null && !verdict.isGateShown && record.error !== null;

  if (verdict !== null && !verdict.isGateShown && record.error === null) return null;

  const recheck = () => {
    void policy.refetch();
    void assignments.refetch();
    void breakdowns.refetch();
    inspections.refetch();
  };

  const openBreakdownCount = breakdowns.data?.page?.total ?? 0;

  const levelLine = levelText(
    controlLevel,
    policy.data?.resolved ?? false,
    policy.data?.matchedScopeCode,
  );

  const missingTypes = inspections.targets
    .filter((target) => target.latest === null)
    .map((target) => target.inspectionTypeCode);
  const failedTypes = inspections.targets
    .filter((target) => target.latest?.overallResultCode === 'FAIL')
    .map((target) => target.inspectionTypeCode);
  const isNotTargeted = windows?.length === 0 && assignments.isSuccess;

  return (
    <main className="pop-shell pop-overlay precheck-gate" aria-labelledby={titleId}>
      <header className="pop-header">
        <h1 id={titleId} className="pop-title">
          {t.title}
        </h1>

        <p className="pop-context precheck-gate-subject">
          <span>{t.header.workOrderLabel(workOrderNo)}</span>
          <span>
            {equipmentCode === null || equipmentCode.trim() === ''
              ? t.header.equipmentUnknown
              : t.header.equipmentLabel(equipmentCode, equipmentName ?? '')}
          </span>
        </p>

        <p className="pop-context pop-context-right">
          <span>
            {workerNo.trim() === '' ? t.header.workerUnset : t.header.workerLabel(workerNo)}
          </span>
        </p>
      </header>

      <section className="precheck-gate-verdict">
        {unavailable !== null ? (
          <AlertBanner variant="error">{unavailable}</AlertBanner>
        ) : isChecking ? (
          <AlertBanner variant="info">{t.verdict.checking}</AlertBanner>
        ) : isRecordRetry ? (
          <AlertBanner variant="error">
            <strong>{t.verdict.recordRetry}</strong>
            <span className="precheck-gate-detail">{t.verdict.recordRetryDetail}</span>
          </AlertBanner>
        ) : verdict?.reason === 'failed' ? (
          <AlertBanner variant="error">
            <strong>{t.verdict.blockedFailed}</strong>
            <span className="precheck-gate-detail">
              {t.verdict.blockedFailedDetail(typeList(typeNames, failedTypes))}
            </span>
            <span className="precheck-gate-detail">{levelLine}</span>
          </AlertBanner>
        ) : verdict?.decisionCode === 'BLOCKED' ? (
          <AlertBanner variant="error">
            <strong>{t.verdict.blockedMissing}</strong>
            <span className="precheck-gate-detail">
              {t.verdict.blockedMissingDetail(typeList(typeNames, missingTypes))}
            </span>
            <span className="precheck-gate-detail">{levelLine}</span>
          </AlertBanner>
        ) : (
          <AlertBanner variant="warning">
            <strong>{t.verdict.warned}</strong>
            <span className="precheck-gate-detail">
              {t.verdict.warnedDetail(typeList(typeNames, missingTypes))}
            </span>
            <span className="precheck-gate-detail">{levelLine}</span>
          </AlertBanner>
        )}
      </section>

      <section className="precheck-gate-history">
        <h2 className="precheck-gate-section-title">{t.history.title}</h2>

        <p className="precheck-gate-scope">
          {t.history.scope(
            equipmentCode ?? t.history.equipmentUnknown,
            windows?.[0]?.windowFrom ?? today,
          )}
        </p>

        {isNotTargeted ? (
          <p className="precheck-gate-empty">{t.history.notTargeted}</p>
        ) : (
          <Table<PrecheckTarget>
            columns={HISTORY_COLUMNS(typeNames)}
            rows={[...inspections.targets]}
            getRowId={(row) => row.inspectionTypeCode}
            caption={t.history.tableCaption}
            density="compact"
            zebra={false}
          />
        )}

        {openBreakdownCount > 0 && (
          <p className="precheck-gate-note">{t.history.openBreakdowns(openBreakdownCount)}</p>
        )}
      </section>

      <section className="precheck-gate-guide">
        <AlertBanner variant="info">
          <strong className="precheck-gate-guide-step">{t.guide.title}</strong>
          <span className="precheck-gate-guide-step">{t.guide.step1}</span>
          <span className="precheck-gate-guide-step">{t.guide.step2}</span>
          <span className="precheck-gate-guide-step">
            {verdict?.reason === 'failed'
              ? t.guide.failedNoOverride
              : verdict?.canOverride === true
                ? t.guide.emergency
                : t.guide.emergencyOnly}
          </span>
        </AlertBanner>
      </section>

      {record.error !== null && (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.blocked.recordFailed}</AlertBanner>
        </div>
      )}

      <div className="precheck-gate-actions">
        <Button type="button" variant="outlined" size={POP_TOUCH_SIZE} onClick={onCancel}>
          {t.actions.back}
        </Button>

        <Button
          type="button"
          variant="outlined"
          size={POP_TOUCH_SIZE}
          disabled={record.isSaving}
          onClick={recheck}
        >
          {t.actions.recheck}
        </Button>

        {isRecordRetry && (
          <Button
            type="button"
            variant="filled"
            size={POP_TOUCH_SIZE}
            disabled={record.isSaving}
            onClick={() => {
              if (verdict !== null) send(verdict.decisionCode, null, { force: true });
            }}
          >
            {record.isSaving ? t.actions.working : t.actions.retryRecord}
          </Button>
        )}

        {verdict?.decisionCode === 'WARNED' && (
          <Button
            type="button"
            variant="filled"
            size={POP_TOUCH_SIZE}
            disabled={record.isSaving}
            onClick={() => {
              setConfirming('proceed');
            }}
          >
            {record.isSaving ? t.actions.working : t.actions.proceed}
          </Button>
        )}

        {verdict?.canOverride === true && (
          <Button
            type="button"
            variant="filled"
            size={POP_TOUCH_SIZE}
            disabled={record.isSaving}
            onClick={() => {
              setConfirming('override');
            }}
          >
            {record.isSaving ? t.actions.working : t.actions.override}
          </Button>
        )}
      </div>

      <Dialog
        className="dialog-icon-warning"
        open={confirming !== null}
        onClose={() => {
          setConfirming(null);
        }}
        closeOnBackdropClick={false}
        showCloseButton={false}
        title={confirming === 'override' ? t.confirm.overrideTitle : t.confirm.title}
        footer={
          <>
            <Button
              type="button"
              variant="text"
              size="lg"
              onClick={() => {
                setConfirming(null);
              }}
            >
              {t.confirm.cancel}
            </Button>

            <Button
              type="button"
              variant="filled"
              size="lg"
              onClick={() => {
                const mode = confirming;

                setConfirming(null);

                if (mode === 'override') {
                  send('OVERRIDDEN', { reasonCode: OVERRIDE_REASON_CODE });

                  return;
                }

                if (mode === 'proceed' && verdict !== null) send(verdict.decisionCode, null);
              }}
            >
              {t.confirm.confirm}
            </Button>
          </>
        }
      >
        {confirming === 'override' ? t.confirm.overrideBody : t.confirm.body}
      </Dialog>
    </main>
  );
};
