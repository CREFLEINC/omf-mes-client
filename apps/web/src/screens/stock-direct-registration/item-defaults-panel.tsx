import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { Select } from '../../patterns/select';
import type { ItemBrief } from './batch-queries';
import {
  defaultsIssues,
  defaultsPatchOf,
  draftOf,
  lacksLotSize,
  lacksPackage,
  type DefaultsDraft,
  type DefaultsField,
  type DefaultsPatch,
} from './item-defaults';

const d = messages.stockDirectRegistration.batch.defaults;

export interface ItemDefaultsPanelProps {
  items: readonly ItemBrief[];
  uoms: readonly { uomId: number; uomCode: string; uomName: string }[];
  uomCodeOf: (uomId: number) => string | null;
  failures: ReadonlyMap<number, string>;
  saving: boolean;
  onApply: (patches: DefaultsPatch[]) => void;
}

export const ItemDefaultsPanel = ({
  items,
  uoms,
  uomCodeOf,
  failures,
  saving,
  onApply,
}: ItemDefaultsPanelProps) => {
  const [drafts, setDrafts] = useState<ReadonlyMap<number, DefaultsDraft>>(new Map());
  const draftFor = (item: ItemBrief): DefaultsDraft => drafts.get(item.itemId) ?? draftOf(item);
  const edit = (item: ItemBrief, field: DefaultsField, value: string): void =>
    setDrafts((current) =>
      new Map(current).set(item.itemId, { ...draftFor(item), [field]: value }),
    );

  const patches = items.flatMap((item) => {
    const patch = defaultsPatchOf(item, draftFor(item));
    return patch === null ? [] : [patch];
  });
  const uomOptions = uoms.map((uom) => ({ value: String(uom.uomId), label: uom.uomCode }));
  const lotUomOf = (item: ItemBrief): string =>
    uomCodeOf(item.defaultLotStorageUomId ?? item.baseUomId) ?? '—';

  return (
    <div className="sdr-batch-defaults" role="region" aria-label={d.title(items.length)}>
      <div className="sdr-batch-defaults-head">
        <p className="sdr-batch-defaults-title">{d.title(items.length)}</p>
        <Button
          size="sm"
          variant="outlined"
          disabled={patches.length === 0 || saving}
          onClick={() => onApply(patches)}
        >
          {d.apply}
        </Button>
      </div>
      <table>
        <colgroup>
          <col style={{ width: '130px' }} />
          <col style={{ width: '220px' }} />
          <col style={{ width: '64px' }} />
          <col style={{ width: '120px' }} />
          <col style={{ width: '120px' }} />
          <col style={{ width: '110px' }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{d.columns.itemCode}</th>
            <th scope="col">{d.columns.itemName}</th>
            <th scope="col">{d.columns.uom}</th>
            <th scope="col">{d.columns.lotSize}</th>
            <th scope="col">{d.columns.packageUom}</th>
            <th scope="col">{d.columns.packageCount}</th>
            <th scope="col">{d.columns.message}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const draft = draftFor(item);
            const issues = defaultsIssues(item, draft);
            const issue = Object.values(issues)[0];
            const message =
              failures.get(item.itemId) ?? (issue === undefined ? '' : d.issues[issue]);
            const textCell = (field: 'lotSize' | 'packageCount', label: string) => (
              <td
                className={['sdr-batch-cell', issues[field] ? 'sdr-batch-cell-error' : '']
                  .filter(Boolean)
                  .join(' ')}
                data-kind="number"
              >
                <input
                  className="sdr-batch-input"
                  aria-label={d.cellLabel(item.itemCode, label)}
                  aria-invalid={issues[field] !== undefined || undefined}
                  inputMode="decimal"
                  autoComplete="off"
                  value={draft[field]}
                  onChange={(event) => edit(item, field, event.target.value)}
                />
              </td>
            );
            return (
              <tr key={item.itemId}>
                <td>{item.itemCode}</td>
                <td className="sdr-batch-defaults-name">{item.itemName}</td>
                <td>{lotUomOf(item)}</td>
                {lacksLotSize(item) ? (
                  textCell('lotSize', d.columns.lotSize)
                ) : (
                  <td data-align="end">{formatQty(item.defaultLotSize ?? 0)}</td>
                )}
                {lacksPackage(item) ? (
                  <td className={issues.packageUomId ? 'sdr-batch-cell-error' : undefined}>
                    <div className="sdr-batch-defaults-select">
                      <Select
                        size="sm"
                        aria-label={d.cellLabel(item.itemCode, d.columns.packageUom)}
                        invalid={issues.packageUomId !== undefined}
                        value={draft.packageUomId}
                        options={uomOptions}
                        onChange={(value) => edit(item, 'packageUomId', value)}
                      />
                    </div>
                  </td>
                ) : (
                  <td>{uomCodeOf(item.defaultPackageUomId ?? 0) ?? '—'}</td>
                )}
                {lacksPackage(item) ? (
                  textCell('packageCount', d.columns.packageCount)
                ) : (
                  <td data-align="end">{formatQty(item.defaultPackageCount ?? 0)}</td>
                )}
                <td className="sdr-batch-defaults-message">{message}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
