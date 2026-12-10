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
/* 결과 입력 창 왼쪽 단의 칸 이름 — 뒤쪽 상세 요약 상자와 같은 말(품목코드 · 품목명 · 입하 LOT · 공급사). */
const tFacts = messages.iqcInboundLot.detail.facts;
/** 검사 기준 화면 — 기준이 없을 때 「검사기준 설정」이 이 주소로 그 화면의 「기준 추가」 창을 유형 · 품목을 채워 연다(`new` · `newItem`). */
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
/** 비고 글자 수 — 사용자 시안(0/200). 서버 칸에는 길이 제한이 없다. */
const REMARKS_MAX = 200;
/** 처분 저장 뒤 IQC 목록 · LOT 품질 상태 · 불합격 안내를 다시 읽는다(선별로 생긴 새 건이 목록에 바로 서게). */
const IQC_REFRESH_KEYS = [iqcInspectionKeys.all, iqcInboundKeys.all];

/** 고칠 결과를 양식에 다시 채우는 값 — 임시 저장 회차 · 새 흐름 결과 드로어가 같은 모양을 쓴다. */
export type InspectionFormDraft = NonNullable<FormProps['draft']>;

export interface InspectionDetailProps {
  /**
   * 005 새 흐름 상세의 머리 단추 · 아래 줄 — [자재 관리 LOT 분리](C3) · [판정 확정] · [확정 취소](C4). 두 변형이 같은 것을 준다.
   */
  inboundHead?: Pick<InboundDetailProps, 'headActions' | 'headNote'>;
  inspectionRequestId: number;
  onSubmitted: () => void;
  /** 입력이 있는가 — 목록에서 다른 의뢰를 고르거나 닫을 때 화면이 한 번 묻는다. */
  onDirtyChange: (dirty: boolean) => void;
  /**
   * OA 공장 화면(#247 · 사용자 지시 2026-11-10 — 부품 화면과 같은 상세) — 기본 정보에 「검사 수준」, 비고 아래 「4M 변경 정보」를 더한다.
   */
  oa?: boolean;
  /** 자재 관리 LOT 을 스캔해 연 경우 — 그 LOT 을 고른 채로 결과 추가 창을 연다(#274). */
  scanOpen?: InboundDetailProps['scanOpen'];
  /** 결과 추가 · 수정 창이 닫힌 뒤(저장 · 취소) — 화면이 LOT 스캔 칸으로 커서를 옮긴다(사용자 지시 2026-11-30). */
  onResultClosed?: () => void;
}

