import { plantToday, toPlantDateTimeParts } from '../plant-time';
import { FitLine } from '../fit-line';

/** 추적 두 화면의 칸 그리기 — 한 줄 글, 상태 칩 색, 짧은 일시. */

/**
 * 표 칸의 한 줄 글(사용자 지시 2026-12-08) — 한 칸에 값 하나, 길면 글자를 줄여 한 줄에 다 보인다(`FitLine`). 가장 작게 줄여도
 * 넘치면 말줄임하고 커서를 두면 전체가 뜬다. LOT · W/O · 출하 번호는 `mono`.
 */
export const TraceText = ({ text, mono = false }: { text: string; mono?: boolean }) =>
  text === '' ? null : (
    <FitLine text={text} className={mono ? 'trace-tree-fit mono-cell' : 'trace-tree-fit'} />
  );

/** LOT 상태 칩 색 — LOT 상태 조회와 같다(정상 초록, 검사 대기 노랑, 불량 빨강, 그 밖 회색). */
export const lotStatusTone = (statusCode: string): 'success' | 'warning' | 'error' | 'idle' => {
  if (statusCode === 'NORMAL') return 'success';
  if (statusCode === 'INSPECTION_PENDING' || statusCode === 'HOLD') return 'warning';
  if (statusCode === 'DEFECTIVE' || statusCode === 'SCRAPPED') return 'error';
  return 'idle';
};

/** IQC 종합 판정 칩 색 — 코드 사전 `INSPECTION_RESULT_OVERALL_JUDGMENT`(합격 ACCEPTED · 불합격 REJECTED · 보류 HELD). */
export const iqcTone = (code: string): 'success' | 'error' | 'warning' =>
  code === 'ACCEPTED' ? 'success' : code === 'REJECTED' ? 'error' : 'warning';

/**
 * 짧은 일시(공장 시각) — 올해면 해를 빼고 「MM-DD HH:mm」, 다른 해면 「YYYY-MM-DD」. `dateOnly` 면 날짜만.
 * 날짜만 있는 값(`YYYY-MM-DD`)은 그대로 해만 줄인다. 읽을 수 없는 값은 받은 글자 그대로.
 */
export const shortDateTime = (
  value: string | null,
  dateOnly = false,
  today = plantToday(),
): string => {
  if (value === null) return '';
  const parts = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? { date: value, time: '' }
    : toPlantDateTimeParts(value);
  if (parts === null) return value;
  const thisYear = parts.date.slice(0, 4) === today.slice(0, 4);
  if (!thisYear) return parts.date;
  const date = parts.date.slice(5);
  return dateOnly || parts.time === '' ? date : `${date} ${parts.time}`;
};
