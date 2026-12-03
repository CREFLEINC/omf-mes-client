export function durationLabel(seconds: number | null | undefined): string {
  if (seconds === undefined) return '';
  if (seconds === null) return '표준 C/T 미설정';
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  /* 열 이름이 「예상 소요시간」이라 값에는 「예상」을 붙이지 않는다(사용자 지시 2026-12-02). */
  return `${seconds.toLocaleString(undefined, { maximumFractionDigits: 3 })}초`;
}

/** 표준 C/T 글자 — 「표준 C/T 60초/개」, 기준 수량이 1이 아니면 「표준 C/T 60초/4개」. */
export function cycleTimeLabel(cycle: { seconds: number; qty: number } | null | undefined): string {
  if (cycle === undefined) return '표준 C/T 조회 중';
  if (cycle === null) return '표준 C/T 미설정';
  const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 6 });
  return `표준 C/T ${number(cycle.seconds)}초/${cycle.qty === 1 ? '' : number(cycle.qty)}개`;
}
