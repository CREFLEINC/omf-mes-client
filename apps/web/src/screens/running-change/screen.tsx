import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import {
  popGateDeniedText,
  popGateProcessId,
  popGateUnidentifiedText,
  usePopProcessGate,
  usePopWorkOrderProcess,
} from '../../patterns/pop-process-gate';
import { ScanTimeoutError } from '../../patterns/pop-scan-timeout';
import {
  PuActionBar,
  PuButton,
  PuCols,
  PuKeypad,
  PuNote,
  PuScreen,
  PuSection,
  applyKeypadKey,
  type PuKey,
  puToast,
} from '../../patterns/pop-uniform';

import { CurrentInputs, MoldInfo } from './current-inputs';
import { CurrentLotBand } from './current-lot';
import { LoadErrorBanner, describeLoadError } from './load-error-banner';
import { useCurrentMold } from './mold';
import { toReplacementConsumption } from './post-request';
import { useOutbox } from './outbox';
import { useChangeReasons, useCurrentInputs, useCurrentLot, useLotStatusNames } from './queries';
import { stripLeadingZeros } from './quantity-pad';
import { ReplacePanel, toBlockReason } from './replace-panel';
import { type ScanOutcome, type ScannedPart } from './scan';
import { ScanField, type ScanOutcomeView } from './scan-field';
import { useScanLookup } from './scan-queries';
import { readLotId, readWorkOrderId } from './screen-params';
import { useOpenWorkSession } from './session';
import { useReferenceLabels } from './reference-labels';
import { toApiError } from '../../patterns/request';
import { PopTopStatus } from '../../patterns/pop-top-status';

import './uniform.css';

const t = messages.runningChange;

const describeOutcome = (outcome: ScanOutcome): string | null => {
  switch (outcome.kind) {
    case 'part':
      return outcome.code === outcome.part.lotNo
        ? null
        : t.scan.outcomes.partResolved(outcome.code, outcome.part.lotNo);
    case 'ambiguous':
      return t.scan.outcomes.ambiguous(outcome.count);
    case 'not-found':
      return t.scan.outcomes.notFound;
  }
};

