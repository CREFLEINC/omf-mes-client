import {
  DefectReasonRows,
  hasIncompleteDefectRow,
  sameDefectRows,
  toDefectInputs,
  toDefectRows,
  useDefectChoices,
  type DefectRowDraft,
} from '../../patterns/defect-reason-rows';
import {
  AlertBanner,
  Button,
  Chip,
  DatePicker,
  Dialog,
  IconButton,
  Icon,
  Radio,
  RadioGroup,
  Tabs,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import {
  isInboundLotInspection,
  type components,
  type FourMChangeForward,
  type InspectionAqlPlanForward,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { FitLine } from '../../patterns/fit-line';
import { InfoTip } from '../../patterns/info-tip';
import { formatQty } from '../../patterns/package-qty';
import { InspectionGuideNotice } from '../../patterns/inspection-guide';
import { SaveErrorBanner } from '../../patterns/master';
import { Select } from '../../patterns/select';
import { FieldLabel } from '../iqc-inspection/field-label';
import { AttachmentPanel, useAttachments } from '../inspection-documents/attachment-panel';
import {
  formatPlantDateTime,
  plantNowLocal,
  PLANT_UTC_OFFSET,
  toPlantDateTimeParts,
} from '../../patterns/plant-time';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { LegacyTimeField, TimeField, type TimeFieldLabels } from '../../patterns/time-field';
import {
  useDefectCodes,
  useInspectionItemSpecs,
  useInspectionRequestDetail,
  useInspectionRounds,
  useRejectedLotFollowUp,
  useMeasurements,
  iqcInspectionKeys,
} from '../iqc-inspection/queries';
import { DiscardDialog } from '../routing/leave-guard';
import type { LevelDialogValues } from '../inspection-level/level-dialog';
import { useLevelWrite } from '../inspection-level/level-write';
import {
  FourMChange,
  fourMBodyOf,
  fourMDraftOf,
  isFourMIncomplete,
  isSameFourM,
  type FourMChangeDraft,
} from '../iqc-inspection/four-m-change';
import {
  ItemLevel,
  ItemLevelStep,
  readPendingLevel,
  storePendingLevel,
} from '../iqc-inspection/item-level';
import { RejectedLotGuide } from '../iqc-inspection/rejected-lot-guide';
import { useItemNames, useLotNumbers } from '../iqc-inspection/reference-lookup';
import { sampleQtyOf } from '../iqc-inspection/sample-qty';
import { latestRound } from '../iqc-inspection/types';
import { WorkerConnectDialog } from '../iqc-inspection/worker-connect-dialog';
import { InspectionHistory } from './history';
import { ResultValues } from './result-values';
import { InboundDetail, type InboundDetailProps } from './inbound-detail';
import { splitRuleErrors } from './lot-judgment';
import { iqcInboundKeys, useInboundFourM, useInboundInspection } from './inbound-queries';
import { DrawingImages, PlanDialog } from './plan-dialog';
import { SkippedOverview } from './skipped-overview';
import { VerdictButtons } from './verdict-buttons';
import { useUomLookup, withUom } from '../iqc-inspection/uom-lookup';
import {
  checkRowCount,
  countOf,
  emptyForm,
  historyReducer,
  numberOf,
  sameForm,
  startHistory,
  stepTarget,
  withValue,
  type FormSnapshot,
  type PartsIqcForm,
} from './form-state';
import {
  acceptanceOf,
  kindOf,
  rejectedQtyOf,
  serverExpectedOf,
  suggestedJudgmentOf,
} from './judgment';
import { DispositionBox } from '../disposition-decision/disposition-box';
import {
  judgmentInputOf as sharedJudgmentInputOf,
  measurementsOf as sharedMeasurementsOf,
  restoreMeasured,
} from './measurement-inputs';
import { isManualDimension, ItemNameCell, MeasurementTable, rowStateOf } from './measurement-table';
import {
  partsIqcKeys,
  useDrawings,
  useInboundInfo,
  useInspectionPlan,
  usePlanVersion,
  useSubmitInspection,
  type SubmitVariables,
} from './queries';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type DefectCode = {
  defectCodeId: number;
  defectCode: string;
  defectName: string;
  parentDefectCodeId?: number | null;
  isActive?: boolean;
};

const t = messages.partsIqcInspection;
const tResult = messages.iqcInspection.result;
const tFacts = messages.iqcInboundLot.detail.facts;
const STANDARD_PATH = '/master-data/inspection-standard';

export const TIME_LABELS: TimeFieldLabels = {
  field: t.lot.inspectedTime,
  hourList: t.lot.inspectedHour,
  minuteList: t.lot.inspectedMinute,
  hourHead: t.lot.hourHead,
  minuteHead: t.lot.minuteHead,
  placeholder: t.lot.timePlaceholder,
};

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;
const REMARKS_MAX = 200;
const IQC_REFRESH_KEYS = [iqcInspectionKeys.all, iqcInboundKeys.all];

export type InspectionFormDraft = NonNullable<FormProps['draft']>;

export interface InspectionDetailProps {
  inboundHead?: Pick<InboundDetailProps, 'headActions' | 'headNote'>;
  inspectionRequestId: number;
  onSubmitted: () => void;
  onDirtyChange: (dirty: boolean) => void;
  oa?: boolean;
  scanOpen?: InboundDetailProps['scanOpen'];
  onResultClosed?: () => void;
}

export const InspectionDetail = ({
  inspectionRequestId,
  onSubmitted,
  onDirtyChange,
  oa = false,
  inboundHead,
  scanOpen = null,
  onResultClosed,
}: InspectionDetailProps) => {
  const { session } = useSession();
  const navigate = useNavigate();
  const detail = useInspectionRequestDetail(inspectionRequestId);
  const rounds = useInspectionRounds(inspectionRequestId);
  const versionId = detail.data?.inspectionPlanVersionId ?? null;
  const version = usePlanVersion(versionId);
  const specs = useInspectionItemSpecs(versionId);
  const plan = useInspectionPlan(version.data?.inspectionPlanId ?? null);
  const drawings = useDrawings(versionId);
  const [skippedPlanOpen, setSkippedPlanOpen] = useState(false);
  const inbound = useInboundInfo(inspectionRequestId);
  const defectCodes = useDefectCodes(true);
  const items = useItemNames([detail.data?.itemId]);
  const lots = useLotNumbers([detail.data?.lotId]);
  const uoms = useUomLookup();
  const inboundFlow = detail.data !== undefined && isInboundLotInspection(detail.data);
  const inboundInspection = useInboundInspection(inboundFlow ? inspectionRequestId : null);
  const firstInboundLotNo = inboundFlow ? (inboundInspection.data?.lots?.[0]?.lotNo ?? null) : null;
  const inboundFourM = useInboundFourM(
    oa ? firstInboundLotNo : null,
    oa && firstInboundLotNo !== null ? (detail.data?.itemId ?? null) : null,
  );

  const round = latestRound(rounds.data ?? []);
  const draftRound = round !== null && round.statusCode === 'DRAFT' ? round : null;
  const [formDirty, setFormDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const changeDirty = useCallback(
    (next: boolean) => {
      setFormDirty(next);
      onDirtyChange(next);
    },
    [onDirtyChange],
  );
  const measurements = useMeasurements(draftRound?.inspectionResultId ?? null);
  const [pendingLevel, setPendingLevel] = useState<LevelDialogValues | null>(null);
  useEffect(() => {
    setPendingLevel(oa ? readPendingLevel(inspectionRequestId) : null);
  }, [oa, inspectionRequestId]);
  const levelWrite = useLevelWrite(() => undefined);
  const savePendingLevel = () => {
    if (pendingLevel !== null) {
      levelWrite.write(pendingLevel);
      storePendingLevel(inspectionRequestId, null);
      setPendingLevel(null);
    }
  };
  const submitted = () => {
    savePendingLevel();
    onSubmitted();
  };

  const latestRoundId = round?.inspectionResultId ?? null;
  const [reinspectingFrom, setReinspectingFrom] = useState<number | null>(null);
  const isReinspecting = reinspectingFrom !== null && reinspectingFrom === latestRoundId;
  const confirmed = round !== null && round.statusCode === 'CONFIRMED' && !isReinspecting;
  const followUp = useRejectedLotFollowUp(detail.data?.lotId ?? null, confirmed);
  const lotId = detail.data?.lotId ?? null;
  const attachments = useAttachments('LOT', lotId ?? 0, lotId !== null);

  const loading =
    detail.isPending ||
    rounds.isPending ||
    (versionId !== null && (version.isPending || specs.isPending));
  const failed = detail.isError || rounds.isError || version.isError || specs.isError;

  const body = () => {
    if (loading) return <p className="field-note">{t.dialog.loading}</p>;
    if (failed || detail.data === undefined)
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    if (detail.data.statusCode === 'SKIPPED') {
      return (
        <>
          <SkippedOverview
            itemLabels={{ code: t.target.itemCode, name: t.target.itemName }}
            itemParts={items.partsOf(detail.data.itemId)}
            planCode={plan.data?.inspectionPlanCode ?? '-'}
            requestNo={detail.data.inspectionRequestNo}
            lotNo={
              inboundFlow
                ? (inboundInspection.data?.lots ?? []).map((lot) => lot.lotNo).join(', ') || '-'
                : lots.labelOf(detail.data.lotId)
            }
            lotFacts={[
              { key: 'supplier', label: t.lot.supplier, value: inbound.data?.supplierLabel ?? '-' },
              {
                key: 'qty',
                label: t.lot.qty,
                value: withUom(String(detail.data.targetQty), uoms.codeOf(detail.data.uomId)),
              },
              {
                key: 'receivedAt',
                label: t.lot.receivedAt,
                value: formatPlantDateTime(inbound.data?.receivedAt ?? null) ?? '-',
              },
            ]}
            planAction={
              version.data === undefined || specs.data === undefined ? null : (
                <Button variant="outlined" size="sm" onClick={() => setSkippedPlanOpen(true)}>
                  {t.plan.open}
                </Button>
              )
            }
          />
          {skippedPlanOpen && version.data !== undefined && specs.data !== undefined && (
            <PlanDialog
              planCode={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
              itemParts={items.partsOf(detail.data.itemId)}
              version={version.data}
              specs={[...specs.data].sort((a, b) => a.sequenceNo - b.sequenceNo)}
              uomCodeOf={uoms.codeOf}
              drawings={<DrawingImages drawings={drawings.data ?? []} />}
              onClose={() => setSkippedPlanOpen(false)}
            />
          )}
        </>
      );
    }
    if (confirmed) {
      return (
        <AlertBanner variant="info">
          {t.dialog.confirmed(
            t.judgment[round?.overallJudgmentCode ?? ''] ?? round?.overallJudgmentCode,
          )}
        </AlertBanner>
      );
    }
    if (versionId !== null && (version.data === undefined || specs.data === undefined)) {
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    }
    const setPlan =
      versionId === null && toWebAccess(session?.permissions).allows(STANDARD_PATH) ? (
        <Button
          variant="outlined"
          size="sm"
          onClick={() => navigate(`${STANDARD_PATH}?new=IQC&newItem=${String(detail.data.itemId)}`)}
        >
          {t.dialog.setPlan}
        </Button>
      ) : null;
    return (
      <InspectionForm
        key={`${String(inspectionRequestId)}-${String(isReinspecting)}-${String(draftRound?.inspectionResultId ?? 0)}-${measurements.isSuccess ? 'm' : '-'}`}
        request={detail.data}
        version={version.data ?? null}
        specs={[...(specs.data ?? [])].sort((a, b) => a.sequenceNo - b.sequenceNo)}
        noPlanAction={setPlan}
        planLabel={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
        planName={plan.data?.inspectionPlanName ?? '-'}
        itemParts={items.partsOf(detail.data.itemId)}
        lotNo={lots.labelOf(detail.data.lotId)}
        qtyLabel={withUom(String(detail.data.targetQty), uoms.codeOf(detail.data.uomId))}
        inbound={inbound.data}
        drawings={drawings.data ?? []}
        inspector={session?.worker ?? null}
        appUserId={session?.userId ?? null}
        previousResultId={isReinspecting ? (round?.inspectionResultId ?? null) : null}
        draft={
          draftRound === null
            ? null
            : {
                inspectionResultId: draftRound.inspectionResultId,
                versionNo: draftRound.versionNo,
                inspectedQty: draftRound.inspectedQty,
                inspectedAt: draftRound.inspectedAt,
                overallJudgmentCode: draftRound.overallJudgmentCode,
                remarks: draftRound.remarks,
                defects: draftRound.defects,
                measured: measurements.data ?? [],
              }
        }
        onSubmitted={submitted}
        onDirtyChange={changeDirty}
        oa={
          oa
            ? {
                hasLot: detail.data.lotId !== null,
                fourMStored: detail.data.fourMChange,
                itemId: detail.data.itemId,
                levelItem: (() => {
                  const parts = items.partsOf(detail.data.itemId);
                  return parts === null ? null : { itemCode: parts.code, itemName: parts.name };
                })(),
                pendingLevel,
                onPickLevel: (values: LevelDialogValues) => {
                  setPendingLevel(values);
                  storePendingLevel(inspectionRequestId, values);
                },
              }
            : null
        }
      />
    );
  };

  const oaOf = (request: NonNullable<typeof detail.data>): FormProps['oa'] =>
    oa
      ? {
          hasLot: request.lotId !== null || firstInboundLotNo !== null,
          fourMStored: inboundFlow ? (inboundFourM.data ?? null) : request.fourMChange,
          itemId: request.itemId,
          levelItem: (() => {
            const parts = items.partsOf(request.itemId);
            return parts === null ? null : { itemCode: parts.code, itemName: parts.name };
          })(),
          pendingLevel,
          onPickLevel: (values: LevelDialogValues) => {
            setPendingLevel(values);
            storePendingLevel(inspectionRequestId, values);
          },
        }
      : null;

  const renderInboundForm: InboundDetailProps['renderForm'] = ({
    drawer,
    draft,
    formKey,
    onDirtyChange: formDirtyChange,
  }) => {
    if (detail.data === undefined) return null;
    if (versionId !== null && (version.data === undefined || specs.data === undefined)) {
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    }
    if (inboundFourM.isError)
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    if (inboundFourM.fetchStatus === 'fetching' && inboundFourM.data === undefined) {
      return <p className="field-note">{t.dialog.loading}</p>;
    }
    return (
      <InspectionForm
        key={formKey}
        request={detail.data}
        version={version.data ?? null}
        specs={[...(specs.data ?? [])].sort((a, b) => a.sequenceNo - b.sequenceNo)}
        planLabel={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
        planName={plan.data?.inspectionPlanName ?? '-'}
        itemParts={items.partsOf(detail.data.itemId)}
        lotNo={inboundInspection.data?.inboundLotNo ?? detail.data.inspectionRequestNo}
        qtyLabel={withUom(formatQty(detail.data.targetQty), uoms.codeOf(detail.data.uomId))}
        inbound={
          inboundInspection.data === undefined
            ? inbound.data
            : {
                supplierLabel: inboundInspection.data.supplierName ?? null,
                receivedAt: inboundInspection.data.receivedAt ?? null,
              }
        }
        drawings={drawings.data ?? []}
        inspector={session?.worker ?? null}
        appUserId={session?.userId ?? null}
        previousResultId={null}
        draft={draft}
        onSubmitted={() => undefined}
        onDirtyChange={formDirtyChange}
        drawer={drawer}
        oa={oaOf(detail.data)}
      />
    );
  };

  const [picked, setPicked] = useState<{ requestId: number; tab: string } | null>(null);
  const [inboundPlanOpen, setInboundPlanOpen] = useState(false);

  if (inboundFlow && detail.data !== undefined && detail.data.statusCode !== 'SKIPPED') {
    const aql = version.data?.aqlValue;
    const planText = plan.data?.inspectionPlanCode ?? '';
    const planNote = aql == null ? null : t.target.conditionAql(aql);

    const latestSeqNo = (inboundInspection.data?.results ?? []).reduce<number | null>(
      (max, result) => (max === null || result.seqNo > max ? result.seqNo : max),
      null,
    );
    return (
      <>
        <InboundDetail
          inspectionRequestId={inspectionRequestId}
          itemParts={items.partsOf(detail.data.itemId)}
          planText={planText === '' ? '-' : planText}
          planNote={planNote}
          planAction={
            version.data === undefined || specs.data === undefined ? null : (
              <Button variant="outlined" size="sm" onClick={() => setInboundPlanOpen(true)}>
                {t.plan.open}
              </Button>
            )
          }
          uomCode={uoms.codeOf(detail.data.uomId) ?? ''}
          renderForm={renderInboundForm}
          headActions={inboundHead?.headActions}
          headNote={inboundHead?.headNote}
          scanOpen={scanOpen}
          onResultClosed={onResultClosed}
          onConfirmed={savePendingLevel}
          renderValues={(result) => (
            <ResultValues
              inspectionResultId={result.inspectionResultId}
              seqNo={result.seqNo}
              uomId={detail.data.uomId}
              specs={specs.data ?? []}
              defectCodes={(defectCodes.data ?? []) as DefectCode[]}
            />
          )}
        />
        {inboundPlanOpen && version.data !== undefined && specs.data !== undefined && (
          <PlanDialog
            planCode={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
            itemParts={items.partsOf(detail.data.itemId)}
            version={version.data}
            specs={[...specs.data].sort((a, b) => a.sequenceNo - b.sequenceNo)}
            uomCodeOf={uoms.codeOf}
            seqNo={latestSeqNo}
            drawings={<DrawingImages drawings={drawings.data ?? []} />}
            onClose={() => setInboundPlanOpen(false)}
          />
        )}
      </>
    );
  }

  const pickedTab = picked?.requestId === inspectionRequestId ? picked.tab : null;
  const dispositionNcId = confirmed ? (detail.data?.nonconformanceId ?? null) : null;
  const tab = confirmed
    ? pickedTab === 'documents' || pickedTab === 'history'
      ? pickedTab
      : dispositionNcId === null
        ? 'history'
        : 'disposition'
    : (pickedTab ?? 'input');

  const skipped = detail.data?.statusCode === 'SKIPPED';

  return (
    <div className="parts-iqc-detail-body">
      {skipped ? null : (
        <div className="parts-iqc-detail-head">
          <h2 className="pane-title">{t.dialog.title}</h2>
          {detail.data !== undefined && t.requestStatus[detail.data.statusCode] !== undefined && (
            <Chip size="sm" status={detail.data.statusCode === 'IN_PROGRESS' ? 'info' : 'idle'}>
              {t.requestStatus[detail.data.statusCode]}
            </Chip>
          )}
          {isReinspecting ? (
            <Button
              variant="outlined"
              size="sm"
              className="parts-iqc-reinspect"
              onClick={() => {
                setReinspectingFrom(null);
                changeDirty(false);
              }}
            >
              {tResult.reinspectCancel}
            </Button>
          ) : (
            confirmed &&
            followUp.data?.isInspectionPending === true && (
              <Button
                variant="outlined"
                size="sm"
                className="parts-iqc-reinspect"
                onClick={() => {
                  setReinspectingFrom(latestRoundId);
                  setPicked({ requestId: inspectionRequestId, tab: 'input' });
                }}
              >
                {tResult.reinspect}
              </Button>
            )
          )}
        </div>
      )}
      {confirmed && followUp.data?.isDefective === true && (
        <RejectedLotGuide nonconformanceId={followUp.data.nonconformanceId} />
      )}
      {confirmed && followUp.data?.isDefective === false && !followUp.data.isInspectionPending && (
        <p className="iqc-inspection-action-note" data-tone="info">
          <Icon name="info" size={14} aria-hidden />
          {tResult.reinspectLotNotPending}
        </p>
      )}
      {isReinspecting && <p className="field-note">{t.dialog.reinspectNote}</p>}
      {skipped && lotId === null ? (
        body()
      ) : (
        <Tabs
          className="parts-iqc-detail-tabs"
          size="md"
          aria-label={t.dialog.title}
          value={tab}
          onChange={(next) => {
            if (tab === 'input' && next !== 'input' && formDirty) setPendingTab(next);
            else setPicked({ requestId: inspectionRequestId, tab: next });
          }}
          items={[
            ...(confirmed
              ? []
              : [
                  {
                    value: 'input',
                    label:
                      detail.data?.statusCode === 'SKIPPED' ? t.skipped.detailTab : t.tabs.input,
                    content: tab === 'input' ? body() : null,
                  },
                ]),
            ...(lotId === null
              ? []
              : [
                  {
                    value: 'documents',
                    label: messages.inspectionDocuments.heading,
                    badge:
                      attachments.data === undefined ||
                      attachments.data.length === 0 ? undefined : (
                        <span className="parts-iqc-muted">{attachments.data.length}</span>
                      ),
                    content:
                      tab === 'documents' ? (
                        <div className="iqc-inspection-tab-body iqc-inspection-fold">
                          <AttachmentPanel
                            key={lotId}
                            targetTypeCode="LOT"
                            targetId={lotId}
                            scrollX
                            paged
                            bulkDownload
                            toolbarStart={<InfoTip text={messages.inspectionDocuments.help} />}
                          />
                        </div>
                      ) : null,
                  },
                ]),
            ...(skipped
              ? []
              : [
                  {
                    value: 'history',
                    label: t.tabs.history,
                    badge:
                      rounds.data === undefined || rounds.data.length === 0 ? undefined : (
                        <span className="parts-iqc-muted">{rounds.data.length}</span>
                      ),
                    content:
                      tab === 'history' ? (
                        <InspectionHistory
                          inspectionRequestId={inspectionRequestId}
                          specs={[...(specs.data ?? [])].sort(
                            (a, b) => a.sequenceNo - b.sequenceNo,
                          )}
                          defectCodes={(defectCodes.data ?? []) as DefectCode[]}
                        />
                      ) : null,
                  },
                ]),
            ...(dispositionNcId === null
              ? []
              : [
                  {
                    value: 'disposition',
                    label: messages.dispositionDecision.box.title,
                    content:
                      tab === 'disposition' ? (
                        <div className="disposition-tab">
                          <DispositionBox
                            nonconformanceId={dispositionNcId}
                            refreshKeys={IQC_REFRESH_KEYS}
                          />
                        </div>
                      ) : null,
                  },
                ]),
          ]}
        />
      )}
      {pendingTab !== null && (
        <DiscardDialog
          onStay={() => setPendingTab(null)}
          onLeave={() => {
            changeDirty(false);
            setPicked({ requestId: inspectionRequestId, tab: pendingTab });
            setPendingTab(null);
          }}
        />
      )}
    </div>
  );
};

export interface InspectionFormDrawer {
  seqNo: number;
  matchedLotIds: number[];
  /** [제출]·[판정 확정]이 보낼 LOT — 매칭이 비면 첨부 파일이 연결된 LOT(#493). */
  appliedLotIds?: number[];
  matchField: (onMatchChange: (lotIds: number[]) => void) => ReactNode;
  setMatchedLotIds: (lotIds: number[]) => void;
  onJudgmentChange: (judgmentCode: string | null) => void;
  /** `draft` 면 매칭 없음은 막지 않는다(임시 저장 · #493). */
  validate: (draft?: boolean) => boolean;
  ready: boolean;
  reinspectionReasonCode: string | null;
  onCancel: () => void;
  onSaved: () => void;
  onDraftSaved: (inspectionResultId: number) => void;
  attachments?: ReactNode;
  fileOnMatched?: boolean;
  uploadStaged?: () => Promise<boolean>;
  uploading?: boolean;
  onSavedAndConfirm?: () => void;
}

interface FormProps {
  request: {
    inspectionRequestId: number;
    itemId: number;
    lotId: number | null;
    targetQty: number;
    uomId: number;
    aqlPlan: InspectionAqlPlanForward | null;
  };
  version: components['schemas']['InspectionPlanVersion'] | null;
  specs: ItemSpec[];
  noPlanAction?: ReactNode;
  planLabel: string;
  planName: string;
  itemParts: { code: string; name: string } | null;
  lotNo: string;
  qtyLabel: string;
  inbound: { supplierLabel: string | null; receivedAt: string | null } | undefined;
  drawings: { attachmentId: number; blob: Blob }[];
  inspector: { workerName: string } | null;
  previousResultId: number | null;
  appUserId: number | null;
  draft: {
    inspectionResultId: number;
    versionNo: number;
    inspectedQty: number;
    inspectedAt: string;
    overallJudgmentCode: string;
    remarks: string;
    defects?: readonly {
      defectCodeId: number;
      defectQty: number;
      defectDescription?: string | null;
    }[];
    measured: {
      inspectionItemSpecId: number;
      sampleNo: number;
      numericValue?: number | null;
      booleanValue?: boolean | null;
      textValue?: string | null;
      judgmentCode?: string | null;
    }[];
  } | null;
  onSubmitted: () => void;
  onDirtyChange: (dirty: boolean) => void;
  drawer?: InspectionFormDrawer | null;
  oa: {
    hasLot: boolean;
    fourMStored: FourMChangeForward | null;
    itemId: number;
    levelItem: { itemCode: string; itemName: string } | null;
    pendingLevel: LevelDialogValues | null;
    onPickLevel: (values: LevelDialogValues) => void;
  } | null;
}

export const PlanNote = ({ text }: { text: string }) => (
  <p className="iqc-inspection-action-note parts-iqc-plan-note" data-tone="info" role="status">
    <Icon name="info" size={16} aria-hidden />
    {text}
  </p>
);

const InspectionForm = (props: FormProps) => {
  const uoms = useUomLookup();
  const { request, version, specs, draft } = props;
  const noPlan = version === null;
  const versionAcceptance = version?.acceptanceNumber ?? null;
  const { aqlPlan } = request;
  const judgmentAcceptance = aqlPlan?.acceptanceNumber ?? versionAcceptance;
  const dimensions = specs.filter((s) => kindOf(s) === 'dimension');
  const checkItems = specs.filter((s) => kindOf(s) === 'check');
  const planSampleQty = sampleQtyOf(
    request.targetQty,
    version === null
      ? null
      : {
          samplingMethodCode: version.samplingMethodCode,
          samplingRatio: version.samplingRatio ?? null,
          samplingQty: version.samplingQty ?? null,
        },
  );
  const defaultQty = String(aqlPlan?.sampleSize ?? planSampleQty);

  const initial = useMemo((): PartsIqcForm => {
    const saved = draft === null ? null : toPlantDateTimeParts(draft.inspectedAt);
    const form = emptyForm(saved === null ? plantNowLocal() : `${saved.date}T${saved.time}`);
    form.visualInspectedQty = draft === null ? defaultQty : String(draft.inspectedQty);
    form.remarks = draft?.remarks ?? '';
    return restoreMeasured(form, specs, draft?.measured ?? [], {
      aqlDefects: aqlPlan !== null,
      keepRejected: false,
    });
  }, [draft, specs, defaultQty, aqlPlan]);

  const [history, dispatch] = useReducer(
    historyReducer<FormSnapshot>,
    { form: initial, lots: props.drawer?.matchedLotIds ?? [] },
    startHistory,
  );
  const form = history.present.form;
  const change = (next: PartsIqcForm) => {
    if (next === form) return;
    dispatch({ type: 'change', next: { form: next, lots: history.present.lots } });
  };
  const changeMatch = (lotIds: number[]) => {
    dispatch({ type: 'change', next: { form, lots: lotIds } });
    props.drawer?.setMatchedLotIds(lotIds);
  };
  const step = (type: 'undo' | 'redo') => {
    const target = stepTarget(history, type);
    if (target === undefined) return;
    dispatch({ type });
    if (target.lots !== history.present.lots) props.drawer?.setMatchedLotIds([...target.lots]);
  };
  const [baseline, setBaseline] = useState(initial);
  const storedFourM = fourMDraftOf(props.oa?.fourMStored ?? null);
  const [fourM, setFourM] = useState<FourMChangeDraft>(storedFourM);
  const fourMChanged = props.oa?.hasLot === true && !isSameFourM(fourM, storedFourM);
  const fourMBlocked = fourMChanged && isFourMIncomplete(fourM);
  const [defectBaseline, setDefectBaseline] = useState<DefectRowDraft[]>(() =>
    toDefectRows(draft?.defects),
  );
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>(defectBaseline);
  const latestDefectRows = useRef(defectRows);
  latestDefectRows.current = defectRows;
  const defectsChanged = !sameDefectRows(defectRows, defectBaseline);
  // 결과 창의 검사 수준 지정은 [임시 저장]·[제출]·[판정 확정]으로 저장할 때만 남는다 — [취소]면 버린다(#493).
  const [levelDraft, setLevelDraft] = useState(props.oa?.pendingLevel ?? null);
  // 고르고 아직 저장하지 않은 검사 수준도 「저장하지 않고 나가기」를 묻는다(#493).
  const levelChanged = props.drawer != null && levelDraft !== (props.oa?.pendingLevel ?? null);
  const dirty = !sameForm(form, baseline) || fourMChanged || defectsChanged || levelChanged;
  const changeText = (item: ItemSpec, text: string) =>
    change({ ...form, texts: { ...form.texts, [item.inspectionItemSpecId]: text } });
  const defectsOf = (f: PartsIqcForm, item: ItemSpec): number | null => {
    const n = countOf(f.defects[item.inspectionItemSpecId] ?? '');
    const qty = countOf(f.visualInspectedQty);
    return n === null || n < 1 || (qty !== null && n > qty) ? null : n;
  };
  const inspectedAtId = useId();
  const [inspectedDate = '', inspectedTimeRaw = ''] = form.inspectedAt.split('T');
  const inspectedTime = inspectedTimeRaw.slice(0, 5);
  const changeInspectedAt = (date: string, time: string) =>
    change({ ...form, inspectedAt: date === '' ? '' : `${date}T${time === '' ? '00:00' : time}` });
  const judgmentInputOf = (f: PartsIqcForm) =>
    sharedJudgmentInputOf(f, { dimensions, checkItems }, versionAcceptance, {
      inspectedQty: countOf(f.visualInspectedQty),
      checkDefects: checkItems.map((item) => defectsOf(f, item)),
      aqlAcceptance: aqlPlan?.acceptanceNumber ?? null,
    });
  const [chosen, setChosen] = useState<string | null>(() => {
    const stored = draft?.overallJudgmentCode ?? '';
    return stored !== '' && (noPlan || stored !== suggestedJudgmentOf(judgmentInputOf(initial)))
      ? stored
      : null;
  });
  const [reason, setReason] = useState('');
  const [ask, setAsk] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const latestForm = useRef(form);
  latestForm.current = form;
  const [savingDraft, setSavingDraft] = useState(false);
  const confirmAfterSave = useRef(false);
  const [savingToConfirm, setSavingToConfirm] = useState(false);
  const draftInDrawer = useRef(false);
  const toast = useToast();
  const notifyDraftSaved = (): void => {
    toast.show({ variant: 'success', description: tResult.draftSaved });
  };
  const submit = useSubmitInspection((result) => {
    if (props.drawer != null) {
      if (levelDraft !== null && levelDraft !== props.oa?.pendingLevel)
        props.oa?.onPickLevel(levelDraft);
      if (draftInDrawer.current) {
        draftInDrawer.current = false;
        setBaseline(latestForm.current);
        setDefectBaseline(latestDefectRows.current);
        props.drawer.onDraftSaved(result.inspectionResultId);
        notifyDraftSaved();
        return;
      }
      if (confirmAfterSave.current && props.drawer.onSavedAndConfirm !== undefined) {
        props.drawer.onSavedAndConfirm();
      } else {
        props.drawer.onSaved();
      }
      return;
    }
    if (result.statusCode !== 'DRAFT') {
      props.onSubmitted();
      return;
    }
    setBaseline(latestForm.current);
    setDefectBaseline(latestDefectRows.current);
    dispatch({ type: 'reset', form: { form: latestForm.current, lots: [] } });
    notifyDraftSaved();
  });

  const input = judgmentInputOf(form);
  const { inspectedQty, dimensions: dimensionResults, checks } = input;
  const suggested = noPlan ? null : suggestedJudgmentOf(input);
  const rejectedQty = rejectedQtyOf(input);
  const dimensionStates = dimensions.map((item, index) => {
    const put = (form.values[item.inspectionItemSpecId] ?? []).filter(
      (text) => numberOf(text) !== null,
    ).length;
    if (isManualDimension(item)) {
      const picked = form.checks[item.inspectionItemSpecId] ?? null;
      return picked === 'REJECTED'
        ? 'err'
        : picked === 'ACCEPTED'
          ? 'done'
          : put === 0
            ? 'empty'
            : 'wait';
    }
    return rowStateOf(
      put,
      item.measurementCount,
      dimensionResults[index]?.outCount ?? 0,
      acceptanceOf(item, versionAcceptance),
    );
  });
  const manualUnjudged = dimensions.filter(
    (item) =>
      isManualDimension(item) &&
      (form.checks[item.inspectionItemSpecId] ?? null) === null &&
      (form.values[item.inspectionItemSpecId] ?? []).some((text) => numberOf(text) !== null),
  );
  const dimensionRejectedForServer = dimensions.some((item, index) => {
    const rejectedRows = isManualDimension(item)
      ? form.checks[item.inspectionItemSpecId] === 'REJECTED'
        ? (form.values[item.inspectionItemSpecId] ?? []).filter((text) => numberOf(text) !== null)
            .length
        : 0
      : (dimensionResults[index]?.outCount ?? 0);
    return rejectedRows > acceptanceOf(item, versionAcceptance);
  });
  const fileUnlock = props.drawer?.fileOnMatched === true;
  // 이미 종합 판정을 저장한 결과는 첨부가 없어도 판정을 바꿀 수 있다(#493 · 사용자 지시 2026-12-14).
  const itemsPending = props.drawer != null && !noPlan && suggested === null;
  // 종합 판정은 검사 항목을 다 채우지 않아도 고른다 — [제출]·[판정 확정]만 파일 조건으로 막는다(#493 · 2026-12-14).
  const overall = chosen === '' ? null : (chosen ?? suggested);
  const rejected = overall === 'REJECTED';
  const defectChoices = useDefectChoices(version?.inspectionPlanVersionId ?? null, rejected);
  const defectsIncomplete = rejected && hasIncompleteDefectRow(defectRows);
  const heldQtyOf = (judgment: string | null): number =>
    judgment === 'HELD' && inspectedQty !== null ? Math.max(0, inspectedQty - rejectedQty) : 0;
  const expected = serverExpectedOf(
    rejectedQty,
    judgmentAcceptance,
    heldQtyOf(overall),
    aqlPlan !== null && dimensionRejectedForServer,
  );
  const defectsMissing =
    aqlPlan !== null &&
    checkItems.some(
      (item) =>
        form.checks[item.inspectionItemSpecId] === 'REJECTED' && defectsOf(form, item) === null,
    );
  const needsReason = overall !== null && expected !== null && overall !== expected;
  const sampleN =
    aqlPlan === null ? planSampleQty : Math.max(0, ...dimensions.map((d) => d.measurementCount));

  const measurementsOf = (): SubmitVariables['measurements'] =>
    sharedMeasurementsOf(
      form,
      { dimensions, checkItems },
      toOffset(form.inspectedAt),
      (item, judgment) => checkRowCount(judgment, defectsOf(form, item), aqlPlan !== null),
    );

  const blocked =
    props.inspector === null ||
    overall === null ||
    inspectedQty === null ||
    inspectedQty <= 0 ||
    fourMBlocked ||
    manualUnjudged.length > 0 ||
    defectsMissing ||
    defectsIncomplete ||
    (needsReason && reason.trim() === '');

  const variablesOf = (judgment: string, qty: number): SubmitVariables => ({
    inspectionRequestId: request.inspectionRequestId,
    draftResultId: draft?.inspectionResultId ?? null,
    draftVersionNo: draft?.versionNo ?? null,
    previousResultId: props.previousResultId,
    uomId: request.uomId,
    inspectedAt: toOffset(form.inspectedAt),
    inspectedQty: qty,
    rejectedQty: judgment === 'ACCEPTED' ? Math.min(rejectedQty, qty) : rejectedQty,
    overallJudgmentCode: judgment,
    measurements: measurementsOf(),
    defects: judgment === 'REJECTED' ? toDefectInputs(defectRows) : [],
    ...(needsReason ? { judgmentChangeReason: reason.trim() } : {}),
    remarks: form.remarks,
    ...(fourMChanged ? { fourMChange: fourMBodyOf(fourM) } : {}),
  });
  const onSubmit = () => {
    setAsk(false);
    if (blocked || overall === null || inspectedQty === null) return;
    setSavingDraft(false);
    submit.write(variablesOf(overall, inspectedQty));
  };
  const draftBlockOf = (): string | null => {
    if (props.inspector === null) return t.dialog.workerMissing;
    if (form.inspectedAt === '') return tResult.draftBlocked.inspectedAt;
    if (inspectedQty === null || inspectedQty <= 0) return tResult.draftBlocked.inspectedQty;
    if (fourMBlocked) return tResult.fourMChange.blocked;
    if (manualUnjudged.length > 0) return messages.iqcInspection.measurements.blockedIncomplete;
    if (defectsMissing) return t.visual.defectsRequired;
    // 매칭 없는 임시 저장은 받는다(#493) — 매칭이 있는데 재검 사유가 빠진 것만 막는다.
    if (props.drawer != null && !props.drawer.ready && props.drawer.matchedLotIds.length > 0)
      return messages.iqcInboundLot.drawer.reasonRequired;
    return null;
  };
  const draftAllowed = (): boolean => {
    const blockedBy = draftBlockOf();
    if (blockedBy === null) return true;
    props.drawer?.validate(true);
    toast.show({ variant: 'warning', description: blockedBy });
    return false;
  };
  const onSaveDraft = () => {
    if (submit.isSaving || !draftAllowed() || inspectedQty === null) return;
    setSavingDraft(true);
    submit.write({ ...variablesOf(overall ?? '', inspectedQty), draftOnly: true });
  };

  const drawerBlocked =
    submit.isSaving ||
    props.inspector === null ||
    inspectedQty === null ||
    inspectedQty <= 0 ||
    form.inspectedAt === '' ||
    overall === null ||
    fourMBlocked ||
    manualUnjudged.length > 0 ||
    defectsMissing ||
    defectsIncomplete ||
    (needsReason && reason.trim() === '') ||
    props.drawer?.ready === false ||
    props.drawer?.uploading === true ||
    (itemsPending && !fileUnlock);
  /** 결과 창에서 고른 파일을 먼저 올리고, 다 올라가야 결과를 저장한다(#493). [제출]은 올리지 않는다 — 임시 저장·판정 확정만. */
  const writeAfterUpload = async (variables: SubmitVariables, upload = true): Promise<void> => {
    const uploadStaged = props.drawer?.uploadStaged;
    if (upload && uploadStaged !== undefined && !(await uploadStaged())) return;
    submit.write(variables);
  };
  const onSaveResult = (thenConfirm = false) => {
    if (drawerBlocked || inspectedQty === null || overall === null || props.drawer == null) return;
    if (!props.drawer.validate()) return;
    draftInDrawer.current = false;
    confirmAfterSave.current = thenConfirm;
    setSavingDraft(false);
    setSavingToConfirm(thenConfirm);
    const reasonCode = props.drawer.reinspectionReasonCode;
    const variables: SubmitVariables = {
      ...variablesOf(overall, inspectedQty),
      draftOnly: true,
      matchedLotIds: props.drawer.appliedLotIds ?? props.drawer.matchedLotIds,
      ...(reasonCode === null ? {} : { reinspectionReasonCode: reasonCode }),
    };
    void writeAfterUpload(variables, thenConfirm);
  };
  const onSaveDraftInDrawer = () => {
    if (
      submit.isSaving ||
      props.drawer?.uploading === true ||
      props.drawer == null ||
      !draftAllowed() ||
      inspectedQty === null
    )
      return;
    if (!props.drawer.validate(true)) return;
    draftInDrawer.current = true;
    confirmAfterSave.current = false;
    setSavingDraft(true);
    setSavingToConfirm(false);
    const reasonCode = props.drawer.reinspectionReasonCode;
    const variables: SubmitVariables = {
      ...variablesOf(overall ?? '', inspectedQty),
      draftOnly: true,
      matchedLotIds: props.drawer.matchedLotIds,
      ...(reasonCode === null ? {} : { reinspectionReasonCode: reasonCode }),
    };
    void writeAfterUpload(variables);
  };
  const busy = submit.isSaving || props.drawer?.uploading === true;
  const ruleErrors = props.drawer == null ? null : splitRuleErrors(submit.error);
  const onDrawerJudgment = props.drawer?.onJudgmentChange;
  useEffect(() => onDrawerJudgment?.(overall), [overall, onDrawerJudgment]);

  const { onDirtyChange } = props;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const clearForm = (): void => {
    const cleared = emptyForm(form.inspectedAt);
    cleared.visualInspectedQty = defaultQty;
    change(cleared);
    setChosen(null);
    setReason('');
    setFourM(storedFourM);
    setDefectRows([]);
  };

  const workerAlert = (
    <>
      {props.inspector === null && (
        <AlertBanner variant="warning">
          <div className="parts-iqc-worker-alert">
            <span>{t.dialog.workerMissing}</span>
            {props.appUserId !== null && (
              <Button variant="outlined" size="sm" onClick={() => setConnectOpen(true)}>
                {messages.usersRoles.workerLink.connect}
              </Button>
            )}
          </div>
        </AlertBanner>
      )}
    </>
  );
  const sideDialogs = (
    <>
      {planOpen && version !== null && (
        <PlanDialog
          planCode={props.planLabel}
          itemParts={props.itemParts}
          version={version}
          specs={specs}
          uomCodeOf={uoms.codeOf}
          {...(props.drawer == null ? {} : { seqNo: props.drawer.seqNo })}
          drawings={<DrawingImages drawings={props.drawings} />}
          onClose={() => setPlanOpen(false)}
        />
      )}
      {connectOpen && props.appUserId !== null && (
        <WorkerConnectDialog appUserId={props.appUserId} onClose={() => setConnectOpen(false)} />
      )}
    </>
  );
  const inspectedFields = (
    <div className="parts-iqc-lot-inspected">
      <div className="field-cell date-time-field">
        <FieldLabel htmlFor={inspectedAtId} label={t.lot.inspectedAt} required />
        <div className="date-time-field-controls">
          <DatePicker
            id={inspectedAtId}
            value={inspectedDate === '' ? null : inspectedDate}
            onChange={(next) => changeInspectedAt(next, inspectedTime)}
          />
          {props.drawer != null ? (
            <TimeField
              labels={TIME_LABELS}
              hour={inspectedTime.slice(0, 2)}
              minute={inspectedTime.slice(3, 5)}
              disabled={false}
              invalid={false}
              onChange={(hour, minute) => changeInspectedAt(inspectedDate, `${hour}:${minute}`)}
            />
          ) : (
            <LegacyTimeField
              labels={{ ...TIME_LABELS, placeholder: t.lot.panelTimePlaceholder }}
              hour={inspectedTime.slice(0, 2)}
              minute={inspectedTime.slice(3, 5)}
              disabled={false}
              invalid={false}
              onChange={(hour, minute) => changeInspectedAt(inspectedDate, `${hour}:${minute}`)}
            />
          )}
        </div>
      </div>
      <div className="field-cell parts-iqc-inspected-qty">
        <FieldLabel htmlFor="parts-iqc-inspected-qty" label={t.lot.inspectedQty} required />
        <TextField
          id="parts-iqc-inspected-qty"
          aria-required="true"
          inputMode="numeric"
          value={form.visualInspectedQty}
          trailingIcon={<span>{t.visual.unit}</span>}
          error={
            form.visualInspectedQty !== '' && (inspectedQty === null || inspectedQty <= 0)
              ? t.lot.invalidInspectedQty
              : undefined
          }
          onChange={(event) => change({ ...form, visualInspectedQty: event.target.value })}
        />
      </div>
    </div>
  );
  const measurementBlock = (
    <>
      {!noPlan && (
        <MeasurementTable
          {...(props.drawer == null ? {} : { minSamples: 5 })}
          headNote={
            specs.length === 0 ? null : props.drawer != null ? (
              <InfoTip text={t.dialog.planVersionNote} />
            ) : (
              <PlanNote text={t.dialog.planVersionNote} />
            )
          }
          items={dimensions}
          uomCodeOf={uoms.codeOf}
          values={form.values}
          versionAcceptance={versionAcceptance}
          judgments={form.checks}
          disabled={submit.isSaving}
          onChange={(itemId, index, text) => change(withValue(form, itemId, index, text))}
          onJudge={(itemId, judgment) =>
            change({ ...form, checks: { ...form.checks, [itemId]: judgment } })
          }
          blockedNote={
            manualUnjudged.length > 0
              ? messages.iqcInspection.measurements.blockedIncomplete
              : defectsMissing
                ? t.visual.defectsRequired
                : null
          }
          checkItems={checkItems}
          texts={form.texts}
          onText={changeText}
          {...(aqlPlan === null
            ? {}
            : {
                defects: form.defects,
                onDefects: (itemId: number, text: string) =>
                  change({ ...form, defects: { ...form.defects, [itemId]: text } }),
              })}
        />
      )}
    </>
  );
  const noPlanBlock = (
    <>
      {noPlan && (
        <div className="parts-iqc-no-plan">
          <PlanNote text={t.dialog.noPlan} />
          {props.noPlanAction}
        </div>
      )}
    </>
  );
  const defectBlock = rejected ? (
    <DefectReasonRows
      choices={defectChoices}
      rows={defectRows}
      onChange={setDefectRows}
      disabled={submit.isSaving}
    />
  ) : null;
  const reasonField = (
    <>
      {needsReason && (
        <div className="field-cell parts-iqc-stretch">
          <span className="info-label">
            <FieldLabel htmlFor="parts-iqc-reason" label={t.verdict.reason} required />
            <InfoTip text={t.verdict.reasonHint} />
          </span>
          <TextArea
            id="parts-iqc-reason"
            aria-required="true"
            fullWidth
            value={reason}
            maxLength={500}
            rows={2}
            error={submit.fieldErrors.judgmentChangeReason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      )}
    </>
  );
  const fourMBlock = (
    <>
      {props.oa !== null && props.oa.hasLot && (
        <div className="parts-iqc-card-pair">
          <section className="parts-iqc-card" aria-labelledby="parts-iqc-four-m">
            <h3 id="parts-iqc-four-m" className="parts-iqc-sub-title">
              {messages.iqcInspection.result.fourMChange.sectionTitle}
            </h3>
            <FourMChange draft={fourM} onChange={setFourM} disabled={submit.isSaving} />
          </section>
          <ItemLevelStep
            itemId={props.oa.itemId}
            item={props.oa.levelItem}
            pending={props.drawer != null ? levelDraft : props.oa.pendingLevel}
            onPick={props.drawer != null ? setLevelDraft : props.oa.onPickLevel}
          />
        </div>
      )}
    </>
  );
  const remarksBlock = (
    <>
      <div className="field-cell parts-iqc-stretch">
        <h3 className="parts-iqc-sub-title">
          <label htmlFor="parts-iqc-remarks">{t.visual.remarks}</label>
        </h3>
        <TextArea
          id="parts-iqc-remarks"
          fullWidth
          placeholder={t.visual.remarksPlaceholder}
          value={form.remarks}
          rows={3}
          maxLength={REMARKS_MAX}
          showCount
          onChange={(event) => change({ ...form, remarks: event.target.value })}
        />
      </div>
    </>
  );
  const saveError = (
    <SaveErrorBanner error={ruleErrors === null ? submit.error : ruleErrors.rest} />
  );

  if (props.drawer != null) {
    const seqLabel = messages.iqcInboundLot.results.seq(props.drawer.seqNo);
    const conditionText =
      aqlPlan !== null
        ? t.target.conditionAqlPlan(
            aqlPlan.aqlValue,
            messages.inspectionStandard.values.aqlLevels[aqlPlan.aqlInspectionLevelCode] ??
              aqlPlan.aqlInspectionLevelCode,
            aqlPlan.sampleSize,
            aqlPlan.acceptanceNumber,
            aqlPlan.rejectionNumber,
          )
        : version?.aqlValue == null
          ? t.target.conditionNone
          : t.target.conditionAql(version.aqlValue);
    const targetCells: DetailHeadCell[] = [
      {
        key: 'itemCode',
        label: t.target.itemCode,
        value: props.itemParts?.code ?? '-',
        code: true,
      },
      {
        key: 'itemName',
        label: t.target.itemName,
        size: 'wide',
        value: <FitLine text={props.itemParts?.name ?? '-'} />,
      },
      {
        key: 'plan',
        label: t.target.plan,
        valueClassName: 'detail-head-action',
        value: (
          <>
            {props.planLabel}
            {!noPlan && (
              <Button
                variant="outlined"
                size="sm"
                className="iqc-result-plan-link"
                onClick={() => setPlanOpen(true)}
              >
                {t.plan.open}
              </Button>
            )}
          </>
        ),
      },
      { key: 'condition', label: t.target.condition, value: conditionText },
      ...(dimensions.length > 0
        ? [
            {
              key: 'sample',
              label: aqlPlan === null ? t.target.sample : t.target.sampleDimension,
              value: t.target.sampleValue(sampleN, versionAcceptance ?? 0),
            },
          ]
        : []),
      ...(noPlan
        ? []
        : [{ key: 'count', label: t.target.dimensionCount, value: String(specs.length) }]),
      ...(props.oa !== null
        ? [
            {
              key: 'level',
              label: messages.iqcInspection.detail.fields.inspectionLevel,
              value: (
                <ItemLevel
                  key={props.oa.itemId}
                  itemId={props.oa.itemId}
                  item={props.oa.levelItem}
                />
              ),
            },
          ]
        : []),
      { key: 'inspector', label: t.target.inspector, value: props.inspector?.workerName ?? '-' },
    ];
    const inspectedQtyError =
      form.visualInspectedQty !== '' && (inspectedQty === null || inspectedQty <= 0)
        ? t.lot.invalidInspectedQty
        : undefined;
    const lotCells: DetailHeadCell[] = [
      { key: 'supplier', label: t.lot.supplier, value: props.inbound?.supplierLabel ?? '-' },
      { key: 'inboundLot', label: tFacts.inboundLot, value: props.lotNo },
      { key: 'qty', label: t.lot.qty, value: props.qtyLabel },
      {
        key: 'receivedAt',
        label: t.lot.receivedAt,
        value: formatPlantDateTime(props.inbound?.receivedAt ?? null) ?? '-',
      },
      {
        key: 'inspectedAt',
        label: t.lot.inspectedAt,
        size: 'wide',
        valueClassName: 'iqc-result-kv-input',
        value: (
          <>
            <DatePicker
              id={inspectedAtId}
              aria-label={t.lot.inspectedAt}
              value={inspectedDate === '' ? null : inspectedDate}
              onChange={(next) => changeInspectedAt(next, inspectedTime)}
            />
            <TimeField
              labels={TIME_LABELS}
              hour={inspectedTime.slice(0, 2)}
              minute={inspectedTime.slice(3, 5)}
              disabled={false}
              invalid={false}
              onChange={(hour, minute) => changeInspectedAt(inspectedDate, `${hour}:${minute}`)}
            />
          </>
        ),
      },
      {
        key: 'inspectedQty',
        label: t.lot.inspectedQty,
        valueClassName: 'iqc-result-kv-input',
        value: (
          <TextField
            id="parts-iqc-inspected-qty"
            aria-label={t.lot.inspectedQty}
            aria-required="true"
            inputMode="numeric"
            value={form.visualInspectedQty}
            trailingIcon={<span>{t.visual.unit}</span>}
            error={inspectedQtyError}
            onChange={(event) => change({ ...form, visualInspectedQty: event.target.value })}
          />
        ),
      },
    ];
    return (
      <div className="parts-iqc-form iqc-result-form is-single">
        {workerAlert}
        {sideDialogs}
        <div className="iqc-result-input iqc-result-single">
          <section className="iqc-result-card" aria-labelledby="iqc-result-target">
            <div className="iqc-result-sec-head">
              <h3 id="iqc-result-target" className="parts-iqc-sub-title">
                {t.target.heading}
              </h3>
              <Chip size="sm" status="info">
                {seqLabel}
              </Chip>
            </div>
            <DetailHead
              label={t.target.heading}
              className="iqc-result-target"
              cells={targetCells}
            />
          </section>

          <section className="iqc-result-card" aria-labelledby="iqc-result-lot">
            <h3 id="iqc-result-lot" className="parts-iqc-sub-title">
              {t.lot.heading}
            </h3>
            <DetailHead label={t.lot.heading} className="iqc-result-target" cells={lotCells} />
            {props.drawer.matchField(changeMatch)}
          </section>

          <section className="iqc-result-card" aria-label={t.dimension.heading}>
            {measurementBlock}
            {noPlanBlock}
            <DrawingImages drawings={props.drawings} />
            <InspectionGuideNotice inspectionRequestId={request.inspectionRequestId} />
          </section>

          <section className="iqc-result-card" aria-labelledby="parts-iqc-verdict">
            <div className="iqc-result-verdict">
              <h3 id="parts-iqc-verdict" className="parts-iqc-sub-title">
                {t.verdict.overall}
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </h3>
              <VerdictButtons
                label={t.verdict.overall}
                value={overall}
                disabled={submit.isSaving}
                onChange={(code) => setChosen(code ?? (chosen === null ? overall : ''))}
              />
              {suggested === null ? null : (
                <span className="iqc-result-auto">
                  <span className="parts-iqc-auto-label">{t.verdict.suggested}</span>
                  <Chip size="sm" status={suggested === 'REJECTED' ? 'error' : 'success'}>
                    {t.judgment[suggested] ?? suggested}
                  </Chip>
                  <span className="parts-iqc-muted">{t.verdict.rejectedQty(rejectedQty)}</span>
                </span>
              )}
            </div>
            {itemsPending ? (
              <p
                className="iqc-inspection-action-note attach-confirm-note"
                data-tone={fileUnlock ? 'info' : 'warning'}
                role="status"
              >
                <Icon name={fileUnlock ? 'info' : 'warning'} size={16} aria-hidden />
                {fileUnlock
                  ? messages.iqcInboundLot.drawer.fileUnlocked
                  : messages.iqcInboundLot.drawer.fileRequired}
              </p>
            ) : null}
            {reasonField}
            {defectBlock}
          </section>

          {props.oa !== null && props.oa.hasLot && (
            <div className="iqc-result-card">{fourMBlock}</div>
          )}
          <div className="iqc-result-card">{remarksBlock}</div>
          {props.drawer.attachments == null ? null : (
            <div className="iqc-result-card">{props.drawer.attachments}</div>
          )}
          {saveError}
        </div>

        <div className="parts-iqc-footer parts-iqc-drawer-footer">
          {(ruleErrors?.codes ?? []).map((code) => (
            <p key={code} className="field-error" role="alert">
              {messages.iqcInboundLot.drawer.ruleErrors[code]}
            </p>
          ))}
          <Button
            variant="text"
            leadingIcon={<Icon name="undo" />}
            disabled={history.past.length === 0 || submit.isSaving}
            onClick={() => step('undo')}
          >
            {t.footer.undo}
          </Button>
          <IconButton
            className="parts-iqc-redo"
            aria-label={t.footer.redo}
            icon="redo"
            disabled={history.future.length === 0 || submit.isSaving}
            onClick={() => step('redo')}
          />
          <span className="parts-iqc-footer-gap" />
          <Button variant="text" disabled={submit.isSaving} onClick={clearForm}>
            {t.footer.clear}
          </Button>
          <Button variant="outlined" disabled={submit.isSaving} onClick={props.drawer.onCancel}>
            {messages.iqcInboundLot.drawer.cancel}
          </Button>
          <Button
            variant="outlined"
            className="iqc-result-draft"
            loading={busy && savingDraft}
            disabled={busy}
            onClick={onSaveDraftInDrawer}
          >
            {tResult.save}
          </Button>
          <Button
            variant={props.drawer.onSavedAndConfirm === undefined ? 'filled' : 'outlined'}
            className="parts-iqc-submit"
            loading={busy && !savingToConfirm && !savingDraft}
            disabled={drawerBlocked}
            onClick={() => onSaveResult(false)}
          >
            {messages.iqcInboundLot.drawer.save}
          </Button>
          {props.drawer.onSavedAndConfirm === undefined ? null : (
            <Button
              variant="filled"
              className="iqc-result-confirm"
              loading={busy && savingToConfirm}
              disabled={drawerBlocked}
              onClick={() => onSaveResult(true)}
            >
              {messages.iqcInboundLot.confirm.open}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="parts-iqc-form">
      {workerAlert}
      {sideDialogs}

      <section className="parts-iqc-block" aria-label={t.target.heading}>
        <dl className="parts-iqc-facts">
          <div className="parts-iqc-fact">
            <dt className="field-label">{t.target.itemCode}</dt>
            <dd className="parts-iqc-fact-key">{props.itemParts?.code ?? '-'}</dd>
          </div>
          <div className="parts-iqc-fact">
            <dt className="field-label">{t.target.itemName}</dt>
            <dd className="parts-iqc-fact-key">{props.itemParts?.name ?? '-'}</dd>
          </div>
          <div className="parts-iqc-fact">
            <dt className="field-label">{t.target.plan}</dt>
            <dd className="parts-iqc-plan-cell">
              {props.planLabel}
              {!noPlan && (
                <Button variant="outlined" size="sm" onClick={() => setPlanOpen(true)}>
                  {t.plan.open}
                </Button>
              )}
            </dd>
          </div>
          <div className="parts-iqc-fact">
            <dt className="field-label">{t.target.planName}</dt>
            <dd>{props.planName}</dd>
          </div>
          {aqlPlan !== null && (
            <div className="parts-iqc-fact">
              <dt className="field-label">{t.target.condition}</dt>
              <dd>
                {t.target.conditionAqlPlan(
                  aqlPlan.aqlValue,
                  messages.inspectionStandard.values.aqlLevels[aqlPlan.aqlInspectionLevelCode] ??
                    aqlPlan.aqlInspectionLevelCode,
                  aqlPlan.sampleSize,
                  aqlPlan.acceptanceNumber,
                  aqlPlan.rejectionNumber,
                )}
              </dd>
            </div>
          )}
          {dimensions.length > 0 && (
            <>
              {aqlPlan === null && (
                <div className="parts-iqc-fact">
                  <dt className="field-label">{t.target.condition}</dt>
                  <dd>
                    {version?.aqlValue == null
                      ? t.target.conditionNone
                      : t.target.conditionAql(version.aqlValue)}
                  </dd>
                </div>
              )}
              <div className="parts-iqc-fact">
                <dt className="field-label">
                  {aqlPlan === null ? t.target.sample : t.target.sampleDimension}
                </dt>
                <dd>{t.target.sampleValue(sampleN, versionAcceptance ?? 0)}</dd>
              </div>
            </>
          )}
          {props.oa !== null && (
            <div className="parts-iqc-fact">
              <dt className="field-label">
                {messages.iqcInspection.detail.fields.inspectionLevel}
              </dt>
              <dd>
                <ItemLevel
                  key={props.oa.itemId}
                  itemId={props.oa.itemId}
                  item={props.oa.levelItem}
                />
              </dd>
            </div>
          )}
          <div className="parts-iqc-fact">
            <dt className="field-label">{t.target.inspector}</dt>
            <dd>{props.inspector?.workerName ?? '-'}</dd>
          </div>
        </dl>
        <div className="parts-iqc-lot-box" role="group" aria-labelledby="parts-iqc-lot">
          <h4 id="parts-iqc-lot">{t.lot.heading}</h4>
          <dl className="parts-iqc-kv">
            <div>
              <dt>{t.lot.lotNo}</dt>
              <dd className="parts-iqc-lot-no">{props.lotNo}</dd>
            </div>
            <div>
              <dt>{t.lot.supplier}</dt>
              <dd>{props.inbound?.supplierLabel ?? '-'}</dd>
            </div>
            <div>
              <dt>{t.lot.qty}</dt>
              <dd>{props.qtyLabel}</dd>
            </div>
            <div>
              <dt>{t.lot.receivedAt}</dt>
              <dd>{formatPlantDateTime(props.inbound?.receivedAt ?? null) ?? '-'}</dd>
            </div>
          </dl>
          {inspectedFields}
        </div>
      </section>

      {measurementBlock}

      {noPlanBlock}

      <section className="parts-iqc-card" aria-labelledby="parts-iqc-verdict">
        <h3 id="parts-iqc-verdict" className="parts-iqc-sub-title">
          {t.verdict.overall}
        </h3>
        <div className="parts-iqc-verdict-line">
          <div
            className={`parts-iqc-auto-box${suggested === 'REJECTED' ? ' is-ng' : suggested === 'ACCEPTED' ? ' is-ok' : ''}`}
          >
            <span className="parts-iqc-auto-label">{t.verdict.suggested}</span>
            {suggested === null ? (
              <span className="parts-iqc-muted">
                {noPlan ? t.verdict.noPlan : t.verdict.pending}
              </span>
            ) : (
              <span className="parts-iqc-auto-value">
                <strong>{t.judgment[suggested] ?? suggested}</strong>
                {` ${t.verdict.rejectedQty(rejectedQty)}`}
              </span>
            )}
          </div>
          <div className="parts-iqc-inline-field parts-iqc-overall">
            <span className="field-label">
              <span id="parts-iqc-overall">{t.verdict.overall}</span>
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <Select
              aria-labelledby="parts-iqc-overall"
              aria-required
              value={overall}
              disabled={suggested === null && !noPlan}
              options={['ACCEPTED', 'REJECTED', 'HELD'].map((value) => ({
                value,
                label: t.judgment[value] ?? value,
              }))}
              onChange={(value) => setChosen(value)}
            />
          </div>
        </div>
        {reasonField}
        {defectBlock}
      </section>

      {fourMBlock}

      {remarksBlock}

      <DrawingImages drawings={props.drawings} />

      <InspectionGuideNotice inspectionRequestId={request.inspectionRequestId} />

      {ask &&
        (() => {
          const judgment = t.judgment[overall ?? ''] ?? '';
          const outOfSpec = dimensionStates.filter((st) => st === 'err').length;
          const missing = dimensionStates.filter((st) => st === 'empty' || st === 'wait').length;
          const ngChecks = checks.filter((j) => j === 'REJECTED').length;
          const unjudgedChecks = checks.filter((j) => j === null).length;
          const verdict = (ok: boolean) => (
            <span className="parts-iqc-confirm-verdict" data-tone={ok ? 'ok' : 'check'}>
              {ok ? t.confirm.ok : t.confirm.check}
            </span>
          );
          return (
            <Dialog
              className="dialog-icon-check"
              open
              size="md"
              showCloseButton={false}
              closeOnBackdropClick={false}
              title={t.confirm.title(judgment)}
              onClose={() => setAsk(false)}
              footer={
                <>
                  <Button variant="outlined" onClick={() => setAsk(false)}>
                    {t.confirm.back}
                  </Button>
                  <Button variant="filled" onClick={onSubmit}>
                    {t.confirm.action(judgment)}
                  </Button>
                </>
              }
            >
              <div className="parts-iqc-confirm">
                <p className="parts-iqc-confirm-note">{t.confirm.note}</p>
                <dl className="parts-iqc-confirm-rows">
                  <div>
                    <dt>{t.confirm.target}</dt>
                    <dd>{props.itemParts?.name ?? props.itemParts?.code ?? '-'}</dd>
                  </div>
                  <div>
                    <dt>{t.confirm.lot}</dt>
                    <dd>{props.lotNo}</dd>
                  </div>
                  <div>
                    <dt>{t.confirm.supplier}</dt>
                    <dd>{props.inbound?.supplierLabel ?? '-'}</dd>
                  </div>
                </dl>
                <div className="parts-iqc-confirm-cards">
                  <section className="parts-iqc-confirm-card">
                    <h4>{t.confirm.dimension}</h4>
                    <strong>{t.confirm.dimensionValue(outOfSpec, missing)}</strong>
                    {verdict(outOfSpec === 0 && missing === 0)}
                  </section>
                  {checkItems.length > 0 && (
                    <section className="parts-iqc-confirm-card">
                      <h4>{t.visual.checks}</h4>
                      <strong>{t.confirm.checksValue(ngChecks, unjudgedChecks)}</strong>
                      {verdict(ngChecks === 0 && unjudgedChecks === 0)}
                    </section>
                  )}
                </div>
              </div>
            </Dialog>
          );
        })()}
      {saveError}

      <div className="parts-iqc-footer">
        <Button
          variant="text"
          leadingIcon={<Icon name="undo" />}
          disabled={history.past.length === 0 || submit.isSaving}
          onClick={() => step('undo')}
        >
          {t.footer.undo}
        </Button>
        <IconButton
          className="parts-iqc-redo"
          aria-label={t.footer.redo}
          icon="redo"
          disabled={history.future.length === 0 || submit.isSaving}
          onClick={() => step('redo')}
        />
        <span className="parts-iqc-footer-gap" />
        <Button variant="outlined" disabled title={tResult.partialReceiptPending}>
          {tResult.partialReceipt}
        </Button>
        <Button
          variant="outlined"
          loading={submit.isSaving && savingDraft}
          disabled={submit.isSaving}
          onClick={onSaveDraft}
        >
          {tResult.save}
        </Button>
        <Button variant="text" disabled={submit.isSaving} onClick={clearForm}>
          {t.footer.clear}
        </Button>
        <Button
          variant="filled"
          className="parts-iqc-submit"
          loading={submit.isSaving && !savingDraft}
          disabled={blocked || submit.isSaving}
          onClick={() => setAsk(true)}
        >
          {submit.isSaving && !savingDraft ? t.footer.submitting : t.footer.submit}
        </Button>
      </div>
    </div>
  );
};
