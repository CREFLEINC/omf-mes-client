import { WEB_SCREEN_MERGED, WEB_SCREEN_TABS, WEB_SCREENS } from './web-screen-catalog';

export const ALWAYS_VISIBLE_SCREEN_CODES: readonly string[] = ['W-CO-05', 'W-CO-10'];

export type WebAccessState = 'unknown' | 'ready';

export interface WebAccess {
  state: WebAccessState;
  allows: (path: string) => boolean;
}

const codeByPath = new Map<string, string>(WEB_SCREENS.map((screen) => [screen.path, screen.code]));
for (const tab of WEB_SCREEN_TABS) {
  const ownerCode = codeByPath.get(tab.ownerPath);
  if (ownerCode !== undefined) codeByPath.set(tab.path, ownerCode);
}

const ALWAYS_VISIBLE = new Set(ALWAYS_VISIBLE_SCREEN_CODES);

const alsoCodeByPath = new Map<string, string>();
for (const merged of WEB_SCREEN_MERGED) {
  const alsoCode = codeByPath.get(merged.alsoPath);
  if (alsoCode !== undefined) alsoCodeByPath.set(merged.path, alsoCode);
}

export const toWebAccess = (permissions: readonly string[] | undefined): WebAccess => {
  if (permissions === undefined) return { state: 'unknown', allows: () => true };

  const granted = new Set(permissions);

  return {
    state: 'ready',
    allows: (path) => {
      const code = codeByPath.get(path);

      if (code === undefined) return true;

      if (ALWAYS_VISIBLE.has(code) || granted.has(code)) return true;

      const alsoCode = alsoCodeByPath.get(path);
      return alsoCode !== undefined && granted.has(alsoCode);
    },
  };
};
