import type { ItemProductionLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { localName } from '../../patterns/master-name';

const t = messages.equipmentMaster.itemLines;

export const flagText = (value: boolean): string => (value ? t.values.yes : t.values.no);

export const lineNameOf = (row: Pick<ItemProductionLine, 'lineName' | 'nameVi'>): string =>
  localName(row.lineName, row.nameVi);
