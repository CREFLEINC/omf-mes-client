const seconds = (time: string): number => {
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
};

export const breakSeconds = (shift: {
  breaks?: readonly { startTime: string; endTime: string }[];
}): number =>
  (shift.breaks ?? []).reduce((sum, item) => {
    const span = seconds(item.endTime) - seconds(item.startTime);
    return sum + (span <= 0 ? span + 86_400 : span);
  }, 0);
