import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  useToast,
} from '@crefle/web-ui';
import {
  createIdempotencyKey,
  type ApiClient,
  type components,
  type InspectionPlanCopyResult,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useSearchParams } from 'react-router';

import { displayUom } from '../../patterns/uom-display';
import { useApiClient } from '../../patterns/api-context';
import { InfoTip } from '../../patterns/info-tip';
import { useInspectionDrawings } from '../../patterns/inspection-drawings';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { usePageHub } from '../../patterns/page-hub';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import {
  PaneHeightSplitter,
  QUALITY_STANDARD_ORIENTATION_KEY,
  useSplitOrientation,
} from '../../patterns/split-orientation';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { useScopeBusinessUnitIds } from '../../patterns/oa-access';
import { useSession } from '../../patterns/session';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { toWebAccess } from '../../patterns/web-access';
import { itemKeys } from '../item-extended-attrs/item-queries';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import {
  BOOLEAN_DATA_TYPE,
  DATA_TYPE_CODE_GROUP,
  FREQUENCY_INTERVAL_UOM_CODE_GROUP,
  INSPECTION_FREQUENCY_CODE_GROUP,
  INSPECTION_METHOD_CODE_GROUP,
  INSTRUMENT_TYPE_CODE_GROUP,
  PACKAGING_UOM_CODES,
  INSPECTION_TYPE_OPTIONS,
  SAMPLING_METHOD_OPTIONS,
  ensureOption,
  selectableOptions,
} from './code-options';
import { DisabledAction } from './disabled-action';
import { readFilters, readPage, readSize, toSearchParams } from './filters';
import {
  createItemDraft,
  isSameItemDrafts,
  moveItemDraft,
  removeItemDraft,
  toItemDrafts,
  toItemsPayload,
} from './item-order';
import { ItemPane, tolMinusOf, tolPlusOf } from './item-pane';
import { hasInvalidItemDraft, validateItemDraft, warnItemDraft } from './item-validation';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { toPageView } from './pagination';
import { PlanActionBanner } from './plan-action-banner';
import { PlanActionDialog, type PlanActionKind } from './plan-action-dialog';
import {
  type ConfirmFailure,
  ImportDialog,
  type ImportOutcome,
  type InspectionPlanImportResult,
  importStatusOf,
} from './import-dialog';
import { ItemLevelHistoryTable } from '../inspection-level/history-table';
import { inspectionLevelKeys, useItemInspectionLevel } from '../inspection-level/queries';
import { type LevelDraft, OperatingConditions, planConditionCells } from './operating-conditions';
import { PlanDetailHead } from './plan-detail-head';
import { PlanFilterBar } from './plan-filter-bar';
import type { TemplateBasics } from '../inspection-sheet-template/basic-dialog';
import { SheetBasicsFields } from './sheet-basics-fields';
import { SHEET_TYPE, useSheetForPqc } from './type-options';
import { PlanListPane } from './plan-list-pane';
import {
  emptyPlanFormValues,
  isSamePlanValues,
  planToFormValues,
  toPlanCreate,
  toPlanUpdate,
} from './plan-mappers';
import { PlanPane } from './plan-pane';
import { PLAN_FORM_FIELDS, validatePlanForm } from './plan-validation';
import { resolveVersionStatus } from './plan-version-status';
import {
  lookupKeys,
  planDetailPath,
  planKeys,
  useInspectionItemSpecs,
  useInspectionPlanDetail,
  useInspectionPlanList,
  useLatestVersionStatuses,
  useInspectionPlanVersionDetail,
  useInspectionPlanVersionList,
  useCodeValueOptions,
  useItemNameParts,
  useEquipmentOptions,
  useItemOptions,
  useRoutingOptions,
  useUomOptions,
  versionDetailPath,
  versionKeys,
  type InspectionItemSpecListResponse,
  type LookupResult,
} from './queries';
import type {
  InspectionPlan,
  InspectionPlanVersion,
  ItemDraft,
  PlanFilters,
  PlanFormValues,
  VersionFormValues,
} from './types';
import { VersionFormPane } from './version-form-pane';
import {
  emptyVersionFormValues,
  isSameVersionValues,
  toVersionCreate,
  toVersionUpdate,
  versionToFormValues,
} from './version-mappers';
import type { CompareLabels } from './version-compare';
import { VersionCompareDialog } from './version-compare-dialog';
import { useVersionDrawingDraft, VersionDrawings } from './version-drawings';
import { VersionHistoryTable } from './version-history-table';
import { VersionBar } from './version-bar';
import { GUIDE_TEXT_MAX, VersionGuideRow, VersionSettingRow } from './version-setting-row';
import { versionConditionEditCells } from './version-conditions-edit';
import { versionSummaryCells } from './version-summary';
import { PlanCopySource, type PlanCreateMode } from './plan-copy-source';
import { VersionTransitionDialog, type VersionTransitionKind } from './version-transition-dialog';
import { VERSION_FORM_FIELDS, validateVersionForm } from './version-validation';

type InspectionPlanDetailResponse = components['schemas']['InspectionPlanDetailResponse'];
type InspectionPlanVersionDetailResponse =
  components['schemas']['InspectionPlanVersionDetailResponse'];

const t = messages.inspectionStandard;

/** 운영 조건 표에서 검사 수준 칸 · 사유 줄 — 둘째 줄(검사 조건 · 시료 수) 뒤로 보낸다. */
const LEVEL_CELL_KEYS = new Set(['level', 'levelReason']);

/** 검사 수준 지정 · 변경 권한 — 검사 수준 관리(W-03-12)를 검사기준 등록(W-06-02)에 합쳤다(omf-all-around#357). */
const INSPECTION_LEVEL_PATH = '/master-data/inspection-standard';
/** 서버가 검사 수준 저장 실패를 돌려주는 칸 — 기본 정보 칸이 아니라 검사 수준 칸 아래에 보인다. */
const LEVEL_FIELDS = ['inspectionLevelCode', 'inspectionLevelReason'] as const;

/** 바뀌면 편집 대상(기준 · 버전)이 바뀌는 질의 — 「뒤로」로 이 값만 바뀌어도 편집이 사라져 묻는다. */
const EDIT_TARGET_PARAMS = ['plan', 'ver'] as const;
const hubText = messages.common.inspectionHub;

/** 폼의 현재 값과 그것이 어디서 나왔는지. 「고친 것이 있는가」는 둘의 비교로 판정한다. */
/** 「기본 정보 수정」 저장 — 바꾼 검사 수준이 있으면 같은 요청에 싣는다. */
interface PlanSave {
  values: PlanFormValues;
  /** 수준을 바꿨을 때만 — `versionNo` 는 창에서 본 수준의 판(미지정이면 null). 그 사이 바뀌었으면 서버가 409 로 막는다. */
  level: (LevelDraft & { versionNo: number | null }) | null;
}

interface PlanFormState {
  source: InspectionPlanDetailResponse;
  baseline: PlanFormValues;
  values: PlanFormValues;
}

/** 버전 폼도 같은 모양을 쓴다 — 판정 규칙이 두 곳에서 갈리지 않게 한다. */
interface VersionFormState {
  source: InspectionPlanVersionDetailResponse;
  baseline: VersionFormValues;
  values: VersionFormValues;
}

/**
 * 검사 항목의 로컬 초안. 폼 상태와 같은 모양을 쓴다 —
 * 응답 객체를 출처로 들고 있다가 **그것이 바뀔 때만** 다시 세워야,
 * 사용자가 순서를 바꾸는 동안 캐시 갱신이 그 편집을 조용히 지우지 않는다.
 */
interface ItemDraftState {
  source: InspectionItemSpecListResponse;
  baseline: ItemDraft[];
  drafts: ItemDraft[];
}

/** 수정 모드 검사 조건에서 뺀 칸(검사 방식 · 샘플) — 저장된 값을 그대로 보낸다(사용자 지시 2026-12-07). */
const HIDDEN_CONDITION_FIELDS: readonly string[] = ['samplingMethodCode', 'samplingRatio'];

/** 계약이 정한 버전 상태 전이 경로. 본문이 없고 멱등 키만 싣는다. */
type VersionTransitionPath =
  | '/quality/inspection-plan-versions/{inspectionPlanVersionId}:confirm'
  | '/quality/inspection-plan-versions/{inspectionPlanVersionId}:obsolete'
  | '/quality/inspection-plan-versions/{inspectionPlanVersionId}:reactivate';

interface VersionTransitionOptions {
  /** 계약 클라이언트. 훅이 화면 상태를 알 필요가 없도록 필요한 것만 받는다 */
  client: ApiClient['client'];
  inspectionPlanVersionId: number | null;
  path: VersionTransitionPath;
  onDone: () => void;
}

/**
 * 버전의 상태 · 수가 바뀌는 쓰기(전이 · 등록 · 발행 · 작성 취소) 뒤 함께 다시 받는 기준 목록 키.
 * 상태 조건이 걸린 목록 · 칩 건수는 버전 상태로 화면이 거른 것이라, 빼면 새로고침 전까지 낡은 줄이 남는다(omf-all-around#388).
 */
const PLAN_LIST_KEYS_AFTER_VERSION_WRITE = [planKeys.listsAll, planKeys.usageCountsAll] as const;

/**
 * 상태 전이 요청 하나.
 *
 * **`etagPath`는 null이다.** 계약이 전이 경로에 `If-Match`를 요구하지 않는다 —
 * 상세 경로를 주면 토큰을 찾지 못했을 때 요청을 **보내지 않고 멈춰**
 * 「눌러도 아무 일이 없다」가 된다.
 *
 * **전이 응답에는 `ETag`가 없다.** 보관된 토큰은 전이 직후 낡은 값이 되므로,
 * 성공하면 버전 계층 전체를 무효화해 재조회가 새 토큰을 확보하게 한다.
 * 무효화를 빠뜨리면 그다음 저장이 조용히 막힌다.
 */
