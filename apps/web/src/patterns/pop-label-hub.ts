import { messages } from '@omf-mes/i18n';

import type { PopScreen } from './pop-screen-catalog';

export const LABEL_HUB_PATHS = {
  material: '/pop/material-lot-label',
  issue: '/pop/goods-issue-qr',
  direct: '/pop/direct-lot-label',
  location: '/pop/location-label',
  history: '/pop/label-history',
  tool: '/pop/tool-label',
} as const;

export const SCAN_ISSUE_SEARCH = '?view=scan';

const PATHS: readonly string[] = Object.values(LABEL_HUB_PATHS);

export const isLabelHubPath = (path: string): boolean => PATHS.includes(path);

export const labelHubEntryOf = (screens: readonly PopScreen[]): string | null =>
  PATHS.find((path) => screens.some((screen) => screen.path === path)) ?? null;

export const mergeLabelScreens = (screens: readonly PopScreen[]): readonly PopScreen[] => {
  const members = screens.filter((screen) => isLabelHubPath(screen.path));
  const entryPath = labelHubEntryOf(screens);
  const entry = members.find((screen) => screen.path === entryPath);

  if (entry === undefined || members.length < 2) return screens;

  const merged: PopScreen = {
    path: entry.path,
    code: entry.code,
    group: entry.group,
    get name(): string {
      return messages.popLabelPrint.title;
    },
  };

  return screens.flatMap((screen) =>
    screen === members[0] ? [merged] : members.includes(screen) ? [] : [screen],
  );
};
