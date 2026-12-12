import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import {
  PuActionBar,
  PuButton,
  PuCols,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuKv,
  PuNote,
  PuScanField,
  PuScreen,
  PuSection,
  PuUnit,
  applyKeypadKey,
  puToast,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { conversionState } from './conversion';
import { ErrorBanner } from './error-banner';
import { hasEntry, usePopEntry } from './entry-context';
import { useOperationPolicy, useToolByCode } from './queries';
import {
  availableShots,
  formatShots,
  isOverGuaranteed,
  projectedTotal,
  usagePercent,
  type FigureInput,
  type ShotFigure,
} from './shot-figures';
import { useToolUsageWrite } from './mutations';
import { useOnline } from './use-online';
import { WorkOrderBand, useWorkOrderUom } from './wo-band';
import {
  canSave,
  decimalOnly,
  digitsOnly,
  hasInput,
  incrementOf,
  saveDisabledReason,
  type SaveGuard,
} from './usage-draft';
import {
  COLLECTION_METHOD,
  DISPOSED_STATUS_CODE,
  emptyUsageDraft,
  type Mold,
  type ToolUsage,
  type UsageDraft,
} from './types';

import './uniform.css';

const t = messages.toolUsage;

const SHOT_MAX_LENGTH = 9;

interface SaveResult {
  cumulativeShotCount: number | undefined;
  cumulativeAsOf: string | undefined;
}

const figureText = (figure: ShotFigure, offlineText: string): string => {
  switch (figure.kind) {
    case 'value':
      return figure.value < 0
        ? `${formatShots(figure.value)} ${t.shot.unit}${t.cumulative.overSuffix}`
        : `${formatShots(figure.value)} ${t.shot.unit}`;
    case 'offline':
      return offlineText;
    case 'guaranteedMissing':
      return '—';
  }
};

export const ToolUsageScreen = () => {
  const titleId = useId();
  const shotInputId = useId();
  const baseQtyId = useId();

  const entry = usePopEntry();
  const inputLocked = entry.workOrderId === null;
  const isOnline = useOnline();

  const [codeInput, setCodeInput] = useState('');
  const [submittedCode, setSubmittedCode] = useState('');
  const [draft, setDraft] = useState<UsageDraft>(emptyUsageDraft);
  const [saved, setSaved] = useState<SaveResult | null>(null);

  const occurredAtRef = useRef<string | null>(null);

  const lookup = useToolByCode(submittedCode);
  const tool: Mold | null = lookup.data?.tool ?? null;
  const isDisposed = tool !== null && tool.statusCode === DISPOSED_STATUS_CODE;
  const usableTool = isDisposed ? null : tool;
  const shotLocked = inputLocked || usableTool === null;

  const enabledPolicy = useOperationPolicy('SHOT_CONVERSION_ENABLED');
  const ratioPolicy = useOperationPolicy('SHOT_CONVERSION_RATIO');
  const conversion = conversionState({
    enabled: enabledPolicy.data,
    ratio: ratioPolicy.data,
    isLoading: enabledPolicy.isPending || ratioPolicy.isPending,
  });

  const increment = incrementOf(draft, conversion);

  const write = useToolUsageWrite({
    workerNo: entry.workerNo ?? '',
    onSuccess: (usage: ToolUsage) => {
      occurredAtRef.current = null;
      setDraft(emptyUsageDraft);
      setShotConfirmed(false);
      setCodeInput('');
      setSubmittedCode('');
      setSaved({
        cumulativeShotCount: usage.cumulativeShotCount,
        cumulativeAsOf: usage.cumulativeAsOf,
      });
      puToast(t.save.successTitle);
    },
  });

  const [shotConfirmed, setShotConfirmed] = useState(false);

  const changeDraft = (patch: Partial<UsageDraft>): void => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setShotConfirmed(false);
    occurredAtRef.current = null;
    setSaved(null);
    write.reset();
  };

  const guard: SaveGuard = {
    hasTool: usableTool !== null,
    hasEntry: hasEntry(entry),
    isOnline,
    isSaving: write.isSaving,
    increment,
  };

  const blockReason = saveDisabledReason(guard);
  const isSaveOpen = canSave(guard) && shotConfirmed;
  const canConfirmShot = !shotLocked && increment !== null && !shotConfirmed;

  const serverShotCount = saved?.cumulativeShotCount ?? usableTool?.currentShotCount ?? 0;

  const figures: FigureInput = {
    currentShotCount: serverShotCount,
    guaranteedShotCount: usableTool?.guaranteedShotCount,
    increment,
    isOnline,
  };

  const isConverted = draft.method === COLLECTION_METHOD.converted;
  const usagePercentFigure = usagePercent(figures);
  const isOver = isOverGuaranteed(figures);

  const guaranteedText =
    usableTool === null ||
    usableTool.guaranteedShotCount === null ||
    usableTool.guaranteedShotCount === undefined
      ? '—'
      : `${formatShots(usableTool.guaranteedShotCount)} ${t.shot.unit}`;

  const asOfSource = saved?.cumulativeAsOf ?? null;
  const asOfMillis = asOfSource === null ? lookup.dataUpdatedAt : new Date(asOfSource).getTime();

  const asOfText =
    asOfMillis === 0 || Number.isNaN(asOfMillis)
      ? null
      : t.cumulative.asOf(
          new Date(asOfMillis).toLocaleTimeString('ko-KR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );

  const applyCode = (raw: string): void => {
    setShotConfirmed(false);
    setSubmittedCode(raw.trim());
    setSaved(null);
    occurredAtRef.current = null;
    write.reset();
  };

  const scanFailed = submittedCode !== '' && !lookup.isPending && (tool === null || isDisposed);
  useEffect(() => {
    if (scanFailed) setCodeInput('');
  }, [scanFailed]);

  const resetDraft = (): void => {
    setDraft(emptyUsageDraft);
    setShotConfirmed(false);
    occurredAtRef.current = null;
    setSaved(null);
    write.reset();
  };

  const save = (): void => {
    if (!canSave(guard) || usableTool === null || increment === null) return;
    if (entry.workOrderId === null || entry.workerNo === null) return;

    occurredAtRef.current ??= new Date().toISOString();

    const isConverted = draft.method === COLLECTION_METHOD.converted;

    write.write({
      moldId: usableTool.moldId,
      workOrderId: entry.workOrderId,
      shotCount: increment,
      collectionMethodCode: draft.method,
      occurredAt: occurredAtRef.current,
      ...(isConverted && conversion.kind === 'ready'
        ? { conversionBaseQty: Number(draft.baseQty), conversionRatio: conversion.ratio }
        : {}),
    });
  };

  const uomCode = useWorkOrderUom(entry.workOrderId);
  const padValue = isConverted ? draft.baseQty : draft.shotCount;
  const padUnit = isConverted ? uomCode : t.shot.unit;
  const usageWidth =
    usagePercentFigure.kind === 'value' ? Math.min(Math.max(usagePercentFigure.value, 0), 100) : 0;

  return (
    <PuScreen
      className="tu-screen"
      labelledBy={titleId}
      band={entry.workOrderId !== null}
      actionBar={
        <PuActionBar label={t.title}>
          <PuButton icon="reset" disabled={!hasInput(draft)} onClick={resetDraft}>
            {t.actions.reset}
          </PuButton>
          <PuButton variant="primary" disabled={!isSaveOpen} onClick={save}>
            {t.actions.save}
          </PuButton>
        </PuActionBar>
      }
    >
      <h1 id={titleId} className="visually-hidden">
        {t.title}
      </h1>
      {entry.workOrderId !== null && <WorkOrderBand workOrderId={entry.workOrderId} />}

      <PuCols variant="lk">
        <PuSection title={t.scan.sectionLabel}>
          {entry.workerNo === null && (
            <PuNote tone="warn">{messages.popChrome.workerMissing}</PuNote>
          )}
          {blockReason !== undefined && blockReason !== t.actionReasons.noShot && (
            <PuNote tone="warn">{blockReason}</PuNote>
          )}
          {lookup.isError && (
            <ErrorBanner
              error={toApiError(lookup.error)}
              title={messages.httpError.loadTitle}
              onRetry={() => void lookup.refetch()}
            />
          )}
          <PuScanField
            label={t.scan.inputLabel}
            ariaLabel={t.scan.inputLabel}
            required
            value={codeInput}
            onChange={setCodeInput}
            onSubmit={applyCode}
            done={usableTool !== null}
            autoFocus
            disabled={inputLocked}
            error={!scanFailed ? undefined : isDisposed ? t.scan.disposed : t.scan.notFound}
            manual={{ label: t.scan.inputLabel }}
          />
          {usableTool === null ? (
            <PuEmpty
              icon="scan"
              title={t.scan.empty}
              hint={saved !== null ? t.scan.nextHint : undefined}
            />
          ) : (
            <PuKv
              items={[
                {
                  label: t.scan.mold,
                  value: <span className="pu-mono">{usableTool.moldCode}</span>,
                },
                { label: t.scan.moldName, value: usableTool.moldName },
                { label: t.scan.cavity, value: String(usableTool.cavityCount) },
                { label: t.cumulative.guaranteed, value: guaranteedText },
                {
                  label: t.cumulative.current,
                  value: `${formatShots(serverShotCount)} ${t.shot.unit}`,
                },
              ]}
            />
          )}
        </PuSection>

        <PuSection title={t.shot.sectionLabel} bodyClassName="tu-mid">
          <PuField label={t.shot.inputLabel} required htmlFor={shotInputId}>
            <div className="pu-row">
              <PuInput
                id={shotInputId}
                aria-label={t.shot.inputLabel}
                numeric
                target={!shotLocked && !isConverted}
                need={write.fieldErrors.shotCount !== undefined}
                inputMode="numeric"
                placeholder="0"
                autoComplete="off"
                disabled={shotLocked}
                readOnly={isConverted}
                value={
                  isConverted ? (increment === null ? '' : formatShots(increment)) : draft.shotCount
                }
                onChange={(event) => {
                  changeDraft({ shotCount: digitsOnly(event.target.value) });
                }}
              />
              <PuUnit>{t.shot.unit}</PuUnit>
              <PuButton
                disabled={!canConfirmShot}
                onClick={() => {
                  setShotConfirmed(true);
                }}
              >
                {t.actions.confirm}
              </PuButton>
            </div>
          </PuField>
          {write.fieldErrors.shotCount !== undefined && (
            <PuNote tone="bad">{write.fieldErrors.shotCount}</PuNote>
          )}

          <div className="tu-switch">
            <span className="pu-help">
              {conversion.kind === 'loading' && t.shot.conversionLoading}
              {conversion.kind === 'off' && t.shot.conversionOff}
              {conversion.kind === 'unset' && t.shot.conversionUnavailable}
            </span>
            <label className="pu-check">
              <input
                type="checkbox"
                role="switch"
                checked={isConverted}
                disabled={shotLocked || conversion.kind !== 'ready'}
                onChange={(event) => {
                  changeDraft({
                    method: event.target.checked
                      ? COLLECTION_METHOD.converted
                      : COLLECTION_METHOD.direct,
                    shotCount: '',
                    baseQty: '',
                  });
                }}
              />
              {t.shot.convertedLabel}
            </label>
          </div>

          {isConverted && conversion.kind === 'ready' && (
            <>
              <PuField label={t.shot.baseQtyLabel} required htmlFor={baseQtyId}>
                <div className="pu-row">
                  <PuInput
                    id={baseQtyId}
                    aria-label={t.shot.baseQtyLabel}
                    numeric
                    target={!shotLocked}
                    need={write.fieldErrors.conversionBaseQty !== undefined}
                    inputMode="decimal"
                    placeholder="0"
                    autoComplete="off"
                    disabled={shotLocked}
                    value={draft.baseQty}
                    onChange={(event) => {
                      changeDraft({ baseQty: decimalOnly(event.target.value) });
                    }}
                  />
                  {uomCode !== '' && <PuUnit>{uomCode}</PuUnit>}
                </div>
              </PuField>
              {write.fieldErrors.conversionBaseQty !== undefined && (
                <PuNote tone="bad">{write.fieldErrors.conversionBaseQty}</PuNote>
              )}
              <p className="pu-help">
                {t.shot.convertedExpression(
                  draft.baseQty === '' ? '—' : draft.baseQty,
                  String(conversion.ratio),
                  increment === null ? '—' : formatShots(increment),
                )}
              </p>
            </>
          )}

          {usableTool !== null && (
            <>
              <hr className="pu-sep" />
              <h3 className="tu-sub">
                {t.cumulative.sectionLabel}
                {asOfText !== null && <span className="asof">{asOfText}</span>}
              </h3>
              <dl className="tu-fig">
                <div>
                  <dt>{t.cumulative.increment}</dt>
                  <dd>{increment === null ? '—' : `+${formatShots(increment)} ${t.shot.unit}`}</dd>
                </div>
                <div className="is-after">
                  <dt>{t.cumulative.projected}</dt>
                  <dd>{figureText(projectedTotal(figures), t.cumulative.offlineProjection)}</dd>
                </div>
                <div className={isOver ? 'is-after is-over' : 'is-after'}>
                  <dt>{t.cumulative.available}</dt>
                  <dd>{figureText(availableShots(figures), t.cumulative.offlineProjection)}</dd>
                </div>
              </dl>
              {usagePercentFigure.kind === 'value' && (
                <div className="tu-usage">
                  {t.cumulative.usageBarLabel}
                  <div
                    className={isOver ? 'pu-progress is-over' : 'pu-progress'}
                    role="progressbar"
                    aria-label={t.cumulative.usageLabel}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(usagePercentFigure.value)}
                  >
                    <i style={{ width: `${String(usageWidth)}%` }} />
                  </div>
                  <b>{`${String(Math.round(usagePercentFigure.value))}%`}</b>
                </div>
              )}
              {availableShots(figures).kind === 'guaranteedMissing' && (
                <p className="pu-help">{t.cumulative.guaranteedMissing}</p>
              )}
              {!isOnline && <p className="pu-help">{t.cumulative.offlineBase}</p>}
            </>
          )}

          <ErrorBannerSlot error={write.error} onRetry={save} />
        </PuSection>

        <PuSection title={t.pad.title} meta={t.pad.unit(padUnit === '' ? '—' : padUnit)}>
          <PuKeypad
            targetLabel={isConverted ? t.shot.baseQtyLabel : t.shot.inputLabel}
            decimal={isConverted}
            disabled={shotLocked}
            onKey={(key) => {
              const next = applyKeypadKey(padValue, key, { decimal: isConverted });
              const cleaned = isConverted ? decimalOnly(next) : digitsOnly(next);
              if (cleaned.length > SHOT_MAX_LENGTH) return;
              changeDraft(isConverted ? { baseQty: cleaned } : { shotCount: cleaned });
            }}
            onClearAll={() => {
              changeDraft(isConverted ? { baseQty: '' } : { shotCount: '' });
            }}
          />
        </PuSection>
      </PuCols>
    </PuScreen>
  );
};

const ErrorBannerSlot = ({
  error,
  onRetry,
}: {
  error: ReturnType<typeof useToolUsageWrite>['error'];
  onRetry: () => void;
}) => {
  if (error === null) return null;

  return <ErrorBanner error={error} title={t.save.failTitle} onRetry={onRetry} />;
};
