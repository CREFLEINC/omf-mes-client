/** 서버가 검사 비고 맨 앞 줄에 판정 변경 사유를 남기는 저장 형식이다. 화면 문구가 아니라서 번역하지 않는다. */
const REASON_HEAD = '[판정 변경 사유] '; // ui-check-ignore: 저장 형식(서버 장부 P-70)

export const splitJudgmentReason = (
  remarks: string | null | undefined,
): { reason: string; remarks: string } => {
  const text = remarks ?? '';
  if (!text.startsWith(REASON_HEAD)) return { reason: '', remarks: text };
  const [head = '', ...rest] = text.split('\n');
  return { reason: head.slice(REASON_HEAD.length), remarks: rest.join('\n') };
};

export const withJudgmentReason = (reason: string, remarks: string): string => {
  const line = reason.replace(/\s+/g, ' ').trim();
  if (line === '') return remarks;
  return remarks === '' ? `${REASON_HEAD}${line}` : `${REASON_HEAD}${line}\n${remarks}`;
};
