import { Button, Dialog, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner } from '../../patterns/master';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { useSession } from '../../patterns/session';
import { splitCodeName } from '../../patterns/split-code-name';
import { ErpRefreshButton } from '../erp-inbound/erp-refresh-button';
import { AssignmentFormPane } from './assignment-form-pane';
import { EmptyFormPlaceholder } from './empty-form-placeholder';
import { InspectionSkipDialog, type SkippedItemRow } from './inspection-skip-dialog';
import { skippedItemRowsOf } from './inspection-skip';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  readTarget,
  targetModeOf,
  toSearchParams,
  toSourceFilterQuery,
  type FilterChip,
  type SourceFilters,
} from './filters';
import {
  addLineDraft,
  clearWarehousesOutside,
  emptyLineDraft,
  fillWarehousesFromErp,
  lineDraftsFromSalesOrder,
  patchLineDraft,
  removeLineDraft,
  setAllInspection,
  setAllWarehouses,
  setLineWarehouse,
  splitLineDraft,
} from './line-draft';
import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  lookupNote,
  toReference,
  useAvailableQty,
  useBusinessUnitOptions,
  useCustomerOptions,
  useItemNames,
  useShipToPartnerOptions,
  useUomOptions,
  useWarehouseOptions,
  type DataScope,
  type LookupResult,
} from './lookups';
import { useOqcReadiness } from './oqc-readiness';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { sourceQueryKeys, useSalesOrderDetail, useSalesOrderList } from './source-queries';
import { SourceFilterBar } from './source-filter-bar';
import { SourceListTable } from './source-list-table';
import { StandaloneCreateDialog } from './standalone-create-dialog';
import { toShipmentRequestCreateBody } from './shipment-request-create-body';
import { useShipmentRequestCreateMutation } from './mutations';
import {
  isCancelledSalesOrder,
  type CreatedShipmentRequestView,
  type SalesOrderView,
  type SelectOption,
  type ShipmentRequestLineDraft,
} from './types';
import {
  hasAllocatableLine,
  linesMissingWarehouse,
  splitGroupsOf,
  validateHeader,
  validateLines,
} from './validation';
import './layout.css';

/** 지시서 목록 쪽 크기 기본 — 계약 `size` 기본 50(종전에는 싣지 않아 이 값이었다). */
const LIST_PAGE_SIZE = 50;

const t = messages.shipmentRequestCreate;

