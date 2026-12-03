import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

/**
 * W-01-04 화면 슬라이스의 계약.
 *
 * `api-client`는 `import type`으로만 참조한다 — 런타임 코드를 끌어오지 않아야 화면의 순수성이 유지된다.
 *
 * 이 화면은 **실사 전표를 읽고 쓴다.** 읽기는 `GET /inventory/counts`·같은 경로의 상세와
 * `/lines`·참조 다섯이고, 쓰기는 개시·라인 치환·마감 셋이다.
 * **이 PR에서 쓰기 셋이 다 섰다** — 마감이 마지막이다.
 *
 * 이 파일은 이 화면이 소유한다. **다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다** —
 * 형태가 같아도 리소스 이름이 박힌 타입을 공유하면 한 화면의 계약 변화가 다른 화면을 끌고 간다.
 */

type InventoryCountResponse = components['schemas']['InventoryCount'];
type InventoryCountSummaryResponse = components['schemas']['InventoryCountSummary'];
type InventoryCountLineResponse = components['schemas']['InventoryCountLine'];
type InventoryCountDetailResponse = components['schemas']['InventoryCountDetailResponse'];

export type PageMeta = components['schemas']['PageMeta'];

const t = messages.stocktaking;

/**
 * 화면이 다루는 실사 전표 한 건.
 *
 * **계약 응답의 값을 전부 옮긴다** — 이 스키마는 필드가 일곱뿐이고 그중 여섯이 화면에 보인다.
 * `warehouseId`는 이름을 푸는 열쇠이고 화면에 그대로 나오지 않는다(#44).
 *
 * `statusCode`는 **표시용일 뿐 분기용이 아니다**(계획 결정 2 · 공유계약 G-2). 값 집합이
 * 확정되지 않아 화면이 값으로 단계를 판정하면 값이 정해질 때 조용히 틀린다.
 */
export interface CountView {
  inventoryCountId: number;
  inventoryCountNo: string;
  countTypeCode: string;
  warehouseId: number;
  plannedDate: string;
  blindCount: boolean;
  statusCode: string;
}

/** 응답 한 건을 화면 타입으로 옮기는 **유일한 지점**이다. */
export const toCountView = (data: InventoryCountResponse): CountView => ({
  inventoryCountId: data.inventoryCountId,
  inventoryCountNo: data.inventoryCountNo,
  countTypeCode: data.countTypeCode,
  warehouseId: data.warehouseId,
  plannedDate: data.plannedDate,
  blindCount: data.blindCount,
  statusCode: data.statusCode,
});

/**
 * 실사 진행 요약 — **서버가 계산해 상세 응답에 함께 내려준다**(착수 이슈 §6 ⭐).
 *
 * 화면은 이 넷을 **세지 않는다.** 창고 하나의 라인이 수백~수천 건이라 전 라인을 받아 세면
 * 쪽과 어긋나고, 라인 목록의 `page.total`로 대신해도 위치로 좁혀 받은 수라 합계가 다르다.
 */
export interface CountSummaryView {
  plannedCount: number;
  countedCount: number;
  uncountedCount: number;
  varianceCount: number;
  /** 지금 마감할 수 있는가 — 서버가 판정한다(현황 관리 안의 실사 · omf-all-around#393). */
  closable?: boolean;
  /** 마감을 막는 이유 코드 — 화면은 이 값으로 안내 문구를 고른다(계약 G-3). */
  closeBlockedReasonCode?: string | null;
}

export const toCountSummaryView = (data: InventoryCountSummaryResponse): CountSummaryView => ({
  plannedCount: data.plannedCount,
  countedCount: data.countedCount,
  uncountedCount: data.uncountedCount,
  varianceCount: data.varianceCount,
  closable: data.closable,
  closeBlockedReasonCode: data.closeBlockedReasonCode ?? null,
});

/** 상세 응답 한 벌. 헤더와 요약이 **한 번의 조회로 함께 온다**. */
export interface CountDetailView {
  count: CountView;
  summary: CountSummaryView;
}

export const toCountDetailView = (data: InventoryCountDetailResponse): CountDetailView => ({
  count: toCountView(data.inventoryCount),
  summary: toCountSummaryView(data.summary),
});

/**
 * **계약이 필수라고 말해도 런타임에 없을 수 있는 수량을 읽는다**(계획 결정 4 · 어긋남 1).
 *
 * 병합 스펙은 `systemQty`를 `required`에 두는데 그 설명은 「블라인드 실사에서는 내려보내지
 * 않는다」다. 타입을 믿고 그대로 쓰면 블라인드 응답에서 `undefined`가 수량 자리에 그려진다.
 *
 * **`??`를 쓰지 않는 이유**는 0 때문이다 — 계약이 `minimum: 0`이라 0은 정상 값이고,
 * `??`는 0을 통과시키지만 `||`는 뭉갠다. 여기서는 「수가 왔는가」만 본다.
 */