const useVersionTransition = ({
  client,
  inspectionPlanVersionId,
  path,
  onDone,
}: VersionTransitionOptions) =>
  useMasterWrite<void, InspectionPlanVersion>({
    request: (_variables, headers) =>
      client.POST(path, {
        params: {
          path: { inspectionPlanVersionId: inspectionPlanVersionId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [versionKeys.all, ...PLAN_LIST_KEYS_AFTER_VERSION_WRITE],
    // 전이에는 입력칸이 없다 — 인라인으로 낼 자리가 없어 서버 오류는 전부 배너로 간다.
    knownFields: [],
    onSuccess: onDone,
  });

/**
 * 두 칸에 함께 걸리는 오류(뒤바뀜 · 짝 채우기)는 한쪽만 고쳐도 둘 다 걷는다 —
 * 고친 칸만 걷으면 짝 칸에 지난 오류가 남는다(#208).
 */
const PAIRED_FIELDS: readonly (readonly [string, string])[] = [['lowerLimit', 'upperLimit']];

const withPairedFields = (changed: string[]): string[] => [
  ...new Set(changed.flatMap((key) => PAIRED_FIELDS.find((pair) => pair.includes(key)) ?? [key])),
];

/** 「기준 추가」 창을 미리 채워 여는 주소 키 — 부품 IQC 화면의 「검사기준 설정」이 쓴다(#225). */
const NEW_PLAN_TYPE_KEY = 'new';
const NEW_PLAN_ITEM_KEY = 'newItem';
/** 다른 화면이 「검사 기준 수정」으로 보낸 주소(`?plan=…&edit=1`) — 고른 버전이 작성중이면 버전 [수정]을 바로 연다(2026-12-07, 종전 기본 정보 수정 창). */
const EDIT_PLAN_KEY = 'edit';

/**
 * W-06-02 컨테이너 — 기준 목록 → 버전 목록 → 기준·버전·항목을 3단으로 놓는다.
 *
 * **배치는 W-06-01(Routing)과 같은 3단이다.** 착수 이슈 #12가 「버전 마스터 형 골격을 그대로
 * 재사용」을 지시했고, 접힘 기준점(1280px·720px)의 근거는 그 화면이 이미 도출해 `.three-pane`에
 * 담아 두었다 — 열 구성이 같으므로 근거를 다시 도출할 이유가 없고 `app.css`를 고치지 않는다.
 *
 * 우 칸이 2구획이 아니라 **3구획**인 이유는 자료 구조가 3계층(기준 → 버전 → 검사 항목)이고
 * 계층마다 자기 상세 조회·자기 잠금 토큰·자기 저장 실패가 있기 때문이다. 두 구획에 접으면
 * 어느 배너가 어느 저장의 실패인지 사용자가 가릴 수 없다.
 *
 * 조회 조건과 선택은 URL이 소유한다(`?q=&type=&inactive=1&page=&plan=&ver=`) —
 * 새로고침·뒤로가기·공유가 같은 화면을 낸다.
 */
export const InspectionStandardScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session } = useSession();
  /*
   * 등록 창에서 PQC 를 고른 OA 계정의 검사표 기준 칸 값 — 사업부 · 출력 양식 · 고른 품목 이름(omf-all-around#260).
   * 기준코드 · 기준명 · 품목 번호는 등록 폼 값을 쓴다. null 이면 검사 기준 등록이다.
   */
  const [sheetBasics, setSheetBasics] = useState<TemplateBasics | null>(null);
  /* 범위 줄이 없으면(제한 없음) OA 공장들의 사업부다(omf-all-around#336). */
  const sheetScopeIds = useScopeBusinessUnitIds();
  const hub = usePageHub();
  /* 목록 · 상세 배치 — 검사 조회·판정과 같은 좌우 분할, 가운데 막대로 폭을 나눈다(비율은 브라우저에 남는다). */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:inspection-standard:split', 0.4);
  const layout = useSplitOrientation(QUALITY_STANDARD_ORIENTATION_KEY);
  /* 목록 접기 단추 — 좌우 배치는 세로 막대, 상하 배치는 가로 막대에 같은 모양으로 선다(사용자 지시 · #252). */
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: t.panes.listCollapse,
    expandLabel: t.panes.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  /* 「기본 정보 수정」 창 · 버전 내용 탭(검사 항목 / 버전 설정 / 이력) — omf-all-around#196. */
  /* 기준 저장(검사 수준 · 기본 생략)이 임시 저장의 한 갈래면 알림을 그쪽 하나로 — 이 저장은 알리지 않는다. */
  const planSaveSilent = useRef(false);
  /* `?edit=1` 로 들어왔으면 버전 상세가 온 뒤 [수정]을 연다. */
  const pendingEdit = useRef(false);
  /* 「+ 기준」 창을 연 첫 값(다른 화면이 정한 유형 · 품목) — 「새로 만들기」로 돌아오면 이 값으로. */
  const createSeed = useRef<PlanFormValues | null>(null);
  /* 「버전 목록」 창 — 목록에서 기준을 고르면 바로 열어 버전을 고르게 한다(사용자 지시 · #196). */
  const [isVersionListOpen, setIsVersionListOpen] = useState(false);
  /* 「버전 비교」 창(#196) — 두 버전을 불러 화면이 견준다. */
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  /* 「변경 이력」 창(#196) */
  /* 「버전 설정 수정」 창 — 작성중 버전의 설정을 고친다(버전 설정 탭을 걷었다 · #196). */
  /*
   * 수정 모드(사용자 결정 2026-12-07 시안 B · dx-vina 검사 기준서의 [수정]) — 작성중 버전의 [수정]을 누르면 검사 조건 · 검사 항목 ·
   * 도면 · 지시문이 같은 자리에서 입력 칸이 되고, 바닥 줄 [취소] · [임시 저장]으로 끝낸다. 종전 「버전 설정 수정」 · 「지시문 수정」 창을 걷었다.
   */
  const [isEditing, setIsEditing] = useState(false);
  /* [임시 저장]을 눌렀다 — 다 저장되면 수정 모드를 닫고, 하나라도 실패하면 그대로 둔다. */
  const [exitAfterSave, setExitAfterSave] = useState(false);
  /* [임시 저장]에서 항목 검증에 걸렸다 — 걸린 칸을 빨갛게 보인다. */
  const [showItemErrors, setShowItemErrors] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const closeHistory = (): void => {
    setIsHistoryOpen(false);
  };
  /* 아래 카드의 탭 — 버전 관리 · 검사 수준 변경 이력(IQC 기준만 · 사용자 지시 omf-all-around#357). 버전 선택(주소)은 건드리지 않는다. */
  const [isLevelHistoryOpen, setIsLevelHistoryOpen] = useState(false);
  const toast = useToast();
  const { client } = useApiClient();
  const sheetForPqc = useSheetForPqc();
  /* OA 공장 계정은 PQC 가 검사표 기준이다 — 일반 PQC 기준을 새로 짓지 않게 복사 · 수정 창의 선택지에서 뺀다(#255). */
  const planTypeOptions = sheetForPqc
    ? INSPECTION_TYPE_OPTIONS.filter((option) => option.value !== SHEET_TYPE)
    : INSPECTION_TYPE_OPTIONS;

  const filters = useMemo<PlanFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readSize(searchParams);

  const selectedPlanId = Number(searchParams.get('plan') ?? '') || null;
  /* 다른 기준을 고르면 검사 수준 변경 이력 창을 닫는다 — 앞 기준의 이력이 남지 않게. */
  const [detailTabPlanId, setDetailTabPlanId] = useState(selectedPlanId);
  if (detailTabPlanId !== selectedPlanId) {
    setDetailTabPlanId(selectedPlanId);
    setIsLevelHistoryOpen(false);
  }

  /*
   * 위 줄 사업부의 공장 기준만 보인다(사용자 지시 2026-11-27 · 서버 #1169) — 품목 · BOM · 라우팅과 같다.
   * 기준의 공장은 품목의 공장(BOM)이다. 공장을 정하는 동안은 조회를 미룬다.
   */
  const plant = useMasterDataPlant();
  const planList = useInspectionPlanList(filters, page, pageSize, plant);
  /* 사용 여부 칩은 탭 막대가 있든 없든 선다(omf-all-around#357) — 건수도 늘 센다. */

  /** 엑셀 올리기 창. `null` 이면 닫혀 있다 — 파일과 결과는 창이 닫히면 함께 버린다. */
  const [importState, setImportState] = useState<{
    files: File[];
    outcomes: ImportOutcome[];
  } | null>(null);
  /** 올리는 중인 파일과 진행. 올리는 중이 아니면 null */
  const [importProgress, setImportProgress] = useState<{
    running: File;
    done: number;
    total: number;
  } | null>(null);
  const queryClient = useQueryClient();

  /**
   * 엑셀 올리기(#199) — 고른 파일을 **차례로** 하나씩 올린다. 서버 경로는 파일 하나를 받는다.
   *
   * ⛔ 동시에 보내지 않는다 — 같은 기준코드가 두 파일에 있으면 둘 다 「새 기준」으로 판정돼 한쪽이 실패하거나,
   *    있는 기준이면 신규 버전이 둘 선다. 서버가 묶음을 차례로 넣는 것과 같은 이유다.
   * ⛔ 파일마다 새 멱등 키를 쓴다 — `File` 은 값 지문에서 `{}` 가 되어, 키를 이어 쓰면 다른 파일에
   *    앞 파일의 결과가 되돌아온다.
   * ⛔ 대상은 아직 안 올린 파일과 서버에 남은 것이 없는 실패 파일뿐이다(#208) — 반영된 파일은 다시 보내지 않는다.
   * ⚠ 생성된 타입이 `file: string` 이다(openapi-typescript 가 `format: binary` 를 문자열로 옮긴다).
   *    실제로 보낼 것은 `FormData` 라 단언을 여기 한 곳에 가둔다 — 경계 문자열은 브라우저가 정한다.
   */
  const runImport = async (files: File[], previous: ImportOutcome[]): Promise<void> => {
    const targets = files.filter((file) => {
      const outcome = previous.find((item) => item.file === file);
      return outcome === undefined || importStatusOf(outcome) === 'failed';
    });
    let outcomes = previous.filter((item) => files.includes(item.file));
    for (const [done, file] of targets.entries()) {
      setImportProgress({ running: file, done, total: targets.length });
      let outcome: ImportOutcome;
      const form = new FormData();
      form.append('file', file);
      try {
        const result = (await runRequest(() =>
          client.POST('/quality/inspection-plans:import', {
            params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
            body: form as unknown as { file: string },
          }),
        )) as InspectionPlanImportResult;
        /*
         * 올린 기준은 바로 확정한다(사용자 승인 · #208) — 서버가 만든 작성중 버전마다 확정을 차례로 부른다.
         * 확정에 실패하면 그 버전은 작성중으로 남기고 사유를 파일 줄에 적는다.
         */
        const confirmFailures: ConfirmFailure[] = [];
        for (const created of result.created ?? []) {
          try {
            await runRequest(() =>
              client.POST('/quality/inspection-plan-versions/{inspectionPlanVersionId}:confirm', {
                params: {
                  path: { inspectionPlanVersionId: created.inspectionPlanVersionId },
                  header: { 'Idempotency-Key': createIdempotencyKey() },
                },
              }),
            );
          } catch (cause) {
            confirmFailures.push({
              key: created.key,
              reason: serverReasonOf(toApiError(cause)) ?? messages.httpError.description,
            });
          }
        }
        outcome = { file, result, error: null, confirmFailures };
      } catch (cause) {
        // 한 파일이 거절돼도 나머지는 올린다 — 이유는 그 파일 자리에 남긴다.
        outcome = { file, result: null, error: toApiError(cause), confirmFailures: [] };
      }
      // 다시 올린 파일은 앞 결과를 새 결과로 바꾼다.
      outcomes = [...outcomes.filter((item) => item.file !== file), outcome];
      const next = outcomes;
      setImportState((prev) => (prev === null ? prev : { ...prev, outcomes: next }));
    }
    // 새 기준·새 버전이 생긴다 — 목록과 버전 목록을 함께 다시 받는다.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: planKeys.all }),
      queryClient.invalidateQueries({ queryKey: versionKeys.all }),
    ]);
    setImportProgress(null);

    // 모든 파일이 성공하면 창을 닫고 알린다. 하나라도 실패·일부 실패면 사유를 봐야 하므로 창을 남긴다.
    const allSucceeded = files.every((file) => {
      const outcome = outcomes.find((item) => item.file === file);
      return outcome !== undefined && importStatusOf(outcome) === 'success';
    });
    if (allSucceeded) {
      setImportState(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    }
  };
  const plans = planList.data?.items ?? [];
  const latestVersionStatusOf = useLatestVersionStatuses(
    plans.map((plan) => plan.inspectionPlanId),
  );

  const planDetail = useInspectionPlanDetail(selectedPlanId);

  /*
   * 서버가 준 쪽 정보를 정본으로 쓴다. 주소의 쪽 번호를 쓰면 서버가 다른 쪽을 돌려줬을 때
   * 표시와 내용이 어긋난다. 아직 받지 못했으면 건수를 지어내지 않고 0으로 둔다.
   */
  const pageView = toPageView(planList.data?.page ?? { page, size: 0, total: 0 }, plans.length);

  const [formState, setFormState] = useState<PlanFormState | null>(null);

  /*
   * 폼의 기준값은 상세 응답에서 온다. 응답 객체가 바뀔 때만 다시 세워
   * 사용자가 입력하는 동안 값이 서버 값으로 되돌아가지 않게 한다.
   * 캐시가 같은 값을 돌려주면 객체 동일성이 유지되므로 다시 세우지 않는다.
   */
  const planSource = planDetail.data ?? null;

  if (planSource !== null && formState?.source !== planSource) {
    const seeded = planToFormValues(planSource.inspectionPlan);
    setFormState({ source: planSource, baseline: seeded, values: seeded });
  }

  const isPlanDirty = formState !== null && !isSamePlanValues(formState.values, formState.baseline);

  /** 보내기 전에 화면에서 잡은 오류. 저장을 누른 뒤에만 세운다 — 입력 도중에 붉은 글씨를 띄우지 않는다. */
  const [planFieldErrors, setPlanFieldErrors] = useState<Record<string, string>>({});

  /**
   * 기준 등록 폼의 값. null이면 폼이 닫혀 있다.
   *
   * 상세 응답이 없는 폼이라 수정 폼 상태와 섞지 않는다 —
   * 섞으면 「기준값이 서버에서 왔는가」가 흐려지고, 등록 성공 후 어느 쪽을 비울지도 갈린다.
   */
  const [createValues, setCreateValues] = useState<PlanFormValues | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  /*
   * 「+ 기준」 등록 창의 등록 방식 — 새로 만들기 / 기존 기준 복사(사용자 지시 2026-12-07, 종전 상세의 [복사] 단추 · #255).
   * 복사면 고른 원본 기준 · 버전. 원본을 아직 안 골랐으면 null.
   */
  const [createMode, setCreateMode] = useState<PlanCreateMode>('new');
  const [copySource, setCopySource] = useState<{
    planId: number;
    versionId: number | null;
    version: number | null;
  } | null>(null);
  /* 복사 창 제목 글자의 id — ⓘ 를 뺀 제목만 창 이름으로 읽힌다(omf-all-around#360). */
  const copyTitleId = useId();

  /* 검사 수준은 기본 정보와 한 요청 · 한 트랜잭션으로 저장한다 — 둘 중 하나만 저장되지 않는다(사용자 지시 · omf-all-around#357). */
  const planWrite = useMasterWrite<PlanSave, InspectionPlan>({
    request: ({ values, level }, headers) =>
      client.PUT('/quality/inspection-plans/{inspectionPlanId}', {
        params: {
          path: { inspectionPlanId: selectedPlanId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: {
          ...toPlanUpdate(values),
          ...(level === null
            ? {}
            : {
                inspectionLevelCode: level.level,
                inspectionLevelVersionNo: level.versionNo,
                ...(level.reason === '' ? {} : { inspectionLevelReason: level.reason }),
              }),
        },
      }),
    /*
     * 잠금 토큰은 상세 경로에 보관돼 있다. 보관 키가 요청 경로라 다른 경로로 꺼내면 언제나 비어 있다.
     * 이 화면의 쓰기 열 가지 중 If-Match 를 요구하는 것은 셋뿐이고(기준 수정·기준 사용 중지·버전 수정)
     * 이것이 그 하나다(계약 실측).
     */
    etagPath: selectedPlanId === null ? null : planDetailPath(selectedPlanId),
    /* 품목 전용 IQC 기준의 기본 생략은 품목 「IQC 대상」을 함께 바꾼다(#215) — 품목 화면 자료도 다시 읽게 한다. */
    invalidateKeys: [planKeys.all, itemKeys.all, lookupKeys.routingsAll, inspectionLevelKeys.all],
    knownFields: [...PLAN_FORM_FIELDS, ...LEVEL_FIELDS],
    onSuccess: (saved) => {
      setPlanFieldErrors({});
      setLevelDraft(null);
      const next = planToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      if (!planSaveSilent.current)
        toast.show({ variant: 'success', description: messages.common.saved });
      planSaveSilent.current = false;
    },
  });

  /*
   * 「기본 정보 수정」 창의 검사 수준(omf-all-around#357) — IQC 기준이고 품목이 있을 때만. 창에서 고른 품목의 수준을 묻는다.
   * 저장은 기본 정보 수정 요청에 함께 싣는다.
   */
  const levelItemId =
    formState !== null &&
    formState.values.inspectionTypeCode === 'IQC' &&
    formState.values.itemId !== ''
      ? Number(formState.values.itemId)
      : null;
  const currentLevel = useItemInspectionLevel(isEditing ? levelItemId : null);
  const [levelDraft, setLevelDraft] = useState<LevelDraft | null>(null);
  /* 고른 뒤 품목을 바꾸면 고른 수준은 그 품목 것이 아니다 — 견주지 않는다. */
  const activeLevelDraft =
    levelDraft !== null && levelDraft.itemId === levelItemId && currentLevel.isSuccess
      ? levelDraft
      : null;
  const isLevelDirty =
    activeLevelDraft !== null &&
    activeLevelDraft.level !== (currentLevel.data?.inspectionLevelCode ?? null);
  const canEditLevel = toWebAccess(session?.permissions).allows(INSPECTION_LEVEL_PATH);

  const createWrite = useMasterWrite<PlanFormValues, InspectionPlan>({
    request: (values, headers) =>
      client.POST('/quality/inspection-plans', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toPlanCreate(values),
      }),
    // 아직 없는 자원이라 잠글 대상이 없다. 201 응답에도 ETag가 없다(계약 실측).
    etagPath: null,
    invalidateKeys: [planKeys.all, itemKeys.all, lookupKeys.routingsAll],
    knownFields: PLAN_FORM_FIELDS,
    onSuccess: (saved) => {
      setCreateValues(null);
      setCreateFieldErrors({});
      /*
       * 201에는 ETag가 없다 — 새 기준을 고르면 상세를 다시 조회하게 되고
       * 그 조회가 잠금 토큰을 확보한다. 여기서 옮기지 않으면 사용자가 방금 만든 기준을 직접 찾아야 한다.
       */
      selectPlan(saved.inspectionPlanId);
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  /* 복사(omf-all-around#255) — 서버가 새 기준과 원본 버전의 설정 · 항목을 담은 작성중 버전 1 을 한 번에 만든다. */
  const copyWrite = useMasterWrite<PlanFormValues, InspectionPlanCopyResult>({
    request: (values, headers) =>
      client.POST('/quality/inspection-plans/{inspectionPlanId}:copy', {
        params: {
          path: { inspectionPlanId: copySource?.planId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { ...toPlanCreate(values), sourceVersionId: copySource?.versionId ?? 0 },
      }),
    etagPath: null,
    invalidateKeys: [planKeys.all, versionKeys.all, itemKeys.all, lookupKeys.routingsAll],
    knownFields: PLAN_FORM_FIELDS,
    onSuccess: (copied) => {
      setCreateValues(null);
      setCreateFieldErrors({});
      setCopySource(null);
      /* 다음 「+ 기준」은 새로 만들기로 연다 — 복사 모드가 남으면 원본을 고르기 전까지 저장이 막힌다. */
      setCreateMode('new');
      /* 새로 만든 작성중 버전까지 바로 연다(#255 사용자 지시). */
      const next = new URLSearchParams(searchParams);
      next.set('plan', String(copied.inspectionPlanId));
      next.set('ver', String(copied.inspectionPlanVersionId));
      setSearchParams(next);
      toast.show({ variant: 'success', description: t.result.copied });
    },
  });

  /**
   * 사용 중지 — 같은 기준에 걸리는 액션인데도 **`If-Match`를 요구한다.**
   * 승인과 규약이 다르다(계약 실측). 여기에 `null`을 주면 서버가 거부한다.
   */
  const deactivateWrite = useMasterWrite<void, InspectionPlan>({
    request: (_variables, headers) =>
      client.POST('/quality/inspection-plans/{inspectionPlanId}:deactivate', {
        params: {
          path: { inspectionPlanId: selectedPlanId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedPlanId === null ? null : planDetailPath(selectedPlanId),
    invalidateKeys: [planKeys.all],
    knownFields: [],
    onSuccess: () => {
      setPlanAction(null);
      toast.show({ variant: 'success', description: t.result.deactivated });
    },
  });

  /* 다시 사용(사용자 지시 2026-11-04) — 사용 중지와 같은 규약(If-Match). IQC · PQC 기준은 품목 · 라우팅이 따라 바뀌어 품목 자료도 다시 읽는다. */
  const activateWrite = useMasterWrite<void, InspectionPlan>({
    request: (_variables, headers) =>
      client.POST('/quality/inspection-plans/{inspectionPlanId}:activate', {
        params: {
          path: { inspectionPlanId: selectedPlanId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedPlanId === null ? null : planDetailPath(selectedPlanId),
    invalidateKeys: [planKeys.all, itemKeys.all, lookupKeys.routingsAll],
    knownFields: [],
    onSuccess: () => {
      setPlanAction(null);
      toast.show({ variant: 'success', description: t.result.activated });
    },
  });

  const [planAction, setPlanAction] = useState<PlanActionKind | null>(null);
  const planActionWrite = planAction === 'activate' ? activateWrite : deactivateWrite;

  const versionList = useInspectionPlanVersionList(selectedPlanId);
  const versions = versionList.data?.items ?? [];
  /* 한 번이라도 확정한 버전이 있으면 기준코드 · 품목을 바꿀 수 없다(사용자 지시 2026-11-30). 사용 중지 버전도 확정을 거쳤다. */
  const hasConfirmedVersion = versions.some(
    (version) => resolveVersionStatus(version.statusCode).status !== 'draft',
  );
  const selectedVersionId = Number(searchParams.get('ver') ?? '') || null;
  /* 고른 버전의 기준서 도면(#208) — 「도면」 탭의 건수와 내용이 같은 조회다. */
  const versionDrawings = useInspectionDrawings(selectedVersionId);
  /* 도면 탭의 저장 전 변경(#227) — 확정 · 신규 버전 발행을 막는 「저장하지 않은 변경」에 들어간다. */
  const drawingDraft = useVersionDrawingDraft(selectedVersionId, versionDrawings);

  /**
   * 버전 등록 폼의 값. null이면 폼이 닫혀 있다.
   * 상세 응답이 없는 폼이라 수정 폼 상태와 섞지 않는다.
   */
  const [versionCreateValues, setVersionCreateValues] = useState<VersionFormValues | null>(null);
  const [versionCreateFieldErrors, setVersionCreateFieldErrors] = useState<Record<string, string>>(
    {},
  );

  /**
   * 첫 버전 등록 — 기준에 버전이 하나도 없을 때만 쓴다.
   * 판 번호는 서버가 항상 1로, 상태는 항상 작성중으로 채운다(계약). 잠글 대상이 없어 `If-Match`가 없다.
   */
  const versionCreateWrite = useMasterWrite<VersionFormValues, InspectionPlanVersion>({
    request: (values, headers) =>
      client.POST('/quality/inspection-plan-versions', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toVersionCreate(values, selectedPlanId ?? 0),
      }),
    etagPath: null,
    invalidateKeys: [versionKeys.all, ...PLAN_LIST_KEYS_AFTER_VERSION_WRITE],
    knownFields: VERSION_FORM_FIELDS,
    onSuccess: (saved) => {
      setVersionCreateValues(null);
      setVersionCreateFieldErrors({});
      selectVersion(saved.inspectionPlanVersionId);
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  /**
   * 신규 버전 발행 — 기존 버전을 복사해 새 판을 만든다.
   *
   * **원본 버전의 상태를 화면이 판정하지 않는다.** 계약은 원본이 확정이어야 한다고 정했지만
   * 상태 코드 어휘가 확정되지 않아 화면이 막으면 잘못 막았을 때 사용자가 풀 길이 없다.
   * 서버가 400(`STATE_LOCKED`)으로 거부하면 그 사유를 배너로 낸다.
   *
   * **대상은 「고른 버전 ?? 목록 첫 행」이다.** 계약이 목록을 판 번호 내림차순으로 준다고
   * 명시했으므로 첫 행이 최신이고, 아무것도 고르지 않았으면 최신을 복사하는 것이 사용자의 의도에 가깝다.
   */
  const newRevisionSourceId = selectedVersionId ?? versions[0]?.inspectionPlanVersionId ?? null;

  const newRevisionWrite = useMasterWrite<void, InspectionPlanVersion>({
    request: (_variables, headers) =>
      client.POST('/quality/inspection-plan-versions/{inspectionPlanVersionId}:new-revision', {
        params: {
          path: { inspectionPlanVersionId: newRevisionSourceId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    // 계약이 이 경로에 If-Match를 요구하지 않는다. 상세 경로를 주면 요청이 나가지 않고 멈춘다.
    etagPath: null,
    invalidateKeys: [versionKeys.all, ...PLAN_LIST_KEYS_AFTER_VERSION_WRITE],
    knownFields: [],
    onSuccess: (saved) => {
      /*
       * 201에는 ETag가 없다 — 새 버전을 고르면 상세를 다시 조회하게 되고 그 조회가 잠금 토큰을 확보한다.
       * 여기서 옮기지 않으면 사용자가 방금 만든 버전을 목록에서 직접 찾아야 한다.
       *
       * 버전 목록 창을 닫아 방금 만든 버전(선택칸 · 요약)이 바로 보이게 한다 — 그것이 성공의 표시다.
       * 오른쪽 아래 「등록했습니다」 알림은 띄우지 않는다(창 안에서 누른 일과 떨어져 어색하다 · 사용자 지시 #196).
       */
      selectVersion(saved.inspectionPlanVersionId);
      setIsVersionListOpen(false);
    },
  });

  const versionDetail = useInspectionPlanVersionDetail(selectedVersionId);
  const itemSpecs = useInspectionItemSpecs(selectedVersionId);

  const [versionFormState, setVersionFormState] = useState<VersionFormState | null>(null);
  const [versionFieldErrors, setVersionFieldErrors] = useState<Record<string, string>>({});
  /*
   * 지시문 창의 「확인」은 화면에만 담는다 — 바닥 줄 「임시 저장」 · 「확정」이 저장한다(사용자 지시).
   * null 이면 고친 것이 없다. 저장이 끝나면 이어서 할 일(항목 · 도면 저장 또는 확정)을 적어 둔다.
   */
  const [guideDraft, setGuideDraft] = useState<string | null>(null);
  const afterGuideSave = useRef<{ then: () => void; announce: boolean } | null>(null);

  /*
   * 폼의 기준값은 상세 응답에서 온다. 응답 객체가 바뀔 때만 다시 세워
   * 사용자가 입력하는 동안 값이 서버 값으로 되돌아가지 않게 한다.
   */
  const versionSource = versionDetail.data ?? null;

  if (versionSource !== null && versionFormState?.source !== versionSource) {
    const seeded = versionToFormValues(versionSource.inspectionPlanVersion);
    setVersionFormState({ source: versionSource, baseline: seeded, values: seeded });
  }

  const isVersionDirty =
    versionFormState !== null &&
    !isSameVersionValues(versionFormState.values, versionFormState.baseline);

  /** 상세를 받기 전에는 편집을 열지 않는다 — 상태를 모르는 채로 여는 것은 잘못 여는 것이다. */
  const versionStatus =
    versionDetail.data === undefined
      ? null
      : resolveVersionStatus(versionDetail.data.inspectionPlanVersion.statusCode);

  /* 버전 이력은 고른 버전이 있을 때만. 검사 수준 이력은 아래 카드 「검사 수준 변경 이력」 탭이 맡는다(omf-all-around#357). */
  const historyVersionId =
    selectedVersionId !== null && versionStatus !== null ? selectedVersionId : null;
  const historyPlan = planDetail.data?.inspectionPlan;
  const historyLevelItemId =
    historyPlan?.inspectionTypeCode === 'IQC' ? (historyPlan.itemId ?? null) : null;

  /*
   * 담아 둔 지시문 저장 — 버전 수정과 같은 요청이지만 통로를 따로 둔다. 같은 통로면 지시문 저장이 실패한 뒤
   * 「버전 설정 수정」 저장이 성공할 때 남아 있던 「이어서 할 일」(확정 등)이 실행된다(PR #1601 리뷰).
   */
  const guideWrite = useMasterWrite<VersionFormValues, InspectionPlanVersion>({
    request: (values, headers) =>
      client.PUT('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
        params: {
          path: { inspectionPlanVersionId: selectedVersionId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toVersionUpdate(values),
      }),
    etagPath: selectedVersionId === null ? null : versionDetailPath(selectedVersionId),
    invalidateKeys: [versionKeys.all],
    knownFields: VERSION_FORM_FIELDS,
    onSuccess: (saved) => {
      const next = versionToFormValues(saved);
      setVersionFormState((prev) =>
        prev === null ? prev : { ...prev, baseline: next, values: next },
      );
      setGuideDraft(null);
      const after = afterGuideSave.current;
      afterGuideSave.current = null;
      /* 확정이 이어지면 확정 알림 하나만 낸다. */
      if (after === null || after.announce) {
        toast.show({ variant: 'success', description: messages.common.saved });
      }
      after?.then();
    },
  });

  const [versionTransition, setVersionTransition] = useState<VersionTransitionKind | null>(null);

  /*
   * 전이 갈래마다 훅을 나눈다 — 하나로 묶으면 확정 실패 문구가 사용 중지 창에 남는다.
   */
  const finishVersionTransition = (description: string) => {
    setVersionTransition(null);
    toast.show({ variant: 'success', description });
  };

  const confirmWrite = useVersionTransition({
    client,
    inspectionPlanVersionId: selectedVersionId,
    path: '/quality/inspection-plan-versions/{inspectionPlanVersionId}:confirm',
    onDone: () => finishVersionTransition(t.result.confirmed),
  });

  const obsoleteWrite = useVersionTransition({
    client,
    inspectionPlanVersionId: selectedVersionId,
    path: '/quality/inspection-plan-versions/{inspectionPlanVersionId}:obsolete',
    onDone: () => finishVersionTransition(t.result.obsoleted),
  });

  /* 사용 중지된 버전을 다시 확정으로(재사용 · omf-all-around#258). */
  const reactivateWrite = useVersionTransition({
    client,
    inspectionPlanVersionId: selectedVersionId,
    path: '/quality/inspection-plan-versions/{inspectionPlanVersionId}:reactivate',
    onDone: () => finishVersionTransition(t.result.reactivated),
  });

  /*
   * 작성 취소는 버전을 지운다 — 지운 버전에 머물면 상세가 404가 된다.
   * 목록은 판 번호 내림차순이므로(계약) 남은 첫 행이 최신이다.
   */
  const discardWrite = useMasterWrite<void, unknown>({
    request: (_variables, headers) =>
      client.DELETE('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
        params: {
          path: { inspectionPlanVersionId: selectedVersionId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    // 계약이 이 경로에 If-Match를 요구하지 않는다.
    etagPath: null,
    /*
     * 다시 읽기는 아래 성공 처리에서 직접 한다 — 여기서 버전 전체를 다시 읽으면 선택이 옮겨 가기 전이라
     * 방금 지운 버전의 상세 · 항목까지 다시 읽어 404가 났다(사용자 보고 · #360).
     */
    invalidateKeys: [],
    knownFields: [],
    onSuccess: () => {
      const deletedId = selectedVersionId;
      const remaining = versions.find((version) => version.inspectionPlanVersionId !== deletedId);
      /*
       * 지운 버전을 목록 캐시에서 바로 뺀다 — 다시 읽기 전 낡은 목록이 남아 있으면 자동 고르기가
       * 방금 지운 버전을 다시 고른다(라우팅 작성 취소와 같은 원인 · #360).
       */
      if (selectedPlanId !== null && deletedId !== null) {
        queryClient.setQueryData<typeof versionList.data>(
          versionKeys.list(selectedPlanId),
          (prev) =>
            prev === undefined
              ? prev
              : {
                  ...prev,
                  items: prev.items.filter((row) => row.inspectionPlanVersionId !== deletedId),
                },
        );
      }
      resetVersionEditing();
      if (remaining === undefined) {
        const next = new URLSearchParams(searchParams);
        next.delete('ver');
        setSearchParams(next);
      } else {
        selectVersion(remaining.inspectionPlanVersionId);
      }
      /* 지운 버전의 상세 · 항목만 빼고 다시 읽는다 — 나머지는 종전과 같다. */
      void queryClient.invalidateQueries({
        queryKey: versionKeys.all,
        predicate: (query) =>
          !(
            query.queryKey[2] === deletedId &&
            (query.queryKey[1] === 'detail' || query.queryKey[1] === 'items')
          ),
      });
      /* 기준 목록 · 칩 건수도 다시 받는다 — 지운 버전의 상세는 읽지 않는다(omf-all-around#388). */
      for (const queryKey of PLAN_LIST_KEYS_AFTER_VERSION_WRITE) {
        void queryClient.invalidateQueries({ queryKey });
      }
      toast.show({ variant: 'success', description: t.result.discarded });
    },
  });

  const versionTransitionWrite =
    versionTransition === 'obsolete'
      ? obsoleteWrite
      : versionTransition === 'reactivate'
        ? reactivateWrite
        : versionTransition === 'discard'
          ? discardWrite
          : confirmWrite;

  /*
   * 검사 항목은 화면의 로컬 초안 목록으로 다룬다 — 순서 컬럼에 유일 제약이 있어
   * 행 단위 저장이 성립하지 않기 때문이다(공유계약 A-5).
   * 응답 객체가 바뀔 때만 다시 세운다. 매 렌더 파생값으로 두면 편집 중에 캐시가 갱신될 때
   * 사용자가 바꾼 순서가 조용히 사라진다.
   */
  const [itemDraftState, setItemDraftState] = useState<ItemDraftState | null>(null);

  const itemSource = itemSpecs.data ?? null;

  if (itemSource !== null && itemDraftState?.source !== itemSource) {
    const seeded = toItemDrafts(itemSource.items);
    setItemDraftState({ source: itemSource, baseline: seeded, drafts: seeded });
  }

  const itemDrafts = itemDraftState?.drafts ?? [];
  const isItemsDirty =
    itemDraftState !== null && !isSameItemDrafts(itemDraftState.drafts, itemDraftState.baseline);

  const itemsWrite = useMasterWrite<ItemDraft[], InspectionItemSpecListResponse>({
    request: (drafts, headers) =>
      client.PUT('/quality/inspection-plan-versions/{inspectionPlanVersionId}/items', {
        params: {
          path: { inspectionPlanVersionId: selectedVersionId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { items: toItemsPayload(selectedVersionId ?? 0, drafts) },
      }),
    /*
     * 계약이 이 경로에 If-Match를 요구하지 않는다 — 컬렉션 전체 치환이라 행 단위 낙관적 잠금이 없고
     * 409도 없다. 상세 경로를 주면 토큰을 찾지 못했을 때 요청을 보내지 않고 멈춰
     * 「저장을 눌러도 아무 일이 없다」가 된다.
     */
    etagPath: null,
    /*
     * 항목 저장이 버전의 판 번호를 올리는지 계약이 밝히지 않는다.
     * 함께 무효화해 두면 어느 쪽이든 안전하고 비용은 조회 한 번이다.
     */
    invalidateKeys: [versionKeys.all],
    /*
     * 어느 행의 오류인지 계약이 알려 주지 않는다(필드명만 온다) — 인라인으로 낼 자리가 없다.
     * 전부 배너로 올린다. 삼키면 어디에도 보이지 않는 오류가 된다.
     */
    knownFields: [],
    onSuccess: (saved) => {
      // 서버가 정본이다. 채번 방식(연번·간격)은 서버 재량이라 보낸 값과 다를 수 있다.
      const reseeded = toItemDrafts(saved.items);
      setItemDraftState((prev) =>
        prev === null ? prev : { ...prev, baseline: reseeded, drafts: reseeded },
      );
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  /* 검사 단위에서 포장 단위는 뺀다(사용자 지시 2026-11-30). */
  const uomOptions = useUomOptions(PACKAGING_UOM_CODES);
  /* 검사 도구는 계측기 유형만 — 사출기 같은 설비는 고를 수 없다(사용자 지시 2026-11-30). */
  const instrumentTypes = useCodeValueOptions(INSTRUMENT_TYPE_CODE_GROUP);
  const instrumentTypeCodes = useMemo(
    () =>
      instrumentTypes.isLoading || instrumentTypes.isError
        ? null
        : new Set(instrumentTypes.entries.map((entry) => entry.value)),
    [instrumentTypes.entries, instrumentTypes.isLoading, instrumentTypes.isError],
  );
  const equipmentOptions = useEquipmentOptions(instrumentTypeCodes);
  const inspectionFrequencyOptions = useCodeValueOptions(INSPECTION_FREQUENCY_CODE_GROUP);
  const frequencyIntervalUomOptions = useCodeValueOptions(FREQUENCY_INTERVAL_UOM_CODE_GROUP);
  const dataTypeQuery = useCodeValueOptions(DATA_TYPE_CODE_GROUP);
  /* BOOLEAN 은 공통코드 이름(「불리언」) 대신 「양불」로 보인다(사용자 지시 2026-12-07). */
  const dataTypeOptions = useMemo(
    () => ({
      ...dataTypeQuery,
      entries: dataTypeQuery.entries.map((entry) =>
        entry.value === BOOLEAN_DATA_TYPE ? { ...entry, label: t.values.booleanDataType } : entry,
      ),
    }),
    [dataTypeQuery],
  );
  const inspectionMethodOptions = useCodeValueOptions(INSPECTION_METHOD_CODE_GROUP);

  /**
   * 다른 버전으로 옮기면 앞의 편집과 실패 표시를 들고 가지 않는다.
   *
   * **폼 상태(`versionFormState`)를 반드시 비운다.** 비우지 않으면 상세를 다시 받을 수 없는 자리에서
   * 옛 편집이 갇힌다 — 기준을 바꾸면 `ver`가 사라져 버전 상세 조회가 꺼지고, 그러면 재시드 조건
   * (`versionSource !== null`)이 영영 성립하지 않아 `isVersionDirty`가 참으로 굳는다.
   * 그 결과 새 기준의 「신규 버전 발행」이 **보이지 않는 편집**을 사유로 비활성이 된다.
   */
  const resetVersionEditing = () => {
    versionCreateWrite.reset();
    newRevisionWrite.reset();
    confirmWrite.reset();
    obsoleteWrite.reset();
    reactivateWrite.reset();
    discardWrite.reset();
    itemsWrite.reset();
    setVersionTransition(null);
    setVersionCreateValues(null);
    setVersionCreateFieldErrors({});
    setVersionFormState(null);
    setVersionFieldErrors({});
    setGuideDraft(null);
    afterGuideSave.current = null;
    guideWrite.reset();
    setItemDraftState(null);
    drawingDraft.reset();
    setIsEditing(false);
    setExitAfterSave(false);
    setShowItemErrors(false);
  };

  const changeItemDrafts = (next: (drafts: ItemDraft[]) => ItemDraft[]) => {
    setItemDraftState((prev) => (prev === null ? prev : { ...prev, drafts: next(prev.drafts) }));
  };

  /* 「+ 항목」은 빈 줄 하나를 표 끝에 더한다 — 칸은 그 줄에서 바로 채운다(항목 창은 걷었다 · 사용자 지시 2026-12-07). */
  const handleAddItem = () => {
    changeItemDrafts((drafts) => [...drafts, createItemDraft()]);
  };

  const handleSaveItems = () => {
    if (itemDraftState === null) return;

    itemsWrite.write(itemDraftState.drafts);
  };

  /**
   * 담아 둔 지시문을 저장하고 이어서 `after` 를 한다. 저장이 실패하면 이어서 하지 않는다.
   * 지시문은 버전 수정(If-Match)으로 보내므로 다른 저장과 겹치지 않게 먼저 끝낸다.
   */
  const saveGuideThen = (after: () => void, announce: boolean) => {
    if (guideDraft === null || versionFormState === null) {
      after();
      return;
    }
    afterGuideSave.current = { then: after, announce };
    guideWrite.write({ ...versionFormState.baseline, guideText: guideDraft });
  };

  /**
   * 버전 설정 · 지시문을 한 요청(버전 수정 · If-Match)으로 저장하고 이어서 `after` 를 한다. 바뀐 것이 없으면 바로 이어 간다.
   * 항목 저장은 버전 상세를 다시 읽어 고친 버전 값을 서버 값으로 되돌리므로 버전을 먼저 끝낸다(종전에는 그래서 항목 저장을 막았다).
   */
  /* 검사 방식 · 비율 칸은 수정 모드에 없다(사용자 지시 2026-12-07) — 고칠 수 없는 칸의 오류로 저장을 막지 않는다. */
  const editableVersionErrors = (values: VersionFormValues): Record<string, string> =>
    Object.fromEntries(
      Object.entries(validateVersionForm(values)).filter(
        ([field]) => !HIDDEN_CONDITION_FIELDS.includes(field),
      ),
    );

  const saveVersionThen = (after: () => void, announce: boolean) => {
    if (versionFormState === null || (!isVersionDirty && guideDraft === null)) {
      after();
      return;
    }
    const errors = editableVersionErrors(versionFormState.values);
    setVersionFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setExitAfterSave(false);
      return;
    }
    afterGuideSave.current = { then: after, announce };
    guideWrite.write({
      ...versionFormState.values,
      guideText: guideDraft ?? versionFormState.values.guideText,
    });
  };

  /**
   * 수정 모드 바닥 줄 「임시 저장」 — 바뀐 쪽만 보낸다(#258): 버전 설정 · 지시문 → 검사 항목(목록 전체) · 도면. 다 끝나면 수정 모드를
   * 닫는다. 항목에 고칠 칸이 있으면 보내지 않고 그 칸을 빨갛게 보인다.
   */
  const handleTempSave = () => {
    if (hasInvalidItemDraft(itemDrafts) || (guideDraft ?? '').trim().length > GUIDE_TEXT_MAX) {
      setShowItemErrors(true);
      return;
    }
    /*
     * 버전 칸 검사를 먼저 — 걸리면 아무것도 보내지 않는다. 기준(RoHS · 기본 생략 · 검사 수준)만 먼저 저장되고 버전이 막히는
     * 반쪽 저장을 막는다.
     */
    if (versionFormState !== null && (isVersionDirty || guideDraft !== null)) {
      const versionErrors = editableVersionErrors(versionFormState.values);
      if (Object.keys(versionErrors).length > 0) {
        setVersionFieldErrors(versionErrors);
        return;
      }
    }
    setShowItemErrors(false);
    setExitAfterSave(true);
    const itemsDirty = isItemsDirty;
    const drawingsDirty = drawingDraft.isDirty;
    const drafts = itemDrafts;
    /*
     * 운영 조건의 기준 단위 값(검사 수준 · 기본 생략)은 기준 수정 요청으로 — 버전 · 항목과 다른 자원이라 따로 보낸다(사용자 결정
     * 2026-12-07 「운영 조건 수정 단추 제거」). 다른 저장이 이어지면 알림은 그쪽 하나로.
     */
    if (isPlanDirty || isLevelDirty) {
      planSaveSilent.current = isVersionDirty || guideDraft !== null || itemsDirty || drawingsDirty;
      handleSavePlan();
    }
    saveVersionThen(
      () => {
        if (itemsDirty) itemsWrite.write(drafts);
        if (drawingsDirty) void drawingDraft.save();
      },
      /* 항목 · 도면 저장이 이어지면 그쪽 알림 하나만 낸다. */
      !itemsDirty && !drawingsDirty,
    );
  };

  const isEditDirty =
    isVersionDirty ||
    guideDraft !== null ||
    isItemsDirty ||
    drawingDraft.isDirty ||
    isPlanDirty ||
    isLevelDirty;
  const isEditSaving =
    guideWrite.isSaving || itemsWrite.isSaving || drawingDraft.isSaving || planWrite.isSaving;
  const hasEditError =
    planWrite.error !== null ||
    Object.keys(planWrite.fieldErrors).length > 0 ||
    Object.keys(planFieldErrors).length > 0 ||
    guideWrite.error !== null ||
    Object.keys(guideWrite.fieldErrors).length > 0 ||
    itemsWrite.error !== null ||
    drawingDraft.error !== null;
  /* 임시 저장이 다 끝나면(바뀐 것이 없고 보내는 중도 아니면) 수정 모드를 닫는다. 실패하면 남아서 고친다. */
  useEffect(() => {
    if (!exitAfterSave) return;
    if (hasEditError) {
      setExitAfterSave(false);
      return;
    }
    if (!isEditSaving && !isEditDirty) {
      setExitAfterSave(false);
      setIsEditing(false);
    }
  }, [exitAfterSave, hasEditError, isEditSaving, isEditDirty]);

  /**
   * 다른 기준으로 옮기면 앞의 편집과 실패 표시를 들고 가지 않는다.
   * 결정 2의 「조건 변경·쪽 이동에서는 편집 중이던 폼 상태와 실패 배너도 함께 비운다」를 구현한다.
   *
   * **폼 상태(`formState`)를 비우는 것이 그 규칙의 핵심이다** — 비우면 상세 응답이 그대로여도
   * 재시드 조건이 성립해 서버 값으로 다시 세워진다.
   */
  const resetPlanEditing = () => {
    planWrite.reset();
    createWrite.reset();
    deactivateWrite.reset();
    activateWrite.reset();
    setPlanAction(null);
    setFormState(null);
    setPlanFieldErrors({});
    setCreateFieldErrors({});
    setCreateValues(null);
    setCreateMode('new');
    setCopySource(null);
    createSeed.current = null;
    setLevelDraft(null);
    resetVersionEditing();
  };

  /*
   * 다른 화면이 「이 품목의 기준을 추가」로 보낸 주소(`?new=IQC&newItem=…` · omf-all-around#225) — 조회 조건으로 거르지 않고
   * 「기준 추가」 창을 검사 유형 · 품목이 정해진 채로 연다. 한 번 열면 그 키를 주소에서 지운다 — 새로고침에 다시 뜨지 않게.
   */
  useEffect(() => {
    const newType = searchParams.get(NEW_PLAN_TYPE_KEY);
    if (newType === null) return;
    const newItem = searchParams.get(NEW_PLAN_ITEM_KEY) ?? '';
    const next = new URLSearchParams(searchParams);
    next.delete(NEW_PLAN_TYPE_KEY);
    next.delete(NEW_PLAN_ITEM_KEY);
    setSearchParams(next, { replace: true });
    if (!INSPECTION_TYPE_OPTIONS.some((option) => option.value === newType)) return;
    resetPlanEditing();
    const seeded = {
      ...emptyPlanFormValues(),
      inspectionTypeCode: newType,
      itemId: /^\d+$/.test(newItem) ? newItem : '',
    };
    /* 「새로 만들기」로 돌아와도 이 값으로 — 복사를 눌렀다 돌아오면 정해진 유형 · 품목이 사라졌다. */
    createSeed.current = seeded;
    setCreateValues(seeded);
  }, [searchParams]);

  /* 한 번 열면 그 키를 주소에서 지운다 — 새로고침에 다시 뜨지 않게. 창은 상세를 받은 뒤 그 안에서 선다. */
  useEffect(() => {
    if (searchParams.get(EDIT_PLAN_KEY) === null) return;
    const next = new URLSearchParams(searchParams);
    next.delete(EDIT_PLAN_KEY);
    setSearchParams(next, { replace: true });
    /*
     * 라우팅 화면 「검사 기준 수정」 — 기본 생략 · 검사 수준은 버전 [수정]에서 고친다(2026-12-07). 고른 버전이 작성중이면 그 [수정]을
     * 연다. 확정 버전뿐이면 읽기로 둔다(고칠 버전이 없다).
     */
    pendingEdit.current = true;
  }, [searchParams]);

  useEffect(() => {
    if (!pendingEdit.current || versionStatus === null || versionFormState === null) return;
    pendingEdit.current = false;
    if (versionStatus.isEditable && versionCreateValues === null) void startEditing();
  }, [versionStatus, versionFormState, versionCreateValues]);

  /**
   * 임시 저장하지 않은 편집(검사 항목 · 도면 · 버전 설정)을 두고 다른 기준 · 버전 · 조건으로 옮기거나 다른 화면으로 가면 먼저 묻는다(사용자 지시 · #227).
   * 라우팅 화면과 같은 확인 창이다. 화면이 물어 확인받은 이동은 이동 감시(`LeaveGuard`)가 다시 묻지 않는다.
   */
  const [pendingMove, setPendingMove] = useState<(() => void) | null>(null);
  const confirmedMoveRef = useRef(false);
  const guardMove = (move: () => void) => {
    if (isAnythingDirty) setPendingMove(() => move);
    else move();
  };
  /* 이동이 끝나면 되돌린다 — 질의가 그대로인 이동이어도 기록 항목(key)은 바뀐다. */
  const location = useLocation();
  useEffect(() => {
    confirmedMoveRef.current = false;
  }, [location.key]);

  /**
   * 조건·쪽이 바뀌면 **주소를 통째로 새로 만든다.**
   * 그래야 `plan`·`ver`가 자연히 사라진다 — 보이는 행이 달라지는데 선택이 남으면
   * 우 칸의 폼이 어디서 온 것인지 알 수 없다.
   */
  const applyFilters = (next: PlanFilters) =>
    guardMove(() => {
      resetPlanEditing();
      setSearchParams(toSearchParams(next, 1, pageSize));
      /* 조회 조건을 바꾸면 접어 둔 목록을 다시 펼친다 — 거른 결과를 봐야 한다(#255 사용자 지시). */
      if (split.collapsed) split.toggleCollapsed();
    });

  /*
   * 사업부를 바꾸면 첫 쪽으로 가며 고른 기준 · 품목 조건을 푼다 — 다른 공장의 기준 · 품목이 남으면 목록과 어긋난다.
   * 저장하지 않은 수정이 있으면 그대로 둔다(라우팅과 같다).
   */
  useOnMasterDataPlantChange(plant, () => {
    if (!isAnythingDirty) applyFilters({ ...filters, itemId: '' });
  });

  /* 고른 기준 없이 열리면(검사 유형을 바꿔 넘어온 때 포함) 접힌 채 저장된 목록을 펼친다(#255 사용자 지시). */
  useEffect(() => {
    if (selectedPlanId === null && split.collapsed) split.toggleCollapsed();
    // 처음 열 때 한 번만 본다 — 그 뒤 접기 · 펼치기는 사용자가 정한다.
  }, []);

  const changePage = (nextPage: number) =>
    guardMove(() => {
      resetPlanEditing();
      setSearchParams(toSearchParams(filters, nextPage, pageSize));
    });

  /* 쪽 크기를 바꾸면 첫 쪽부터 — 같은 쪽 번호가 다른 행을 가리킨다(#196). */
  const changePageSize = (nextSize: number) =>
    guardMove(() => {
      resetPlanEditing();
      setSearchParams(toSearchParams(filters, 1, nextSize));
    });

  /** 기준을 바꾸면 버전 선택을 지운다 — 다른 기준의 버전을 가리키면 안 된다. */
  function selectPlan(inspectionPlanId: number): void {
    const next = new URLSearchParams(searchParams);
    next.set('plan', String(inspectionPlanId));
    next.delete('ver');
    setSearchParams(next);
  }

  /**
   * 목록에서 기준을 고르면 버전 목록 창을 띄우지 않고 **확정 · 작성중 버전 중** 최신(판 번호가 가장 큰 것)을 바로 고른다
   * (사용자 지시 · #196, 작성중 포함은 omf-all-around#227 사용자 지시 — 작성 중인 기준은 작성 중 내용이 바로 보여야 한다).
   * 폐기 버전은 고르지 않는다 — 고를 버전이 없으면 「버전을 선택하세요」로 둔다.
   * 버전 목록이 와야 고를 수 있어, 고른 기준 번호를 쥐고 있다가 그 기준의 목록이 오면 한 번 고른다.
   * 주소로 들어온 경우(새로고침 · 공유)는 주소의 선택을 그대로 둔다 — 목록을 누른 때만 고른다.
   */
  const [latestPendingPlanId, setLatestPendingPlanId] = useState<number | null>(null);

  const handleSelectPlan = (inspectionPlanId: number) => {
    resetPlanEditing();
    /* 고른 줄을 다시 누르면 선택을 풀고 아무것도 고르지 않은 처음 화면으로 돌아간다(사용자 지시 · #196). */
    if (inspectionPlanId === selectedPlanId) {
      const next = new URLSearchParams(searchParams);
      next.delete('plan');
      next.delete('ver');
      setSearchParams(next);
      setLatestPendingPlanId(null);
      return;
    }
    selectPlan(inspectionPlanId);
    setLatestPendingPlanId(inspectionPlanId);
  };

  useEffect(() => {
    if (latestPendingPlanId === null) return;
    /*
     * 주소(`plan`)는 누른 다음 화면에서야 바뀐다 — 아직 다른 기준을 가리키면 기다린다.
     * 다른 기준을 누르면 그 번호로 덮이므로 묵은 기다림이 남지 않는다.
     */
    if (latestPendingPlanId !== selectedPlanId) return;
    if (versionList.isError) {
      setLatestPendingPlanId(null);
      return;
    }
    if (versionList.data === undefined) return;

    setLatestPendingPlanId(null);
    if (selectedVersionId !== null) return;
    const latest = versionList.data.items
      .filter((version) => {
        const { status } = resolveVersionStatus(version.statusCode);
        return status === 'confirmed' || status === 'draft';
      })
      .reduce<InspectionPlanVersion | null>(
        (best, version) =>
          best === null || version.planVersion > best.planVersion ? version : best,
        null,
      );
    if (latest === null) return;

    const next = new URLSearchParams(searchParams);
    next.set('ver', String(latest.inspectionPlanVersionId));
    /* 기준을 고른 한 번의 동작이다 — 뒤로 가기 기록을 두 번 남기지 않는다. */
    setSearchParams(next, { replace: true });
  }, [
    latestPendingPlanId,
    selectedPlanId,
    selectedVersionId,
    versionList.data,
    versionList.isError,
    searchParams,
    setSearchParams,
  ]);

  function selectVersion(inspectionPlanVersionId: number): void {
    const next = new URLSearchParams(searchParams);
    next.set('ver', String(inspectionPlanVersionId));
    setSearchParams(next);
  }

  const handleSelectVersion = (inspectionPlanVersionId: number) => {
    resetVersionEditing();
    selectVersion(inspectionPlanVersionId);
  };

  const handleChangeVersionCreateValues = (patch: Partial<VersionFormValues>) => {
    setVersionCreateValues((prev) => (prev === null ? prev : { ...prev, ...patch }));

    for (const field of withPairedFields(Object.keys(patch))) {
      versionCreateWrite.clearFieldError(field);
      setVersionCreateFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSaveVersionCreate = () => {
    if (versionCreateValues === null) return;

    const errors = validateVersionForm(versionCreateValues);
    setVersionCreateFieldErrors(errors);

    // 화면에서 잡히는 오류는 서버로 보내지 않는다.
    if (Object.keys(errors).length > 0) return;

    versionCreateWrite.write(versionCreateValues);
  };

  const handleChangeVersionValues = (patch: Partial<VersionFormValues>) => {
    setVersionFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of withPairedFields(Object.keys(patch))) {
      guideWrite.clearFieldError(field);
      setVersionFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleReloadVersionDetail = () => {
    guideWrite.reset();
    setVersionFieldErrors({});
    setVersionFormState(null);
    void versionDetail.refetch();
  };

  /**
   * 라우팅은 **품목을 고른 뒤에만** 조회한다 — 계약이 `itemId`를 필수 쿼리로 두었다.
   * 지금 열려 있는 폼(등록 또는 수정)의 품목이 그 기준이다.
   */
  const activeValues = createValues ?? formState?.values ?? null;
  const activeItemId = Number(activeValues?.itemId ?? '') || null;

  const itemOptions = useItemOptions(activeItemId);
  const routingOptions = useRoutingOptions(activeItemId);

  /**
   * 선택 목록이 잘리거나 실패했다는 사실을 폼 위에 낸다.
   * 알리지 않으면 이름이 이유 없이 비어 보이고 사용자는 값이 사라진 줄 안다.
   */
  const optionsNotice = (() => {
    const lookups: LookupResult[] = [itemOptions, routingOptions];

    if (lookups.some((lookup) => lookup.isError)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  /**
   * 값을 고치는 중에 옛 오류가 남아 있으면 무엇을 고쳐야 하는지 알 수 없다.
   *
   * **품목을 바꾸면 라우팅 값을 비운다** — 다른 품목의 라우팅을 가리키면 안 된다.
   * 계약이 공정 개정 시 자동 승계를 정하지 않았고, 이슈도 「사용자가 다시 고른다」로 확정했다.
   */
  const withItemChangeRule = (patch: Partial<PlanFormValues>): Partial<PlanFormValues> =>
    'itemId' in patch ? { ...patch, routingId: '' } : patch;

  const clearFieldErrors = (
    patch: Partial<PlanFormValues>,
    setErrors: (updater: (prev: Record<string, string>) => Record<string, string>) => void,
    clearServerError: (field: string) => void,
  ) => {
    for (const field of Object.keys(patch)) {
      clearServerError(field);
      setErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const changePlanValues = (rawPatch: Partial<PlanFormValues>) => {
    const patch = withItemChangeRule(rawPatch);

    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );
    clearFieldErrors(patch, setPlanFieldErrors, planWrite.clearFieldError);
  };

  /* 자동으로 채운 라우팅(사용자 지시 2026-11-04) — 저장된 품목 그대로면 기준값도 맞춰, 창을 열기만 해도 고친 것으로 잡히지 않게 한다. */
  const refreshPlanRouting = (routingId: string) => {
    setFormState((prev) =>
      prev === null
        ? prev
        : {
            ...prev,
            values: { ...prev.values, routingId },
            baseline:
              prev.values.itemId === prev.baseline.itemId
                ? { ...prev.baseline, routingId }
                : prev.baseline,
          },
    );
  };

  const changeCreateValues = (rawPatch: Partial<PlanFormValues>) => {
    /*
     * OA 공장 계정의 등록 창에서 PQC 를 고르면 같은 창에 사업부 · 출력 양식 칸을 더 보인다(사용자 결정 · #260).
     * 다른 유형으로 돌리면 검사 기준 등록으로 돌아간다.
     */
    if (sheetForPqc && createMode === 'new' && rawPatch.inspectionTypeCode !== undefined) {
      setSheetBasics((prev) =>
        rawPatch.inspectionTypeCode === SHEET_TYPE
          ? (prev ?? {
              templateCode: '',
              templateName: '',
              itemId: null,
              itemLabel: '',
              businessUnitId: sheetScopeIds[0] ?? null,
              formLayoutCode: 'OP',
            })
          : null,
      );
    }
    const patch = withItemChangeRule(rawPatch);

    setCreateValues((prev) => (prev === null ? prev : { ...prev, ...patch }));
    clearFieldErrors(
      patch,
      setCreateFieldErrors,
      createMode === 'new' ? createWrite.clearFieldError : copyWrite.clearFieldError,
    );
  };

  /*
   * 기준 저장 — 버전 [수정]의 운영 조건(RoHS · 기본 생략 · 검사 수준)만 바뀐다. 유형 · 품목 · 기준명 · 기준코드는 화면에서 고칠 수
   * 없으므로(2026-12-07) 그 칸 검사로 막지 않는다 — 품목이 빈 옛 기준도 기본 생략 · RoHS 를 저장할 수 있게.
   */
  const handleSavePlan = () => {
    if (formState === null) return;

    setPlanFieldErrors({});
    planWrite.write({
      values: formState.values,
      level: isLevelDirty
        ? { ...activeLevelDraft, versionNo: currentLevel.data?.versionNo ?? null }
        : null,
    });
  };

  const handleSaveCreate = () => {
    if (createValues === null) return;

    const errors = validatePlanForm(createValues, true);
    setCreateFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    if (createMode === 'new') createWrite.write(createValues);
    else if (copySource?.versionId != null) copyWrite.write(createValues);
  };

  /**
   * 저장 충돌을 푸는 유일한 경로. 계약이 덮어쓰기 강제를 제공하지 않으므로
   * 최신 값을 받아 다시 입력하는 수밖에 없고, 입력한 내용은 사라진다.
   */
  const handleReloadPlanDetail = () => {
    planWrite.reset();
    setPlanFieldErrors({});
    setFormState(null);
    setLevelDraft(null);
    void planDetail.refetch();
    void currentLevel.refetch();
  };

  /* 목록 · 상세 머리의 품목 이름 — 보이는 품목만 상세로 푼다(#196). */
  const itemIds = [...plans.map((plan) => plan.itemId), planDetail.data?.inspectionPlan.itemId];
  const itemPartsOf = useItemNameParts(itemIds);
  const routingDisabledReason = activeItemId === null ? t.actionReasons.routingNeedsItem : null;

  const optionsFor = (lookup: LookupResult, selected: string) =>
    selectableOptions(lookup, selected);

  /*
   * 발행하면 새 버전이 선택돼 지금 버전을 떠난다 — 저장하지 않은 편집은 그때 사라진다.
   * 잃기 전에 먼저 막고 무엇을 하면 풀리는지 알린다.
   */
  /* 담아 둔 지시문은 「확정」이 저장하고 확정한다 — 확정을 막는 저장 전 편집에서는 뺀다. */
  const isDirtyExceptGuide =
    isPlanDirty || isLevelDirty || isVersionDirty || isItemsDirty || drawingDraft.isDirty;
  const isAnythingDirty = isDirtyExceptGuide || guideDraft !== null;

  /* 작성중 버전이 이미 있으면 새로 발행하지 않는다 — 서버는 막지 않아 화면이 먼저 막는다(사용자 지시 · #196). */
  const draftVersion = versions.find((version) => {
    const view = resolveVersionStatus(version.statusCode);
    return view.isRecognized && view.status === 'draft';
  });

  const newRevisionDisabledReason = isAnythingDirty
    ? t.actionReasons.newVersionBlockedByUnsaved
    : null;
  /* 작성중 버전이 있으면 발행 단추 대신 안내 문구만 둔다(사용자 지시 · #196). */
  const newRevisionNotice =
    draftVersion === undefined
      ? null
      : t.actionReasons.newVersionBlockedByDraft(draftVersion.planVersion);

  /**
   * 확정을 막는 사유. 서버가 최종 판정을 하지만(400 `STATE_LOCKED`·`LINE_REQUIRED`),
   * 화면이 먼저 막고 **무엇을 하면 풀리는지** 알린다.
   *
   * 항목 건수는 **서버가 준 목록**으로 센다. 저장하지 않은 초안으로 세면
   * 화면은 「1건 있음」인데 서버는 0건이라 확정이 400으로 거부된다.
   */
  const savedItemCount = itemSpecs.data?.items.length ?? 0;

  const confirmDisabledReason = ((): string | null => {
    if (versionStatus === null) return t.actionReasons.transitionNeedsVersion;
    if (!versionStatus.isEditable) return t.actionReasons.confirmNeedsDraft;
    /*
     * **항목 건수를 저장하지 않은 편집보다 먼저 본다.** 두 사유가 함께 참인 자리는
     * 「저장된 항목 0건 + 초안 1건」뿐이고, 거기서 사용자가 할 일은 그 초안을 저장하는 것이다 —
     * 항목 건수 사유가 그 행동을 직접 가리킨다. 반대로 두면 「저장된 건수로 센다」는 규칙이
     * 화면에 드러나지 않아, 초안으로 세는 잘못이 겉으로 같은 화면을 만든다.
     */
    if (savedItemCount === 0) return t.actionReasons.confirmNeedsItems;
    // 확정하면 되돌릴 수 없다 — 저장하지 않은 편집은 그 순간 영영 사라진다.
    if (isDirtyExceptGuide) return t.actionReasons.confirmBlockedByUnsaved;

    return null;
  })();

  /** 사용 중지는 확정된 버전에만 성립한다 — 계약이 그렇게 정했다. */
  const obsoleteDisabledReason = ((): string | null => {
    if (versionStatus === null) return t.actionReasons.transitionNeedsVersion;

    return versionStatus.status === 'confirmed' ? null : t.actionReasons.obsoleteNeedsConfirmed;
  })();

  /** 작성 취소는 작성중 버전에만 성립한다 — 확정된 버전은 사용 중지가 그 길이다. */
  const discardDisabledReason = ((): string | null => {
    if (versionStatus === null) return t.actionReasons.transitionNeedsVersion;

    return versionStatus.isEditable ? null : t.actionReasons.discardNeedsDraft;
  })();

  const isVersionTransitionRunning =
    confirmWrite.isSaving ||
    obsoleteWrite.isSaving ||
    reactivateWrite.isSaving ||
    discardWrite.isSaving;

  /** 수정 모드에서 바뀐 곳 수 — 항목 칸 · 더하고 뺀 줄 · 검사 조건 칸 · 지시문 · 도면. 순서만 바꿨으면 1. */
  const editChangedCount = ((): number => {
    if (!isEditing || itemDraftState === null || versionFormState === null) return 0;
    const itemFields: (keyof ItemDraft)[] = [
      'inspectionItemCode',
      'inspectionItemName',
      'dataTypeCode',
      'uomId',
      'targetValue',
      'lowerLimit',
      'upperLimit',
      'measurementCount',
      'inspectionMethodCode',
      'defaultInspectionEquipmentId',
      'requiredFlag',
      'automaticJudgment',
    ];
    const { drafts, baseline } = itemDraftState;
    let count = 0;
    for (const draft of drafts) {
      const base = baseline.find((each) => each.draftId === draft.draftId);
      if (base === undefined) {
        count += 1;
        continue;
      }
      /*
       * 기준값이 있으면 하한 · 상한은 기준값 ± 공차로 따라 움직인다 — 사용자가 친 칸(기준값 · 공차)만 센다(시안 B 「바뀐 칸 1」).
       * 기준값이 없으면 하한 · 상한이 곧 입력 칸이라 그대로 센다.
       */
      const follows = base.targetValue !== '' && draft.targetValue !== '';
      count += itemFields.filter((key) =>
        follows && (key === 'lowerLimit' || key === 'upperLimit')
          ? false
          : base[key] !== draft[key],
      ).length;
      if (follows) {
        if (tolPlusOf(base) !== tolPlusOf(draft)) count += 1;
        if (tolMinusOf(base) !== tolMinusOf(draft)) count += 1;
      }
    }
    count += baseline.filter(
      (base) => !drafts.some((draft) => draft.draftId === base.draftId),
    ).length;
    const versionFields = Object.keys(versionFormState.values) as (keyof VersionFormValues)[];
    count += versionFields.filter(
      (key) =>
        key !== 'guideText' && versionFormState.values[key] !== versionFormState.baseline[key],
    ).length;
    if (guideDraft !== null) count += 1;
    if (drawingDraft.isDirty) count += 1;
    if (isPlanDirty) count += 1;
    if (isLevelDirty) count += 1;
    return count === 0 && isEditDirty ? 1 : count;
  })();

  /** 수정 모드 [취소] · [임시 저장] — 제목 줄 오른쪽과 바닥 줄 두 곳(사용자 결정 2026-12-07 시안 B 그대로). */
  const renderEditButtons = (): ReactNode => (
    <>
      <div className="field-cell">
        <Button variant="outlined" disabled={isEditSaving} onClick={cancelEditing}>
          {messages.common.cancel}
        </Button>
      </div>
      <div className="field-cell">
        <Button
          variant="filled"
          loading={isEditSaving}
          disabled={isEditSaving}
          onClick={handleTempSave}
        >
          {t.actions.tempSave}
        </Button>
      </div>
    </>
  );

  /** 수정 모드 바닥 줄 — 왼쪽 「바뀐 칸 n — 노란 줄」, 오른쪽 [취소] · [임시 저장]. 확정은 저장한 뒤 읽기에서. */
  const renderEditActions = (): ReactNode => (
    <>
      {editChangedCount > 0 && (
        <span className="inspection-standard-edit-changed">
          {t.editMode.changed(editChangedCount)}
        </span>
      )}
      {renderEditButtons()}
    </>
  );

  const renderVersionTransitionActions = (): ReactNode =>
    isEditing ? (
      renderEditActions()
    ) : (
      <>
        {/* 작성 취소는 확정 앞에 둔다 — 주 동작(확정)이 줄 맨 끝(사용자 지시 · #196). 고칠 수 없는 버전(확정 · 폐기)에는 작성 취소를 두지 않는다 — 확정된 버전은 폐기가 그 길이다(사용자 지시 · #196). */}
        {versionStatus !== null && !versionStatus.isEditable ? null : discardDisabledReason ===
          null ? (
          <div className="field-cell">
            <Button
              variant="outlined"
              /* ✕ 아이콘을 단다(사용자 시안 · #196). */
              leadingIcon={<Icon name="close" size={18} />}
              disabled={isVersionTransitionRunning}
              onClick={() => {
                discardWrite.reset();
                setVersionTransition('discard');
              }}
            >
              {t.actions.discard}
            </Button>
          </div>
        ) : (
          <DisabledAction label={t.actions.discard} reason={discardDisabledReason} />
        )}

        {/* 「임시 저장」은 수정 모드 바닥 줄로 옮겼다(시안 B) — 읽기에서는 고친 것이 없다. */}

        {/* 고칠 수 없는 버전(확정 · 폐기)에는 확정을 두지 않는다 — 다시 확정할 일이 없다(사용자 지시 · #196). */}
        {versionStatus !== null && !versionStatus.isEditable ? null : confirmDisabledReason ===
          null ? (
          <div className="field-cell">
            {/* 확정은 이 줄의 주 동작 — 빨간 채운 단추(사용자 지시 · #196). */}
            <Button
              variant="filled"
              disabled={isVersionTransitionRunning}
              onClick={() => {
                confirmWrite.reset();
                setVersionTransition('confirm');
              }}
            >
              {t.actions.confirm}
            </Button>
          </div>
        ) : (
          <DisabledAction label={t.actions.confirm} reason={confirmDisabledReason} />
        )}

        {/* 작성중 버전에는 사용 중지를 두지 않는다 — 작성중은 「작성 취소」가 그 길이다(사용자 지시 · #196).
         * 사용 중지된 버전은 그 자리에 「재사용」을 둔다(omf-all-around#258). */}
        {versionStatus !== null && versionStatus.isEditable ? null : versionStatus?.status ===
          'obsolete' ? (
          <div className="field-cell">
            <Button
              variant="outlined"
              aria-label={t.actions.reactivateVersion}
              disabled={isVersionTransitionRunning}
              onClick={() => {
                reactivateWrite.reset();
                setVersionTransition('reactivate');
              }}
            >
              {t.actions.reactivate}
            </Button>
          </div>
        ) : obsoleteDisabledReason === null ? (
          <div className="field-cell">
            <Button
              variant="outlined"
              aria-label={t.actions.obsoleteVersion}
              disabled={isVersionTransitionRunning}
              onClick={() => {
                obsoleteWrite.reset();
                setVersionTransition('obsolete');
              }}
            >
              {t.actions.obsolete}
            </Button>
          </div>
        ) : (
          <DisabledAction label={t.actions.obsolete} reason={obsoleteDisabledReason} />
        )}

        {/* 버전 비교 · 변경 이력은 버전 고르기 줄로 옮겼다(#196). */}
      </>
    );

  /** 버전 고르기 줄 — 기준 상세 구획에 합친다(선택칸 + 「버전 목록」 창 · omf-all-around#196). */
  const renderVersionBar = (): ReactNode => (
    <VersionBar
      title={t.detail.title}
      {...(isEditing && versionDetail.data !== undefined
        ? {
            editing: {
              label: t.editMode.chip(versionDetail.data.inspectionPlanVersion.planVersion),
              actions: renderEditButtons(),
            },
          }
        : {})}
      onCompare={versions.length >= 2 ? () => setIsCompareOpen(true) : undefined}
      isListOpen={isVersionListOpen}
      onListOpenChange={setIsVersionListOpen}
      /* [수정] — 작성중 버전에서만(사용자 결정 2026-12-07 시안 B). 수정 중이면 그 자리에 「수정 중」 라벨. */
      versionActions={
        versionStatus?.isEditable === true && versionCreateValues === null ? (
          isEditing ? (
            <Chip variant="status" size="sm" status="warning">
              {t.editMode.editing}
            </Chip>
          ) : (
            <Button
              variant="outlined"
              leadingIcon={<Icon name="edit" size={18} />}
              onClick={() => void startEditing()}
            >
              {t.editMode.start}
            </Button>
          )
        ) : undefined
      }
      onHistory={historyVersionId !== null ? () => setIsHistoryOpen(true) : undefined}
      versions={versions}
      isLoading={versionList.isPending}
      isPlanSelected={selectedPlanId !== null}
      selectedVersionId={selectedVersionId}
      onSelect={(inspectionPlanVersionId) =>
        guardMove(() => handleSelectVersion(inspectionPlanVersionId))
      }
      loadError={
        versionList.isError ? (
          <LoadErrorBanner error={versionList.error} onRetry={() => void versionList.refetch()} />
        ) : null
      }
      newRevisionDisabledReason={newRevisionDisabledReason}
      newRevisionNotice={newRevisionNotice}
      isCreating={versionCreateValues !== null}
      isPublishing={newRevisionWrite.isSaving}
      onNewRevision={() => {
        newRevisionWrite.write();
      }}
      onCreateVersion={() => {
        resetVersionEditing();
        setVersionCreateValues(emptyVersionFormValues());
      }}
      /* 등록·발행에는 저장 충돌이 없다 — 「최신 불러오기」를 낼 자리가 아니다. */
      banner={
        <>
          <PlanActionBanner error={versionCreateWrite.error} />
          <PlanActionBanner error={newRevisionWrite.error} />
        </>
      }
    />
  );

  /**
   * 우 상단 편집 칸. 상세를 받지 못한 상태에서 빈 폼을 보이면 사용자가 그것을 자료로 읽는다 —
   * 선택 전·불러오는 중·실패를 각각 다른 화면으로 낸다.
   */
  /** 「기준 추가」 창 — 등록 폼을 팝업으로 연다(사용자 지시 · #208). 취소 · 닫기는 입력을 버린다. */
  const renderPlanCreateDialog = (): ReactNode => {
    if (createValues === null) return null;

    const closeCreate = () => {
      createWrite.reset();
      copyWrite.reset();
      setCreateValues(null);
      setCreateFieldErrors({});
      setCreateMode('new');
      setCopySource(null);
      setSheetBasics(null);
      createSeed.current = null;
    };

    /* 등록 방식을 바꾸면 폼을 새로 — 복사로 채운 값이 새로 만들기에 남지 않게. */
    const changeMode = (mode: PlanCreateMode) => {
      createWrite.reset();
      copyWrite.reset();
      setCreateFieldErrors({});
      setSheetBasics(null);
      setCopySource(null);
      setCreateMode(mode);
      setCreateValues(createSeed.current ?? emptyPlanFormValues());
    };

    /* 원본 기준을 고르면 그 값으로 폼을 채운다 — 기준 코드는 유일해야 하고 품목 · 라우팅은 새로 고르므로 비운다(#255). */
    const pickCopyPlan = (plan: InspectionPlan) => {
      copyWrite.reset();
      setCreateFieldErrors({});
      setCopySource({ planId: plan.inspectionPlanId, versionId: null, version: null });
      setCreateValues({
        ...planToFormValues(plan),
        inspectionPlanCode: '',
        /* OA 공장 계정은 일반 PQC 기준을 짓지 않는다 — 유형을 다시 고르게 비운다(#255). */
        ...(sheetForPqc && plan.inspectionTypeCode === SHEET_TYPE
          ? { inspectionTypeCode: '' }
          : {}),
        itemId: '',
        routingId: '',
      });
    };

    /*
     * PQC 를 고른 OA 계정 — 「기준 추가」는 검사 기준을 짓지 않고 검사표 기준 화면으로 넘어가 이 값으로 새 편집을 연다.
     * 검사표 기준은 그 화면의 「저장」에서 등록된다(#260).
     */
    const sheet = sheetBasics;
    const startSheet = () => {
      if (sheet === null || createValues.itemId === '') return;
      const basics: TemplateBasics = {
        ...sheet,
        templateCode: createValues.inspectionPlanCode.trim(),
        templateName: createValues.inspectionPlanName.trim(),
        itemId: Number(createValues.itemId),
      };
      closeCreate();
      setSearchParams(new URLSearchParams({ type: SHEET_TYPE }), {
        state: { sheetBasics: basics },
      });
    };

    /* 복사 창은 같은 등록 폼을 쓰고 저장만 복사 경로로 보낸다(omf-all-around#255). */
    const write = createMode === 'new' ? createWrite : copyWrite;
    const copyVersion = copySource?.version ?? null;

    return (
      <Dialog
        className="dialog-icon-add"
        open
        size="lg"
        closeOnBackdropClick={false}
        showCloseButton={false}
        /*
         * 복사 안내는 제목 옆 ⓘ — 마우스를 올리면 뜬다(omf-all-around#360). 본문은 등록 폼이라 붙일 머리가 없다.
         * 창 이름은 `aria-labelledby` 로 제목 글자만 읽힌다.
         */
        title={
          createMode === 'new' ? (
            t.detail.createTitle
          ) : (
            <span className="inspection-standard-dialog-title-tip">
              <span id={copyTitleId}>{t.detail.copyTitle}</span>
              {copyVersion !== null && <InfoTip text={t.detail.copyNote(copyVersion)} />}
            </span>
          )
        }
        {...(createMode === 'new' ? {} : { 'aria-labelledby': copyTitleId })}
        onClose={closeCreate}
      >
        <PlanCopySource
          mode={createMode}
          onModeChange={changeMode}
          plant={plant}
          planId={copySource?.planId ?? null}
          versionId={copySource?.versionId ?? null}
          onPickPlan={pickCopyPlan}
          onPickVersion={(version) =>
            setCopySource((prev) =>
              prev === null
                ? prev
                : {
                    ...prev,
                    versionId: version.inspectionPlanVersionId,
                    version: version.planVersion,
                  },
            )
          }
          disabled={write.isSaving}
        />
        <PlanPane
          embedded
          mode="create"
          plan={null}
          values={createValues}
          /* 새 기준은 PQC 를 고르면 검사표 기준으로 넘어가 그대로 두고, 복사는 PQC 를 뺀다(#255). */
          typeOptions={createMode === 'new' ? INSPECTION_TYPE_OPTIONS : planTypeOptions}
          onChange={changeCreateValues}
          fieldErrors={{ ...write.fieldErrors, ...createFieldErrors }}
          /* 첫 등록에는 저장 충돌이 없다 — 「최신 불러오기」를 낼 자리가 아니다. */
          banner={<SaveErrorBanner error={write.error} />}
          optionsNotice={optionsNotice}
          itemOptions={optionsFor(itemOptions, createValues.itemId)}
          routingRevisions={routingOptions.revisions}
          autoRoutingId={routingOptions.autoRoutingId}
          routingDisabledReason={routingDisabledReason}
          // 새로 짓는 코드는 잠길 이유가 없다. editability는 이미 있는 자원의 판정이다.
          codeLockReason={null}
          isDirty={copySource !== null || !isSamePlanValues(createValues, emptyPlanFormValues())}
          canSave={
            (createMode === 'new' || copySource?.versionId != null) &&
            createValues.inspectionPlanName.trim() !== '' &&
            createValues.inspectionTypeCode !== '' &&
            (sheet === null || (createValues.itemId !== '' && sheetScopeIds.length > 0))
          }
          isSaving={write.isSaving}
          onSave={sheet === null ? handleSaveCreate : startSheet}
          onCancel={closeCreate}
          {...(sheet === null
            ? {}
            : {
                sheetFields: (
                  <SheetBasicsFields
                    values={sheet}
                    onChange={(patch) =>
                      setSheetBasics((prev) => (prev === null ? prev : { ...prev, ...patch }))
                    }
                    businessUnitIds={sheetScopeIds}
                  />
                ),
                onItemChange: (item: { itemCode: string; itemName: string }) =>
                  setSheetBasics((prev) =>
                    prev === null
                      ? prev
                      : { ...prev, itemLabel: `${item.itemName} (${item.itemCode})` },
                  ),
              })}
        />
      </Dialog>
    );
  };

  const renderPlanPane = () => {
    if (selectedPlanId === null) {
      return (
        <section className="pane" aria-label={t.panes.planForm}>
          {/* 둥근 바탕 위 아이콘 · 제목 · 설명(사용자 시안 · #196). */}
          <EmptyState
            size="sm"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="assignment" size={20} />
              </span>
            }
            title={t.empty.detailNotSelectedTitle}
            description={t.empty.detailNotSelectedDescription}
          />
        </section>
      );
    }

    if (planDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.planForm}>
          <LoadErrorBanner error={planDetail.error} onRetry={() => void planDetail.refetch()} />
        </section>
      );
    }

    if (planDetail.data === undefined || formState === null) {
      return (
        <section className="pane" aria-label={t.panes.planForm}>
          <div role="status" aria-label={t.loading.planDetail}>
            <SkeletonText lines={5} />
          </div>
        </section>
      );
    }

    /*
     * 검사 기준 상세 카드(omf-all-around#196 · 사용자 결정 2026-12-07 안 A + 안 B 띠) — 제목 · 버전 띠 / 기본 정보(고칠 수 없음) /
     * 운영 조건 / 검사 항목 · 도면 · 지시문.
     */
    return (
      <section className="pane inspection-standard-detail-card" aria-label={t.detail.title}>
        {/* 제목과 버전 띠를 하나로(사용자 결정 2026-12-07 안 B) — 수정 중이면 같은 띠에 「버전 n 수정 중」 · [취소] · [임시 저장]. */}
        {renderVersionBar()}
        <PlanDetailHead
          plan={planDetail.data.inspectionPlan}
          itemParts={itemPartsOf(planDetail.data.inspectionPlan.itemId)}
          routingRevision={routingOptions.revisions.find(
            (revision) =>
              revision.routingId === String(planDetail.data.inspectionPlan.routingId ?? ''),
          )}
        />
        {renderOperatingConditions()}

        {/*
         * 버전 구획 — 탭 없이 한 장(사용자 결정 2026-12-07 시안 B · dx-vina 검사 기준서처럼 위에서 아래로).
         */}
        <div className={`inspection-standard-version-card${isEditing ? ' is-editing' : ''}`}>
          {renderVersionBody()}
        </div>

        {isLevelHistoryOpen && historyLevelItemId !== null && (
          <Dialog
            open
            size="lg"
            title={t.itemLevel.historyTitle}
            showCloseButton={false}
            onClose={() => setIsLevelHistoryOpen(false)}
            footer={
              <Button variant="outlined" onClick={() => setIsLevelHistoryOpen(false)}>
                {messages.common.close}
              </Button>
            }
          >
            <section aria-label={t.itemLevel.historyTitle}>
              <ItemLevelHistoryTable key={historyLevelItemId} itemId={historyLevelItemId} />
            </section>
          </Dialog>
        )}

        {isHistoryOpen && historyVersionId !== null && (
          /*
           * 종전 「이력」 탭 내용을 창으로(사용자 지시 · #258). 검사 수준 이력은 아래 카드 「검사 수준 변경 이력」 탭 한 곳에서만
           * 본다(사용자 지시 · omf-all-around#357).
           */
          <Dialog
            open
            size="lg"
            /* 「최근 1년」 라벨은 제목 줄에(사용자 지시 · #258). 검사 기준 이력에만 걸린다. */
            title={
              <span className="inspection-standard-dialog-title">
                {t.versionSection.history}
                <span className="inspection-standard-dialog-title-chips">
                  <Chip variant="status" size="sm" status="idle">
                    {t.history.range}
                  </Chip>
                </span>
              </span>
            }
            showCloseButton={false}
            onClose={closeHistory}
            footer={
              <Button variant="outlined" onClick={closeHistory}>
                {messages.common.close}
              </Button>
            }
          >
            <VersionHistoryTable
              inspectionPlanVersionId={historyVersionId}
              labels={compareLabels}
            />
          </Dialog>
        )}
      </section>
    );
  };

  /**
   * 카드의 버전 아래 내용 — 첫 버전 등록 폼 / 고르기 전 안내 / 고른 버전의 요약과 탭(#196).
   * 버전 상세를 못 받았거나 받는 중이면 종전 버전 정보 칸이 그 상태를 낸다.
   */
  /**
   * 「운영 조건」(사용자 결정 2026-12-07) — 첫 줄은 기준 단위(검사 수준 · 기본 생략 · 사용 유무), 다음 줄은 고른 버전의 판정 수 · AQL.
   * 둘 다 버전 띠 [수정](작성중 버전)에서 고치고 [임시 저장]이 함께 저장한다 — 운영 조건 제목 줄 [수정]은 걷었다(사용자 지시 2026-12-07).
   */
  const renderOperatingConditions = (): ReactNode => {
    if (planDetail.data === undefined || formState === null) return null;
    const plan = planDetail.data.inspectionPlan;
    const showAql = plan.inspectionTypeCode === 'IQC';
    const busy = isEditing;
    const planCells = planConditionCells({
      levelItemId: plan.inspectionTypeCode === 'IQC' && plan.itemId != null ? plan.itemId : null,
      onLevelHistory: () => setIsLevelHistoryOpen(true),
      defaultSkip: formState.values.defaultSkip,
      isActive: plan.isActive,
      rohsFlag: formState.values.rohsFlag,
      /* 사용 유무 칸 안 「사용 중지」 · 「다시 사용」(안 S2) — 무엇을 고치는 중이면 두지 않는다. */
      ...(busy
        ? {}
        : {
            onToggleActive: () => {
              if (plan.isActive) {
                deactivateWrite.reset();
                setPlanAction('deactivate');
              } else {
                activateWrite.reset();
                setPlanAction('activate');
              }
            },
          }),
      isTogglingActive: deactivateWrite.isSaving || activateWrite.isSaving,
      ...(isEditing
        ? {
            edit: {
              level:
                levelItemId === null
                  ? null
                  : {
                      current: currentLevel.data ?? null,
                      status: currentLevel.isSuccess
                        ? ('ready' as const)
                        : currentLevel.isError
                          ? ('error' as const)
                          : ('pending' as const),
                      canEdit: canEditLevel,
                      draft: activeLevelDraft,
                      onChange: (next: LevelDraft | null) => {
                        planWrite.clearFieldError('inspectionLevelCode');
                        planWrite.clearFieldError('inspectionLevelReason');
                        setLevelDraft(next);
                      },
                    },
              onDefaultSkip: (defaultSkip: boolean) => changePlanValues({ defaultSkip }),
              onRohs: (rohsFlag: boolean) => changePlanValues({ rohsFlag }),
              fieldErrors: { ...planWrite.fieldErrors, ...planFieldErrors },
            },
          }
        : {}),
    });

    const versionReady =
      versionCreateValues === null &&
      versionDetail.data !== undefined &&
      versionFormState !== null &&
      versionStatus !== null;
    const versionEdit =
      versionReady && isEditing
        ? versionConditionEditCells({
            values: versionFormState.values,
            baseline: versionFormState.baseline,
            onChange: handleChangeVersionValues,
            fieldErrors: { ...guideWrite.fieldErrors, ...versionFieldErrors },
            showAql,
          })
        : null;
    const versionCells =
      versionEdit !== null
        ? versionEdit.cells
        : versionReady
          ? versionSummaryCells(versionFormState.baseline)
          : [];
    /* 「필수 입력 항목입니다」처럼 칸 이름이 없는 문구는 어느 칸인지 앞에 붙인다. */
    const planFieldLabels: Record<string, string> = {
      inspectionLevelCode: t.itemLevel.label,
      inspectionLevelReason: t.itemLevel.reason,
      defaultSkip: t.detail.defaultSkipLabel,
      rohsFlag: t.detail.rohsLabel,
    };
    const planErrorLines = isEditing
      ? Object.entries({ ...planWrite.fieldErrors, ...planFieldErrors }).map(([key, text]) => ({
          key,
          text:
            text === t.validation.required && planFieldLabels[key] !== undefined
              ? `${planFieldLabels[key]} — ${text}`
              : text,
        }))
      : [];

    return (
      <OperatingConditions
        /*
         * 기본 생략 · 사용 유무 · RoHS · 검사 조건 · 시료 수를 한 줄에(값이 짧다 · 사용자 지시 2026-12-07). IQC 품목 기준의
         * 검사 수준(바꾸면 사유)은 맨 뒤 — 폭이 모자라면 다음 줄로 꺾인다(app.css `.inspection-standard-conditions`).
         */
        cells={[
          ...planCells.filter((cell) => !LEVEL_CELL_KEYS.has(cell.key)),
          ...versionCells,
          ...planCells.filter((cell) => LEVEL_CELL_KEYS.has(cell.key)),
        ]}
        isEditing={busy}
        {...(isEditing ? { ariaLabel: t.panes.versionForm } : {})}
        banner={
          <>
            {isEditing && (
              <PlanActionBanner error={guideWrite.error} onReload={handleReloadVersionDetail} />
            )}
            {isEditing && (
              <SaveErrorBanner error={planWrite.error} onReload={handleReloadPlanDetail} />
            )}
          </>
        }
        errorLines={[...planErrorLines, ...(versionEdit?.errorLines ?? [])]}
      />
    );
  };

  const renderVersionBody = (): ReactNode => {
    if (versionCreateValues !== null) return renderVersionFormPane();

    if (selectedVersionId === null) {
      return (
        <EmptyState
          size="sm"
          /* 둥근 바탕 위 아이콘 · 제목 · 설명 — 「검사 기준을 선택해 주세요」와 같은 모양(사용자 시안 · #196). */
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="layers" size={20} />
            </span>
          }
          title={t.empty.versionNotSelected}
          description={t.empty.versionNotSelectedDescription}
        />
      );
    }

    if (versionDetail.data === undefined || versionFormState === null || versionStatus === null) {
      return renderVersionFormPane();
    }

    return (
      <>
        {renderVersionSettings()}

        {/* 바닥 줄 오른쪽 — 작성 취소 · 확정 / 사용 중지 / 재사용(사용자 시안 · #258). */}
        <div className="inspection-standard-version-actions inspection-standard-version-footer">
          {renderVersionTransitionActions()}
        </div>

        {isCompareOpen && renderCompareDialog()}
      </>
    );
  };

  /**
   * 「버전별 설정」(사용자 시안 · omf-all-around#258) — 검사 항목 · 검사 도면 · 검사 지시문 세 줄.
   * 항목 · 도면은 줄을 펼쳐 종전 탭 내용을 보이고, 지시문은 화면 언어의 문구 한 칸만 보이고 고친다(#252).
   */
  const renderVersionSettings = (): ReactNode => {
    if (versionStatus === null || versionFormState === null) return null;
    /* 고치는 일은 수정 모드에서만(시안 B) — 읽기에는 추가 · 수정 · 삭제 · 순서 단추가 없다. */
    const isEditable = versionStatus.isEditable && isEditing;
    const baselineGuide = versionFormState.baseline.guideText;

    return (
      /* 「버전별 설정」 제목 글은 두지 않는다(사용자 지시 · #258) — 구획 이름은 화면 낭독기에만. */
      <section
        className="inspection-standard-version-settings"
        aria-label={t.versionSection.settingsTitle}
      >
        <div className="inspection-standard-setting-list">
          {/* 검사 항목은 카드 테두리 없이 — 표 상자 테두리만 남긴다(사용자 지시 2026-11-27). */}
          {/* 줄 더하기는 제목 줄 오른쪽 「+ 항목」 — 목록 「+ 기준」과 같은 단추(사용자 지시 2026-12-07). 빈 줄을 표 끝에 더한다. */}
          <VersionSettingRow
            plain
            title={t.versionSection.tabItems}
            summary={t.versionSection.rowItemsCount(itemDrafts.length)}
            {...(isEditable
              ? {
                  action: (
                    <ListAddButton
                      label={t.actions.addItemTarget}
                      className="inspection-standard-setting-add"
                      onClick={handleAddItem}
                    />
                  ),
                }
              : {})}
          >
            {renderItemPane()}
          </VersionSettingRow>
          {/*
           * 검사 도면은 폭을 꽉 채워 바로 읽고, 검사 지시문은 그 아래(사용자 결정 2026-12-07 시안 B · dx-vina 기준 이미지). 종전에는
           * 지시문 · 도면을 좌우 반반 카드로 두었다(#258).
           */}
          {selectedVersionId !== null && (
            /* 버전을 옮기면 보던 자리 · 파일 오류를 새로 시작한다. */
            <VersionDrawings
              key={selectedVersionId}
              drawings={versionDrawings}
              draft={drawingDraft}
              isEditable={isEditable}
            />
          )}
          <VersionGuideRow
            values={
              guideDraft === null
                ? versionFormState.baseline
                : { ...versionFormState.baseline, guideText: guideDraft }
            }
            /* 저장된 글과 같아지면 고친 것이 없다. 저장 실패는 검사 조건 칸 위 한 곳에서 알린다. */
            {...(isEditable
              ? {
                  edit: {
                    onChange: (text: string) =>
                      setGuideDraft(text.trim() === baselineGuide.trim() ? null : text),
                  },
                }
              : {})}
          />
        </div>
      </section>
    );
  };

  /*
   * 수정 모드 [취소] — 고친 것을 모두 버리고 읽기로 돌아간다(검사 조건 · 지시문 · 항목 · 도면). 보이지 않는 미저장 편집이 남으면
   * 확정 · 신규 버전 발행이 이유 모르게 막힌다.
   */
  /*
   * 버전 [수정] — 기준 상세를 다시 받은 뒤 연다. 라우팅 화면 「검사 관리」 저장이 기본 생략을 바꿀 수 있어 옛 잠금 토큰으로 막히지
   * 않게, 그리고 받는 도중 고친 RoHS · 기본 생략이 새로 온 상세로 덮이지 않게(먼저 받고 연다).
   */
  const startEditing = async (): Promise<void> => {
    await planDetail.refetch();
    setIsEditing(true);
  };

  const cancelEditing = (): void => {
    guideWrite.reset();
    itemsWrite.reset();
    setVersionFieldErrors({});
    setVersionFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setGuideDraft(null);
    setItemDraftState((prev) => (prev === null ? prev : { ...prev, drafts: prev.baseline }));
    drawingDraft.reset();
    setShowItemErrors(false);
    setExitAfterSave(false);
    /* 운영 조건의 검사 수준 · 기본 생략 · RoHS 도 버린다. */
    setLevelDraft(null);
    planWrite.reset();
    setPlanFieldErrors({});
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setIsEditing(false);
  };

  /**
   * 우 중단 편집 칸. 상세를 받지 못한 상태에서 빈 폼을 보이면 사용자가 그것을 자료로 읽는다 —
   * 선택 전·불러오는 중·실패를 각각 다른 화면으로 낸다.
   */
  const renderVersionFormPane = (): ReactNode => {
    if (versionCreateValues !== null) {
      return (
        <VersionFormPane
          mode="create"
          // 판 번호와 상태는 서버가 채운다 — 없는 값을 미리 지어내 보이지 않는다.
          planVersion={null}
          status={null}
          values={versionCreateValues}
          onChange={handleChangeVersionCreateValues}
          fieldErrors={{ ...versionCreateWrite.fieldErrors, ...versionCreateFieldErrors }}
          /* 첫 등록에는 저장 충돌이 없다 — 「최신 불러오기」를 낼 자리가 아니다. */
          banner={<PlanActionBanner error={versionCreateWrite.error} />}
          isDirty={!isSameVersionValues(versionCreateValues, emptyVersionFormValues())}
          isSaving={versionCreateWrite.isSaving}
          onSave={handleSaveVersionCreate}
          onCancel={resetVersionEditing}
          showAql={planDetail.data?.inspectionPlan.inspectionTypeCode === 'IQC'}
          /* 아직 없는 버전에는 전이할 대상이 없다 — 쓸 수 없는 단추는 두지 않는다(사용자 지시 · #208). */
        />
      );
    }

    if (selectedPlanId === null) return null;

    if (selectedVersionId === null) {
      return (
        <section className="pane" aria-label={t.panes.versionForm}>
          <EmptyState
            size="sm"
            /* 둥근 바탕 위 아이콘 · 제목 · 설명 — 「검사 기준을 선택해 주세요」와 같은 모양(사용자 시안 · #196). */
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="layers" size={20} />
              </span>
            }
            title={t.empty.versionNotSelected}
            description={t.empty.versionNotSelectedDescription}
          />
        </section>
      );
    }

    if (versionDetail.isError) {
      return (
        <section className="pane" aria-label={t.panes.versionForm}>
          <LoadErrorBanner
            error={versionDetail.error}
            onRetry={() => void versionDetail.refetch()}
          />
        </section>
      );
    }

    if (versionDetail.data === undefined || versionFormState === null) {
      return (
        <section className="pane" aria-label={t.panes.versionForm}>
          <div role="status" aria-label={t.loading.versionDetail}>
            <SkeletonText lines={5} />
          </div>
        </section>
      );
    }

    /* 받은 버전의 칸은 상세(검사 조건 표 · 수정 모드)가 그린다 — 여기는 받기 전 · 실패 · 첫 등록만. */
    return null;
  };

  /** 단위 id를 사람이 읽는 이름 또는 조회 상태로 옮긴다. */
  const uomLabelOf = (uomId: string): string =>
    selectableOptions(uomOptions, uomId).find((option) => option.value === uomId)?.label ??
    lookupDisplayLabel(uomOptions, uomId);

  /** 선택 목록에서 코드의 이름을 찾는다 — 목록에 없으면 조회 상태(불러오는 중 · 알 수 없음)를 낸다. */
  const lookupLabelOf = (lookup: LookupResult, value: string): string =>
    selectableOptions(lookup, value).find((option) => option.value === value)?.label ??
    lookupDisplayLabel(lookup, value);

  /** 버전 비교 · 변경 이력이 코드 · id 를 이름으로 푸는 길(#196). */
  const compareLabels: CompareLabels = {
    samplingMethod: (code) =>
      ensureOption(SAMPLING_METHOD_OPTIONS, code).find((option) => option.value === code)?.label ??
      code,
    inspectionFrequency: (code) => lookupLabelOf(inspectionFrequencyOptions, code),
    frequencyIntervalUom: (code) => lookupLabelOf(frequencyIntervalUomOptions, code),
    dataType: (code) => dataTypeLabelOf(code),
    uom: (uomId) => uomLabelOf(uomId),
    inspectionMethod: (code) => lookupLabelOf(inspectionMethodOptions, code),
    equipment: (id) => lookupLabelOf(equipmentOptions, id),
  };

  /**
   * 버전 비교 창(#196). 처음에는 지금 고른 버전을 「비교 버전」, 그 바로 이전 버전을 「기준 버전」으로 둔다 —
   * 목록은 최신이 위라 바로 아래 줄이 이전 버전이다. 고른 버전이 없으면 가장 최신 둘을 견준다.
   */
  const renderCompareDialog = (): ReactNode => {
    const targetIndex = Math.max(
      0,
      versions.findIndex((version) => version.inspectionPlanVersionId === selectedVersionId),
    );
    const baseIndex = targetIndex + 1 < versions.length ? targetIndex + 1 : targetIndex - 1;
    const target = versions[targetIndex];
    const base = versions[baseIndex];
    if (target === undefined || base === undefined) return null;

    return (
      <VersionCompareDialog
        versions={versions}
        initialBaseId={base.inspectionPlanVersionId}
        initialTargetId={target.inspectionPlanVersionId}
        labels={compareLabels}
        onClose={() => setIsCompareOpen(false)}
      />
    );
  };

  /** 검사값 유형 코드를 공통코드 이름으로 옮긴다 — 단위와 같은 방식(#196). */
  const dataTypeLabelOf = (dataTypeCode: string): string =>
    selectableOptions(dataTypeOptions, dataTypeCode).find((option) => option.value === dataTypeCode)
      ?.label ?? lookupDisplayLabel(dataTypeOptions, dataTypeCode);

  /**
   * 검사 항목이 쓰는 선택 목록이 잘리거나 실패했다는 사실을 표 위에 낸다.
   * 알리지 않으면 단위 이름이 이유 없이 비어 보이고 사용자는 값이 사라진 줄 안다.
   */
  const itemOptionsNotice = (() => {
    const lookups: LookupResult[] = [
      uomOptions,
      equipmentOptions,
      dataTypeOptions,
      inspectionMethodOptions,
    ];

    if (lookups.some((lookup) => lookup.isError)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (lookups.some((lookup) => lookup.truncated)) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  })();

  /** 검사 항목 구획. 버전 등록 폼이 열려 있는 동안에는 붙일 버전이 없어 내지 않는다. */
  const renderItemPane = (): ReactNode => {
    if (selectedPlanId === null || versionCreateValues !== null) return null;

    return (
      <ItemPane
        drafts={itemDrafts}
        uomLabel={uomLabelOf}
        dataTypeLabel={dataTypeLabelOf}
        isLoading={itemSpecs.isPending}
        isVersionSelected={selectedVersionId !== null}
        loadError={
          itemSpecs.isError ? (
            <LoadErrorBanner error={itemSpecs.error} onRetry={() => void itemSpecs.refetch()} />
          ) : null
        }
        optionsNotice={itemOptionsNotice}
        isEditable={versionStatus?.isEditable === true && isEditing}
        /* 전체 치환에는 409가 없다(계약 실측) — 「최신 불러오기」를 낼 자리가 아니다. */
        banner={
          <>
            <PlanActionBanner error={itemsWrite.error} />
            {showItemErrors && hasInvalidItemDraft(itemDrafts) && (
              <AlertBanner variant="error">{t.editMode.invalid}</AlertBanner>
            )}
          </>
        }
        {...(versionStatus?.isEditable === true && isEditing && itemDraftState !== null
          ? {
              inlineEdit: {
                baseline: itemDraftState.baseline,
                showErrors: showItemErrors,
                errorsOf: (draft: ItemDraft) => validateItemDraft(draft, itemDrafts),
                /* 기준값이 하한 · 상한 밖이면 경고만 — 저장은 막지 않는다(계약 A-9 ⓑ). */
                warningsOf: warnItemDraft,
                onChange: (draftId: string, patch: Partial<ItemDraft>) =>
                  changeItemDrafts((drafts) =>
                    drafts.map((draft) =>
                      draft.draftId === draftId ? { ...draft, ...patch } : draft,
                    ),
                  ),
                options: {
                  dataType: (value: string) => optionsFor(dataTypeOptions, value),
                  /*
                   * 단위는 코드만(「MM」) — 「MM · 밀리미터」면 좁은 칸에서 잘렸다. 펼친 목록도 같은 글. 소문자 · 제곱은 위 첨자(m²)로
                   * 적는다(사용자 지시 2026-12-07).
                   */
                  uom: (value: string) =>
                    optionsFor(uomOptions, value).map((option) => ({
                      ...option,
                      label: displayUom(option.label.split(' · ')[0] ?? option.label),
                    })),
                  method: (value: string) => optionsFor(inspectionMethodOptions, value),
                },
              },
            }
          : {})}
        onRemove={(draftId) => {
          changeItemDrafts((drafts) => removeItemDraft(drafts, draftId));
        }}
        /* 순서 이동은 초안만 바꾼다. 여기서 서버를 부르지 않는다(공유계약 A-5). */
        onReorder={(from, to) => {
          changeItemDrafts((drafts) => moveItemDraft(drafts, from, to));
        }}
      />
    );
  };

  return (
    <>
      <LeaveGuard
        when={isAnythingDirty}
        watchedParams={EDIT_TARGET_PARAMS}
        bypassRef={confirmedMoveRef}
      />
      {pendingMove !== null && (
        <DiscardDialog
          onStay={() => setPendingMove(null)}
          onLeave={() => {
            const move = pendingMove;
            setPendingMove(null);
            confirmedMoveRef.current = true;
            move();
          }}
        />
      )}
      {/* 조회 조건 — 검사 조회·판정처럼 목록과 다른 카드에 둔다. */}
      <section ref={aboveRef} className="pane inspection-standard-search" role="search">
        <PlanFilterBar
          appliedFilters={filters}
          sheetTypeCode={sheetForPqc ? SHEET_TYPE : null}
          onApplyFilters={applyFilters}
          /* 조회 · 초기화 뒤 구분선 너머에 엑셀 올리기 · 기준 추가(사용자 시안 · #196). 엑셀 올리기는 올리기 창을 연다(#199). */
          actions={
            /* 표 아이콘 · 이름을 단 테두리 단추(사용자 시안 · #196). 한 건 추가는 목록 제목 줄 「+ 기준」(사용자 결정 2026-12-05). */
            <Button
              variant="outlined"
              leadingIcon={<Icon name="table_chart" size={18} />}
              disabled={importProgress !== null}
              onClick={() => setImportState({ files: [], outcomes: [] })}
            >
              {t.actions.excelUpload}
            </Button>
          }
        />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-standard-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <PlanListPane
          head={
            <PaneListHead
              title={t.panes.plan}
              collapse={{ ...listCollapse, count: planList.data?.page.total }}
              action={
                <ListAddButton
                  label={t.actions.addPlanTarget}
                  disabled={createValues !== null}
                  onClick={() =>
                    guardMove(() => {
                      resetPlanEditing();
                      setCreateValues(emptyPlanFormValues());
                    })
                  }
                />
              }
            />
          }
          itemPartsOf={itemPartsOf}
          versionStatusOf={latestVersionStatusOf}
          plans={plans}
          isLoading={planList.isPending}
          appliedFilters={filters}
          onApplyFilters={applyFilters}
          pageView={pageView}
          pageMeta={planList.data?.page ?? { page, size: pageSize, total: 0 }}
          onChangePageSize={changePageSize}
          onChangePage={changePage}
          selectedPlanId={selectedPlanId}
          /* 골라도 목록은 그대로 둔다 — 접기는 사용자가 「목록 접기」로만(#350 사용자 지시). */
          onSelect={(inspectionPlanId) => guardMove(() => handleSelectPlan(inspectionPlanId))}
          loadError={
            planList.isError ? (
              <LoadErrorBanner error={planList.error} onRetry={() => void planList.refetch()} />
            ) : null
          }
        />

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: planList.data?.page.total }}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <div className="inspection-standard-detail">
          {/* 버전 고르기 — 선택칸 + 「버전 목록」 창(신규 버전 발행 · 닫기). 기준을 고른 뒤에만 선다(#196). */}
          {renderPlanPane()}
        </div>
      </div>

      {renderPlanCreateDialog()}

      {/*
       * 창은 열 때만 붙인다 — 닫힌 창을 남겨 두면 지난 값이 그대로 살아 있다.
       * 되돌릴 수 없는 액션이라 확인을 한 단계 두고, **실패해도 창을 닫지 않는다** —
       * 닫으면 사용자는 무엇이 막았는지 모른 채 같은 버튼을 다시 누른다.
       */}
      {planAction !== null && (
        <PlanActionDialog
          open
          kind={planAction}
          onClose={() => {
            setPlanAction(null);
            planActionWrite.reset();
          }}
          onConfirm={() => {
            planActionWrite.write();
          }}
          isSaving={planActionWrite.isSaving}
          banner={
            <PlanActionBanner error={planActionWrite.error} onReload={handleReloadPlanDetail} />
          }
          target={
            planDetail.data === undefined
              ? null
              : {
                  name: planDetail.data.inspectionPlan.inspectionPlanName,
                  meta: planDetail.data.inspectionPlan.inspectionPlanCode,
                }
          }
        />
      )}

      {importState !== null && (
        <ImportDialog
          files={importState.files}
          // 뺀 파일의 결과는 함께 버린다 — 남은 파일의 결과는 그대로 둔다.
          onSelectFiles={(files) =>
            setImportState({
              files,
              outcomes: importState.outcomes.filter((item) => files.includes(item.file)),
            })
          }
          outcomes={importState.outcomes}
          progress={importProgress}
          // 올리는 중에는 닫지 않는다 — Esc 도 닫기로 오므로 여기서 막는다(#208 리뷰 반영).
          onClose={() => {
            if (importProgress === null) setImportState(null);
          }}
          onSubmit={() => void runImport(importState.files, importState.outcomes)}
        />
      )}

      {versionTransition !== null && (
        <VersionTransitionDialog
          open
          kind={versionTransition}
          onClose={() => {
            setVersionTransition(null);
            /* 실패한 지시문 저장의 「이어서 할 일」을 남기지 않는다. 담아 둔 지시문은 그대로 둔다. */
            afterGuideSave.current = null;
            guideWrite.reset();
            confirmWrite.reset();
            obsoleteWrite.reset();
            discardWrite.reset();
          }}
          onConfirm={() => {
            /* 확정은 담아 둔 지시문을 먼저 저장한다(사용자 지시). */
            if (versionTransition === 'confirm') saveGuideThen(() => confirmWrite.write(), false);
            else versionTransitionWrite.write();
          }}
          isSaving={versionTransitionWrite.isSaving || guideWrite.isSaving}
          /* 전이에는 409가 없다(계약 실측) — 「최신 불러오기」를 낼 자리가 아니다. */
          banner={
            <PlanActionBanner
              error={
                versionTransitionWrite.error ??
                (versionTransition === 'confirm' ? guideWrite.error : null)
              }
            />
          }
          /* 전이는 고른 버전에만 열린다 — 상세를 받기 전이면 목록의 번호로. */
          planVersion={
            versionDetail.data?.inspectionPlanVersion.planVersion ??
            versions.find((version) => version.inspectionPlanVersionId === selectedVersionId)
              ?.planVersion ??
            0
          }
          planLabel={
            planDetail.data === undefined
              ? ''
              : `${planDetail.data.inspectionPlan.inspectionPlanCode} · ${planDetail.data.inspectionPlan.inspectionPlanName}`
          }
        />
      )}
    </>
  );
};
