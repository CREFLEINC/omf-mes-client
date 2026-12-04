import { plantToday } from '../../patterns/plant-time';

/**
 * 실사 줄 저장 요청의 공용 조각 — 위치 줄을 읽는 쪽 크기와 영업일 · 발생 시각(omf-all-around#393).
 *
 * 옛 재고실사 화면의 치환 본문 조립(줄 판정 · 막힘 사유 · 본문)은 현황 관리의 `stock-status/count-lines.ts`
 * (`planLocationSave`)로 옮겼다. 위치 하나의 줄 전체를 바꾸는 저장이라 그 위치 줄을 끝까지 읽은 위에서만 본문을 만든다.
 */

/**
 * 한 위치의 라인을 한 번에 받으려는 쪽 크기.
 *
 * **화면이 정한 잘림 완화값이며 보장이 아니다.** 계약의 `size`는 전 오퍼레이션 `default: 50`이고
 * **`maximum`이 없다**(실측) — 어떤 값도 계약 근거가 없다. 한 위치의 라인이 몇 건인지 화면이
 * 알 수 없으므로 어떤 값을 넣어도 잘릴 수 있다.
 *
 * **보장은 잘림 판정이 한다**(쪽을 끝까지 읽었는지 · `fetchAllCountLines`). 이 값은 그 일이 **덜 일어나게** 할 뿐이다.
 * 서버가 상한을 두고 400을 돌려주면 이 상수부터 의심한다 — 고칠 자리가 여기 하나다.
 */
export const LOCATION_LINE_PAGE_SIZE = 200;

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

/**
 * 실행 환경이 UTC와 얼마나 떨어져 있는지. `+09:00` 꼴이다.
 *
 * offset이 없는 문자열을 그대로 보내면 같은 글자가 지역마다 다른 순간을 가리킨다(공유계약 C-1).
 */
const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

/**
 * 영업일 — **실행 시각의 공장 날짜로 파생한다**(계획 §6.4 · omf-all-around#364 — 브라우저 날짜면
 * 한국 PC 00:00~02:00 에 하루 앞선 날이 된다).
 *
 * 계약이 필수로 요구하는데 산출 규칙(야간조 경계 등)이 어디에도 정의돼 있지 않다. 별도 입력칸을
 * 두는 대안은 **사용자가 무엇을 넣어야 하는지 화면이 설명할 수 없어** 택하지 않았다.
 * 실사 결과는 세는 그 자리에서 넣는 값이라 실행 시각과 갈릴 이유도 적다(입하 일시가 따로 있는
 * W-01-03과 다른 점이다).
 *
 * **`toISOString`을 쓰지 않는다** — UTC로 옮겨 버려 자정 경계에서 날짜가 하루 어긋난다.
 */
export const toBusinessDate = (at: Date): string => plantToday(at);

/** 발생 시각의 날짜 조각 — 브라우저 시각·offset 과 짝이라 같은 순간을 가리킨다. */
const toLocalDate = (at: Date): string =>
  `${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1, 2)}-${pad(at.getDate(), 2)}`;

/** 발생 시각 — 제출 순간이다. 사용자가 정할 값이 아니라 입력칸을 두지 않는다(공유계약 C-1). */
export const toOccurredAt = (at: Date): string =>
  `${toLocalDate(at)}T${pad(at.getHours(), 2)}:${pad(at.getMinutes(), 2)}:` +
  `${pad(at.getSeconds(), 2)}${offsetText(at)}`;
