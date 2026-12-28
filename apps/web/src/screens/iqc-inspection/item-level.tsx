import { Button } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { LevelDialog, type LevelDialogValues } from '../inspection-level/level-dialog';
import { inspectionLevelKeys, type Paged } from '../inspection-level/queries';

type ItemInspectionLevel = components['schemas']['ItemInspectionLevel'];

const t = messages.iqcInspection.detail.level;
const levelNames = messages.inspectionLevel.levels;

const INSPECTION_LEVEL_PATH = '/master-data/inspection-standard';

export interface ItemLevelProps {
  itemId: number;
  item: { itemCode: string; itemName: string } | null;
  mode?: 'view' | 'set-if-unset';
  pending?: LevelDialogValues | null;
  onPick?: (values: LevelDialogValues) => void;
}

export const ItemLevel = ({
  itemId,
  item,
  mode = 'view',
  pending = null,
  onPick,
}: ItemLevelProps) => {
  const { client } = useApiClient();
  const { session } = useSession();
  const canEdit = toWebAccess(session?.permissions).allows(INSPECTION_LEVEL_PATH);
  const [editing, setEditing] = useState(false);

  const level = useQuery({
    queryKey: [...inspectionLevelKeys.all, 'item', itemId] as const,
    queryFn: ({ signal }): Promise<ItemInspectionLevel | null> =>
      runRequest(() =>
        client.GET('/quality/item-inspection-levels', {
          params: { query: { itemId, page: 1, size: 1 } },
          signal,
        }),
      ).then((page: Paged<ItemInspectionLevel>) => page.items[0] ?? null),
  });

  const row = level.data ?? null;
  if (mode === 'set-if-unset' && !(level.isSuccess && row === null) && !editing) return null;
  const label = level.isPending
    ? '…'
    : level.isError
      ? t.loadFailed
      : row === null
        ? pending !== null
          ? (levelNames[pending.level] ?? pending.level)
          : t.unset
        : (levelNames[row.inspectionLevelCode] ?? row.inspectionLevelCode);

  const body = (
    <span className="iqc-inspection-level">
      <span>{label}</span>
      {mode === 'set-if-unset' && canEdit && item !== null && row === null && (
        <Button size="md" variant="outlined" onClick={() => setEditing(true)}>
          {t.set}
        </Button>
      )}
      {editing && item !== null && (
        <LevelDialog
          item={{ itemId, ...item }}
          fieldErrors={{}}
          banner={null}
          isSaving={false}
          onClose={() => setEditing(false)}
          onSave={(values) => {
            onPick?.(values);
            setEditing(false);
          }}
        />
      )}
    </span>
  );
  if (mode === 'view') return body;
  return (
    <section className="parts-iqc-card iqc-inspection-level-step" aria-labelledby="iqc-level-step">
      <h3 id="iqc-level-step" className="parts-iqc-sub-title">
        {messages.iqcInspection.detail.fields.inspectionLevel}
      </h3>
      {body}
    </section>
  );
};

export const ItemLevelStep = ({ itemId, item, pending, onPick }: Omit<ItemLevelProps, 'mode'>) => (
  <ItemLevel
    key={itemId}
    itemId={itemId}
    item={item}
    mode="set-if-unset"
    pending={pending ?? null}
    {...(onPick === undefined ? {} : { onPick })}
  />
);

const pendingLevelKey = (requestId: number): string =>
  `omf-mes:iqc-inspection:pending-level:${String(requestId)}`;

export const readPendingLevel = (requestId: number): LevelDialogValues | null => {
  try {
    const raw = window.localStorage.getItem(pendingLevelKey(requestId));
    return raw === null ? null : (JSON.parse(raw) as LevelDialogValues);
  } catch {
    return null;
  }
};

export const storePendingLevel = (requestId: number, values: LevelDialogValues | null): void => {
  try {
    if (values === null) window.localStorage.removeItem(pendingLevelKey(requestId));
    else window.localStorage.setItem(pendingLevelKey(requestId), JSON.stringify(values));
  } catch {}
};
