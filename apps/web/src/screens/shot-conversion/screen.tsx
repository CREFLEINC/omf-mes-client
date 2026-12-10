import { AlertBanner, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { type LookupSource, selectableLookupOptions } from '../../patterns/lookup-display';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { BoardFrame } from '../../patterns/board-frame';
import { PAGE_SIZES, type PageSize } from '../../patterns/page-nav';
import { EnabledSwitch } from './enabled-switch';
import './layout.css';
import { PolicyDetailEmpty, PolicyDetailPane } from './policy-detail-pane';
import { DEFAULT_BOARD_FILTERS, PolicyFilterBar, type BoardFilters } from './policy-filter-bar';
import { PolicyListPane } from './policy-list-pane';
import { PreviewDialog } from './preview-dialog';
import { enabledState, globalPolicy } from './enabled-state';
import { EndPolicyDialog } from './end-policy-dialog';
import { validateEndDate } from './end-policy';
import { LoadErrorBanner } from './load-error-banner';
import { formValuesFrom, toRatioCreate, toRatioUpdate } from './mappers';
import { emptyRatioForm } from './options';
import {
  policyKeys,
  useBusinessUnitLookup,
  useEnabledPolicies,
  policyDetailPath,
  useEffectivePolicy,
  useItemLookup,
  useOperationPolicy,
  usePlantBusinessUnitId,
  usePlantLookup,
  useProcessLookup,
  useRatioPolicies,
  useToolLookup,
} from './queries';
import { RatioFormDialog, type ScopeOptions } from './ratio-form-dialog';
import { RATIO_FORM_FIELDS, validateRatio } from './ratio-validation';
import { matchesScopeFilter, scopeText, type ScopeLookups } from './scope';
import { POLICY_CODES, type OperationPolicy, type RatioFormValues, type ScopeAxis } from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.shotConversion;
const hub = messages.common.inspectionHub;

const NO_POLICIES: OperationPolicy[] = [];

/** 고른 값을 식별자로. 고르지 않았거나 읽을 수 없으면 `null` — 「지정 없음」이다. */
const toNumberOrNull = (value: string): number | null => {
  if (value === '') return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

/**
 * 창이 무엇을 다루는지. 닫혀 있으면 `null`.
 *
 * ⭐ **「수정인데 대상이 없다」를 타입으로 없앤다** — 한 모양으로 두면 그 있을 수 없는 상태를
 * 부르는 자리마다 닿지 않는 기본값으로 막게 되고, 그 값은 틀려도 아무도 모른다.
 */
/**
 * 끝내려는 정책. 닫혀 있으면 `null`.
 *
 * ⭐ **대상 자체를 든다** — 시작일과 범위 문구가 창에 필요하고, 목록이 다시 들어와 그 줄이
 * 사라져도 **열어 둔 창이 무엇을 끝내려던 것인지 잃지 않아야** 한다.
 */
interface EndingState {
  policy: OperationPolicy;
  scopeLabel: string;
  endOn: string;
}

type DialogState =
  | { mode: 'create' }
  /** 범위 문구를 **열 때 굳혀 든다** — 바꿀 수 없는 값이라 다시 셀 이유가 없다 */
  | { mode: 'edit'; operationPolicyId: number; scopeLabel: string };

/**
 * 오늘. **화면 경계에서 한 번만 읽는다** — 안쪽은 전부 받은 값을 쓴다.
 *
 * ⚠ 실행 환경의 시간대로 읽는다. 「끝났는가」는 사람이 달력을 보고 판단하는 것과 같아야 하고,
 * 그 사람은 자기 자리의 달력을 본다.
 */
const todayText = (): string => {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * W-05-01 타발수 환산 파라미터 설정.
 *
 * ⭐ **타발수 = 생산 수량 × 비율.** 이 화면이 그 비율과 「환산을 쓸지」를 정한다.
 *
 * ⛔ **툴별 차이는 여기 없다** — 캐비티 수가 이미 담고 그것은 툴 마스터의 것이다.
 * 두 화면이 한 계산의 입력을 나눠 갖고, 나누는 선이 「툴 고유 ↔ 품목·공정 정책」이다.
 *
 * ⛔ **정책 코드를 사용자에게 묻지 않는다** — 이 화면이 쓰는 코드는 둘로 고정이며 화면이
 * 붙인다. 기계가 정할 수 있는 것을 사람에게 묻지 않는다.
 */
export const ShotConversionScreen = () => {
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_BOARD_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(PAGE_SIZES[1]);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  /* 고른 정책 — 주소에 남는다(새로고침 · 공유가 같은 정책을 연다). 숫자가 아니면 버린다. */
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open') ?? '';
  const openId = /^\d+$/.test(openParam) ? Number(openParam) : null;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [values, setValues] = useState<RatioFormValues>(emptyRatioForm);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [ending, setEnding] = useState<EndingState | null>(null);
  /** 종료일이 쓸 수 없는 값일 때의 사유. 누르기 전에는 `null` — 치는 동안 나무라지 않는다 */
  const [endError, setEndError] = useState<string | null>(null);
  /** 미리보기가 고른 것. **저장되지 않는다** — 무엇이 적용되는지 물어보기만 한다 */
  const [preview, setPreview] = useState({ toolId: '', itemId: '', processId: '', quantity: '' });

  const { client } = useApiClient();
  const toast = useToast();

  const plant = useMasterDataPlant();
  const ratios = useRatioPolicies({ effectiveOn: filters.effectiveOn });
  const enabledPolicies = useEnabledPolicies();
  const tools = useToolLookup();
  const items = useItemLookup();
  const processes = useProcessLookup();
  const plants = usePlantLookup();
  const businessUnits = useBusinessUnitLookup();

  /*
   * ⭐ **창을 열면 상세를 부른다 — 잠금 토큰을 얻기 위해서다.**
   *
   * ②에서는 이 조회를 두지 않았다. 계약에 `ETag` 도 `If-Match` 도 없어 **얻을 것이 없었기**
   * 때문이다. 설계 회신으로 형제 자원과 같은 형태가 되어(`omf-mes#210` · 통지 client#387)
   * 다시 필요해졌다 — **그때 없앤 판단이 틀렸던 것이 아니라 전제가 바뀌었다.**
   */
  const editingId = dialog?.mode === 'edit' ? dialog.operationPolicyId : null;
  const editingDetail = useOperationPolicy(editingId);

  /* 공장을 정하지 않은 정책은 공통이라 남긴다. 서버의 공장 조건은 공통을 빼므로 받은 목록에서 거른다. */
  const received = ratios.data?.items ?? NO_POLICIES;
  const rows = plant.isChecking
    ? NO_POLICIES
    : received.filter(
        (policy) =>
          plant.plantIds === null ||
          (policy.plantId ?? null) === null ||
          plant.plantIds.has(policy.plantId!),
      );
  const hiddenCount = received.length - rows.length;
  const total = ratios.data === undefined ? null : ratios.data.page.total - hiddenCount;
  /* 범위 조건은 받은 목록을 화면이 거른다(서버 조건은 기준일뿐) — 그 뒤 쪽으로 나눈다. */
  const scoped = useMemo(
    () => rows.filter((policy) => matchesScopeFilter(policy, filters.scope)),
    [rows, filters.scope],
  );
  const pageCount = Math.max(1, Math.ceil(scoped.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = scoped.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const shownCount = filters.scope === '' ? (total ?? scoped.length) : scoped.length;
  const opened =
    openId === null ? null : (rows.find((p) => p.operationPolicyId === openId) ?? null);
  /* 상세(잠금 토큰)를 받아야 [수정] · [정책 종료]를 누를 수 있다. */
  const openedDetail = useOperationPolicy(openId);

  const lookups: ScopeLookups = {
    itemId: items,
    processId: processes,
    plantId: plants,
    businessUnitId: businessUnits,
  };

  const lookupResults = [items, processes, plants, businessUnits];

  /** 선택 목록의 한계. **실패가 잘림보다 앞선다** — 아무것도 못 받은 것이 더 큰 사실이다. */
  const optionsNote = lookupResults.some((result) => result.isError)
    ? t.optionsLoadFailed
    : lookupResults.some((result) => result.truncated)
      ? t.optionsTruncated
      : null;

  const scopeOptions: ScopeOptions = {
    processId: selectableLookupOptions(processes, values.scope.processId),
    plantId: selectableLookupOptions(plants, values.scope.plantId),
    businessUnitId: selectableLookupOptions(businessUnits, values.scope.businessUnitId),
  };

  const toolSource: LookupSource = {
    entries:
      tools.data?.items.map((mold) => ({
        value: String(mold.moldId),
        label: `${mold.moldCode} · ${mold.moldName}`,
        isActive: mold.isActive,
      })) ?? [],
    isLoading: tools.isPending,
    isError: tools.isError,
  };

  const isCreate = dialog?.mode === 'create';

  /**
   * 정책 쓰기.
   *
   * ⛔ **잠금 토큰이 없다** — 이 자원은 `If-Match`·`ETag`·`409` 셋 다 계약에 없다
   * (설계 질의 `omf-mes#210`). 그래서 `etagPath` 는 늘 `null` 이고, **마지막 저장이 이긴다.**
   * 없는 헤더를 화면이 지어내 보낼 수는 없다.
   *
   * ⛔ **멱등 키 수명은 기본값(`per-attempt`)이 맞다** — 되돌릴 수 있는 쓰기다. 지우는 길이
   * 없어 잘못 만든 정책은 끝내면 되고, 그 대가가 크지 않다.
   */
  const write = useMasterWrite<RatioFormValues, OperationPolicy>({
    request: (formValues, headers) =>
      isCreate
        ? client.POST('/app/operation-policies', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toRatioCreate(formValues),
          })
        : client.PUT('/app/operation-policies/{operationPolicyId}', {
            params: {
              path: { operationPolicyId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toRatioUpdate(formValues),
          }),
    /* 잠금 토큰은 «상세» 경로에 보관돼 있다. 등록에는 낙관적 잠금이 없다. */
    etagPath: editingId === null ? null : policyDetailPath(editingId),
    invalidateKeys: [policyKeys.all],
    knownFields: RATIO_FORM_FIELDS,
    onSuccess: () => {
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  /**
   * **끝난 쓰기만 거둔다.** 나가는 중인 요청을 끊으면 그 요청의 되먹임이 통째로 사라져,
   * 화면은 아무 일도 없었다고 믿고 서버는 이미 처리한 상태가 된다(client#96).
   */
  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  /** 창을 떠난다 — **거두는 자리를 하나로 둔다.** 여는 쪽은 값을 세우는 일만 한다. */
  const closeDialog = (): void => {
    resetIfIdle(write);
    setLocalErrors({});
    setDialog(null);
  };

  const openCreate = (): void => {
    /* 유효 시작일은 오늘(공장 시각)로 채워 연다 — 사용자가 바꿀 수 있다. */
    setValues({ ...emptyRatioForm(), effectiveFrom: plantToday() });
    setDialog({ mode: 'create' });
  };

  /**
   * 목록 행으로 폼을 채운다.
   *
   * ⭐ **행이 가진 값으로 먼저 그린다** — 상세를 기다리는 동안 빈 창을 보이면 사용자가
   * 값이 사라진 줄 안다.
   */
  const openEdit = (policy: OperationPolicy): void => {
    setValues(formValuesFrom(policy));
    setDialog({
      mode: 'edit',
      operationPolicyId: policy.operationPolicyId,
      scopeLabel: scopeText(policy, lookups),
    });
  };

  const changeScope = (axis: ScopeAxis, value: string): void => {
    setValues((prev) => ({ ...prev, scope: { ...prev.scope, [axis]: value } }));
    setLocalErrors((prev) => {
      const { [axis]: _removed, ...rest } = prev;

      return rest;
    });
    write.clearFieldError(axis);
  };

  /**
   * 정책을 끝내는 쓰기.
   *
   * ⛔ **삭제가 아니라 수정이다** — 계약에 삭제 경로가 없고 그것은 실수가 아니다.
   * 과거 실적이 그때의 비율로 계산됐다.
   *
   * ⭐ **지금 값을 통째로 되보내며 종료일만 바꾼다** — 계약이 수정 본문의 값 칸을 선택으로
   * 두어, 종료일만 실으면 서버가 그것을 「나머지를 비우라」로 읽을 수 있다.
   */
  const endWrite = useMasterWrite<string, OperationPolicy>({
    request: (endOn, headers) => {
      if (ending === null) {
        throw new Error('대상을 고르기 전에는 정책을 끝내지 않습니다.');
      }

      return client.PUT('/app/operation-policies/{operationPolicyId}', {
        params: {
          path: { operationPolicyId: ending.policy.operationPolicyId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toRatioUpdate({ ...formValuesFrom(ending.policy), effectiveTo: endOn }),
      });
    },
    etagPath: ending === null ? null : policyDetailPath(ending.policy.operationPolicyId),
    invalidateKeys: [policyKeys.all],
    /* 대응하는 입력칸이 하나뿐이고 그 오류는 화면이 먼저 잡는다 — 서버 것은 배너로 올린다. */
    knownFields: [],
    onSuccess: () => {
      setEnding(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  /**
   * 끝낼 대상을 고른다.
   *
   * ⚠ **고른 날을 빈 채로 시작하는 것은 지금 관찰상 동치다** — 닫는 쪽이 이미 상태를
   * 비우기 때문이다. 그럼에도 새 객체를 만드는 것은, 창이 «닫히지 않고» 대상만 바뀌는 길이
   * 생겼을 때(예: 표에서 다음 줄로 옮겨 가기) 앞 날짜가 딸려 오지 않게 하기 위해서다.
   */
  const openEnd = (policy: OperationPolicy): void => {
    setEndError(null);
    setEnding({ policy, scopeLabel: scopeText(policy, lookups), endOn: '' });
  };

  /** 창을 떠난다 — **거두는 자리를 하나로 둔다.** */
  const closeEnd = (): void => {
    resetIfIdle(endWrite);
    setEndError(null);
    setEnding(null);
  };

  const confirmEnd = (): void => {
    if (ending === null) return;

    const reason = validateEndDate(ending.policy, ending.endOn);

    setEndError(reason);

    if (reason !== null) return;

    endWrite.write(ending.endOn);
  };

  const submit = (): void => {
    const errors = validateRatio(values);

    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  /** 인라인 오류 두 갈래를 겹친다 — **서버 것이 화면 것을 덮는다**(더 최근 판정이다). */
  const fieldErrors = { ...localErrors, ...write.fieldErrors };

  /**
   * 미리보기의 판정.
   *
   * ⛔ **화면이 우선순위를 다시 짜지 않는다** — 고른 축을 그대로 보내고 서버가 답한다.
   * 축을 하나도 고르지 않아도 물어본다: 그때는 **전체 범위 정책이 있는가**를 묻는 것이고
   * 그것도 사용자가 알고 싶어 하는 답이다.
   */
  const selectedTool =
    tools.data?.items.find((mold) => String(mold.moldId) === preview.toolId) ?? null;

  /*
   * 공장 · 사업장 축은 고른 툴의 공장(과 그 사업장)으로 묻는다 — 서버는 질의에 없는 축을 «지정한»
   * 정책을 맞추지 않아, 빼면 공장 범위 비율이 있어도 「적용 정책 없음」이 됐다(omf-all-around#398).
   */
  const toolPlantId = selectedTool?.plantId ?? null;
  const toolBusinessUnitId = usePlantBusinessUnitId(toolPlantId);
  const effective = useEffectivePolicy(
    {
      itemId: toNumberOrNull(preview.itemId),
      processId: toNumberOrNull(preview.processId),
      plantId: toolPlantId,
      businessUnitId: toolBusinessUnitId,
    },
    /* 창이 열려 있고 무엇이든 하나 골랐을 때만 묻는다 — 고르기 전부터 「적용 정책 없음」이 뜨지 않게(2026-12-11 안 A). */
    isPreviewOpen && (preview.toolId !== '' || preview.itemId !== '' || preview.processId !== ''),
  );

  const enabledRows = enabledPolicies.data?.items ?? NO_POLICIES;
  const enabled = enabledState(enabledRows);
  const enabledTarget = globalPolicy(enabledRows);

  /*
   * ⭐ **스위치의 잠금 토큰은 «미리» 받아 둔다.** 창이 없는 조작이라 누른 뒤에 받을 틈이
   * 없다 — 정한 적이 있는 정책이 보이면 그때 상세를 불러 토큰을 확보한다.
   */
  const enabledDetail = useOperationPolicy(enabledTarget?.operationPolicyId ?? null);

  /* 끝낼 대상의 잠금 토큰. 창이 열려 있는 동안만 받는다. */
  const endingDetail = useOperationPolicy(ending?.policy.operationPolicyId ?? null);

  /**
   * 환산 사용 여부를 바꾸는 쓰기.
   *
   * ⭐ **정한 적이 있으면 고치고, 없으면 만든다.** 계약에 「켜고 끄는」 전용 경로가 없어
   * 정책 한 건의 값을 바꾸는 일이 된다 — 그 한 건이 없으면 먼저 만들어야 한다.
   *
   * ⛔ **값 칸 셋 중 `valueBoolean` 하나만 쓴다.** 등록에서는 나머지를 싣지 않고, 수정에서는
   * **`null` 로 못박는다** — 수정은 이미 있는 행을 덮으므로 남의 값이 남아 있으면 그대로 둔다.
   */
  const enabledWrite = useMasterWrite<boolean, OperationPolicy>({
    request: (next, headers) => {
      const current = globalPolicy(enabledRows);
      const header = { 'Idempotency-Key': headers['Idempotency-Key'] };

      if (current === null) {
        return client.POST('/app/operation-policies', {
          params: { header },
          body: {
            policyCode: POLICY_CODES.enabled,
            valueBoolean: next,
            /* 전체 범위다 — 네 축을 다 비운다. */
            itemId: null,
            processId: null,
            plantId: null,
            businessUnitId: null,
            effectiveFrom: todayText(),
          },
        });
      }

      return client.PUT('/app/operation-policies/{operationPolicyId}', {
        params: {
          path: { operationPolicyId: current.operationPolicyId },
          header: { ...header, 'If-Match': headers['If-Match'] ?? '' },
        },
        body: {
          valueBoolean: next,
          valueText: null,
          valueNumeric: null,
          effectiveFrom: current.effectiveFrom,
          effectiveTo: current.effectiveTo ?? null,
        },
      });
    },
    /* 새로 만들 때는 잠글 것이 없다 — 고칠 때만 토큰을 꺼낸다. */
    etagPath: enabledTarget === null ? null : policyDetailPath(enabledTarget.operationPolicyId),
    invalidateKeys: [policyKeys.all],
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const loadError = ratios.isError ? (
    <LoadErrorBanner error={toApiError(ratios.error)} onRetry={() => void ratios.refetch()} />
  ) : null;

  const pick = (id: number | null): void => {
    const next = new URLSearchParams(searchParams);
    if (id === null) next.delete('open');
    else next.set('open', String(id));
    setSearchParams(next);
  };

  const applyFilters = (next: BoardFilters): void => {
    setFilters(next);
    setPage(1);
  };

  const detailPane = (): ReactNode => {
    if (openId === null) return <PolicyDetailEmpty />;
    const policy = opened ?? openedDetail.data ?? null;
    if (policy === null) {
      if (openedDetail.isError) {
        return (
          <LoadErrorBanner
            error={toApiError(openedDetail.error)}
            onRetry={() => void openedDetail.refetch()}
          />
        );
      }
      return (
        <div role="status" aria-label={t.ratioList.loading}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <PolicyDetailPane
        key={policy.operationPolicyId}
        policy={policy}
        lookups={lookups}
        today={todayText()}
        actionsReady={openedDetail.data !== undefined}
        onEdit={() => openEdit(policy)}
        onEnd={() => openEnd(policy)}
      />
    );
  };

  return (
    <div className="screen shot-conversion-board">
      {/* 환산 사용 저장 실패 — 스위치가 목록 제목 줄 한 줄이라 배너는 화면 위에 낸다. */}
      {enabledWrite.error !== null && (
        <div className="banner-slot">
          <SaveErrorBanner
            error={enabledWrite.error}
            onReload={enabledTarget === null ? undefined : () => void enabledDetail.refetch()}
          />
        </div>
      )}

      {/* 입고 관리 짜임 — 위 조회 줄, 왼쪽 비율 정책 목록 | 오른쪽 고른 정책 상세(2026-12-11 안 A). */}
      <BoardFrame
        splitKey="omf-mes:shot-conversion:split"
        initialRatio={0.55}
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.board.filterLabel,
          content: (
            <div className="pane po-board-filter" role="search">
              <PolicyFilterBar
                appliedFilters={filters}
                onApplyFilters={applyFilters}
                onOpenPreview={() => setIsPreviewOpen(true)}
              />
            </div>
          ),
        }}
        list={{
          label: t.board.listLabel,
          count: ratios.data === undefined || plant.isChecking ? undefined : shownCount,
          extra: (
            <EnabledSwitch
              state={enabled}
              isLoading={enabledPolicies.isPending}
              isError={enabledPolicies.isError}
              onRetry={() => void enabledPolicies.refetch()}
              /*
               * ⛔ 토큰을 «받았을 때»만 연다 — 창이 없는 조작이라 누른 뒤에 받을 틈이 없다. 정한 적이 없으면
               * (새로 만드는 길) 토큰이 필요 없어 잠그지 않는다.
               */
              isSaving={
                enabledWrite.isSaving ||
                (enabledTarget !== null && enabledDetail.data === undefined)
              }
              /* 기준일로 좁힌 목록으로는 세지 않는다 — 셀 수 없으면 경고하지 않는다(G-9). */
              ratioCount={filters.effectiveOn === '' ? rows.length : null}
              onChange={(next) => enabledWrite.write(next)}
            />
          ),
          action: <ListAddButton label={t.actions.addTarget} onClick={openCreate} />,
          content: (
            <PolicyListPane
              rows={pageRows}
              isLoading={ratios.isPending || plant.isChecking}
              truncated={
                total !== null && total > rows.length ? { shown: rows.length, total } : null
              }
              filtered={filters.effectiveOn !== '' || filters.scope !== ''}
              onResetFilters={() => applyFilters(DEFAULT_BOARD_FILTERS)}
              lookups={lookups}
              today={todayText()}
              pageMeta={{ page: currentPage, size: pageSize, total: scoped.length }}
              onChangePage={setPage}
              onChangePageSize={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              selectedId={openId}
              onPick={(policy) => pick(policy.operationPolicyId)}
              onUnpick={() => pick(null)}
              loadError={loadError}
            />
          ),
        }}
        detail={{
          label: t.board.detailLabel,
          content: detailPane(),
          openKey: openId === null ? null : String(openId),
        }}
      />

      {isPreviewOpen && (
        <PreviewDialog
          optionsNote={
            optionsNote === null ? null : (
              <div className="banner-slot">
                <AlertBanner variant="warning">{optionsNote}</AlertBanner>
              </div>
            )
          }
          onClose={() => setIsPreviewOpen(false)}
          toolId={preview.toolId}
          onChangeTool={(toolId) => setPreview((prev) => ({ ...prev, toolId }))}
          itemId={preview.itemId}
          onChangeItem={(itemId) => setPreview((prev) => ({ ...prev, itemId }))}
          processId={preview.processId}
          onChangeProcess={(processId) => setPreview((prev) => ({ ...prev, processId }))}
          quantity={preview.quantity}
          onChangeQuantity={(quantity) => setPreview((prev) => ({ ...prev, quantity }))}
          toolOptions={selectableLookupOptions(toolSource, preview.toolId)}
          processOptions={selectableLookupOptions(processes, preview.processId)}
          tool={selectedTool}
          effective={effective.data ?? null}
          isLoading={effective.isPending}
          isError={effective.isError}
        />
      )}

      {ending !== null && (
        <EndPolicyDialog
          scopeLabel={ending.scopeLabel}
          endOn={ending.endOn}
          onChangeEndOn={(endOn) => {
            setEnding((prev) => (prev === null ? prev : { ...prev, endOn }));
            /* 고치는 즉시 사유를 거둔다 — 고친 자리에 옛 오류가 남으면 헛돈다. */
            setEndError(null);
          }}
          dateError={endError}
          isSaving={endWrite.isSaving}
          banner={
            <SaveErrorBanner error={endWrite.error} onReload={() => void endingDetail.refetch()} />
          }
          onClose={closeEnd}
          onConfirm={confirmEnd}
        />
      )}

      {dialog !== null && (
        <RatioFormDialog
          mode={dialog.mode}
          values={values}
          onChange={(patch) => {
            setValues((prev) => ({ ...prev, ...patch }));

            /* 고치는 즉시 그 칸의 오류를 거둔다 — 고친 자리에 옛 오류가 남으면 헛돈다. */
            for (const field of Object.keys(patch)) {
              const key = field === 'ratio' ? 'valueNumeric' : field;

              setLocalErrors((prev) => {
                const { [key]: _removed, ...rest } = prev;

                return rest;
              });
              write.clearFieldError(key);
            }
          }}
          onChangeScope={changeScope}
          fieldErrors={fieldErrors}
          banner={
            <SaveErrorBanner
              error={write.error}
              /*
               * ⭐ **충돌은 다시 불러와야 풀린다.** ②에서 이 자리를 비운 것은 계약에 잠금이
               * 없어 **눌러도 아무 일도 일어나지 않았기** 때문이다(G-23). 잠금이 들어와
               * 다시 불러오는 것이 실제로 길을 여므로 되살린다(통지 client#387).
               *
               * ⛔ 등록에는 불러올 토큰 자체가 없다 — 그때는 두지 않는다.
               */
              onReload={editingId === null ? undefined : () => void editingDetail.refetch()}
            />
          }
          scopeOptions={scopeOptions}
          scopeText={dialog.mode === 'edit' ? dialog.scopeLabel : ''}
          optionsNote={optionsNote ?? undefined}
          isSaving={write.isSaving}
          onClose={closeDialog}
          onSave={submit}
        />
      )}
    </div>
  );
};
