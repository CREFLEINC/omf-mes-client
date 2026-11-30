/**
 * 관리웹 일시 표시의 기준 시간대 — **공장 시각(베트남, UTC+7)**.
 *
 * 서버는 시각을 UTC(`…Z`)로 보낸다(`toISOString()`). 글자를 잘라 보이면 공장 시각보다 7시간
 * 이르게 찍힌다(omf-all-around#20). 두 공장(PL11·PL13) 모두 이 시간대라 상수 하나로 둔다.
 */
export const PLANT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** `PLANT_TIME_ZONE` 의 UTC 오프셋 — 베트남은 서머타임이 없어 고정이다. */
export const PLANT_UTC_OFFSET = '+07:00';

/** `PLANT_UTC_OFFSET` 을 분으로 — 오프셋을 분으로 받는 함수(`toMoment` 등)에 넘긴다. */
export const PLANT_UTC_OFFSET_MINUTES = 7 * 60;

/** 날짜 + 시각(분까지). 뒤따르는 초·소수 초·offset 은 있어도 없어도 된다. */
const DATE_TIME_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLANT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface PlantDateTimeParts {
  /** `2026-09-18` */
  date: string;
  /** `21:07` */
  time: string;
}

/**
 * 시각이 있는 값을 공장 시각의 날짜·시각으로 나눈다. **표시 전용**이다.
 *
 * - `Z`·`+07:00`·`+09:00` 등 offset 이 붙은 값은 그 순간을 공장 시각으로 바꾼다 — 같은 순간이면
 *   어느 offset 으로 와도 같은 결과다.
 * - offset 이 없는 값(`2026-09-18T09:10`)은 이미 벽시계 시각으로 보고 글자를 그대로 쓴다.
 * - ⛔ **날짜만 있는 값(`YYYY-MM-DD` — 업무일자·유효일)은 다루지 않는다(`null`).** 시간대를
 *   적용하면 하루가 밀린다. 형식이 아니거나 읽을 수 없는 값도 `null` — 부르는 쪽이 기존처럼
 *   원문이나 「—」로 둔다.
 */
export const toPlantDateTimeParts = (
  value: string | null | undefined,
): PlantDateTimeParts | null => {
  if (value === null || value === undefined) return null;

  const matched = DATE_TIME_PATTERN.exec(value.trim());
  if (matched === null) return null;

  const [, date = '', time = '', offset] = matched;
  if (offset === undefined) return { date, time };

  const instant = new Date(value.trim());
  if (Number.isNaN(instant.getTime())) return null;

  const parts = formatter.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
};

/** `2026-09-18 21:07`(공장 시각). 시각이 있는 값이 아니면 `null`. */
export const formatPlantDateTime = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);

  return parts === null ? null : `${parts.date} ${parts.time}`;
};

/**
 * `26.11.30 21:07`(공장 시각 · 「YY.MM.DD HH:mm」) — 목록 · 이력 표처럼 좁은 칸의 일시(사용자 지시 2026-11-30).
 * 시각이 있는 값이 아니면 `null`.
 */
export const formatPlantShortDateTime = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  const [year = '', month = '', day = ''] = parts.date.split('-');

  return `${year.slice(-2)}.${month}.${day} ${parts.time}`;
};

/** 공장 달력의 오늘(`YYYY-MM-DD`). 업무일자 기본값은 브라우저가 아니라 공장 날짜여야 한다. */
export const plantToday = (now: Date = new Date()): string =>
  toPlantDateTimeParts(now.toISOString())?.date ?? now.toISOString().slice(0, 10);

const clockFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PLANT_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** 공장 시각의 `HH:mm:ss` — 「언제 받았나」처럼 같은 분 안의 차이도 보여야 하는 자리. */
export const formatPlantClock = (at: Date): string => clockFormatter.format(at);

/** 공장 현지의 지금(`YYYY-MM-DDTHH:mm`) — `datetime-local` 칸의 기본값. 브라우저 시간대가 아니라 공장 시각이다. */
export const plantNowLocal = (now: Date = new Date()): string => {
  const parts = toPlantDateTimeParts(now.toISOString());

  return parts === null ? now.toISOString().slice(0, 16) : `${parts.date}T${parts.time}`;
};
