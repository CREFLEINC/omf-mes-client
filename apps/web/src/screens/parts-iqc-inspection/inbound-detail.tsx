import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  Icon,
  Table,
  Tabs,
  useToast,
  type Column,
} from '@crefle/web-ui';
import type { InspectionLotForward, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { DispositionBox } from '../disposition-decision/disposition-box';
import { iqcInspectionKeys } from '../iqc-inspection/queries';
import { formatPackage, formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import {
  deleteInspectionResult,
  iqcInboundKeys,
  useInboundInspection,
  useInboundRefresh,
  type InboundInspection,
} from './inbound-queries';
import {
  AttachWithLotsButton,
  UploadWithLotsButton,
  InboundAttachmentTable,
  useLotAttachments,
} from './inbound-attachments';
import { InboundHistory } from './inbound-history';
import { inspectionSourceOf } from './inspection-source';
import { LotNo } from './lot-match-field';
import { RejectedNextNote } from './rejected-next-note';
import { readDraftResultId, ResultDrawer, type ResultDrawerProps } from './result-drawer';
import { lotJudgmentsOf } from './lot-judgment';
import { ResultList, judgmentStatus, judgmentText } from './result-list';
import { SplitLotsDialog } from './split-lots-dialog';
import { TransferReplacementSection } from './transfer-replacement-section';
import { ConfirmActions, ConfirmPermissionNote, useCanConfirm } from './confirm-bar';

const t = messages.iqcInboundLot.detail;
const tr = messages.iqcInboundLot.results;
const td = messages.iqcInboundLot.drawer;
const th = messages.iqcInboundLot.history;
const ts = messages.iqcInboundLot.split;
const ta = messages.iqcInboundLot.attachments;
const IQC_REFRESH_KEYS = [iqcInspectionKeys.all, iqcInboundKeys.all];

const lotStatusTone = (code: string): 'success' | 'error' | 'warning' | 'idle' =>
  code === 'NORMAL'
    ? 'success'
    : code === 'DEFECTIVE'
      ? 'error'
      : code === 'SUSPECT_HOLD'
        ? 'warning'
        : 'idle';

export const isConfirmed = (inspection: InboundInspection): boolean =>
  inspection.confirmedAt != null;

const NO_LOTS: readonly InspectionLotForward[] = [];

type InboundTab = 'detail' | 'results' | 'attachments' | 'history' | 'disposition';
const INBOUND_TABS: readonly InboundTab[] = [
  'detail',
  'results',
  'attachments',
  'history',
  'disposition',
];

export interface InboundDetailProps {
  inspectionRequestId: number;
  itemParts: { code: string; name: string } | null;
  planText: string;
  planNote?: string | null;
  planAction?: ReactNode;
  uomCode: string;
  renderForm: ResultDrawerProps['renderForm'];
  headActions?: (inspection: InboundInspection) => ReactNode;
  headNote?: (inspection: InboundInspection) => ReactNode;
  scanOpen?: { lotId: number | null; key: number } | null;
  onResultClosed?: () => void;
  onConfirmed?: () => void;
  renderValues?: (result: InspectionResultSummaryForward) => ReactNode;
}

export const InboundDetail = ({
  inspectionRequestId,
  itemParts,
  planText,
  planNote = null,
  planAction,
  uomCode,
  renderForm,
  headActions,
  headNote,
  scanOpen = null,
  onResultClosed,
  onConfirmed,
  renderValues,
}: InboundDetailProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const refresh = useInboundRefresh();
  const query = useInboundInspection(inspectionRequestId);
  const [drawer, setDrawer] = useState<{
    editing: InspectionResultSummaryForward | null;
    preselectedLotIds?: readonly number[];
  } | null>(null);
  const loaded = query.data;
  const [openedScan, setOpenedScan] = useState<number | null>(null);
  const [scanAsk, setScanAsk] = useState<{
    preselectedLotIds: readonly number[];
    count: number;
    latest: InspectionResultSummaryForward;
  } | null>(null);
  useEffect(() => {
    if (scanOpen === null || loaded === undefined || openedScan === scanOpen.key) return;
    setOpenedScan(scanOpen.key);
    if (isConfirmed(loaded) || drawer !== null) return;
    const lotIds = (loaded.lots ?? []).map((lot) => lot.lotId);
    const { lotId } = scanOpen;
    if (lotId !== null && !lotIds.includes(lotId)) return;
    setPicked({ requestId: inspectionRequestId, tab: 'detail' });
    const preselectedLotIds = lotId !== null ? [lotId] : lotIds.length === 1 ? lotIds : [];
    const prior = (loaded.results ?? []).filter(
      (result) => lotId === null || result.matchedLotIds.includes(lotId),
    );
    const latest = prior.reduce<InspectionResultSummaryForward | null>(
      (last, result) => (last === null || result.seqNo > last.seqNo ? result : last),
      null,
    );
    if (latest === null) setDrawer({ editing: null, preselectedLotIds });
    else setScanAsk({ preselectedLotIds, count: prior.length, latest });
  }, [scanOpen, loaded, openedScan, drawer, inspectionRequestId]);
  const [deleting, setDeleting] = useState<InspectionResultSummaryForward | null>(null);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<'conflict' | 'locked' | 'failed' | null>(null);
  const [picked, setPicked] = useState<{ requestId: number; tab: InboundTab } | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const canConfirm = useCanConfirm();
  const [confirmAsk, setConfirmAsk] = useState(0);
  const splitLockId = useId();

  const attachmentList = useLotAttachments(inspectionRequestId, query.data?.lots ?? NO_LOTS);
  const attachmentCount = attachmentList.isPending ? null : attachmentList.rows.length;

  if (query.isPending) return <p className="field-note">{t.loading}</p>;
  if (query.isError || query.data === undefined) {
    return (
      <AlertBanner variant="error">
        <span className="parts-iqc-no-plan">
          <span>{t.loadFailed}</span>
          <Button variant="outlined" size="sm" onClick={() => void query.refetch()}>
            {t.retry}
          </Button>
        </span>
      </AlertBanner>
    );
  }

  const inspection = query.data;
  const confirmed = isConfirmed(inspection);
  const openAdd = (): void => {
    // [임시 저장]으로 남긴 결과를 이어 쓴다 — 이 화면이 기억한 것이 먼저, 없으면 판정 안 고른 최근 결과(#493 · 사용자 결정 2026-12-14).
    const draftId = readDraftResultId(inspectionRequestId);
    const results = inspection.results ?? [];
    const latestSeq = results.reduce((max, result) => Math.max(max, result.seqNo), 0);
    // 기억한 결과 뒤로 다른 결과가 생겼으면(다른 PC·사용자) 그 기억은 낡았다 — 이어 쓰지 않는다(#493 리뷰).
    const remembered = results.find(
      (result) => result.inspectionResultId === draftId && result.seqNo === latestSeq,
    );
    const resume =
      remembered ??
      results
        .filter((result) => (result.overallJudgmentCode ?? '') === '')
        .reduce<InspectionResultSummaryForward | null>(
          (last, result) => (last === null || result.seqNo > last.seqNo ? result : last),
          null,
        );
    if (resume !== null) {
      setDrawer({ editing: resume });
      return;
    }
    const lotIds = (inspection.lots ?? []).map((lot) => lot.lotId);
    setDrawer(
      lotIds.length === 1 ? { editing: null, preselectedLotIds: lotIds } : { editing: null },
    );
  };
  const nonconformanceId =
    inspection.overallJudgmentCode === 'REJECTED' ? (inspection.nonconformanceId ?? null) : null;
  const pickedTab = picked?.requestId === inspectionRequestId ? picked.tab : null;
  const tab: InboundTab =
    pickedTab === 'disposition' && nonconformanceId === null
      ? 'detail'
      : (pickedTab ?? (nonconformanceId === null ? 'detail' : 'disposition'));
  const lots = inspection.lots ?? [];
  const results = inspection.results ?? [];
  const source = inspectionSourceOf(inspection);
  const inboundLotNo = source.no;
  const qty = (value: number): string => `${formatQty(value)} ${uomCode}`;
  const nextSeq =
    inspection.nextResultSeqNo ??
    results.reduce((max, result) => Math.max(max, result.seqNo), 0) + 1;
  const statusKey = confirmed
    ? 'CONFIRMED'
    : inspection.statusCode === 'IN_PROGRESS'
      ? 'IN_PROGRESS'
      : 'REQUESTED';

  const remove = async (result: InspectionResultSummaryForward): Promise<void> => {
    setBusy(true);
    setWriteError(null);
    try {
      await deleteInspectionResult(client, result.inspectionResultId, result.versionNo);
      setDeleting(null);
      toast.show({ variant: 'success', description: tr.deleted(result.seqNo) });
    } catch (cause) {
      const error = toApiError(cause);

      setDeleting(null);
      setWriteError(
        error.kind === 'conflict' ? 'conflict' : error.kind === 'stateLocked' ? 'locked' : 'failed',
      );
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  const lotJudgments = lotJudgmentsOf(inspection);
  const lotJudgmentOf = (lotId: number) =>
    lotJudgments.find((each) => each.lotId === lotId && each.resultSeqNo !== null) ?? null;
  const finalResults = results.filter(
    (result) =>
      result.matchedLotIds.length === 0 ||
      // 판정을 아직 안 고른 결과(임시 저장)는 LOT 판정에서 빠지지만 목록에는 남긴다(#493).
      (result.overallJudgmentCode ?? '') === '' ||
      lotJudgments.some((each) => each.resultId === result.inspectionResultId),
  );

  const lotColumns: Column<InspectionLotForward>[] = [
    {
      key: 'lotNo',
      header: t.columns.lotNo,
      align: 'center',
      render: (row) => <LotNo lotNo={row.lotNo} />,
    },
    {
      key: 'qty',
      align: 'center',
      header: t.columns.qty,
      render: (row) => {
        const pack = formatPackage(row.package);
        return (
          <span>
            {qty(row.lotQty)}
            {pack === null ? null : <span className="parts-iqc-muted">{` / ${pack}`}</span>}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: t.columns.status,
      align: 'center',
      render: (row) => (
        <span className="iqc-inbound-chips">
          <Chip size="sm" status={lotStatusTone(row.statusCode)}>
            {(t.lotStatus as Record<string, string | undefined>)[row.statusCode] ?? row.statusCode}
          </Chip>
        </span>
      ),
    },
    {
      key: 'judgment',
      header: t.columns.judgment,
      align: 'center',
      render: (row) => {
        const judgment = lotJudgmentOf(row.lotId);

        return judgment === null ? (
          <Chip size="sm">{t.noJudgment}</Chip>
        ) : (
          <Chip size="sm" status={judgmentStatus(judgment.judgmentCode)}>
            {judgmentText(judgment.judgmentCode)}
          </Chip>
        );
      },
    },
    {
      key: 'applied',
      align: 'center',
      header: t.columns.applied,
      render: (row) => {
        const judgment = lotJudgmentOf(row.lotId);

        return judgment?.resultSeqNo == null ? t.appliedNone : t.appliedSeq(judgment.resultSeqNo);
      },
    },
  ];

  const latest = results.reduce<InspectionResultSummaryForward | null>(
    (last, result) => (last === null || result.seqNo > last.seqNo ? result : last),
    null,
  );

  const band = (() => {
    const code = confirmed ? (inspection.overallJudgmentCode ?? null) : null;
    const tone = !confirmed
      ? 'open'
      : code === 'REJECTED'
        ? 'error'
        : code === 'HELD'
          ? 'warning'
          : 'success';
    const items: string[] = confirmed
      ? [
          formatPlantDateTime(inspection.confirmedAt ?? null) ?? '-',
          ...(latest === null ? [] : [t.band.applied(latest.seqNo)]),
          ...(latest?.inspectorName == null ? [] : [t.band.inspector(latest.inspectorName)]),
          ...(code === 'REJECTED' && inspection.nonconformanceNo != null
            ? [t.band.nonconformance(inspection.nonconformanceNo)]
            : []),
        ]
      : [
          t.band.results(finalResults.length),
          ...(latest === null
            ? []
            : [t.band.latest(latest.seqNo, judgmentText(latest.overallJudgmentCode))]),
        ];

    return (
      <div className="iqc-verdict-band" data-tone={tone} role="group" aria-label={t.band.label}>
        {confirmed ? (
          <span className="iqc-verdict-band-state">
            <Icon
              name={code === 'REJECTED' ? 'cancel' : code === 'HELD' ? 'error' : 'check_circle'}
              size={20}
              aria-hidden
            />
            {code === 'REJECTED'
              ? t.band.rejected
              : code === 'HELD'
                ? t.band.held
                : t.band.accepted}
          </span>
        ) : (
          <span className="iqc-verdict-band-state">
            <Chip size="sm" status={statusKey === 'IN_PROGRESS' ? 'info' : 'idle'}>
              {t.status[statusKey]}
            </Chip>
          </span>
        )}
        {items.map((item) => (
          <span key={item} className="iqc-verdict-band-item">
            {item}
          </span>
        ))}
        {confirmed && code === 'REJECTED' ? (
          <RejectedNextNote nonconformanceId={nonconformanceId} />
        ) : confirmed && code !== 'HELD' ? null : (
          <span className={`iqc-verdict-band-end${confirmed ? ' is-note' : ''}`}>
            {confirmed ? (
              t.band.heldNext
            ) : (
              <Button
                size="md"
                leadingIcon={<Icon name="add" size={18} aria-hidden />}
                onClick={openAdd}
              >
                {tr.add}
              </Button>
            )}
          </span>
        )}
      </div>
    );
  })();

  const splitLock = lots.length < 2 ? ts.lockedSingle : null;
  const headCells: DetailHeadCell[] = [
    { key: 'itemCode', label: t.facts.itemCode, value: itemParts?.code ?? '-', code: true },
    { key: 'itemName', label: t.facts.itemName, value: itemParts?.name ?? '-', size: 'wide' },
    itemSpecCell({ itemCode: itemParts?.code }),
    { key: 'supplier', label: t.facts.supplier, value: inspection.supplierName ?? '-' },
    { key: 'qty', label: t.facts.inspectedQty, value: qty(inspection.targetQty) },
    { key: 'inboundLot', label: source.label, value: inboundLotNo },
    ...(source.transferArrival
      ? [{ key: 'fromPlant', label: t.facts.fromPlant, value: source.fromPlantName ?? '-' }]
      : []),
    ...(inspection.splitFromInboundLotNo == null
      ? []
      : [
          {
            key: 'splitFrom',
            label: t.facts.splitFrom,
            value: inspection.splitFromInboundLotNo,
          },
        ]),
    {
      key: 'plan',
      label: t.facts.plan,
      size: 'row',
      valueClassName: 'detail-head-action',
      value: (
        <>
          <span>{planText}</span>
          {planNote == null || planNote === '' ? null : (
            <span className="parts-iqc-muted">{planNote}</span>
          )}
          {planAction}
        </>
      ),
    },
  ];

  const tabBadge = (count: number | null) =>
    count === null ? undefined : <span className="parts-iqc-muted">{count}</span>;

  return (
    <div className="parts-iqc-detail-body iqc-inbound-detail">
      <Tabs
        className="parts-iqc-detail-tabs"
        size="md"
        aria-label={inboundLotNo}
        value={tab}
        onChange={(next) =>
          setPicked({
            requestId: inspectionRequestId,
            tab: INBOUND_TABS.includes(next as InboundTab) ? (next as InboundTab) : 'detail',
          })
        }
        items={[
          {
            value: 'detail',
            label: th.detailTab,
            content:
              tab === 'detail' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail">
                  {band}
                  <DetailHead label={t.summaryLabel} cells={headCells} />
                  {source.transferArrival && inspection.stockTransferId != null && (
                    <TransferReplacementSection
                      key={inspection.stockTransferId}
                      stockTransferId={inspection.stockTransferId}
                      stockTransferNo={source.no}
                      itemId={inspection.itemId}
                      receivedQty={inspection.targetQty}
                      uomCode={uomCode}
                    />
                  )}

                  <section className="detail-section" aria-label={t.lotsHeading(lots.length)}>
                    <div className="detail-section-head">
                      <h3>{t.lotsTitle}</h3>
                      <span className="detail-section-count">{t.lotsCount(lots.length)}</span>
                    </div>
                    <div className="wide-table iqc-inbound-table">
                      <Table
                        density="compact"
                        columns={lotColumns}
                        rows={lots}
                        getRowId={(row) => String(row.lotId)}
                        aria-label={t.lotsHeading(lots.length)}
                      />
                    </div>
                  </section>

                  <div className="parts-iqc-detail-head iqc-inbound-foot">
                    <div className="iqc-inbound-head-actions">
                      {confirmed || source.transferArrival ? null : (
                        <span title={splitLock ?? undefined}>
                          <Button
                            variant="outlined"
                            size="md"
                            disabled={splitLock !== null}
                            aria-describedby={splitLock === null ? undefined : splitLockId}
                            onClick={() => setSplitOpen(true)}
                          >
                            {ts.open}
                          </Button>
                        </span>
                      )}
                      <ConfirmActions
                        inspection={inspection}
                        confirmed={confirmed}
                        onConfirmed={onConfirmed}
                        askSignal={confirmAsk}
                        onAskSettled={() => onResultClosed?.()}
                      />
                      {headActions?.(inspection)}
                    </div>
                  </div>
                  <ConfirmPermissionNote />
                  {confirmed || source.transferArrival || splitLock === null ? null : (
                    <span id={splitLockId} className="visually-hidden">
                      {splitLock}
                    </span>
                  )}
                  {headNote?.(inspection)}
                </div>
              ) : null,
          },
          {
            value: 'results',
            label: tr.title,
            badge: tabBadge(finalResults.length),
            content:
              tab === 'results' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail iqc-inbound-results">
                  <section className="detail-section" aria-label={tr.heading(finalResults.length)}>
                    <div className="detail-section-head">
                      <h3>{tr.title}</h3>
                      <span className="detail-section-count">{tr.count(finalResults.length)}</span>
                      {confirmed ? null : (
                        <span className="detail-section-end">
                          <Button
                            size="md"
                            leadingIcon={<Icon name="add" size={18} aria-hidden />}
                            onClick={openAdd}
                          >
                            {tr.add}
                          </Button>
                        </span>
                      )}
                    </div>
                    {writeError === null ? null : (
                      <AlertBanner variant="error">
                        <span className="parts-iqc-no-plan">
                          <span>
                            {writeError === 'conflict'
                              ? tr.conflict
                              : writeError === 'locked'
                                ? tr.lockedWrite
                                : tr.deleteFailed}
                          </span>
                          <Button
                            variant="outlined"
                            size="sm"
                            onClick={() => {
                              setWriteError(null);
                              void refresh();
                            }}
                          >
                            {tr.reload}
                          </Button>
                        </span>
                      </AlertBanner>
                    )}
                    <ResultList
                      results={finalResults}
                      lots={lots}
                      uomCode={uomCode}
                      locked={confirmed}
                      confirmedAt={inspection.confirmedAt ?? null}
                      busy={busy}
                      showConfirmedAt={false}
                      showLockedState={false}
                      onEdit={(result) => setDrawer({ editing: result })}
                      onDelete={(result) => {
                        setWriteError(null);
                        setDeleting(result);
                      }}
                    />
                    {renderValues === undefined
                      ? null
                      : [...finalResults]
                          .sort((a, b) => a.seqNo - b.seqNo)
                          .map((result) => (
                            <div key={result.inspectionResultId} className="iqc-inbound-values">
                              {renderValues(result)}
                            </div>
                          ))}
                  </section>
                </div>
              ) : null,
          },
          {
            value: 'attachments',
            label: ta.tableTitle,
            badge: tabBadge(attachmentCount),
            content:
              tab === 'attachments' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail">
                  <section className="detail-section">
                    <InboundAttachmentTable
                      inspectionRequestId={inspectionRequestId}
                      lots={lots}
                      uomCode={uomCode}
                      canLink={!confirmed}
                      action={
                        <UploadWithLotsButton
                          inspectionRequestId={inspectionRequestId}
                          lots={lots}
                          uomCode={uomCode}
                          initialLotIds={scanOpen?.lotId == null ? [] : [scanOpen.lotId]}
                          lotRequired={confirmed}
                          disabled={
                            lots.length === 0 // ui-check-ignore: C-4 붙일 LOT 이 없으면 상세 정보 탭 「자재 관리 LOT (0건)」이 사유다
                          }
                        />
                      }
                    />
                  </section>
                </div>
              ) : null,
          },
          {
            value: 'history',
            label: th.open,
            content:
              tab === 'history' ? (
                <InboundHistory
                  inspectionRequestId={inspectionRequestId}
                  inboundLotNo={inboundLotNo}
                />
              ) : null,
          },
          ...(nonconformanceId === null
            ? []
            : [
                {
                  value: 'disposition',
                  label: messages.dispositionDecision.box.title,
                  content:
                    tab === 'disposition' ? (
                      <div className="disposition-tab">
                        <DispositionBox
                          nonconformanceId={nonconformanceId}
                          refreshKeys={IQC_REFRESH_KEYS}
                        />
                      </div>
                    ) : null,
                },
              ]),
        ]}
      />

      {drawer === null ? null : (
        <ResultDrawer
          inspection={inspection}
          uomCode={uomCode}
          editing={drawer.editing}
          seqNo={drawer.editing?.seqNo ?? nextSeq}
          {...(drawer.preselectedLotIds === undefined
            ? {}
            : { preselectedLotIds: drawer.preselectedLotIds })}
          renderForm={renderForm}
          attachments={(matchedLotIds, staged) => (
            <InboundAttachmentTable
              inspectionRequestId={inspectionRequestId}
              lots={lots}
              uomCode={uomCode}
              canLink={!confirmed}
              staged={{
                files: staged.files,
                lotIds: matchedLotIds,
                onRemove: staged.remove,
                fileLots: staged.fileLots,
                onFileLots: staged.setFileLots,
              }}
              followMatch
              action={
                <AttachWithLotsButton
                  inspectionRequestId={inspectionRequestId}
                  lots={lots}
                  uomCode={uomCode}
                  onAdd={staged.add}
                  disabled={
                    lots.length === 0 // ui-check-ignore: C-4 붙일 LOT 이 없으면 위 「적용할 자재 관리 LOT」이 비어 있어 사유가 보인다
                  }
                />
              }
            />
          )}
          {...(canConfirm
            ? {
                onSavedAndConfirm: () => {
                  setDrawer(null);
                  setPicked({ requestId: inspectionRequestId, tab: 'detail' });
                  void (async () => {
                    await refresh();
                    await query.refetch();
                    setConfirmAsk((n) => n + 1);
                  })();
                },
              }
            : {})}
          onClose={() => {
            setDrawer(null);
            onResultClosed?.();
          }}
          onSaved={() => {
            const editing = drawer.editing;

            setDrawer(null);
            onResultClosed?.();
            void (async () => {
              await refresh();
              await query.refetch();
              toast.show({
                variant: 'success',
                description: editing === null ? td.added : td.updated(editing.seqNo),
              });
            })();
          }}
        />
      )}

      {scanAsk === null ? null : (
        <Dialog
          className="dialog-icon-check"
          open
          size="sm"
          showCloseButton={false}
          closeOnBackdropClick={false}
          title={tr.rescan.title}
          onClose={() => {
            setScanAsk(null);
            onResultClosed?.();
          }}
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  setScanAsk(null);
                  onResultClosed?.();
                }}
              >
                {tr.rescan.cancel}
              </Button>
              <Button
                onClick={() => {
                  setDrawer({
                    editing: null,
                    preselectedLotIds: scanAsk.preselectedLotIds,
                  });
                  setScanAsk(null);
                }}
              >
                {tr.rescan.confirm}
              </Button>
            </>
          }
        >
          <p className="dialog-text">
            {tr.rescan.body(
              scanAsk.count,
              `${tr.seq(scanAsk.latest.seqNo)} ${judgmentText(scanAsk.latest.overallJudgmentCode)}`,
            )}
          </p>
          <p className="dialog-text">{tr.rescan.ask}</p>
        </Dialog>
      )}

      {deleting === null ? null : (
        <Dialog
          className="dialog-icon-delete"
          open
          size="sm"
          showCloseButton={false}
          closeOnBackdropClick={false}
          title={tr.deleteTitle(deleting.seqNo)}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button variant="outlined" disabled={busy} onClick={() => setDeleting(null)}>
                {tr.deleteCancel}
              </Button>
              <Button loading={busy} onClick={() => void remove(deleting)}>
                {tr.deleteConfirm}
              </Button>
            </>
          }
        >
          <p className="dialog-text">{tr.deleteBody}</p>
        </Dialog>
      )}

      {splitOpen && (
        <SplitLotsDialog
          inspection={inspection}
          uomCode={uomCode}
          onClose={() => setSplitOpen(false)}
          onSplit={(result) => {
            setSplitOpen(false);
            toast.show({
              variant: 'success',
              description: ts.done(result.inboundLot.inboundLotNo, result.movedLotIds.length),
            });
          }}
        />
      )}
    </div>
  );
};
