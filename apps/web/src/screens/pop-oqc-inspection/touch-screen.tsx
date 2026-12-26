import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuFlow,
  PuKeypad,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  PuCount,
  applyKeypadKey,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { toApiError } from '../../patterns/request';
import { labelOfCode } from '../oqc-inspection/code-options';
import { QueueLoadErrorBanner } from '../oqc-inspection/load-error-banner';
import { formatDateTime } from '../oqc-inspection/types';
import { withUom } from '../oqc-inspection/uom-lookup';
import { PopConfirmDialog, PopJudgmentStep, PopQuantityStep, judgmentTone } from './judgment';
import { PopLotCancelBlocked, PopLotCancelButton, PopLotCancelDialog } from './lot-cancel';
import { PopLotOqcBar, PopLotOqcConfirm, PopLotOqcDetail, PopLotScan } from './lot-oqc';
import { PopLotRemovalDialog } from './lot-removal-dialog';
import { PopOqcPad } from './pad';
import { PopQueueList } from './queue-list';
import { useTouchQueue } from './queues';
import { PopRequestBand } from './request-summary';
import { PopSerialDialog, PopSerialSummary } from './serial-step';
import { PopShipmentBar, PopShipmentDetail } from './shipment';
import { useOqcWork } from './use-oqc-work';
import './uniform.css';

const t = messages.popOqcInspection;

