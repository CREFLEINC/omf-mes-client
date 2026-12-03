/**
 * 생산 라인별 편성의 보는 기간 — 주(월~일 7일) · 월(1일~말일)(사용자 결정 2026-12-02 「주 7일 고정 · 월은 A안」).
 *
 * 주 이름은 월요일에 시작하는 주를 목요일이 든 달로 센다(ISO 8601 과 같은 규칙) — 2026-11-30 ~ 12-06 은 「12월 1주」,
 * 2026-12-28 ~ 2027-01-03 은 「12월 5주」. 날짜는 공장 날짜 문자열로만 다룬다(plan-view-model 과 같다).
 */
import { planWeek, shiftPlanDate } from './plan-view-model';

export type BoardUnit = 'week' | 'month';

const ymd = (date: string) => ({
  year: Number(date.slice(0, 4)),
  month: Number(date.slice(5, 7)),
  day: Number(date.slice(8, 10)),
});

/** 그 날이 든 달의 1일 ~ 말일. 날짜가 아니면 빈 목록. */
export const planMonth = (date: string): string[] => {
  if (shiftPlanDate(date, 0) === '') return [];
  const month = date.slice(0, 7);
  const dates: string[] = [];
  for (let day = `${month}-01`; day.slice(0, 7) === month; day = shiftPlanDate(day, 1))
    dates.push(day);
  return dates;
};

/** 달을 `months` 만큼 옮긴 그 달 1일. */
export const shiftPlanMonth = (date: string, months: number): string => {
  const { year, month } = ymd(date);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
};

/**
 * 주 이름 — 그 주 목요일이 든 달의 몇째 주(「12월 1주」). `shownMonth`(그 달 아무 날)를 주면, 그 달의 주는 달 이름을 뺀다
 * (「1주」, 월 보기 머리 띠).
 */
export const weekLabel = (monday: string, shownMonth?: string): string => {
  const thursday = shiftPlanDate(monday, 3);
  const { month, day } = ymd(thursday);
  const nth = Math.ceil(day / 7);
  return shownMonth !== undefined && thursday.slice(0, 7) === shownMonth.slice(0, 7)
    ? `${nth}주`
    : `${month}월 ${nth}주`;
};

/** 월 이름 「2026년 12월」. */
export const monthLabel = (date: string): string => {
  const { year, month } = ymd(date);
  return `${year}년 ${month}월`;
};

/** 기간 · 날짜 머리의 날짜 「12.02」 — 자동 분배 미리보기 「26.12.02」와 같은 점 표기, 연도는 판 제목에 있다. */
export const dotDate = (date: string): string => `${date.slice(5, 7)}.${date.slice(8, 10)}`;

/** 보는 날을 월요일마다 끊은 주 묶음 — 월 보기의 머리 띠 · 주 합계. */
export const weeksOf = (dates: readonly string[]): { monday: string; dates: string[] }[] => {
  const weeks: { monday: string; dates: string[] }[] = [];
  for (const date of dates) {
    const monday = planWeek(date)[0] ?? date;
    const last = weeks.at(-1);
    if (last?.monday === monday) last.dates.push(date);
    else weeks.push({ monday, dates: [date] });
  }
  return weeks;
};

/**
 * 칸이 좁은 월 보기(약 30px)의 수량 — 세 자리까지 그대로(소수는 반올림, 10 미만은 소수 한 자리), 천 단위는 「1.2k」 ·
 * 「12k」. 정확한 값은 칸의 접근 이름과 선택 계획 편집에서 본다.
 */
export const compactQty = (value: number): string => {
  if (value < 10) return String(Number(value.toFixed(1)));
  if (value < 999.5) return String(Math.round(value));
  if (value < 9950) return `${Number((value / 1000).toFixed(1))}k`;
  return `${Math.round(value / 1000)}k`;
};