const readOptionalQty = (value: number | undefined): number | null =>
  typeof value === 'number' ? value : null;

/**
 * 화면이 다루는 실사 라인 한 줄.
 *
 * **카운트 시각(`countedAt`)·담당자(`countedBy`)를 담지 않는다**(계획 결정 9). 착수 이슈 §4가
 * 「카운트 시각 컬럼이 비지 않도록 설계돼 있어 그것만으로는 미실사를 판정할 수 없다」고 밝힌
 * 값이라, 표에 내면 사용자가 실사 여부로 읽는다. 타입에 자리를 두지 않으면 화면으로 샐 경로도 없다.
 * **요청에는 싣는다** — 계약 필수이며 그 조립은 PR ③에 있다.
 *
 * **`systemQty`가 `null`인 것과 `varianceQty`가 `null`인 것은 서로 다른 사실이다**(통보 273 및
 * 구현 코드 대조 · 대응표 P0 — 착수 이슈 §4 작성 뒤에 계약이 `counted` 플래그를 얻으며 갈렸다).
 *
 * | 필드 | `null`의 뜻 | 판정 축 |
 * | --- | --- | --- |
 * | `systemQty` | 블라인드 실사라 **응답 자체에 키가 없다** | 실사 헤더의 `blindCount` |
 * | `varianceQty` | 이 줄을 **아직 세지 않았다** — 응답은 오지만 0으로 마스킹돼 있다 | 이 줄의 `counted` |
 *
 * ⚠ **`systemQty`의 부재로 미실사를 가르지 않는다.** 블라인드 실사는 실사한 줄도 `systemQty`가
 * 없다 — 그 축으로 가르면 **실사한 줄까지 미실사로 떨어진다.** 미실사 여부를 알아야 하는 자리는
 * `counted`를 직접 읽는다(예: `variance-rule.ts`의 `isVarianceStale`).
 */
export interface CountLineView {
  inventoryCountLineId: number;
  lineNo: number;
  locationId: number;
  itemId: number;
  /** nullable — 값이 없으면 **빈 값이지 참조 실패가 아니다**(W-01-10 전례). */
  lotId: number | null;
  /** **블라인드에서는 오지 않는다.** `null`이 그 사실이다. */
  systemQty: number | null;
  /**
   * 이 줄을 실제로 세었는가(계약 `counted` · 통보 273). **미실사 여부를 가르는 유일한 축이다** —
   * `systemQty`·`countedQty`·`varianceQty`의 결측·마스킹 여부는 전부 이 값에서 파생하지,
   * 거꾸로 그 값들의 모양(`null`·`0`)으로 이 필드를 추론하지 않는다.
   */
  counted: boolean;
  /** **거짓이면 마스킹된 0이다**(통보 273) — 실제로 「0개를 셌다」는 뜻이 아니다. `counted`로 가른다. */
  countedQty: number;
  /**
   * 서버가 계산한다(`readOnly`). 화면은 다시 계산하지 않는다.
   *
   * **`counted`가 거짓이면 `null`로 옮긴다**(통보 273). 계약상 이 값은 미실사 줄에서도 항상
   * 실려 오지만 0으로 마스킹돼 있다 — 응답에 값이 있다고 그대로 옮기면 「아직 안 세었다」가
   * 「차이가 없다」로 보인다. `systemQty`처럼 응답에 키가 빠지는 것이 아니라는 점이 다르다.
   */
  varianceQty: number | null;
  uomId: number;
  varianceReasonCode: string | null;
}

/** 라인 한 줄을 화면 타입으로 옮기는 **유일한 지점**이다. */
export const toCountLineView = (data: InventoryCountLineResponse): CountLineView => ({
  inventoryCountLineId: data.inventoryCountLineId,
  lineNo: data.lineNo,
  locationId: data.locationId,
  itemId: data.itemId,
  lotId: data.lotId ?? null,
  systemQty: readOptionalQty(data.systemQty),
  counted: data.counted,
  countedQty: data.countedQty,
  /*
   * **마스킹은 `counted`로 가른다 — 응답에 값이 왔는지로 가르지 않는다**(통보 273). `varianceQty`는
   * `systemQty`와 달리 미실사 줄에서도 키 자체는 실려 오고 값만 0으로 마스킹돼 있어, `readOptionalQty`
   * 같은 결측 판정으로는 절대 걸러지지 않는다.
   */
  varianceQty: data.counted ? readOptionalQty(data.varianceQty) : null,
  uomId: data.uomId,
  // `??`를 쓴다 — 빈 문자열은 서버가 보낸 값이라 `null`로 뭉개면 그 사실이 사라진다.
  varianceReasonCode: data.varianceReasonCode ?? null,
});