export const TouchOqcInspection = () => {
  const formId = useId();
  const [folded, setFolded] = useState(false);
  const queue = useTouchQueue();
  const { view, rows } = queue;
  const work = useOqcWork({ isCheckedPerItem: false, queue });
  const {
    workerNo,
    lot,
    lotMode,
    selectedId,
    detail,
    isNewFlow,
    shipmentForm,
    uomCode,
    rounds,
    round,
    results,
    isReinspectingNow,
    draft,
    setDraft,
    keypadTarget,
    serialRows,
    judgmentOptions,
    judgment,
    judgmentState,
    inspectedQty,
    save,
    formReady,
    editable,
    showResult,
    isShipment,
    lotBlocked,
    cancelTarget,
    cancelBlockedText,
  } = work;
  const nextReason = work.quantityBlockedReason;
  const inQuantity = !showResult && work.step === 'quantity';
  const showKeypad = inQuantity && !isNewFlow && selectedId !== null;
  const keypadOn = editable && inQuantity && !save.isSaving;
  const goJudgment = (): void => {
    if (nextReason !== null) return;
    work.suggestJudgment();
    work.setStep('judgment');
  };

  const title = showResult
    ? t.result.resultTitle
    : inQuantity
      ? t.result.quantityTitle
      : t.result.judgmentTitle;

  const roundChip =
    selectedId === null || !formReady ? undefined : isReinspectingNow ? (
      <PuChip tone="info">{t.result.reinspectRound((rounds.data?.length ?? 0) + 1)}</PuChip>
    ) : (
      <PuChip>{t.result.round(round?.inspectionRound ?? 1)}</PuChip>
    );

  const showFlow =
    selectedId !== null &&
    detail.data !== undefined &&
    !detail.isError &&
    !rounds.isError &&
    !rounds.isPending &&
    !showResult;
  const flow = (
    <PuFlow
      label={t.result.flowLabel}
      current={inQuantity ? 0 : 1}
      steps={[
        {
          label: t.result.quantityTitle,
          done: !inQuantity,
          onGo: () => {
            work.setStep('quantity');
          },
        },
        {
          label: t.result.judgmentTitle,
          disabled: nextReason !== null,
          onGo: goJudgment,
        },
      ]}
    />
  );

  const workBody = (() => {
    if (selectedId === null) {
      return <PuEmpty icon="file" title={t.detail.nothingSelectedTitle} />;
    }
    if (detail.isError) {
      return (
        <QueueLoadErrorBanner
          error={toApiError(detail.error)}
          onRetry={() => void detail.refetch()}
        />
      );
    }
    if (detail.data === undefined) return <PuNote>{t.detail.loading}</PuNote>;

    const band = (
      <PopRequestBand
        detail={detail.data}
        itemName={rows.find((row) => row.inspectionRequestId === selectedId)?.itemName}
        history={isReinspectingNow ? (rounds.data ?? []) : undefined}
        judgmentOptions={judgmentOptions}
        uom={uomCode}
      />
    );

    if (rounds.isError) {
      return (
        <>
          {band}
          <QueueLoadErrorBanner
            error={toApiError(rounds.error)}
            onRetry={() => void rounds.refetch()}
          />
        </>
      );
    }
    if (rounds.isPending) {
      return (
        <>
          {band}
          <PuNote>{t.result.loading}</PuNote>
        </>
      );
    }

    if (showResult) {
      return (
        <>
          {band}
          {!judgmentState.isConfirmed && <PuNote tone="warn">{t.result.draftElsewhere}</PuNote>}
          {lotBlocked !== null && (
            <PuNote>
              <b>{lotBlocked.title}</b> {lotBlocked.detail}
            </PuNote>
          )}
          {cancelBlockedText !== null && <PopLotCancelBlocked text={cancelBlockedText} />}
          <PuScrollList className="table" label={t.result.resultTitle}>
            <table className="pu-table lg oqc-rounds" aria-label={t.result.resultTitle}>
              <colgroup>
                <col className="oqc-col-round" />
                <col className="oqc-col-state" />
                <col />
                <col />
                <col />
                <col />
                <col className="oqc-col-at" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t.result.columns.round}</th>
                  <th scope="col">{t.result.columns.judgment}</th>
                  <th scope="col">{t.result.summary.inspectedQty}</th>
                  <th scope="col">{t.result.summary.accepted}</th>
                  <th scope="col">{t.result.summary.rejected}</th>
                  <th scope="col">{t.result.summary.held}</th>
                  <th scope="col">{t.result.columns.confirmedAt}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.inspectionResultId} data-scroll-row={item.inspectionResultId}>
                    <td className="mid">{t.result.round(item.inspectionRound)}</td>
                    <td className="mid">
                      <PuChip tone={judgmentTone(item.overallJudgmentCode)}>
                        {labelOfCode(judgmentOptions, item.overallJudgmentCode)}
                      </PuChip>
                    </td>
                    {[item.inspectedQty, item.acceptedQty, item.rejectedQty, item.heldQty].map(
                      (qty, index) => (
                        <td key={index} className="num">
                          {withUom(formatQty(qty), uomCode)}
                        </td>
                      ),
                    )}
                    <td className="mid">
                      {item.confirmedAt === null ? '-' : formatDateTime(item.confirmedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PuScrollList>
        </>
      );
    }

    return (
      <>
        {band}
        {inQuantity ? (
          <PopQuantityStep
            formId={formId}
            draft={draft}
            onChange={setDraft}
            disabled={!keypadOn}
            target={keypadOn ? keypadTarget : null}
            onTarget={work.setKeypadTarget}
            fieldErrors={save.fieldErrors}
            uom={uomCode}
          />
        ) : (
          <PopJudgmentStep
            formId={formId}
            state={judgmentState}
            reinspectRound={isReinspectingNow ? (rounds.data?.length ?? 0) + 1 : null}
            inspectedQty={inspectedQty}
            uom={uomCode}
            judgmentOptions={judgmentOptions}
            judgment={judgment}
            onJudgmentChange={work.pickJudgment}
            disabled={!editable || save.isSaving}
            hasLot={detail.data.lotId !== null}
            fieldErrors={save.fieldErrors}
            serials={
              isShipment ? (
                <PopSerialSummary
                  rows={serialRows}
                  disabled={save.isSaving}
                  onOpen={() => {
                    work.setSerialOpen(true);
                  }}
                />
              ) : undefined
            }
          />
        )}
      </>
    );
  })();

  const listEmpty = queue.query.isError ? null : queue.query.isPending ? (
    <PuNote>{t.queue.loading}</PuNote>
  ) : (
    <PuEmpty icon="list" title={view === 'pending' ? t.queue.empty : t.queue.doneEmpty} />
  );

  const actionBar = (
    <PuActionBar>
      {showResult ? (
        selectedId !== null && (
          <>
            {cancelTarget !== null && (
              <PopLotCancelButton
                form={lot.cancel}
                target={cancelTarget}
                disabled={!work.canCancelJudgment}
              />
            )}
            <PuButton disabled={lotBlocked !== null} onClick={work.startReinspection}>
              {t.bar.reinspect}
            </PuButton>
          </>
        )
      ) : (
        <>
          {!inQuantity && (
            <PuButton
              disabled={save.isSaving}
              onClick={() => {
                work.setStep('quantity');
              }}
            >
              {t.bar.prev}
            </PuButton>
          )}
          {isReinspectingNow && (
            <PuButton disabled={save.isSaving} onClick={work.cancelReinspection}>
              {t.bar.reinspectCancel}
            </PuButton>
          )}
          {inQuantity ? (
            <PuButton
              key="next"
              variant="primary"
              disabled={nextReason !== null}
              title={nextReason ?? undefined}
              onClick={goJudgment}
            >
              {t.bar.next}
            </PuButton>
          ) : (
            <PuButton
              key="save"
              type="submit"
              form={formId}
              variant="primary"
              disabled={judgmentState.blockedReason !== null || save.isSaving}
              title={judgmentState.blockedReason ?? undefined}
            >
              {save.isSaving ? t.bar.saving : t.bar.save}
            </PuButton>
          )}
        </>
      )}
    </PuActionBar>
  );

  const formPad = lotMode
    ? lot.open
      ? { target: lot.padTarget, disabled: lot.busy, onEnter: lot.padEnter }
      : null
    : isNewFlow && shipmentForm.padOpen
      ? {
          target: shipmentForm.padTarget,
          disabled: shipmentForm.save.isSaving,
          onEnter: () => {
            shipmentForm.goNextPad(shipmentForm.padKey);
          },
        }
      : null;

  return (
    <PuScreen
      className="oqc-u pu-wh"
      actionBar={
        lotMode ? (
          <PopLotOqcBar form={lot} />
        ) : isNewFlow ? (
          <PopShipmentBar form={shipmentForm} />
        ) : (
          actionBar
        )
      }
    >
      <PuCols variant={showKeypad || formPad !== null ? 'lk' : 'list'}>
        <PuStack className="oqc-left">
          <PopLotScan form={lot} disabled={save.isSaving} />
          <PuSection
            className="oqc-list-card"
            head={
              <PuSeg
                label={t.queue.viewLabel}
                value={view}
                onChange={work.changeView}
                options={[
                  {
                    value: 'pending',
                    label: (
                      <>
                        {t.queue.heading} <PuCount>{queue.viewCount.pending}</PuCount>
                      </>
                    ),
                  },
                  {
                    value: 'done',
                    label: (
                      <>
                        {t.queue.doneHeading} <PuCount>{queue.viewCount.done}</PuCount>
                      </>
                    ),
                  },
                ]}
              />
            }
            fold={{ label: t.queue.listName, folded, onChange: setFolded }}
          >
            {queue.query.isError && (
              <QueueLoadErrorBanner error={toApiError(queue.query.error)} onRetry={queue.retry} />
            )}
            {rows.length === 0 ? (
              listEmpty
            ) : (
              <PopQueueList
                key={view}
                rows={rows}
                total={queue.viewCount[view]}
                selectedId={work.currentRowId}
                onNearEnd={queue.loadMore}
                uomOf={work.uomOf}
                onSelect={work.selectRow}
              />
            )}
          </PuSection>
        </PuStack>

        {lotMode ? (
          <PuSection label={messages.popLotOqc.title} className="oqc-work">
            <PopWorkerMissingBanner workerNo={workerNo} />
            <PopLotOqcDetail form={lot} />
          </PuSection>
        ) : isNewFlow ? (
          <PuSection label={t.detail.bandLabel} className="oqc-work">
            <PopWorkerMissingBanner workerNo={workerNo} />
            <PopShipmentDetail form={shipmentForm} uomCode={uomCode} />
          </PuSection>
        ) : (
          <PuSection
            title={showResult ? title : undefined}
            label={title}
            head={showFlow ? flow : undefined}
            meta={roundChip}
            className="oqc-work"
          >
            <PopWorkerMissingBanner workerNo={workerNo} />
            {save.error !== null && judgmentState.openedAt === null && (
              <SaveErrorBanner error={save.error} onReload={() => void rounds.refetch()} />
            )}
            {workBody}
          </PuSection>
        )}

        {formPad !== null && (
          <PopOqcPad
            target={formPad.target}
            disabled={formPad.disabled}
            onEnter={formPad.onEnter}
          />
        )}

        {showKeypad && (
          <PuSection title={t.result.keypadTitle}>
            <PuKeypad
              targetLabel={keypadOn ? t.result.fields[keypadTarget] : null}
              disabled={!keypadOn}
              onKey={(key) => {
                setDraft((prev) => ({
                  ...prev,
                  [keypadTarget]: applyKeypadKey(prev[keypadTarget], key, { maxDecimals: 6 }),
                }));
              }}
              onClearAll={() => {
                setDraft((prev) => ({ ...prev, [keypadTarget]: '' }));
              }}
            />
          </PuSection>
        )}
      </PuCols>

      {lotMode && <PopLotOqcConfirm form={lot} />}
      {lotMode && <PopLotRemovalDialog form={lot} hasPad />}
      <PopLotCancelDialog form={lot.cancel} />

      {!isNewFlow && work.serialOpen && selectedId !== null && detail.data !== undefined && (
        <PopSerialDialog
          inspectionRequestId={selectedId}
          itemId={detail.data.itemId}
          rows={serialRows}
          onChange={work.setSerialRows}
          serverError={save.fieldErrors.serials}
          disabled={save.isSaving}
          onClose={() => {
            work.setSerialOpen(false);
          }}
        />
      )}

      {!isNewFlow &&
        judgmentState.openedAt !== null &&
        selectedId !== null &&
        detail.data !== undefined && (
          <PopConfirmDialog
            inspectionRequestNo={detail.data.inspectionRequestNo}
            judgmentOptions={judgmentOptions}
            judgment={judgment}
            inspectedQty={inspectedQty}
            uom={uomCode}
            preview={judgmentState.preview}
            hasLot={detail.data.lotId !== null}
            serialSummary={
              isShipment ? t.serial.count(serialRows.length, work.ngSerials) : undefined
            }
            saveError={save.error}
            onReload={() => void rounds.refetch()}
            isSaving={save.isSaving}
            onClose={judgmentState.closeDialog}
            onConfirm={work.confirmSave}
          />
        )}
    </PuScreen>
  );
};
