import { activeLocale } from '@omf-mes/i18n';

export interface LocalizedLabel {
  readonly label: string;
  readonly labelVi: string;
}

export const localizedLabel = (named: LocalizedLabel): string =>
  activeLocale() === 'vi' ? named.labelVi : named.label;