/** 목록 조회 결과. `page`는 쪽 이동과 위치 표시의 정본이다. */
export interface CountListResult {
  items: CountView[];
  page: PageMeta;
}

/**
 * 한 위치의 라인 조회 결과.
 *
 * **`page`를 쪽 이동에 쓰지 않는다** — 이 표에는 쪽이 없다. 한 위치는 한 번에 받아야 하고
 * (치환이 위치 전체를 덮으므로) `page.total`은 **전건을 받았는지 재는 데만** 쓴다
 * (`line-replace-request.ts`의 잘림 판정 · 계획 결정 8).
 *
 * **치환 응답도 같은 모양이다.**
 */
export interface CountLineListResult {
  items: CountLineView[];
  page: PageMeta;
}

/**
 * 쓰기 결과 — **슬롯 하나에 갈래 둘**(계획 결정 14).
 *
 * 쓰기는 셋이지만(개시 · 위치 저장 · 마감) 위치 저장 성공은 오른쪽 아래 알림으로 낸다(#360) —
 * 결과 구획에 서는 것은 개시 · 마감 둘이다. 구획을 따로 두면 둘이 동시에 보이는 상태가
 * 생긴다 — **어느 갈래가 보이는지 타입이 정하고** 새 결과가 앞 결과를 덮는다.
 * 수명 표의 「결과 구획」이 열 하나로 서는 근거도 이것이다.
 *
 * **내부 번호는 마감 갈래에만 있고 그것도 주소 전용이다**(#44 · D-18). 개시 갈래는
 * 여전히 자리가 없어 샐 경로가 없다. 마감 갈래에 한 칸이
 * 생긴 것은 재고조정(W-01-12)으로 잇는 주소를 만들려면 번호가 필요해서이며, **그리지 않는다**
 * (부품이 그 값을 `href`로만 쓰고, 렌더 글자에 없음을 감지기가 센다).
 */
export type ResultView =
  | { kind: 'opened'; countNo: string }
  /**
   * 실사를 마감했다 — **되돌릴 수 없는 마지막 단계다.**
   *
   * `statusCode`는 **응답이 준 값을 그대로** 담는다(공유계약 G-2 · 계획 결정 12). 화면이
   * 「마감됨」을 판정하지 않는 근거가 실측에 있다 — 목 서버의 `:close` 200 응답이
   * `IN_PROGRESS`를 되돌려 준다. 값으로 판정했다면 그 자리에서 거짓말을 한다.
   *
   * `summary`도 **응답이 준 것**이다. 마감한 순간의 진행 상황이 결과에 박혀 있어야, 그 뒤
   * 다른 실사를 골라 위 구획의 요약이 바뀌어도 「무엇을 마감했는가」가 흔들리지 않는다.
   *
   * `inventoryCountId`는 **재고조정으로 잇는 주소에만 쓴다**(D-18 · #44). 화면에 그리지 않으며
   * 그 사실은 부품의 감지기가 센다 — 계약이 조정의 실사 참조를 내부 번호로 받으므로
   * 업무 번호로는 주소를 만들 수 없다.
   */
  | {
      kind: 'closed';
      inventoryCountId: number;
      /** 실사 창고 — [조정 등록]이 여는 재고조정 창이 이 창고로 고정된다(omf-all-around#394). */
      warehouseId: number;
      countNo: string;
      statusCode: string;
      summary: CountSummaryView;
    };

/**
 * 선택 목록의 원본 항목.
 *
 * **사용 여부는 선택지를 거르는 데 쓰지 않고 표식을 붙이는 데 쓴다.** 지금은 쓰지 않는
 * 창고를 대상으로 한 과거 실사가 실제로 있고, 미사용 값을 빼면 그 실사를 조건으로 찾을 방법이 사라진다.
 */
export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

/** 값 목록이 확정되지 않은 코드 셋. 선택지와 자리표시는 `code-options.ts`가 소유한다. */
export type StocktakingCodeKey = 'countType' | 'varianceReason';

/**
 * 블라인드 여부의 표기. **읽히는 말로 낸다** — `true`·`false`를 그대로 내면 값이 읽히지 않는다.
 *
 * 목록 표의 칸과 고른 실사의 제목줄이 **같은 함수**를 쓴다. 자리마다 따로 만들면 한쪽이
 * 「Y/N」이 되는 식으로 갈린다.
 */
export const describeBlindCount = (blindCount: boolean): string =>
  blindCount ? t.values.blindYes : t.values.blindNo;
