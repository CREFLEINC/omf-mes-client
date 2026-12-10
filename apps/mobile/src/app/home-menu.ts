import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type TerminalWorkCountKey = keyof components['schemas']['TerminalWorkCounts'];

const t = messages.shellHome;

/** 창고 유형 — 자재 창고(`WAREHOUSE_TYPE`). */
const PRODUCTION_WAREHOUSE = 'PRODUCTION';

export interface HomeScreen {
  to: string;
  label: string;
  /** Material Symbols 이름. 글자를 다 읽기 전에 모양으로 먼저 찾는다. */
  icon: string;
  /** 무엇을 하는 화면인지 한 줄. 업무 화면의 행에 이름 아래로 선다. */
  description: string;
  /** 남은 작업 수의 키(`/app/terminal-work-counts`, 피처 002). 인계 작업 화면만 갖는다. */
  countKey?: TerminalWorkCountKey;
  /** 목록에 걸지 않고 다른 화면에서만 들어오는 화면의 앞 화면 주소. 앱바의 ← 가 그 화면으로 간다. */
  parent?: string;
  /** 이 유형의 창고(`WAREHOUSE_TYPE`)에 연결된 단말에서만 목록에 건다. 창고가 없는 단말에는 건다. 주소로는 열린다. */
  onlyAtWarehouseTypes?: readonly string[];
  /** 창고가 지정된 단말에서만 목록에 건다 — 그 창고 안에서 하는 일이다. 창고를 아직 모르면 건다. 주소로는 열린다. */
  needsWarehouse?: boolean;
}

export interface HomeArea {
  /** 주소 조각. `/screens/<id>` 로 연다. */
  id: string;
  label: string;
  /** 무엇이 들어 있는지 한 줄. 업무 이름만으로는 어느 쪽인지 헷갈리는 작업이 있다. */
  summary: string;
  icon: string;
  screens: HomeScreen[];
}

/**
 * 작업 목록을 자재가 흐르는 차례대로 업무로 묶는다(생산 현장은 감춤 — 아래 `hiddenScreens`).
 *
 * 전에는 설계 IA 의 아홉 묶음 스물한 타일을 한 화면에 늘어놓아, 첫 화면에서 고를 것이 너무
 * 많았다(사용자 지시 2026-10-20). 현장은 「무슨 일을 하러 왔나」로 찾으므로 일이 일어나는 자리로
 * 묶는다 — 들어오는 자재(입고), 창고 안(창고), 라인·설비(생산 현장), 나가는 제품(제품 출하).
 *
 * 전송 기록 두 화면은 업무가 아니라 묶음에 두지 않는다. 앱바의 칩과 홈의 전송 현황이 그 길이다.
 *
 * 아이콘은 일의 모양으로 고른다. 화면 이름이 비슷한 것끼리(입하·입고·적치) 글자로만 가르면
 * 끝까지 읽어야 구별된다.
 */