/**
 * 부품 공장 IQC 수입검사 상세(omf-all-around#211 · 레퍼런스 화면) — 로트 → 치수 측정 → 외관·XRF → 기타 검사 항목 → 판정 → 기준서 도면 → 비고.
 * [제출]은 측정값과 함께 임시 저장하고, XRF 성적서를 올린 뒤 확정한다(`useSubmitInspection`).
 */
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
  /* 생략 건 요약의 「기준 조회」 창(사용자 지시 2026-11-23 · #353). */
  const [skippedPlanOpen, setSkippedPlanOpen] = useState(false);
  const inbound = useInboundInfo(inspectionRequestId);
  const defectCodes = useDefectCodes(true);
  const items = useItemNames([detail.data?.itemId]);
  const lots = useLotNumbers([detail.data?.lotId]);
  const uoms = useUomLookup();
  /* 005 새 흐름(대상 = 입하 LOT) — 결과 목록 · 드로어 상세로 연다. 이전 데이터(대상 LOT)는 아래 지금 경로 그대로(R18-1). */
  const inboundFlow = detail.data !== undefined && isInboundLotInspection(detail.data);
  const inboundInspection = useInboundInspection(inboundFlow ? inspectionRequestId : null);
  /*
   * OA 새 흐름 — 의뢰에 대상 LOT(`lotId`)이 없어도 입하 LOT 의 자재 관리 LOT 에 4M 을 적는다(omf-all-around#290).
   * 적어 둔 값은 맨 앞 자재 관리 LOT 에서 읽는다(서버가 전부에 같은 값을 적는다).
   */
  const firstInboundLotNo = inboundFlow ? (inboundInspection.data?.lots?.[0]?.lotNo ?? null) : null;
  const inboundFourM = useInboundFourM(
    oa ? firstInboundLotNo : null,
    oa && firstInboundLotNo !== null ? (detail.data?.itemId ?? null) : null,
  );

  const round = latestRound(rounds.data ?? []);
  const draftRound = round !== null && round.statusCode === 'DRAFT' ? round : null;
  /* 검사 진행 탭에 고친 것이 있는가 — 다른 탭으로 옮기면 입력이 사라지므로 먼저 묻는다(#247 · 사용자 지시 2026-11-10). */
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
  /*
   * OA — 4M 변경 정보에서 골라 둔 검사 수준. 판정을 확정해야 저장한다(#247 · 사용자 지시 2026-11-09). 의뢰별로 이 브라우저에 둔다.
   */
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

  /*
   * 재검사(OA 화면과 같다 · 사용자 지시 2026-11-09) — 확정된 회차를 두고 새 회차를 쌓는다. 회차가 바뀌면(제출됨) 저절로 풀린다.
   * 불량 LOT 은 처분으로, 검사 대기가 아닌 LOT 은 사유로 잇는다 — 서버가 받지 않는 길을 열지 않는다.
   */
  const latestRoundId = round?.inspectionResultId ?? null;
  const [reinspectingFrom, setReinspectingFrom] = useState<number | null>(null);
  const isReinspecting = reinspectingFrom !== null && reinspectingFrom === latestRoundId;
  const confirmed = round !== null && round.statusCode === 'CONFIRMED' && !isReinspecting;
  const followUp = useRejectedLotFollowUp(detail.data?.lotId ?? null, confirmed);
  /* 첨부 파일 탭 건수 — OA 화면과 같은 LOT 첨부(#247). LOT 이 없는 의뢰는 부르지 않는다. */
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
    /* 생략으로 닫힌 의뢰는 입력할 것이 없다 — 받은 정보만 읽기 전용으로 보인다(사용자 지시 2026-11-02 · #225). */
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
    /* 기준이 없으면 검사 기준 화면에서 이 품목의 IQC 기준 등록 창을 바로 연다(#225) — 그 화면 권한이 없으면 단추를 두지 않는다. */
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

  /* 결과 드로어의 양식 — 지금 IQC 양식 그대로(회차 · 이전 결과 · 재검사 사유 없음), 저장은 확정 없이 결과만. */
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
    /* OA — 적어 둔 4M 을 읽은 뒤에 양식을 연다(양식은 처음 값으로 4M 을 잡는다 · #290). */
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
        /* 결과 입력 창은 뒤쪽 상세와 같이 천 단위 쉼표로(「2,000 EA」). */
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

  /*
   * ⚠ 훅은 새 흐름 조기 반환보다 앞에 둔다 — 로딩 중(옛 상세 길)과 데이터 도착 뒤(새 흐름 길)의 훅 개수가 같아야 한다(G2 H1).
   * 고른 탭은 의뢰마다 처음부터. 확정이 끝난 의뢰는 「검사 진행」 탭을 두지 않고 이력만 보인다(사용자 지시 2026-11-04).
   */
  const [picked, setPicked] = useState<{ requestId: number; tab: string } | null>(null);
  /* 새 흐름 상세의 [기준 조회] 창(사용자 지시 2026-11-19 · omf-all-around#296). */
  const [inboundPlanOpen, setInboundPlanOpen] = useState(false);

  /* 생략으로 닫힌 입하 LOT 의뢰도 결과를 받지 않는다 — 아래 공통 경로의 생략 요약으로 보낸다(omf-all-around#353). */
  if (inboundFlow && detail.data !== undefined && detail.data.statusCode !== 'SKIPPED') {
    const aql = version.data?.aqlValue;
    /* 요약 상자의 「검사 기준」 — 기준서 코드를 보이고 AQL 조건은 그 뒤 흐린 글로(사용자 결정 2026-11-30 시안 B). */
    const planText = plan.data?.inspectionPlanCode ?? '';
    const planNote = aql == null ? null : t.target.conditionAql(aql);

    /* 기준 조회 창은 요약 칸 밖에 둔다 — 요약 칸의 한 줄 · 말줄임 모양이 창 안까지 번지지 않게. 회차는 마지막으로 기록한 검사 회차(없으면 「-」). */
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

  /* 확정된 의뢰는 이력에서 시작하고, 첨부 파일 탭은 고를 수 있다(#247). */
  const pickedTab = picked?.requestId === inspectionRequestId ? picked.tab : null;
  /* 불합격 확정이 세운 부적합은 「부적합 처분」 탭으로 따로 두고, 그런 건을 열면 이 탭부터 보인다(omf-all-around#354). */
  const dispositionNcId = confirmed ? (detail.data?.nonconformanceId ?? null) : null;
  const tab = confirmed
    ? pickedTab === 'documents' || pickedTab === 'history'
      ? pickedTab
      : dispositionNcId === null
        ? 'history'
        : 'disposition'
    : (pickedTab ?? 'input');

  const skipped = detail.data?.statusCode === 'SKIPPED';

  /* 목록 아래(또는 옆) 상세 구획에 선다 — 기존 검사 조회·판정과 같은 배치(팝업이 아니다 · 사용자 지시 2026-10-29). */
  return (
    <div className="parts-iqc-detail-body">
      {/* 생략 건은 제목 줄이 없다 — 생략은 본문 맨 위 띠가 말한다(사용자 지시 2026-12-07 「IQC 수입검사 타이틀 제거」). */}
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
      {/*
       * 검사 진행 · 첨부 파일 · 검사 이력 순(#247 · 사용자 지시 2026-11-10) — 이력은 이 의뢰의 회차를 읽기 전용으로. 생략 건은 검사
       * 이력이 없어 이력 탭을 빼고(사용자 지시 2026-12-07), 남는 탭이 「검사 상세」 하나뿐이면 탭 줄 없이 요약만 둔다.
       */}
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
                    /* 생략 건은 진행할 검사가 없다 — 「검사 상세」(#353). */
                    label:
                      detail.data?.statusCode === 'SKIPPED' ? t.skipped.detailTab : t.tabs.input,
                    content: tab === 'input' ? body() : null,
                  },
                ]),
            /* 첨부 파일 — OA 화면 「첨부 파일」 탭과 같은 LOT 첨부(시험성적서 등 · #247 · 사용자 지시 2026-11-10). */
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
                        /* OA 첨부 탭과 같은 상자 — 안내 · 단추 줄과 표 사이를 띄운다(겹침 · #247). */
                        <div className="iqc-inspection-tab-body iqc-inspection-fold">
                          <AttachmentPanel
                            key={lotId}
                            targetTypeCode="LOT"
                            targetId={lotId}
                            scrollX
                            paged
                            bulkDownload
                            /*
                             * 받는 형식 · 크기 한도는 늘 펼친 띠 대신 ⓘ 로 — 첨부 창과 같은 모양. 어긋난 파일을
                             * 고르면 그때 오류 문장이 같은 규칙을 말한다(사용자 지시 2026-11-20).
                             */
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

