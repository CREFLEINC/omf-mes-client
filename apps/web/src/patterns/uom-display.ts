/** 위 첨자 숫자 — 제곱 · 세제곱 단위(「M2」 → 「m²」). */
const SUPERSCRIPT: Record<string, string> = { '2': '²', '3': '³' };

/**
 * 단위 코드를 화면 글로(사용자 지시 2026-12-07 「단위는 모두 소문자 · 제곱은 제대로」) — 소문자로 적고, 글자 뒤에 붙은 2 · 3 은
 * 위 첨자로 바꾼다(M2 → m², MM3 → mm³). 저장 · 전송 값(코드)은 그대로다.
 */
export const displayUom = (code: string): string =>
  code
    .toLowerCase()
    .replace(
      /([a-z])([23])\b/g,
      (_, letter: string, power: string) => `${letter}${SUPERSCRIPT[power] ?? power}`,
    );