/** 이 PC 의 오늘(`YYYY-MM-DD`) — UTC 로 바꾸면 자정 무렵 하루가 어긋난다. */
const localTodayIso = (): string => {
  const now = new Date();
  return `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** 참조가 매 렌더 새로 만들어지면 이 값을 의존성에 둔 계산이 멈추지 않는다. */
const EMPTY_ROWS: SalesOrderView[] = [];
const NO_SCOPES: readonly DataScope[] = [];

const toSelectOptions = (lookup: LookupResult): SelectOption[] =>
  lookup.entries.map((entry) => ({ value: entry.value, label: entry.label }));

interface HeaderDraft {
  businessUnitId: string;
  customerId: string;
  shipToPartnerId: string;
  requestedShipDate: string;
}

const EMPTY_HEADER_DRAFT: HeaderDraft = {
  businessUnitId: '',
  customerId: '',
  shipToPartnerId: '',
  requestedShipDate: '',
};

/**
 * 방금 나간 편성이 겨눈 대상 — **어느 대상을 위한 시도인가**와 **그것이 만들어졌는가**를 함께
 * 든다. 지시서 경유는 지시서 번호로, 단독 생성은 그 자체로 하나의 대상이다.
 */
type TargetSignature = `order:${string}` | 'standalone' | 'none';

interface CreatedBinding {
  targetSignature: TargetSignature;
  result: CreatedShipmentRequestView;
}

/**
 * W-04-01 컨테이너 — **ERP S/O 로 출하작업지시를 편성하거나, ERP S/O 없이 직접
 * 만드는 화면**이다.
 *
 * 좌측은 출하지시서(SalesOrder) 목록(필터+페이지이동), 우측은 편성 폼이다. **두 모드가
 * `POST /logistics/shipment-requests` 하나를 공유한다** — `salesOrderId`를 비우면 단독
 * 생성이다(계약 설명).
 *
 * 조회 조건·쪽은 주소가 소유한다. **편성 대상(`so`·`mode`)도 주소가 소유하되 조건과는 독립
 * 이다** — 조건을 바꿔도 편성 중인 대상은 사라지지 않는다(`filters.ts`의 `TARGET_KEYS` 설명).
 *
 * **되돌릴 수 없는 쓰기를 두 겹으로 막는다.** ① 전송 중 잠금 ② 성공 뒤 폼 잠금. 편성 확인 창은 두지 않는다 —
 * 단순 생성이라 판정됐다. 단 **검사를 켠 품목에 OQC 기준이 없을 때만** 「출하검사 생략」을 한 번 확인받는다
 * (사용자 결정 2026-12-09 안 B · `inspection-skip-dialog.tsx`).
 *
 * **되먹임은 대상 매임을 지난다**(`boundCreated`). 나가는 중에 사용자가 다른 지시서로
 * 옮겨 간 뒤 늦게 도착한 성공이 새 대상 위에 「편성했습니다」로 서지 않게 한다.
 */
export const ShipmentRequestCreateScreen = () => {
  /* 쪽 크기 — 품질 화면과 같은 10 · 20 · 50, 주소 `size`. 기본(서버 기본 50)은 싣지도 적지도 않는다(#360). */
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);

  const filters = readFilters(searchParams);
  const page = readPage(searchParams);
  const target = readTarget(searchParams);
  const mode = targetModeOf(target);

  const targetSignature: TargetSignature =
    target.kind === 'order' ? `order:${String(target.salesOrderId)}` : target.kind;

  const listQuery = {
    ...toSourceFilterQuery(filters),
    ...(page > 1 ? { page } : {}),
    ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
  };
  const list = useSalesOrderList(listQuery);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const targetSalesOrderId = target.kind === 'order' ? target.salesOrderId : null;
  const detail = useSalesOrderDetail(targetSalesOrderId);

  const customers = useCustomerOptions();
  /*
   * ⭐ 사업부·출고 창고 선택지는 계정 데이터 범위 안이다(피처 012 FR-002·003) — 서버도 범위 밖을 403 으로 막는다.
   */
  const { session } = useSession();
  const scopes = session?.scopes ?? NO_SCOPES;
  const businessUnits = useBusinessUnitOptions(scopes);
  const warehouses = useWarehouseOptions(scopes);
  const shipToPartners = useShipToPartnerOptions();
  const uoms = useUomOptions();

  const [header, setHeader] = useState<HeaderDraft>(EMPTY_HEADER_DRAFT);
  const [lines, setLines] = useState<ShipmentRequestLineDraft[]>([]);
  /**
   * 품목 선택 팝업이 열려 있는가 — 「라인 추가」에서 연다. 고른 품목마다 줄이 붙는다(여러 개).
   * 줄의 품목을 바꾸는 것은 표 안 검색 선택칸이 한다(#360).
   *
   * ⛔ **줄 초안에 넣지 않는다.** 서버로 나가는 값이 아니라 「지금 무엇을 고르는 중인가」다.
   */

  const items = useItemNames(
    lines.map((line) => (line.itemId === '' ? null : Number(line.itemId))),
  );

  /*
   * 품목마다 OQC 검사 기준이 있는가(사용자 결정 2026-12-09 안 A + B) — 기준이 없으면 편성 때 서버가 검사를 생략으로 남긴다.
   * 출하 요청일을 고르기 전에는 오늘로 묻는다 — 검사를 켜는 순간 바로 보이게. 날짜를 고르면 그 날로 다시 묻는다.
   */
  const oqcReadiness = useOqcReadiness(
    lines.map((line) => line.itemId),
    header.requestedShipDate === '' ? localTodayIso() : header.requestedShipDate,
  );

  /* 고른 창고 기준 가용(피처 012 FR-006a) — 품목 × 창고. */
  const availableQty = useAvailableQty(
    lines.map((line) => ({
      itemId: line.itemId === '' ? null : Number(line.itemId),
      warehouseId: line.warehouseId === '' ? null : Number(line.warehouseId),
    })),
  );

  /**
   * **나가는 중인 쓰기는 건드리지 않는다.** 공통 훅의 `reset()`은 진행 중 mutation에서
   * 옵저버를 떼어 낸다 — 응답이 이미 서버에 갔는데 화면만 없던 일로 치면 안 된다.
   */
  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const [createdBinding, setCreatedBinding] = useState<CreatedBinding | null>(null);
  const submittingTargetRef = useRef<TargetSignature | null>(null);

  const toast = useToast();
  const queryClient = useQueryClient();
  /** ERP S/O 없이 생성 팝업의 편성이 끝났다 — 팝업을 닫는다(#360). 닫는 동안에도 폼은 잠가 둔다. */
  const [standaloneDone, setStandaloneDone] = useState(false);

  const create = useShipmentRequestCreateMutation({
    onSuccess: (result) => {
      const boundSignature = submittingTargetRef.current;

      /*
       * ⭐ ERP S/O 없이 생성은 팝업이다 — 성공하면 팝업을 닫고 결과(작업지시번호 · 라인 수)를 오른쪽 아래 알림으로 낸다(#360).
       *    성공 띠는 팝업과 함께 사라지므로 매임(`createdBinding`)에 남기지 않는다 — 남기면 다시 열 때 잠긴 채 열린다.
       */
      if (boundSignature === 'standalone') {
        toast.show({
          variant: 'success',
          title: t.dialog.resultTitle,
          description: `${t.result.shipmentRequestNo(result.shipmentRequestNo)} · ${t.result.lineCount(result.lineCount)}`,
        });
        setStandaloneDone(true);

        return;
      }

      setCreatedBinding(
        boundSignature === null ? null : { targetSignature: boundSignature, result },
      );

      /*
       * ⭐ 편성한 S/O 의 상세는 남은 수량이 줄었다 — 낡았다고만 적고 지금 다시 받지는 않는다. 지금 받으면 방금 만든
       *    결과가 보이는 폼이 새 잔여로 덮인다. 다시 고를 때 새로 받는다(같은 S/O 를 거듭 편성하던 버그 · 12-10).
       */
      if (boundSignature?.startsWith('order:') === true) {
        void queryClient.invalidateQueries({
          queryKey: sourceQueryKeys.detail(Number(boundSignature.slice('order:'.length))),
          refetchType: 'none',
        });
      }
    },
  });

  /** 지시서 경유 — 상세가 도착하면 고객·납품처·잔여 라인을 승계한다(완료 조건 C2). */
  useEffect(() => {
    if (targetSalesOrderId === null) return;
    if (detail.data === undefined) return;

    setHeader({
      businessUnitId: '',
      customerId: String(detail.data.customerId),
      shipToPartnerId: String(detail.data.shipToPartnerId),
      requestedShipDate: '',
    });
    setLines(lineDraftsFromSalesOrder(detail.data.lines));
    resetIfIdle(create);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetSalesOrderId, detail.data]);

  /**
   * ⭐ 계정 범위의 사업부가 하나면 채워서 연다(피처 012 FR-002 · US1-1). 사람이 고른 값은 덮지 않는다 —
   *    비어 있을 때만 채운다. 대상을 바꿔 머리가 비면 다시 채운다.
   */
  const onlyBusinessUnit =
    businessUnits.entries.length === 1 ? (businessUnits.entries[0]?.value ?? '') : '';

  useEffect(() => {
    if (onlyBusinessUnit === '' || header.businessUnitId !== '') return;

    setHeader((prev) =>
      prev.businessUnitId === '' ? { ...prev, businessUnitId: onlyBusinessUnit } : prev,
    );
  }, [onlyBusinessUnit, header.businessUnitId, targetSignature]);

  /**
   * ⭐ ERP 창고로 출고 창고를 미리 채운다(사용자 결정 2026-12-08 · 상세 개선안 A). S/O 줄의 ERP 창고 코드(예: WH10)와 같은 코드의
   *    MES 창고가 고른 사업부에 있으면 그 창고다. 빈 줄만 채우고 사람이 고른 줄 · 사업부를 바꿔 비운 줄은 건드리지 않는다.
   *    창고 목록 · 사업부가 늦게 와도 그때 채운다 — 채울 줄이 없으면 같은 목록을 돌려줘 다시 그리지 않는다.
   */
  const erpWarehouseKey = warehouses
    .selectable(header.businessUnitId)
    .map((entry) => `${entry.warehouseCode}=${entry.value}`)
    .join('|');

  useEffect(() => {
    if (targetSalesOrderId === null || erpWarehouseKey === '') return;

    const byCode = new Map(
      erpWarehouseKey.split('|').map((pair) => {
        const at = pair.lastIndexOf('=');

        return [pair.slice(0, at), pair.slice(at + 1)] as const;
      }),
    );

    setLines((prev) => fillWarehousesFromErp(prev, byCode));
  }, [targetSalesOrderId, detail.data, erpWarehouseKey]);

  const isStandalone = target.kind === 'standalone';

  /** 단독 생성 — 처음 시작할 때만 빈 초안을 세운다(완료 조건 C3). */
  useEffect(() => {
    if (!isStandalone) return;

    /* 출하 요청일은 오늘로 채워 연다(사용자 지시 · #360) — 바꿀 수 있다. */
    setHeader({ ...EMPTY_HEADER_DRAFT, requestedShipDate: localTodayIso() });
    setLines([emptyLineDraft()]);
    resetIfIdle(create);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStandalone]);

  /**
   * **지금 이 대상에 대해 말할 편성이 있는가.** 대상을 바꾼 뒤 도착하는 응답이 실재하므로,
   * 이 문을 지나지 않으면 시도한 적 없는 대상 위에 「편성했습니다」가 선다.
   */
  const boundCreated =
    createdBinding !== null && createdBinding.targetSignature === targetSignature
      ? createdBinding.result
      : null;

  /*
   * ⭐ 다른 대상으로 옮기면 방금 편성한 결과를 내려놓는다 — 한 S/O 를 남은 수량 안에서 나눠 편성할 수 있다(서버 #1376).
   *    돌아오면 새로 받은 남은 수량으로 다시 편성한다. 남은 수량이 없으면 「남은 수량이 없어 편성할 줄이 없습니다」가 보인다.
   */
  useEffect(() => {
    setCreatedBinding((prev) =>
      prev !== null && prev.targetSignature !== targetSignature ? null : prev,
    );
  }, [targetSignature]);

  const isSaving = create.isSaving;
  const isLocked = isSaving || boundCreated !== null || standaloneDone;

  const headerLocalErrors = mode === null ? {} : validateHeader(mode, header);
  const lineValidation = validateLines(lines);

  const salesOrderNo = target.kind === 'order' ? (detail.data?.salesOrderNo ?? null) : null;
  const splitGroups = splitGroupsOf(lines);
  const missingWarehouse = linesMissingWarehouse(lines);

  const submitBlockReason = (): string | null => {
    if (boundCreated !== null) return t.actionReasons.alreadySubmitted;
    if (isSaving) return t.actionReasons.saving;
    if (target.kind === 'none') return t.actionReasons.noTarget;
    if (target.kind === 'order' && (detail.data === undefined || detail.isError)) {
      return t.actionReasons.noTarget;
    }
    /* 편성 뒤 다시 고른 S/O 는 낡은 잔여가 먼저 보인다 — 새 잔여가 올 때까지 보내지 않는다. */
    if (target.kind === 'order' && detail.isFetching) return t.loading.sourceDetail;
    /* ERP 에서 취소된 S/O 는 편성하지 않는다(사용자 결정 2026-12-08 · 보이되 잠금). */
    if (
      target.kind === 'order' &&
      detail.data !== undefined &&
      isCancelledSalesOrder(detail.data)
    ) {
      return t.blocked.cancelled;
    }
    /* 피처 012 — 사업부 → S/O 잔여 초과 → 창고 빈 줄 차례(시안 W0401-After). */
    if (header.businessUnitId === '') return t.actionReasons.businessUnitMissing;
    if (!hasAllocatableLine(lines)) return t.actionReasons.noAllocatedLine;
    if (Object.keys(lineValidation.errors).some((key) => !key.endsWith('.warehouseId'))) {
      return t.actionReasons.lineInvalid;
    }
    const overGroups = splitGroups.filter((group) => group.isOver);
    if (overGroups.length > 0) {
      return t.actionReasons.splitOverRemaining(
        overGroups
          .map((group) =>
            salesOrderNo === null || group.salesOrderLineNo === null
              ? t.values.empty
              : t.lineTable.salesOrderLineRef(salesOrderNo, group.salesOrderLineNo),
          )
          .join(', '),
      );
    }
    if (missingWarehouse.length > 0) {
      /* 줄 번호를 늘어놓지 않고 개수만 — 빈 칸은 표에서 붉은 바탕으로 보인다(상세 개선안 A). */
      return t.actionReasons.warehouseMissing(missingWarehouse.length);
    }
    /*
     * ⛔ **아직 안 채운 칸도 편성을 막는다** — 막는 것과 «줄마다 붉게 적는 것»은 다른 일이다
     *    (사용자 지시 2026-09-18). 여기서 말하지 않으면 단추가 열린 채 눌리고, 본문 조립이
     *    `null` 을 내어 **아무 일도 일어나지 않는다.**
     */
    if (lineValidation.isIncomplete) return t.actionReasons.lineIncomplete;
    if (header.requestedShipDate === '') return t.actionReasons.requestedShipDateMissing;
    if (Object.keys(headerLocalErrors).length > 0) return t.actionReasons.headerIncomplete;

    return null;
  };

  const changeHeader = (patch: Partial<HeaderDraft>): void => {
    setHeader((prev) => ({ ...prev, ...patch }));

    /*
     * ⭐ 사업부를 바꾸면 그 사업부 밖 창고를 고른 줄의 창고를 비운다(피처 012 FR-004 · US1-7).
     */
    if (patch.businessUnitId !== undefined && patch.businessUnitId !== header.businessUnitId) {
      const allowed = new Set(
        warehouses.selectable(patch.businessUnitId).map((entry) => entry.value),
      );

      setLines((prev) => clearWarehousesOutside(prev, allowed));
    }

    for (const field of Object.keys(patch)) create.clearFieldError(field);
  };

  const changeWarehouse = (key: string, warehouseId: string): void => {
    setLines((prev) => setLineWarehouse(prev, key, warehouseId));
  };

  const changeAllWarehouses = (warehouseId: string): void => {
    setLines((prev) => setAllWarehouses(prev, warehouseId));
  };

  const changeAllInspection = (required: boolean): void => {
    setLines((prev) => setAllInspection(prev, required));
  };

  const splitLine = (key: string): void => {
    setLines((prev) => splitLineDraft(prev, key));
  };

  const patchLine = (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>): void => {
    setLines((prev) => patchLineDraft(prev, key, patch));
  };

  const removeLine = (key: string): void => {
    setLines((prev) => removeLineDraft(prev, key));
  };

  /* 「품목 추가」는 표에 빈 줄을 붙이고, 품목은 그 줄의 검색 선택칸에서 고른다(사용자 지시 · #360 — 찾기 창을 띄우지 않는다). */
  const addLine = (): void => {
    setLines((prev) => addLineDraft(prev));
  };

  /** 표 안 검색 선택칸에서 그 줄의 품목을 바꿨다 — 단위도 그 품목의 기준 단위로 함께 바꾼다(종전 찾기 창과 같다). */
  const selectItem = (key: string, item: { itemId: number; baseUomId: number }): void => {
    setLines((prev) =>
      patchLineDraft(prev, key, { itemId: String(item.itemId), uomId: String(item.baseUomId) }),
    );
  };

  /** 편성 직전 「출하검사 생략」 확인 창에 보일 품목(안 B) — `null` 이면 창이 닫혀 있다. */
  const [skipRows, setSkipRows] = useState<SkippedItemRow[] | null>(null);
  /** 기준을 묻는 동안 단추를 또 눌러도 두 번 보내지 않는다 — 묻는 사이에는 전송 중 잠금이 아직 서지 않았다. */
  const checkingSkipRef = useRef(false);

  const buildBody = () =>
    mode === null
      ? null
      : toShipmentRequestCreateBody({
          mode,
          salesOrderId: target.kind === 'order' ? target.salesOrderId : null,
          businessUnitId: header.businessUnitId,
          customerId: header.customerId,
          shipToPartnerId: header.shipToPartnerId,
          requestedShipDate: header.requestedShipDate,
          lines,
        });

  /** 곧바로 보낸다 — 전송 중 잠금과 성공 후 잠금 두 겹이 연타를 막는다(계획서). */
  const send = (): void => {
    const body = buildBody();

    if (body === null) return;

    submittingTargetRef.current = targetSignature;
    create.write(body);
  };

  const itemLabelOf = (itemId: number): { code: string; name: string } => {
    const state = items.of(itemId);

    return state.kind === 'named'
      ? splitCodeName(state.label, '')
      : { code: String(itemId), name: describeReference(state) };
  };

  const uomCodeOf = (uomId: number): string =>
    splitCodeName(uoms.entries.find((entry) => entry.value === String(uomId))?.label ?? '', '')
      .code;

  /**
   * ⭐ 검사를 켠 줄의 품목에 OQC 기준이 없으면 보내기 전에 한 번 확인받는다(사용자 결정 2026-12-09 안 B). 생략 의뢰는 편성 때
   *    한 번 서고 뒤에 기준을 등록해도 다시 판정하지 않는다. 기준을 묻지 못하면(서버가 아직 이 조회를 모르는 등) 종전처럼 보낸다.
   */
  const submit = (): void => {
    const body = buildBody();

    if (body === null || checkingSkipRef.current) return;

    if (!body.lines.some((line) => line.shippingInspectionRequired === true)) {
      send();

      return;
    }

    checkingSkipRef.current = true;
    void oqcReadiness.ensure().then((missing) => {
      checkingSkipRef.current = false;

      const rows =
        missing === null ? [] : skippedItemRowsOf(body.lines, missing, itemLabelOf, uomCodeOf);

      if (rows.length === 0) send();
      else setSkipRows(rows);
    });
  };

  const applyFilters = (nextFilters: SourceFilters): void => {
    setSearchParams(toSearchParams(nextFilters, 1, target));
  };

  const changePage = (nextPage: number): void => {
    setSearchParams(toSearchParams(filters, nextPage, target));
  };

  const removeFilter = (key: FilterChip['key']): void => {
    const next: SourceFilters =
      key === 'customer'
        ? { ...filters, customer: '' }
        : key === 'period'
          ? { ...filters, orderDateFrom: '', orderDateTo: '' }
          : { ...filters, unassignedOnly: false };

    setSearchParams(toSearchParams(next, 1, target));
  };

  const deselectConfirm = useDeselectConfirm();

  /**
   * 지시서에서 받아 온 머리 · 줄을 사람이 고쳤는가 — 받아 온 그대로면 풀어도 잃는 것이 없다(#360).
   * 사업부는 하나뿐이면 저절로 채워지므로 그 값은 고친 것으로 치지 않는다. 이미 편성한 대상은 보낸 뒤라 묻지 않는다.
   */
  const hasEditedOrderDraft = (): boolean => {
    if (detail.data === undefined || boundCreated !== null) return false;

    const withoutKey = (drafts: readonly ShipmentRequestLineDraft[]): string =>
      JSON.stringify(drafts.map(({ key: _key, ...rest }) => rest));

    return (
      header.requestedShipDate !== '' ||
      header.customerId !== String(detail.data.customerId) ||
      header.shipToPartnerId !== String(detail.data.shipToPartnerId) ||
      (header.businessUnitId !== '' && header.businessUnitId !== onlyBusinessUnit) ||
      withoutKey(lines) !== withoutKey(lineDraftsFromSalesOrder(detail.data.lines))
    );
  };

  const selectSalesOrder = (salesOrderId: number): void => {
    /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-24) — 고친 초안이 있으면 먼저 묻는다(2026-11-27 · #360). */
    if (salesOrderId === targetSalesOrderId) {
      deselectConfirm.request(hasEditedOrderDraft(), () => {
        setSearchParams(toSearchParams(filters, page, { kind: 'none' }));
      });

      return;
    }

    setSearchParams(
      toSearchParams(filters, page, { kind: 'order', salesOrderId, mode: 'fromOrder' }),
    );
  };

  const startStandalone = (): void => {
    setSearchParams(toSearchParams(filters, page, { kind: 'standalone', mode: 'standalone' }));
  };

  const closeStandalone = (): void => {
    setSearchParams(toSearchParams(filters, page, { kind: 'none' }));
  };

  /* 편성에 성공하면 팝업을 닫는다 — 그 사이 사용자가 이미 닫았으면 그대로 둔다(#360). */
  useEffect(() => {
    if (!standaloneDone) return;

    setStandaloneDone(false);
    if (isStandalone) closeStandalone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standaloneDone]);

  /**
   * 팝업에 사람이 넣은 값이 있는가 — 있으면 [취소] · Esc 에서 버릴지 묻는다(#360).
   * 사업부는 하나뿐이면 저절로 채워지므로 그 값은 넣은 것으로 치지 않는다. 처음 빈 줄 하나도 넣은 것이 아니다.
   */
  const hasStandaloneInput = (): boolean => {
    const withoutKey = (drafts: readonly ShipmentRequestLineDraft[]): string =>
      JSON.stringify(drafts.map(({ key: _key, ...rest }) => rest));

    return (
      header.customerId !== '' ||
      header.shipToPartnerId !== '' ||
      /* 오늘로 채워 연 날짜는 넣은 값으로 치지 않는다. */
      (header.requestedShipDate !== '' && header.requestedShipDate !== localTodayIso()) ||
      (header.businessUnitId !== '' && header.businessUnitId !== onlyBusinessUnit) ||
      withoutKey(lines) !== withoutKey([emptyLineDraft()])
    );
  };

  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const cancelStandalone = (): void => {
    if (hasStandaloneInput()) setConfirmingDiscard(true);
    else closeStandalone();
  };

  const businessUnitName = describeReference(
    toReference(businessUnits, header.businessUnitId === '' ? null : Number(header.businessUnitId)),
  );
  const selectableWarehouses = warehouses.selectable(header.businessUnitId);
  /* 선택지는 사업부 하나로 묶어 그 이름을 제목으로 단다(시안 「사업부 X 활성 창고(불량창고 제외)」). */
  const warehouseOptions =
    selectableWarehouses.length === 0
      ? []
      : [
          {
            label: t.lineTable.warehouseGroup(businessUnitName),
            options: selectableWarehouses.map((entry) => ({
              value: entry.value,
              label: entry.label,
            })),
          },
        ];

  const rightColumn = (): ReactNode => {
    /* ERP S/O 없이 생성은 팝업이다(#360) — 그동안 상세 자리는 빈 안내 그대로. */
    if (target.kind === 'none' || target.kind === 'standalone') {
      return (
        <section className="pane">
          <EmptyFormPlaceholder />
        </section>
      );
    }

    if (detail.isError) {
      return (
        <section className="pane" aria-label={t.panes.header}>
          <LoadErrorBanner
            error={detail.error}
            onRetry={() => {
              void detail.refetch();
            }}
          />
        </section>
      );
    }

    if (detail.data === undefined) {
      return (
        <section className="pane" aria-label={t.panes.header}>
          <div role="status" aria-label={t.loading.sourceDetail}>
            <SkeletonText lines={4} />
          </div>
        </section>
      );
    }

    return (
      <AssignmentFormPane
        order={detail.data}
        /* 고객 · 납품처는 S/O 가 정한 값이라 S/O 상세에서 바로 푼다(머리 초안이 채워지기 전 한 번 그릴 때도 맞게). */
        customerLabel={describeReference(toReference(customers, detail.data.customerId))}
        shipToPartnerLabel={describeReference(
          toReference(shipToPartners, detail.data.shipToPartnerId),
        )}
        businessUnitId={header.businessUnitId}
        requestedShipDate={header.requestedShipDate}
        businessUnitOptions={toSelectOptions(businessUnits)}
        businessUnitNote={lookupNote(businessUnits)}
        /* 칸 아래 오류 글은 실제로 보낸 뒤 서버가 준 것만 — 빈 칸은 단추 줄 사유가 말한다(상세 개선안 A). */
        headerErrors={create.fieldErrors}
        onChangeHeader={changeHeader}
        lines={lines}
        lineErrors={lineValidation.errors}
        itemNames={items}
        uomLookup={uoms}
        availableQty={availableQty}
        onPatchLine={patchLine}
        onRemoveLine={removeLine}
        warehouseOptions={warehouseOptions}
        onChangeWarehouse={changeWarehouse}
        onChangeAllWarehouses={changeAllWarehouses}
        onSetAllInspection={changeAllInspection}
        isInspectionPlanMissing={oqcReadiness.isMissing}
        onSplit={splitLine}
        splitGroups={splitGroups}
        warehouseNameOf={warehouses.nameOf}
        clearedWarehouseCount={lines.filter((line) => line.warehouseCleared).length}
        businessUnitName={businessUnitName}
        isLocked={isLocked}
        submitBlockReason={submitBlockReason()}
        banner={<SaveErrorBanner error={create.error} />}
        created={boundCreated}
        onSubmit={submit}
      />
    );
  };

  return (
    <>
      {/* 통일 배치(#350) — 제목 줄 없이 조회 조건 상자 · ERP S/O 목록 | 편성 상세 · [좌우 | 상하] 배치 · 목록 접기. */}
      <ListDetailWorkspace
        storageKey="omf-mes:shipment-request-create"
        /* 상세 표가 넓어 목록 몫을 줄인다(상세 개선안 A — 목록 36 : 상세 64). */
        initialRatio={0.36}
        filter={{
          label: messages.common.paneList.filter,
          content: (
            <SourceFilterBar
              appliedFilters={filters}
              customerOptions={toSelectOptions(customers)}
              customerName={describeReference(
                toReference(customers, filters.customer === '' ? null : Number(filters.customer)),
              )}
              onSearch={applyFilters}
              onRemoveFilter={removeFilter}
              onReset={() => {
                applyFilters(EMPTY_FILTERS);
              }}
              onStartStandalone={startStandalone}
            />
          ),
        }}
        list={{
          label: t.panes.source,
          title: t.panes.source,
          count: list.data?.page.total,
          className: 'sr-create-source-list',
          /*
           * ERP 수주를 바로 받고 목록만 다시 읽는다. 오른쪽은 고른 수주로 채운 편성 양식이라 다시 읽으면 고친 값이
           * 덮인다(창 포커스 재조회를 끈 것과 같은 까닭).
           */
          actions: <ErpRefreshButton target="salesOrder" reloadKey={sourceQueryKeys.listAll} />,
          content: list.isError ? (
            <LoadErrorBanner
              error={list.error}
              onRetry={() => {
                void list.refetch();
              }}
            />
          ) : (
            <>
              <SourceListTable
                rows={rows}
                isLoading={list.isPending}
                isBeyondLast={pageView.isBeyondLast}
                selectedSalesOrderId={targetSalesOrderId}
                customerLookup={customers}
                onSelect={selectSalesOrder}
                onFirstPage={() => {
                  changePage(1);
                }}
              />
              {!list.isPending && (
                <PageNav
                  view={pageView}
                  onChange={changePage}
                  sizes={PAGE_SIZES}
                  onChangeSize={(size) => {
                    changePageSize(size);
                  }}
                />
              )}
            </>
          ),
        }}
        detail={{
          label: t.title,
          bare: true,
          className: 'sr-create-detail',
          content: rightColumn(),
        }}
      />

      {/*
       * ⭐ **품목 선택은 팝업이다**(사용자 결정 2026-09-18). 품목 마스터가 9,269건이라 표 안
       *    선택칸으로 감당할 수 없다 — 같은 문제를 만난 `W-06-05` 도 대화상자 안 검색으로 풀었다.
       * ⭐ **기본 유형이 「제품」이다.** 도메인 04 의 이름이 「제품출하」이고 설계 `W-04-01` §5-5 가
       *    가용 수량을 「완제품 창고의 가용 잔액」·「`W-04-08` 완제품 재고 조회와 같은 원천」으로
       *    적었다. 자재는 출하가 아니라 출고로 나간다.
       * ⛔ **서버는 품목 유형을 제한하지 않는다** — 화면이 유일한 관문이다. 기본을 좁히지 않으면
       *    원자재·부자재가 결과에 섞인다. 「전체」와 다른 유형은 유상사급처럼 자재가 나가는
       *    예외를 위해 열어 둔다.
       */}
      {isStandalone && (
        <StandaloneCreateDialog
          businessUnitId={header.businessUnitId}
          customerId={header.customerId}
          shipToPartnerId={header.shipToPartnerId}
          requestedShipDate={header.requestedShipDate}
          businessUnitOptions={toSelectOptions(businessUnits)}
          customerOptions={toSelectOptions(customers)}
          shipToPartnerOptions={toSelectOptions(shipToPartners)}
          businessUnitNote={lookupNote(businessUnits)}
          customerNote={lookupNote(customers)}
          shipToPartnerNote={lookupNote(shipToPartners)}
          /* 칸 아래 오류 글은 실제로 보낸 뒤 서버가 준 것만(#360) — 빈 칸은 연한 빨간 바탕이 알린다. */
          headerErrors={create.fieldErrors}
          onChangeHeader={changeHeader}
          lines={lines}
          lineErrors={lineValidation.errors}
          itemNames={items}
          onSelectItem={selectItem}
          uomLookup={uoms}
          uomOptions={toSelectOptions(uoms)}
          availableQty={availableQty}
          onPatchLine={patchLine}
          onRemoveLine={removeLine}
          onAddLine={addLine}
          warehouseOptions={warehouseOptions}
          onChangeWarehouse={changeWarehouse}
          clearedWarehouseCount={lines.filter((line) => line.warehouseCleared).length}
          businessUnitName={businessUnitName}
          isInspectionPlanMissing={oqcReadiness.isMissing}
          isLocked={isLocked}
          isSubmitBlocked={submitBlockReason() !== null}
          isSaving={isSaving}
          banner={<SaveErrorBanner error={create.error} />}
          onSubmit={submit}
          onCancel={cancelStandalone}
        />
      )}
      {confirmingDiscard && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          /* 관리웹 공통 저장 안 한 변경 창(omf-all-around#378). */
          title={messages.common.unsavedLeave.title}
          showCloseButton={false}
          onClose={() => {
            setConfirmingDiscard(false);
          }}
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  setConfirmingDiscard(false);
                }}
              >
                {messages.common.unsavedLeave.keep}
              </Button>
              <Button
                onClick={() => {
                  setConfirmingDiscard(false);
                  closeStandalone();
                }}
              >
                {messages.common.unsavedLeave.confirm}
              </Button>
            </>
          }
        >
          <p>{messages.common.unsavedLeave.body}</p>
        </Dialog>
      )}
      {skipRows !== null && (
        <InspectionSkipDialog
          rows={skipRows}
          confirmLabel={
            isStandalone ? t.inspectionSkip.confirmStandalone : t.inspectionSkip.confirm
          }
          onCancel={() => {
            setSkipRows(null);
          }}
          onConfirm={() => {
            setSkipRows(null);
            send();
          }}
        />
      )}
      {deselectConfirm.dialog}
    </>
  );
};
