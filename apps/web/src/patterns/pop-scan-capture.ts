/**
 * 스캐너 입력을 스캔 칸으로 모은다 — POP 전체에 한 번 건다(`app/pop-main`).
 *
 * ⭐ **왜 필요한가.** 스캐너는 자판처럼 글자를 «지금 커서가 있는 곳»에 친다. 화면의 빈 곳이나 단추를 누르면
 *    커서가 스캔 칸을 떠나고, 그 뒤 읽은 값은 어디에도 들어가지 않는다. 칸에는 「스캔 대기」가 그대로라
 *    작업자는 스캐너가 고장 난 줄 안다(작업자 관점 점검 2026-12-09 — 8개 화면 · 탭으로 들어온 직후 · 사번 창).
 *
 * 두 가지로 막는다.
 * - **커서가 아무 데도 없게 되면**(빈 곳을 눌렀다 · 창이 닫혔다) 스캔 칸으로 돌려 둔다.
 * - **커서가 단추에 남아 있을 때 글자가 들어오면** 그 글자부터 스캔 칸이 받는다. 스캔 끝의 Enter 가 방금 누른
 *   단추를 한 번 더 누르는 일도 함께 없어진다.
 *
 * ⛔ **다른 입력 칸에서 치는 글자는 건드리지 않는다.** 수량 · 비고 칸에 커서가 있으면 그 칸이 받는다.
 * ⛔ **창이 떠 있으면 그 창 안의 스캔 칸만 본다.** 창 뒤 화면으로 커서를 보내지 않는다.
 * ⛔ **단추에 있는 커서를 먼저 뺏지 않는다.** 펼친 목록처럼 커서가 떠나면 닫히는 것이 있다 — 글자가 실제로
 *    들어올 때만 옮긴다.
 *
 * 화면이 스스로 커서를 잡는 처리(조회가 끝나면 스캔 칸으로 등)는 그대로 둔다 — 이 파일은 그 사이 빈틈만 메운다.
 */

/**
 * 스캔 칸 `<input>` 에 붙이는 표식.
 * - `data-pop-scan=""` — 글자가 들어올 때도, 커서가 아무 데도 없을 때도 이 칸이 받는다.
 * - `data-pop-scan="keys"` — 글자가 들어올 때만 받는다. 화면 키패드로 넣는 칸(사번)처럼 누를 때마다 커서를
 *   끌어오면 안 되는 칸에 쓴다.
 */
export const POP_SCAN_ATTR = 'data-pop-scan';

/** 글자를 받지 않는 `<input>` 종류 — 여기에 커서가 있어도 «치는 중»이 아니다. */
const NON_TEXT_INPUT = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** 글자를 받는 칸에 커서가 있는가. */
const isTyping = (active: Element | null): boolean => {
  if (active instanceof HTMLInputElement) {
    return !active.readOnly && !active.disabled && !NON_TEXT_INPUT.has(active.type);
  }
  if (active instanceof HTMLTextAreaElement) return !active.readOnly && !active.disabled;
  if (active instanceof HTMLSelectElement) return true;
  return active instanceof HTMLElement && active.isContentEditable;
};

/** 화면에 보이는가. 판정 길이 없는 환경(시험)에서는 보이는 것으로 친다. */
const isShown = (input: HTMLInputElement): boolean =>
  (input as { checkVisibility?: () => boolean }).checkVisibility?.() ?? true;

/**
 * 지금 스캔을 받을 칸. 창이 떠 있으면 맨 위 창 안에서만 찾는다.
 *
 * @param keysOnly 참이면 `data-pop-scan="keys"` 칸도 넣는다(글자가 들어올 때).
 */
export const findScanInput = (doc: Document, keysOnly: boolean): HTMLInputElement | null => {
  const dialogs = doc.querySelectorAll('[role="dialog"]');
  const scope: ParentNode = dialogs.item(dialogs.length - 1) ?? doc;
  const selector = keysOnly ? `input[${POP_SCAN_ATTR}]` : `input[${POP_SCAN_ATTR}=""]`;

  for (const input of scope.querySelectorAll<HTMLInputElement>(selector)) {
    if (!input.disabled && !input.readOnly && isShown(input)) return input;
  }
  return null;
};

/**
 * 글자가 시작되는 키인가. 한글 입력기가 켜져 있으면 글자 키가 `Process` 로 온다 — 그때도 스캔 칸으로 옮겨야
 * 칸의 「영문으로 바꿔 주세요」 안내가 뜬다.
 */
const startsText = (event: KeyboardEvent): boolean =>
  (event.key.length === 1 && event.key !== ' ') || event.key === 'Process';

/** 건다. 돌려주는 함수를 부르면 걷는다. */
export const installPopScanCapture = (doc: Document = document): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null;

  /*
   * 글자 키가 눌린 «그 순간» 커서를 옮긴다 — 글자는 키가 눌린 뒤에 들어가므로 첫 글자부터 스캔 칸에 담긴다.
   * 다른 처리기보다 먼저 봐야 해서 내려가는 길(capture)에 건다.
   */
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!startsText(event) || isTyping(doc.activeElement)) return;
    findScanInput(doc, true)?.focus({ preventScroll: true });
  };

  /* 누르거나 커서가 떠난 일이 다 끝난 뒤에 본다 — 그 사이 다른 칸이 커서를 받았으면 그대로 둔다. */
  const settle = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const active = doc.activeElement;
      if (active !== null && active !== doc.body) return;
      findScanInput(doc, false)?.focus({ preventScroll: true });
    }, 0);
  };

  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('focusout', settle);
  doc.addEventListener('click', settle);

  return () => {
    if (timer !== null) clearTimeout(timer);
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('focusout', settle);
    doc.removeEventListener('click', settle);
  };
};