export const homeAreas: HomeArea[] = [
  {
    id: 'inbound',
    label: t.areas.inbound.label,
    summary: t.areas.inbound.summary,
    icon: 'local_shipping',
    screens: [
      {
        to: '/inbound-receipt',
        label: messages.inboundReceipt.title,
        icon: 'local_shipping',
        description: t.screens.inboundReceipt,
      },
      /* M-01-03 입하 마감(005) — 입하 등록 다음(screens/M-01-03.md). */
      {
        to: '/inbound-close',
        label: messages.inboundClose.title,
        /* 제품 피킹(inventory)과 겹치지 않게 — 입하를 끝맺는 일(PDA 최근 화면 정돈 2026-12-10). */
        icon: 'assignment_turned_in',
        description: t.screens.inboundClose,
      },
    ],
  },
  {
    id: 'warehouse',
    label: t.areas.warehouse.label,
    summary: t.areas.warehouse.summary,
    icon: 'warehouse',
    screens: [
      {
        to: '/putaway',
        countKey: 'putaway',
        label: messages.putaway.title,
        icon: 'shelves',
        description: t.screens.putaway,
      },
      /*
       * M-01-15 반납 입고(019) — 「적치·입고 완료」 바로 아래. 반납도 입고·적치의 한 갈래라 같은 손 동선에 둔다. 기다리는
       * 작업이 아니라 가져올 때 하는 일이라 배지를 두지 않는다(시안 ④). 권한 M-01-15 는 서버가 지킨다.
       */
      {
        to: '/material-return',
        label: messages.materialReturn.pda.title,
        icon: 'assignment_return',
        description: messages.materialReturn.pda.menuDescription,
      },
      /* M-01-14 적치 기록(011) — 적치 다음. 남은 일이 아니라 지난 기록이라 배지를 두지 않는다. */
      {
        to: '/putaway-history',
        label: messages.putawayHistory.title,
        icon: 'history',
        description: t.screens.putawayHistory,
      },
      {
        to: '/stock-transfer',
        countKey: 'stockTransferArrival',
        label: messages.stockTransfer.title,
        icon: 'swap_horiz',
        description: t.screens.stockTransfer,
      },
      /*
       * 위치 이동 — 「재고 이동」 바로 아래(사용자 결정 2026-12-10, 개선안 A). 전에는 재고 이동 「보내기」 탭에서 도착 창고로
       * 자기 창고를 골라야 나타나 찾지 못했다. 이 PDA 의 창고 안에서만 옮기므로 창고 없는 단말에는 걸지 않는다.
       */
      {
        to: '/location-move',
        label: messages.locationMove.title,
        icon: 'move_location',
        description: t.screens.locationMove,
        needsWarehouse: true,
      },
      {
        to: '/material-picking',
        countKey: 'materialPicking',
        label: messages.materialPicking.title,
        icon: 'outbox',
        description: t.screens.materialPicking,
      },
      /*
       * M-01-16 생산창고 출고(021) — 「자재 출고·피킹」 바로 다음. 생산 창고 W/O 출고 지시서(LOT 통째)는 이 화면에만 보인다.
       * 남은 지시서 수는 `productionIssue`(서버 추가 가정). 권한 M-01-16 은 서버가 지킨다(PDA 홈은 권한으로 타일을 거르지 않는다).
       * 생산 창고가 아닌 창고에 연결된 단말에는 걸지 않는다 — 생산 창고에서 하는 일이다(사용자 지시 2026-12-02). 처음에는
       * 자재 창고 단말에서만 감췄는데, 화면은 생산 창고가 아니면 모두 막아 완제품 · 일반 창고 단말은 들어가서야 막혔다
       * (PDA 사용성 점검 2-3). 화면이 막는 조건(`listScopeOf`)과 같게 둔다.
       */
      {
        to: '/production-issue',
        countKey: 'productionIssue',
        onlyAtWarehouseTypes: [PRODUCTION_WAREHOUSE],
        label: messages.productionIssue.title,
        icon: 'conveyor_belt',
        description: messages.productionIssue.menuDescription,
      },
      {
        to: '/shopfloor-receipt',
        label: messages.shopfloorReceipt.title,
        icon: 'factory',
        description: t.screens.shopfloorReceipt,
      },
      {
        to: '/physical-count',
        label: messages.physicalCount.title,
        icon: 'fact_check',
        description: t.screens.physicalCount,
      },
      {
        to: '/material-location',
        label: messages.materialLocation.title,
        icon: 'pin_drop',
        description: t.screens.materialLocation,
      },
      /* 재고 조회 — 이 PDA 에 지정된 창고의 품목별 재고 · LOT(사용자 지시 2026-12-11). 창고 없는 단말에는 걸지 않는다. */
      {
        to: '/stock-inquiry',
        label: messages.stockInquiry.title,
        icon: 'inventory_2',
        description: t.screens.stockInquiry,
        needsWarehouse: true,
      },
    ],
  },
  {
    id: 'shipping',
    label: t.areas.shipping.label,
    summary: t.areas.shipping.summary,
    icon: 'inventory_2',
    screens: [
      {
        to: '/product-receipt',
        label: messages.productReceipt.title,
        icon: 'warehouse',
        description: t.screens.productReceipt,
      },
      {
        to: '/product-picking',
        countKey: 'shipmentPicking',
        label: messages.productPicking.title,
        icon: 'inventory',
        description: t.screens.productPicking,
      },
      /* M-04-05 LOT 분리 확인(피처 013) — POP 에서 나눈 두 라벨을 스캔해 확인한다. 남은 작업 수는 두지 않는다. */
      {
        to: '/product-lot-split-confirm',
        label: messages.productLotSplitConfirm.title,
        icon: 'call_split',
        description: t.screens.productLotSplitConfirm,
      },
    ],
  },
];