/** 결과 드로어 모드(005 새 흐름). */
export interface InspectionFormDrawer {
  /** 이 결과의 검사 회차 — 검사 기준 상세 창에 보인다(사용자 지시 2026-11-18 · omf-all-around#296). */
  seqNo: number;
  /** 고른 자재 관리 LOT — 저장 때 `matchedLotIds` 로 싣는다. */
  matchedLotIds: number[];
  /**
   * 매칭 칸 · 재검 사유 칸(드로어가 그린다) — LOT 을 바꾸면 받은 `onMatchChange` 로 알린다. 양식이 그 바꿈을 되돌리기 기록에
   * 넣는다(omf-all-around#356).
   */
  matchField: (onMatchChange: (lotIds: number[]) => void) => ReactNode;
  /** 고른 LOT 을 바꾼다 — 매칭 칸에서 바꾸거나 되돌리기 · 다시 실행으로 옮겨 갈 때. */
  setMatchedLotIds: (lotIds: number[]) => void;
  /** 판정이 바뀔 때마다 알린다 — 드로어가 재검 사유가 필요한지 계산한다(FR-023a · 2026-11-12). 같은 함수를 계속 준다. */
  onJudgmentChange: (judgmentCode: string | null) => void;
  /** [저장] 직전 드로어 칸 검사 — 매칭 0개 · 재검 사유 빠짐이면 칸에 오류를 띄우고 `false`(FR-021 · FR-023a). */
  validate: () => boolean;
  /** 드로어 칸의 필수 입력(LOT 매칭 · 재검 사유)이 다 찼는가 — 아니면 [저장]을 잠근다(omf-all-around#356). */
  ready: boolean;
  /** 재검 사유 — 필요할 때만 싣는다(`null` 이면 싣지 않는다). */
  reinspectionReasonCode: string | null;
  onCancel: () => void;
  onSaved: () => void;
  /**
   * [임시 저장]이 끝났다(사용자 지시 2026-12-11) — 창은 닫지 않는다. 드로어는 방금 저장한 결과를 「고치는 결과」로 삼고,
   * 지금 매칭 · 사유를 새 출발점으로 둔다(닫을 때 묻지 않게).
   */
  onDraftSaved: (inspectionResultId: number) => void;
  /**
   * 첨부 파일 표와 [파일 첨부] — 오른쪽 단 비고 아래에 놓는다(사용자 지시 2026-11-30 — 창을 나가지 않고 파일을 붙인다).
   * 첨부는 결과가 아니라 검사 의뢰 · 자재 관리 LOT 에 붙으므로 결과 저장과 따로 바로 올라간다.
   */
  attachments?: ReactNode;
  /**
   * [판정 확정] — 결과를 저장한 뒤 이어서 판정 확정 확인 창을 연다(사용자 지시 2026-11-30). 확정 권한이 있을 때만 준다 —
   * 없으면 단추를 그리지 않는다.
   */
  onSavedAndConfirm?: () => void;
}

