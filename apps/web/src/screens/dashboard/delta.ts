import type { StatCardDelta } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatFigure } from './types';

const t = messages.dashboard;

export type DashboardDelta = StatCardDelta & { direction: 'up' | 'down' | 'flat'; mark: string };

export const toDelta = (
  deltaRatio: number | null,
  singleDay = true,
): DashboardDelta | undefined => {
  if (deltaRatio === null) return undefined;
  const up = singleDay ? t.cards.deltaUp : t.cards.deltaUpPeriod;
  const down = singleDay ? t.cards.deltaDown : t.cards.deltaDownPeriod;
  const flat = singleDay ? t.cards.deltaFlat : t.cards.deltaFlatPeriod;

  const percent = Math.round(deltaRatio * 1000) / 10;
  const settled = percent === 0 ? 0 : percent;
  const text = `${formatFigure(settled)}%`;

  if (settled > 0) {
    return { direction: 'up', value: `+${text}`, label: up(text), mark: `↑ ${text}` };
  }

  if (settled < 0) {
    const magnitude = text.replace(/^-/, '');

    return {
      direction: 'down',
      value: text,
      label: down(magnitude),
      mark: `↓ ${magnitude}`,
    };
  }

  return { direction: 'flat', value: text, label: flat, mark: flat };
};
