import { formatPlantDateTime } from '../../patterns/plant-time';

/**
 * 시각 표기 둘 — 머리글의 **기준 시각**과 표의 **최근 거래**.
 *
 * 기준 시각 — **재고는 조회 시점의 스냅샷**이라는 사실을 화면이 밝히기 위한 표기.
 *
 * 이 화면은 자동으로 갱신되지 않는다(대시보드가 아니다 — 이슈 #21 §5). 그래서 지금 보이는
 * 수량이 언제의 것인지 밝히지 않으면 사용자가 실시간으로 읽는다.
 *
 * **순수 함수만 둔다.** 함수 안에서 `new Date()`를 부르면 아무것도 안 했는데 시각이 계속 바뀌고,
 * 테스트가 실행 환경의 시각을 검사하게 된다. 「응답이 도착한 시각」은 호출부가 인자로 준다
 * (`useQuery`의 `dataUpdatedAt` — 렌더 시각이 아니다).
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

/**
 * 응답이 도착한 시각을 「YYYY-MM-DD HH:mm」으로 옮긴다.
 *
 * **공장 시각(베트남)으로 읽는다** — UTC 글자를 잘라 내면 일곱 시간 전으로 보여 「낡은 자료」로 오인된다.
 *
 * `dataUpdatedAt`은 아직 받은 자료가 없으면 0이다. 그때 1970년을 내면 사용자가
 * 그 시각의 재고를 본 것으로 읽으므로 표기 자체를 내지 않는다.
 */
export const formatAsOf = (updatedAt: number | null): string | null => {
  if (updatedAt === null || updatedAt === 0) return null;

  /* 공장 시각(베트남)으로 — 이 화면의 다른 일시(조정 · 폐기 이력 등)와 같은 기준(사용자 결정 · omf-all-around#405). */
  return formatPlantDateTime(new Date(updatedAt).toISOString());
};

/**
 * 최근 거래 시각을 표의 「yyyy-MM-dd HH:mm」으로 옮긴다(⭐ 관리웹 날짜 표기 통일 · 사용자 지시 2026-10-19).
 *
 * **계약이 주는 값을 그대로 그리지 않는다.** `lastTransactionAt`은 시간대까지 붙은
 * `2026-08-06T09:12:00+09:00` 형태(25자)라, 그대로 내면 열에서 여러 줄로 접히고
 * 사람이 읽을 형태도 아니다 — 브라우저 확인 F-B2가 드러낸 열 폭 문제의 한 축이다.
 *
 * **공장 시각으로 읽는다**(`formatAsOf`와 같은 기준).
 * 깨진 값에는 표기를 지어내지 않고 `null`을 돌려 대시로 두게 한다.
 */
export const formatTransactionAt = (at: string | null): string | null => {
  if (at === null || at === '') return null;

  /*
   * 공장 시각(베트남)으로 읽는다 — 보는 PC의 시간대로 읽으면 한국 PC에서 조정 · 폐기 이력(공장 시각)과 2시간 어긋난다
   * (사용자 결정 · omf-all-around#405).
   */
  return formatPlantDateTime(at);
};
