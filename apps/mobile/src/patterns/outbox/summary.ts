import { messages } from '@omf-mes/i18n';

const t = messages.taskFlow.record;

/**
 * 기록이 다루는 대상(LOT 번호 등)을 한 줄로 줄인다 - 하나면 그 이름, 여럿이면 「첫 이름 외 N건」.
 *
 * 전송 대기 · 전송 실패 목록은 이 한 줄로 어느 기록인지 가린다. 이름을 모르면(조회가 덜 됐다) 건수만
 * 적고, 대상이 없으면 싣지 않는다.
 */
export const summaryOfNames = (names: readonly string[]): string | undefined => {
  const known = names.map((name) => name.trim()).filter((name) => name !== '');

  if (known.length === 0) {
    return names.length === 0 ? undefined : t.count(names.length);
  }

  const first = known[0] as string;

  return names.length === 1 ? first : t.andMore(first, names.length - 1);
};

/** 요약 조각을 띄어 잇는다. 빈 조각은 뺀다. */
export const joinSummary = (...parts: (string | null | undefined)[]): string | undefined => {
  const text = parts
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');

  return text === '' ? undefined : text;
};