/**
 * 라우트는 남기되 업무 목록에서 **감춘** 작업 화면(피처 010 · omf-all-around#305).
 *
 * 주소로는 열리고, 열리면 사번 확인은 다른 작업 화면과 같다(`isWorkScreen`). `screenOf` 는 목록의 화면만
 * 찾는다. 포장 · 재포장(M-04-03)은 서버와 함께 걷어 냈다(사용자 결정 2026-12-03).
 */
export const hiddenScreens: HomeScreen[] = [
  /*
   * 임시 위치 적재 — 적치·입고 완료에서 LOT 을 들고 [임시 적치]로만 들어온다. 목록에서 열면 들고 올 LOT 이 없어
   * 「적치로 가라」는 안내뿐이라 목록에서 뺐다(사용자 지시 2026-11-23).
   */
  {
    to: '/temporary-putaway',
    label: messages.temporaryPutaway.title,
    icon: 'move_to_inbox',
    description: t.screens.temporaryPutaway,
    parent: '/putaway',
  },
  /*
   * 아직 현장에서 쓰지 않는 작업 — 입하 오류 등록 · 재생재 등록과 일부 생산 현장 업무
   * (사용자 지시 2026-11-20 「숨김 처리해서 사용자가 접근 못하게」). 다시 열 때는 위 목록으로 옮긴다.
   */
  {
    to: '/inbound-variance',
    label: messages.inboundVariance.title,
    icon: 'report',
    description: t.screens.inboundVariance,
  },
  {
    to: '/recycle-entry',
    label: messages.recycleEntry.title,
    icon: 'recycling',
    description: t.screens.recycleEntry,
  },
  {
    to: '/repair-roundtrip',
    label: messages.repairRoundtrip.title,
    icon: 'build',
    description: t.screens.repairRoundtrip,
  },
  {
    to: '/equipment-inspection',
    label: messages.equipmentInspection.title,
    icon: 'checklist',
    description: t.screens.equipmentInspection,
  },
  {
    to: '/equipment-failure',
    label: messages.equipmentFailureReport.title,
    icon: 'warning',
    description: t.screens.equipmentFailure,
  },
];

/** 모든 작업 화면. 주소로 찾는다. */
export const homeScreens: HomeScreen[] = homeAreas.flatMap((area) => area.screens);

export const screenOf = (path: string): HomeScreen | undefined =>
  homeScreens.find((screen) => screen.to === path);

/** 사번이 있어야 하는 작업 화면인가 — 목록의 화면과 감춘 화면 둘 다. */
export const isWorkScreen = (path: string): boolean =>
  screenOf(path) !== undefined || hiddenScreens.some((screen) => screen.to === path);

/** 목록에 없는 화면이 돌아갈 앞 화면 — 임시 위치 적재 › 적치·입고 완료. */
export const parentScreenOf = (path: string): HomeScreen | undefined => {
  const parent = hiddenScreens.find((screen) => screen.to === path)?.parent;

  return parent === undefined ? undefined : screenOf(parent);
};

/**
 * 이 단말의 목록에 거는 작업들 — 단말 창고의 유형에 맞지 않는 화면을 뺀다. 유형을 모르면(창고 없음 · 아직 못 읽음) 유형으로는
 * 거르지 않는다. 창고가 지정되지 않은 단말(`null`)에는 창고가 있어야 하는 화면을 걸지 않는다. 아직 모르면(`undefined`) 건다.
 */
export const visibleScreens = (
  area: HomeArea,
  warehouse: { typeCode?: string } | null | undefined,
): HomeScreen[] => {
  const typeCode = warehouse?.typeCode;

  return area.screens.filter(
    (screen) =>
      (screen.needsWarehouse !== true || warehouse !== null) &&
      (typeCode === undefined ||
        screen.onlyAtWarehouseTypes === undefined ||
        screen.onlyAtWarehouseTypes.includes(typeCode)),
  );
};

export const areaOf = (id: string | undefined): HomeArea | undefined =>
  homeAreas.find((area) => area.id === id);

/** 작업 화면이 걸린 업무. 작업 화면에서 그 업무의 작업 목록으로 돌아갈 때 쓴다. */
export const areaOfScreen = (path: string): HomeArea | undefined =>
  homeAreas.find((area) => area.screens.some((screen) => screen.to === path));