export const RunningChangeScreen = () => {
  const [searchParams] = useSearchParams();
  const workOrderId = readWorkOrderId(searchParams);
  const lotId = readLotId(searchParams);
  const { terminalId, processes, workerNo } = usePopIdentity();

  const titleId = useId();

  const current = useCurrentInputs(workOrderId);
  const reasons = useChangeReasons();
  const lotStatuses = useLotStatusNames();
  const currentLot = useCurrentLot(lotId);
  const session = useOpenWorkSession(workOrderId);
  const mold = useCurrentMold(session.moldId);
  const workOrderProcess = usePopWorkOrderProcess(workOrderId);
  const gate = usePopProcessGate({
    terminalId,
    processId: popGateProcessId(workOrderProcess.processId, processes),
    workOrder: workOrderProcess,
    flag: 'canInputMaterial',
  });

  const [part, setPart] = useState<ScannedPart | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [scanValue, setScanValue] = useState('');
  const [leftFolded, setLeftFolded] = useState(false);

  const scan = useScanLookup();
  const outbox = useOutbox();

  const labels = useReferenceLabels(
    [...current.rows.map((row) => row.itemId), ...(part === null ? [] : [part.itemId])],
    [...current.rows.map((row) => row.lotId), ...(part === null ? [] : [part.lotId])],
  );

  const handleScan = (code: string): void => {
    outbox.clearResults();
    setPart(null);
    const clearCode = (): void => {
      setScanValue((current) => (current === code ? '' : current));
    };

    scan.mutate(code, {
      onSuccess: (outcome) => {
        setPart(outcome.kind === 'part' ? outcome.part : null);
        if (outcome.kind !== 'part') clearCode();
      },
      onError: () => {
        clearCode();
      },
    });
  };

  const submit = (): void => {
    if (workerNo === null || gate.verdict !== 'allowed') return;

    const body = toReplacementConsumption({
      workOrderId,
      part,
      replacedConsumptionId: selectedTargetId,
      qty,
      changeReasonCode: reasonCode,
      workSessionId: session.workSessionId,
      occurredAt: new Date(),
    });
    if (body === null) return;

    outbox.enqueue(workerNo, body);
    puToast(t.replace.done);
    resetInput();
  };

  function resetInput(): void {
    setPart(null);
    setScanValue('');
    setSelectedTargetId(null);
    setQty('');
    setReasonCode(null);
    scan.reset();
  }

  const acceptedCount = outbox.accepted.length;
  const refetchCurrent = current.refetch;

  useEffect(() => {
    if (acceptedCount === 0) return;

    refetchCurrent();
  }, [acceptedCount, refetchCurrent]);

  const outcome = scan.data;
  const outcomeText = outcome === undefined ? null : describeOutcome(outcome);
  const outcomeView: ScanOutcomeView | null = scan.isError
    ? {
        tone: 'error',
        text: !outbox.isOnline
          ? t.scan.outcomes.offline
          : scan.error instanceof ScanTimeoutError
            ? messages.popUniform.scan.timedOut
            : t.scan.outcomes.failed,
      }
    : outcome === undefined || outcomeText === null
      ? null
      : {
          tone:
            outcome.kind === 'part'
              ? 'success'
              : outcome.kind === 'ambiguous'
                ? 'warning'
                : 'error',
          text: outcomeText,
        };
  const blocked = toBlockReason({
    gate: gate.verdict,
    hasWorkOrder: workOrderId !== null,
    hasWorker: workerNo !== null,
    part,
    selectedTargetId,
    qty,
  });
  const allowDecimal = labels.allowsDecimal(part?.uomId ?? null);
  const pressQtyKey = (key: PuKey): void => {
    setQty((prev) => stripLeadingZeros(applyKeypadKey(prev, key, { decimal: allowDecimal })));
  };
  const clearQty = (): void => {
    setQty('');
  };
  const uom = part === null ? '' : labels.describeUom(part.uomId);
  const hasInput =
    part !== null ||
    scanValue !== '' ||
    selectedTargetId !== null ||
    qty !== '' ||
    reasonCode !== null;
  const rejection = outbox.rejections.at(-1);
  const shownLot = currentLot.isError ? null : currentLot.lot;

  return (
    <PuScreen
      className="rc-screen"
      labelledBy={titleId}
      band={shownLot !== null}
      actionBar={
        <PuActionBar label={t.title}>
          <PuButton icon="reset" disabled={!hasInput} onClick={resetInput}>
            {t.replace.reset}
          </PuButton>
          <PuButton variant="primary" disabled={blocked !== null} onClick={submit}>
            {t.replace.submit}
          </PuButton>
        </PuActionBar>
      }
    >
      <h1 id={titleId} className="visually-hidden">
        {t.title}
      </h1>
      <PopTopStatus>
        {outbox.pendingCount > 0 && (
          <Chip variant="status" size="md" status="warning">
            {t.header.unsynced(outbox.pendingCount)}
          </Chip>
        )}
      </PopTopStatus>

      {shownLot !== null && <CurrentLotBand lot={shownLot} />}
      {lotId !== null && currentLot.isError && <PuNote tone="warn">{t.currentLot.failed}</PuNote>}

      <PuCols variant="lk">
        {leftFolded ? (
          <PuSection fold={{ label: t.panes.current, folded: true, onChange: setLeftFolded }} />
        ) : (
          <div className="rc-left">
            <CurrentInputs
              rows={current.rows}
              isPending={current.isPending}
              hasWorkOrder={workOrderId !== null}
              error={
                current.isError ? (
                  <LoadErrorBanner error={current.error} onRetry={current.refetch} />
                ) : null
              }
              labels={labels}
              selectedId={selectedTargetId}
              onSelect={setSelectedTargetId}
              fold={{ label: t.panes.current, folded: false, onChange: setLeftFolded }}
            />
            <MoldInfo
              mold={mold.mold}
              moldFailed={mold.isError}
              hasSession={session.workSessionId !== null}
            />
          </div>
        )}

        <ReplacePanel
          gate={gate.verdict}
          gateDeniedText={popGateDeniedText(gate, 'canInputMaterial')}
          gateUnidentifiedText={popGateUnidentifiedText(
            t.disabled.unidentified,
            workOrderProcess.failureReason,
          )}
          hasWorkOrder={workOrderId !== null}
          hasWorker={workerNo !== null}
          part={part}
          targets={current.rows}
          selectedTargetId={selectedTargetId}
          qty={qty}
          onQtyKey={pressQtyKey}
          onQtyClear={clearQty}
          lotStatuses={lotStatuses}
          reasons={reasons.reasons}
          reasonsPending={reasons.isPending}
          reasonsFailed={reasons.isError}
          reasonCode={reasonCode}
          onReasonChange={setReasonCode}
          labels={labels}
          rejection={
            rejection === undefined ? null : describeLoadError(toApiError(rejection.error))
          }
          notes={
            <>
              {workerNo === null && <PuNote tone="warn">{messages.popChrome.workerMissing}</PuNote>}
              {workOrderId === null && <PuNote tone="warn">{t.header.workOrderMissing}</PuNote>}
              {outbox.isStalled && (
                <PuNote
                  tone="bad"
                  action={
                    <PuButton size="sm" onClick={outbox.retryNow}>
                      {messages.common.connection.stalledRetry}
                    </PuButton>
                  }
                >
                  <b>{messages.common.connection.stalledTitle}</b>{' '}
                  {messages.common.connection.stalledBody}
                </PuNote>
              )}
            </>
          }
          scan={
            <ScanField
              value={scanValue}
              onChange={setScanValue}
              isScanning={scan.isPending}
              onScan={handleScan}
              done={part !== null}
              outcome={outcomeView}
            />
          }
          onClearPart={() => {
            setPart(null);
            setScanValue('');
          }}
          onSelectTarget={setSelectedTargetId}
          onRetryGate={gate.retry}
        />

        <PuSection title={t.pad.title} meta={t.pad.unit(uom === '' ? '—' : uom)}>
          <PuKeypad
            targetLabel={t.replace.qtyLabel}
            decimal={allowDecimal}
            onKey={pressQtyKey}
            onClearAll={clearQty}
          />
        </PuSection>
      </PuCols>
    </PuScreen>
  );
};
