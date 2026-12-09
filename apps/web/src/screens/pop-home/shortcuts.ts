/**
 * 홈 바로가기 고른 것(#291) — **이 단말에만** 둔다(프린터 기억과 같은 자리 · `localStorage`).
 *
 * ⭐ 단말 하나를 여러 작업자가 돌려 쓰므로 사람이 아니라 단말의 설정이다. 서버에 둘 자리가 아직 없다
 *    (화면 작업에서 서버를 고치지 않는다).
 * ⛔ 읽기·쓰기에 실패해도 화면은 선다 — 그때는 기본 바로가기를 보인다.
 */
const STORAGE_KEY = 'omf.pop.home.shortcuts';

export const MAX_SHORTCUTS = 6;

/**
 * 기본 바로가기 넷 — 작업지시를 고르지 않아도 바로 열리는 화면이다(사용자 결정 2026-12-10).
 *
 * 종전 기본(생산 작업 · 작업지시 목록 · 작업 중단 · 자재 투입)은 작업지시를 고르기 전에는 넷 모두 작업지시
 * 목록으로 가서, 칸 넷이 한 화면을 가리켰다. 단말에서 [편집]으로 고른 바로가기는 그대로 둔다.
 */
export const DEFAULT_SHORTCUT_PATHS: readonly string[] = [
  '/pop/work-start',
  '/pop/work-history',
  '/pop/material-defect',
  '/pop/rework-results',
];

/** 고른 것이 없거나 읽지 못하면 `null` — 기본을 쓴다. */
export const readShortcutPaths = (): string[] | null => {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!Array.isArray(raw)) return null;
    return raw.filter((path): path is string => typeof path === 'string').slice(0, MAX_SHORTCUTS);
  } catch {
    return null;
  }
};

/** `null` 이면 지운다(기본으로). */
export const writeShortcutPaths = (paths: readonly string[] | null): void => {
  try {
    if (paths === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(paths));
  } catch {
    /* 저장하지 못해도 이번 화면에는 고른 대로 보인다 — 다시 켜면 기본으로 돌아간다. */
  }
};