interface FormProps {
  request: {
    inspectionRequestId: number;
    itemId: number;
    lotId: number | null;
    targetQty: number;
    uomId: number;
    /** AQL 샘플링 기준이면 의뢰 수량으로 표에서 낸 시료 계획(omf-all-around#264). */
    aqlPlan: InspectionAqlPlanForward | null;
  };
  /** 의뢰에 검사 기준이 없으면 `null` — 검사 항목 없이 종합 판정만 받는다(omf-all-around#351). */
  version: components['schemas']['InspectionPlanVersion'] | null;
  specs: ItemSpec[];
  /** 기준이 없을 때 안내 줄 오른쪽에 두는 [검사기준 설정](부품 화면 · #225). */
  noPlanAction?: ReactNode;
  planLabel: string;
  planName: string;
  itemParts: { code: string; name: string } | null;
  lotNo: string;
  qtyLabel: string;
  inbound: { supplierLabel: string | null; receivedAt: string | null } | undefined;
  drawings: { attachmentId: number; blob: Blob }[];
  inspector: { workerName: string } | null;
  /** 재검사면 앞 회차, 아니면 `null` */
  previousResultId: number | null;
  /** 작업자 연결 창이 이을 계정 — 세션이 없으면 버튼을 두지 않는다. */
  appUserId: number | null;
  draft: {
    inspectionResultId: number;
    /** 불러올 때의 판 번호 — 그사이 다른 사람이 저장했으면 서버가 이 저장을 막는다(#247 클릭 점검). */
    versionNo: number;
    inspectedQty: number;
    inspectedAt: string;
    overallJudgmentCode: string;
    remarks: string;
    /** 저장된 불합격 사유(서버 #1280 — 결과 응답 `defects`). 없으면 빈 줄로 연다. */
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
  /**
   * 005 새 흐름(입하 LOT 단위) 결과 드로어(screens/W-01-01.md 「결과 추가·수정 — 오른쪽 드로어」) — 지금 양식 그대로 쓰되
   * 아래 줄이 [취소] [저장]이고, 저장은 확정 없이 결과만 남긴다(검사 단위 판정 확정). 매칭 칸을 기본 정보 아래에 둔다.
   */
  drawer?: InspectionFormDrawer | null;
  /** OA 화면에서만 — 검사 수준 · 4M 변경 정보(#247). 부품 화면은 `null`. */
  oa: {
    /** 자재 LOT 이 있는 의뢰만 4M 변경품을 적는다. */
    hasLot: boolean;
    fourMStored: FourMChangeForward | null;
    itemId: number;
    levelItem: { itemCode: string; itemName: string } | null;
    pendingLevel: LevelDialogValues | null;
    onPickLevel: (values: LevelDialogValues) => void;
  } | null;
}

/** IQC 기준 안내 라벨 — 글 폭만큼, 본문 크기 글자(omf-all-around#351 · 사용자 지시 2026-11-23). */
export const PlanNote = ({ text }: { text: string }) => (
  <p className="iqc-inspection-action-note parts-iqc-plan-note" data-tone="info" role="status">
    <Icon name="info" size={16} aria-hidden />
    {text}
  </p>
);

const InspectionForm = (props: FormProps) => {
  /* 측정 표 규격 칸의 단위(omf-all-around#296). */
  const uoms = useUomLookup();
  const { request, version, specs, draft } = props;
  const noPlan = version === null;
  const versionAcceptance = version?.acceptanceNumber ?? null;
  /* AQL 샘플링이면 시료 수 · 합격 판정 수(Ac)를 표에서 낸 값으로 쓴다 — 서버 자동 판정도 같은 값이다(omf-all-around#264). */
  const { aqlPlan } = request;
  const judgmentAcceptance = aqlPlan?.acceptanceNumber ?? versionAcceptance;
  const dimensions = specs.filter((s) => kindOf(s) === 'dimension');
  const checkItems = specs.filter((s) => kindOf(s) === 'check');
  /* 검사 기준의 시료 수 — 전수는 의뢰 수량, 개수 · 비율은 그 값으로 낸 개수(검사 수량 기본값 · 「시료 수」 칸 · omf-all-around#467). */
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
    /* 임시 저장한 회차는 저장한 검사일시 · 비고로 다시 연다(#247). */
    const saved = draft === null ? null : toPlantDateTimeParts(draft.inspectedAt);
    const form = emptyForm(saved === null ? plantNowLocal() : `${saved.date}T${saved.time}`);
    form.visualInspectedQty = draft === null ? defaultQty : String(draft.inspectedQty);
    form.remarks = draft?.remarks ?? '';
    return restoreMeasured(form, specs, draft?.measured ?? [], {
      aqlDefects: aqlPlan !== null,
      keepRejected: false,
    });
  }, [draft, specs, defaultQty, aqlPlan]);

  /* 결과 드로어는 LOT 매칭도 같은 기록에 쌓는다 — [되돌리기]가 LOT 바꿈부터 되돌린다(omf-all-around#356). */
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
  /*
   * 고친 것이 있는가 — 마지막으로 불러오거나 저장한 내용과 견준다. 눌렀다 풀거나 적었다 지우면 고친 것이 아니다
   * (#247 · 사용자 지시 2026-11-10 — 되돌리기 기록 수로 재면 OK 를 눌렀다 풀어도 [임시 저장]이 켜져 있었다).
   */
  const [baseline, setBaseline] = useState(initial);
  /* OA 4M 변경품 — 서버 기록과 같으면 싣지 않는다(종전 OA 화면과 같다). 고친 것이 있는가에 함께 든다. */
  const storedFourM = fourMDraftOf(props.oa?.fourMStored ?? null);
  const [fourM, setFourM] = useState<FourMChangeDraft>(storedFourM);
  const fourMChanged = props.oa?.hasLot === true && !isSameFourM(fourM, storedFourM);
  const fourMBlocked = fourMChanged && isFourMIncomplete(fourM);
  /* 불합격 사유(사용자 결정 2026-12-09) — 불합격 판정일 때만 보이고 싣는다. 고르는 목록은 이 의뢰의 검사 기준 목록. */
  const [defectBaseline, setDefectBaseline] = useState<DefectRowDraft[]>(() =>
    toDefectRows(draft?.defects),
  );
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>(defectBaseline);
  const latestDefectRows = useRef(defectRows);
  latestDefectRows.current = defectRows;
  const defectsChanged = !sameDefectRows(defectRows, defectBaseline);
  const dirty = !sameForm(form, baseline) || fourMChanged || defectsChanged;
  /* 텍스트 항목은 글만 남긴다 — 판정은 검사자가 OK/NG 를 직접 고른다(#247 · 사용자 지시 2026-11-10). */
  const changeText = (item: ItemSpec, text: string) =>
    change({ ...form, texts: { ...form.texts, [item.inspectionItemSpecId]: text } });
  /**
   * AQL 기준에서 NG 인 기타 항목에 적은 불량 수 — 1 ~ 검사 수량 정수가 아니면 아직 없다(omf-all-around#264).
   * 불량 수만큼 불량 시료 줄을 보내므로 검사 수량을 넘지 않게 막는다.
   */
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
  /* 자동 판정이 꺼진 항목은 고른 OK/NG 가 그 항목의 판정이다 — NG 면 불량 1(기타 검사 항목과 같다 · #247 클릭 점검). */
  const judgmentInputOf = (f: PartsIqcForm) =>
    sharedJudgmentInputOf(f, { dimensions, checkItems }, versionAcceptance, {
      inspectedQty: countOf(f.visualInspectedQty),
      checkDefects: checkItems.map((item) => defectsOf(f, item)),
      aqlAcceptance: aqlPlan?.acceptanceNumber ?? null,
    });
  /* 임시 저장 때 자동 판정과 다르게 고른 판정이면 그대로 되살린다(#247). */
  const [chosen, setChosen] = useState<string | null>(() => {
    const stored = draft?.overallJudgmentCode ?? '';
    /* 기준이 없으면 자동 판정이 없으니 저장한 판정을 그대로 되살린다(#351). */
    return stored !== '' && (noPlan || stored !== suggestedJudgmentOf(judgmentInputOf(initial)))
      ? stored
      : null;
  });
  const [reason, setReason] = useState('');
  const [ask, setAsk] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  /*
   * 같은 회차를 다시 저장하면 폼이 다시 열리지 않는다 — 저장한 지금 값을 새 출발점으로 삼아 「고친 것」을 비운다.
   * [임시 저장] · [제출]은 한 통로로 쓴다 — 방금 임시 저장한 판 번호를 제출이 이어 써야 자기 저장에 막히지 않는다(#247 클릭 점검).
   */
  const latestForm = useRef(form);
  latestForm.current = form;
  const [savingDraft, setSavingDraft] = useState(false);
  /* 결과 입력 창에서 [판정 확정]으로 저장했는가 — 저장이 끝나면 닫기 대신 판정 확정 확인으로 잇는다. */
  const confirmAfterSave = useRef(false);
  const [savingToConfirm, setSavingToConfirm] = useState(false);
  /* 결과 입력 창에서 [임시 저장]으로 저장했는가 — 저장이 끝나도 창을 닫지 않고 「고친 것」만 비운다. */
  const draftInDrawer = useRef(false);
  const toast = useToast();
  /* 임시 저장이 끝나면 알린다 — 창 · 양식이 그대로라 저장된 줄 모른다(사용자 지시 2026-12-11). */
  const notifyDraftSaved = (): void => {
    toast.show({ variant: 'success', description: tResult.draftSaved });
  };
  const submit = useSubmitInspection((result) => {
    if (props.drawer != null) {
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
    /* 드로어는 위에서 닫혔다 — 여기는 LOT 매칭이 없는 화면 양식이다. */
    dispatch({ type: 'reset', form: { form: latestForm.current, lots: [] } });
    notifyDraftSaved();
  });

  const input = judgmentInputOf(form);
  const { inspectedQty, dimensions: dimensionResults, checks } = input;
  /* 기준이 없으면 자동 판정이 없다 — 검사자가 종합 판정을 직접 고른다(#351). */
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
  /* 자동 판정이 꺼진 항목에 값만 적고 판정을 고르지 않았으면 저장을 막는다 — 판정 없는 측정값은 서버가 받지 않는다. */
  const manualUnjudged = dimensions.filter(
    (item) =>
      isManualDimension(item) &&
      (form.checks[item.inspectionItemSpecId] ?? null) === null &&
      (form.values[item.inspectionItemSpecId] ?? []).some((text) => numberOf(text) !== null),
  );
  /*
   * 서버(AQL 자동 판정)와 같은 기준 — 항목마다 불합격 시료 줄 수가 항목 허용 수를 넘는가. 수동 판정 항목은 값을 적은
   * 시료마다 고른 판정을 싣는다(`measurementsOf`).
   */
  const dimensionRejectedForServer = dimensions.some((item, index) => {
    const rejectedRows = isManualDimension(item)
      ? form.checks[item.inspectionItemSpecId] === 'REJECTED'
        ? (form.values[item.inspectionItemSpecId] ?? []).filter((text) => numberOf(text) !== null)
            .length
        : 0
      : (dimensionResults[index]?.outCount ?? 0);
    return rejectedRows > acceptanceOf(item, versionAcceptance);
  });
  const overall = chosen ?? suggested;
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
  /* AQL 기준에서 NG 를 골랐는데 불량 수를 적지 않은 항목 — 저장 · 제출을 막는다. */
  const defectsMissing =
    aqlPlan !== null &&
    checkItems.some(
      (item) =>
        form.checks[item.inspectionItemSpecId] === 'REJECTED' && defectsOf(form, item) === null,
    );
  const needsReason = overall !== null && expected !== null && overall !== expected;
  /*
   * 「시료 수」 칸 — 검사 기준의 시료 수다. 치수 항목의 측정 횟수를 보이면 기준(n=5)과 달리 n=1 로 나왔다(omf-all-around#467).
   * AQL 기준은 외관 시료가 「검사 조건」 줄에 있고 이 줄이 「치수 시료 수」라 종전대로 치수 항목의 측정 횟수다.
   */
  const sampleN =
    aqlPlan === null ? planSampleQty : Math.max(0, ...dimensions.map((d) => d.measurementCount));

  /* AQL 은 찾은 불량 수만큼 불량 시료 줄을 싣는다 — 다시 열 때 줄 수로 불량 수를 되살린다(omf-all-around#264). */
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
    /*
     * 불합격 사유(사용자 결정 2026-12-09) — 불합격 판정일 때만 고른 줄을 싣는다. 다른 판정이면 빈 배열로 앞서 저장한 기록을 지운다.
     * 서버는 불합격 IQC 확정에 불량 기록을 요구하지 않는다(서버 #1014 — 선택 입력).
     */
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
  /*
   * 임시 저장(#247 · 사용자 지시 2026-11-10) — 판정을 확정하지 않고 지금 입력을 회차에 남긴다. 판정은 아직 없어도 된다.
   * 단추는 저장 중이 아니면 늘 눌린다(사용자 지시 2026-12-11 — 종전 「고친 것이 있을 때만」을 걷었다). 서버가 받지 않는 값이면
   * 보내지 않고 그 까닭을 알림으로 보인다 — 검사자 · 검사일시 · 검사 수량 · 4M 비고 · 수동 판정 · AQL 불량 수, 결과 입력 창은
   * 자재 관리 LOT 매칭 1개 이상(서버 MATCHED_LOT_REQUIRED)과 앞 결과를 덮을 때 재검 사유까지. 저장이 끝나면 「임시 저장했습니다」.
   */
  const draftBlockOf = (): string | null => {
    if (props.inspector === null) return t.dialog.workerMissing;
    if (form.inspectedAt === '') return tResult.draftBlocked.inspectedAt;
    if (inspectedQty === null || inspectedQty <= 0) return tResult.draftBlocked.inspectedQty;
    if (fourMBlocked) return tResult.fourMChange.blocked;
    if (manualUnjudged.length > 0) return messages.iqcInspection.measurements.blockedIncomplete;
    if (defectsMissing) return t.visual.defectsRequired;
    if (props.drawer != null && !props.drawer.ready)
      return props.drawer.matchedLotIds.length === 0
        ? messages.iqcInboundLot.drawer.matchRequired
        : messages.iqcInboundLot.drawer.reasonRequired;
    return null;
  };
  /* 막히면 저장하지 않고 까닭을 알린다 — 결과 입력 창은 LOT 매칭 · 재검 사유 칸에도 오류를 띄운다. */
  const draftAllowed = (): boolean => {
    const blockedBy = draftBlockOf();
    if (blockedBy === null) return true;
    props.drawer?.validate();
    toast.show({ variant: 'warning', description: blockedBy });
    return false;
  };
  const onSaveDraft = () => {
    if (submit.isSaving || !draftAllowed() || inspectedQty === null) return;
    setSavingDraft(true);
    submit.write({ ...variablesOf(overall ?? '', inspectedQty), draftOnly: true });
  };

  /*
   * 결과 드로어의 [저장] — 확정하지 않고 결과만 남긴다(005 새 흐름). 필수 칸(LOT 매칭 · 검사일시 · 검사 수량 · 종합 판정 ·
   * 불량 수 · 사유)이 다 차야 눌린다(omf-all-around#356) — 검사 단위 판정 확정이 판정 빈 결과를 받지 않는다(FR-025).
   */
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
    props.drawer?.ready === false;
  const onSaveResult = (thenConfirm = false) => {
    if (drawerBlocked || inspectedQty === null || overall === null || props.drawer == null) return;
    if (!props.drawer.validate()) return;
    draftInDrawer.current = false;
    confirmAfterSave.current = thenConfirm;
    setSavingDraft(false);
    setSavingToConfirm(thenConfirm);
    const reasonCode = props.drawer.reinspectionReasonCode;
    submit.write({
      ...variablesOf(overall, inspectedQty),
      draftOnly: true,
      matchedLotIds: props.drawer.matchedLotIds,
      ...(reasonCode === null ? {} : { reinspectionReasonCode: reasonCode }),
    });
  };
  /*
   * 결과 입력 창의 [임시 저장](사용자 지시 2026-12-11 「무조건 있어야 함」 · 「늘 눌리게」) — 판정 없이도 지금 입력을 결과로 남기고
   * 창은 그대로 둔다. 막는 까닭은 `draftBlockOf`. 판정이 빈 결과는 판정 확정이 막는다(서버 R-12) — 나중에 열어 마저 채운다.
   */
  const onSaveDraftInDrawer = () => {
    if (submit.isSaving || props.drawer == null || !draftAllowed() || inspectedQty === null) return;
    if (!props.drawer.validate()) return;
    draftInDrawer.current = true;
    confirmAfterSave.current = false;
    setSavingDraft(true);
    setSavingToConfirm(false);
    const reasonCode = props.drawer.reinspectionReasonCode;
    submit.write({
      ...variablesOf(overall ?? '', inspectedQty),
      draftOnly: true,
      matchedLotIds: props.drawer.matchedLotIds,
      ...(reasonCode === null ? {} : { reinspectionReasonCode: reasonCode }),
    });
  };
  /* 판정 규칙의 서버 400(2026-11-12)은 드로어 문구로 — 나머지만 저장 오류 띠로 간다. */
  const ruleErrors = props.drawer == null ? null : splitRuleErrors(submit.error);
  const onDrawerJudgment = props.drawer?.onJudgmentChange;
  useEffect(() => onDrawerJudgment?.(overall), [overall, onDrawerJudgment]);

  const { onDirtyChange } = props;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  /* 비우기 — 적은 값 · 판정 · 사유 · 4M 을 처음으로. 검사일시 · 기본 검사 수량은 남긴다. */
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
          {/* 버튼은 문구와 같은 줄 오른쪽 끝(사용자 지시 2026-10-30) — DS `action` 자리는 문구 아래 줄이라 쓰지 않는다. 테두리는 둔다(버튼으로 보이게). */}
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
      {/* 경고 안에서 바로 사번을 잇는다(사용자 지시 2026-10-30) — OA 화면의 연결 창과 같다. 성공하면 세션을 다시 읽어 경고가 걷힌다. */}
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
  /* 검사일시 · 검사 수량 — 본문 양식은 LOT 정보 상자 아래, 결과 입력 창은 오른쪽 단 맨 위에 둔다. */
  const inspectedFields = (
    <div className="parts-iqc-lot-inspected">
      {/* 시각은 입고 화면과 같은 시·분 고르기(공용 패턴) — 글자 입력 대신 DS 모양으로(사용자 지시 2026-10-29). */}
      <div className="field-cell date-time-field">
        <FieldLabel htmlFor={inspectedAtId} label={t.lot.inspectedAt} required />
        <div className="date-time-field-controls">
          <DatePicker
            id={inspectedAtId}
            value={inspectedDate === '' ? null : inspectedDate}
            onChange={(next) => changeInspectedAt(next, inspectedTime)}
          />
          {/* 서랍은 새 시각 칸(#360), 본문 양식은 종전 시각 칸 그대로(품질 화면은 팝업 · 서랍만 바꾼다). */}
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
      {/* 검사 수량 — 이 회차에 실제로 검사한 수(사용자 지시 2026-10-30). 기본은 검사기준의 시료 수, 고칠 수 있다.
                검사일시와 한 줄, 칸 이름은 위에(검사일시와 같은 모양 · 사용자 지시 2026-10-30). */}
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
          /* 결과 입력 창은 시료 열을 다섯 칸까지 채우고 없는 칸은 빗금(사용자 지시 2026-12-07). */
          {...(props.drawer == null ? {} : { minSamples: 5 })}
          /* 기준 변경 안내 — 서랍은 「검사 항목」 옆 ⓘ(#360), 본문 양식은 종전 안내 줄 그대로. */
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
      {/* 기준이 없을 때 안내 — 종합 판정 바로 위(omf-all-around#351 · 사용자 지시 2026-11-23). */}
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
          {/* 사유를 받는 까닭은 칸 아래 대신 라벨 옆 ⓘ 로(관리웹 정리 시안 A) — 필수 표시는 이 화면 라벨 그대로. */}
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
      {/* OA — 4M 변경 정보(번호 없이 검사 진행 안, 비고 위 · #247 사용자 지시 2026-11-10). 품목 검사 수준이 없으면 그 오른쪽 제 상자에서 지정한다(사용자 지시 · #252). */}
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
            pending={props.oa.pendingLevel}
            onPick={props.oa.onPickLevel}
          />
        </div>
      )}
    </>
  );
  const remarksBlock = (
    <>
      {/* 비고 — 4M 변경 정보(OA) 다음, 그 아래 기준서 도면 · 검사 안내(사용자 지시 · #252). */}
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

  /*
   * 결과 입력 창 — dx-vina IQC 검사 작성처럼 위에서 아래로 한 장(사용자 지시 2026-12-07): 검사 대상(이름 | 값 표) → LOT 정보(칸) ·
   * 자재 관리 LOT 매칭 → 검사 항목 · 기준서 도면 · 검사 안내 → 종합 판정 → 4M → 비고 → 첨부. 구획마다 흰 상자, 창 바탕은 회색.
   * 종전 두 단(왼쪽 읽기 · 오른쪽 입력, 2026-11-30 시안 C)을 걷었다. 종합 판정은 펼침 목록 대신 단추 셋.
   */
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
        /* 품목명은 길다 — 세 짝 표에서 두 짝 폭(잘리지 않게). */
        size: 'wide',
        /* 품목명은 한 줄 — 길면 글자를 줄여 다 보인다(사용자 지시 2026-11-30). */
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
    /*
     * LOT 정보 — 이름 | 값 표(사용자 지시 2026-12-07 「읽기 전용 정보는 표로」). 입하에서 정해진 값은 글(포커스가 들지 않는다),
     * 검사일시 · 검사 수량만 칸 안 입력이다.
     */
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
        /* 날짜 · 시각 두 칸이 잘리지 않게 두 짝 폭 — 입하일시 옆 한 줄을 채운다. */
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
                disabled={(suggested === null && !noPlan) || submit.isSaving}
                onChange={setChosen}
              />
              {/* 자동 판정 결과 — 판정이 나왔을 때만 보인다(사용자 지시 2026-11-30). */}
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
          {/* 아래 줄 — 왼쪽 되돌리기 · 다시 실행, 오른쪽 비우기 · 저장(사용자 시안 2026-11-16 · omf-all-around#274). 매칭한 LOT 은 비우지 않는다. */}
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
          {/* 창에 X 가 없어 닫는 단추는 여기 하나(#274). */}
          <Button variant="outlined" disabled={submit.isSaving} onClick={props.drawer.onCancel}>
            {messages.iqcInboundLot.drawer.cancel}
          </Button>
          {/* [임시 저장]은 늘 두고 늘 눌린다(사용자 지시 2026-12-11) — 판정 전이라도 입력을 남기고 창은 그대로. */}
          <Button
            variant="outlined"
            className="iqc-result-draft"
            loading={submit.isSaving && savingDraft}
            disabled={submit.isSaving}
            onClick={onSaveDraftInDrawer}
          >
            {tResult.save}
          </Button>
          {/*
           * [제출]은 결과만 저장한다. 확정 권한이 있으면 그 옆 [판정 확정]이 저장한 뒤 판정 확정 확인으로 잇는다(사용자 지시
           * 2026-11-30) — 이때는 [판정 확정]이 주 단추이고 [제출]은 테두리 단추로 물러난다.
           */}
          <Button
            variant={props.drawer.onSavedAndConfirm === undefined ? 'filled' : 'outlined'}
            className="parts-iqc-submit"
            loading={submit.isSaving && !savingToConfirm && !savingDraft}
            disabled={drawerBlocked}
            onClick={() => onSaveResult(false)}
          >
            {messages.iqcInboundLot.drawer.save}
          </Button>
          {props.drawer.onSavedAndConfirm === undefined ? null : (
            <Button
              variant="filled"
              className="iqc-result-confirm"
              loading={submit.isSaving && savingToConfirm}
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
        {/* 기본 정보 — OQC 상세의 기본 정보와 같은 짜임: 테두리 상자 안에 칸을 나란히, 칸 사이 세로선(사용자 시안 2026-10-29) */}
        <dl className="parts-iqc-facts">
          {/* 자재는 코드 · 이름 두 칸(품목 표기 분리). */}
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
              {/* 검사 기준 조회 팝업(사용자 지시 2026-10-30) — 기준이 없으면 열 것이 없다(#351). */}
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
          {/* 받은 값(LOT · 공급업체 · 수량 · 입고) 두 줄, 구분선 아래에 적는 값(검사일시) — 사용자 시안 2026-10-29 */}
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

      {/* 종합 판정 — 검사 항목 아래(#247 · 사용자 지시 2026-11-10). 왼쪽 자동 판정 결과 상자 · 세로선 · 오른쪽 종합 판정 고르기(사용자 시안 2026-10-29) */}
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

      {/* 검사 기준 버전의 안내 문구 — 기준서 도면 아래(사용자 지시 · omf-all-around#252). */}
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
              {/* 내기 전에 무엇으로 나가는지 한 번 더 본다 — 규격 밖·덜 적은 항목이 여기서 드러난다(사용자 시안 2026-11-04). */}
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

      {/* 아래 줄은 레퍼런스 화면 그대로다 — 왼쪽 되돌리기 · 다시 실행, 오른쪽 비우기 · 제출(사용자 확인 2026-10-29) */}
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
        {/*
         * 부분 입고 — OA 화면과 같이 자리만 두고 누를 수 없다(규칙 미정 · 스펙 §8 #2 · #247 사용자 지시 2026-11-10).
         * 「업데이트 예정」은 단추 설명(마우스를 올리면 보이는 글)으로 둔다.
         */}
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
