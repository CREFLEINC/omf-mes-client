/**
 * 보기(묶는 축) — 이 화면의 정체를 정하는 축이다.
 *
 * 계약의 `/inventory/balances`는 **호출 한 번에 축 하나만** 묶는다(`groupBy`). 그래서
 * 「품목별·LOT별·위치별」은 세 화면이 아니라 **같은 목록의 세 보기**이고, 축이 조건 줄·요청·
 * 표 열 구성·그룹 헤더·기본 정렬을 전부 관통한다.
 *
 * 순수 함수만 둔다 — 주소 문자열을 읽고 계약 파라미터를 만드는 일뿐이라 화면을 띄우지 않고
 * 고정할 수 있다. 이 화면 최대 위험 자리라(계획 §8 R1) 판정을 한곳에 모은다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

/** 화면이 쓰는 보기 이름. 주소 키 `view`에 그대로 실린다 — 계약의 낱말을 주소에 쓰지 않는다. */
export type ViewAxis = 'item' | 'lot' | 'location';

/** 탭 순서이자 유효 값 목록. 순서가 곧 시각·키보드 순서다. */
export const VIEW_AXES: readonly ViewAxis[] = ['item', 'lot', 'location'];

/**
 * 기본 보기. **계약 기본값(`groupBy: ITEM`)과 같은 축을 고른다** —
 * 다르면 첫 조회가 기본값을 명시해야 해서 요청 URL이 이유 없이 길어진다.
 */
export const DEFAULT_VIEW: ViewAxis = 'item';

const isViewAxis = (value: string): value is ViewAxis =>
  (VIEW_AXES as readonly string[]).includes(value);

/**
 * 주소가 담은 보기. **모르는 값은 기본 보기로 읽는다.**
 *
 * 주소는 손으로 고쳐지는 자리다. 모르는 값을 그대로 요청에 실으면 계약 열거값 밖이라
 * 조회 전체가 400으로 죽고, 사용자에게는 「조회가 늘 안 된다」로만 보인다.
 */
export const readViewAxis = (raw: string | null): ViewAxis => {
  const value = raw ?? '';

  return isViewAxis(value) ? value : DEFAULT_VIEW;
};

/** 계약이 받는 묶는 축. 품목별은 키 자체가 생기지 않는다. */
export interface GroupByQuery {
  groupBy?: 'LOT' | 'LOCATION';
}

/**
 * 보기를 계약 파라미터로 옮긴다.
 *
 * **품목별은 싣지 않는다** — 계약 기본값이 `ITEM`이라 실으면 같은 조회의 요청 URL이 두 가지가 된다.
 * 「기본값은 주소에도 요청에도 적지 않는다」는 이 화면의 규칙이 쪽·`includeZero`와 같다.
 */
export const toGroupByQuery = (view: ViewAxis): GroupByQuery => {
  switch (view) {
    case 'item':
      return {};
    case 'lot':
      return { groupBy: 'LOT' };
    case 'location':
      return { groupBy: 'LOCATION' };
  }
};

/** 1단 그룹 헤더가 묶는 축. `null`이면 그룹 헤더를 만들지 않는다. */
export type GroupAxis = 'item' | 'location';

/**
 * 그 보기의 그룹 헤더 축.
 *
 * **1단뿐이다**(이슈 #21 §4 미결 4 — 다단 위치 트리를 만들지 않는다). 반환값이 하나거나
 * 없음이라 중첩 그룹을 만들 자리가 구조적으로 없다.
 *
 * 품목별에 그룹이 없는 이유: 행 하나가 곧 품목이라 묶으면 그룹마다 행이 하나씩 남는다.
 * LOT별 · 위치별도 묶지 않는다 — 줄마다 품목 · 위치 칸이 있어 머리 줄이 같은 글을 되풀이한다(사용자 지시 2026-12-02 ·
 * 위치별은 LOT별과 같은 모양으로). 머리 줄을 다시 쓸 보기가 생기면 여기서 축을 돌려준다.
 */
export const groupAxisOf = (view: ViewAxis): GroupAxis | null => {
  switch (view) {
    case 'item':
    case 'lot':
    case 'location':
      return null;
  }
};
