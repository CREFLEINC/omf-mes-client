import { messages } from '@omf-mes/i18n';

import type { ShotFigure } from './shot-counts';

const t = messages.toolMaster.shots;

export const countText = (count: number): string => count.toLocaleString('ko-KR');

export const ratioText = (ratio: number): string => t.percent(ratio.toFixed(1));

export const figureText = (figure: ShotFigure, format: (value: number) => string): string => {
  switch (figure.kind) {
    case 'value':
      return format(figure.value);
    case 'guaranteedMissing':
      return t.guaranteedMissing;
    case 'notCalculable':
      return t.notCalculable;
  }
};
