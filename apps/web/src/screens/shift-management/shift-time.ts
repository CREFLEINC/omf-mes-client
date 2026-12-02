/** 교대 시각 계산 — 휴식 합(서버 #1215). 교대 관리 목록과 자동 분배가 함께 쓴다. */
const seconds = (time: string): number => {
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
};

/** 휴식 합(초) — 자정을 넘는 휴식(23:30~00:30)은 다음 날 끝까지 센다. */
export const breakSeconds = (shift: {
  breaks?: readonly { startTime: string; endTime: string }[];
}): number =>
  (shift.breaks ?? []).reduce((sum, item) => {
    const span = seconds(item.endTime) - seconds(item.startTime);
    return sum + (span <= 0 ? span + 86_400 : span);
  }, 0);
