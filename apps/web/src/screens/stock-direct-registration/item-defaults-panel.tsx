import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type KeyboardEvent } from 'react';

import { formatQty } from '../../patterns/package-qty';
import type { ItemBrief } from './batch-queries';
import { SuggestList, type SuggestOption, type SuggestResult } from './batch-suggest';
import {
  defaultsIssues,
  defaultsPatchOf,
  draftOf,
  lacksLotSize,
  lacksPackage,
  type DefaultsDraft,
  type DefaultsField,
  type DefaultsPatch,
  type UomIdOf,
} from './item-defaults';

const b = messages.stockDirectRegistration.batch;
const d = b.defaults;

const UOM_LIST_LIMIT = 50;

export interface DefaultsUom {
  uomId: number;
  uomCode: string;
  uomName: string;
}

export interface ItemDefaultsPanelProps {
  items: readonly ItemBrief[];
  uoms: readonly DefaultsUom[];
  uomIdOf: UomIdOf;
  uomCodeOf: (uomId: number) => string | null;
  failures: ReadonlyMap<number, string>;
  saving: boolean;
  onApply: (patches: DefaultsPatch[]) => void;
}

interface OpenList {
  itemId: number;
  query: string;
  active: number;
}

const uomResult = (uoms: readonly DefaultsUom[], query: string): SuggestResult => {
  const needle = query.trim().toLowerCase();
  const options = uoms
    .filter(
      (uom) =>
        needle === '' ||
        uom.uomCode.toLowerCase().includes(needle) ||
        uom.uomName.toLowerCase().includes(needle),
    )
    .slice(0, UOM_LIST_LIMIT)
    .map((uom) => ({ code: uom.uomCode, name: uom.uomName === uom.uomCode ? '' : uom.uomName }));
  return { options, message: options.length === 0 ? d.uomEmpty : null };
};

const cellClass = (error: boolean): string =>
  error ? 'sdr-batch-cell sdr-batch-cell-error' : 'sdr-batch-cell';

export const ItemDefaultsPanel = ({
  items,
  uoms,
  uomIdOf,
  uomCodeOf,
  failures,
  saving,
  onApply,
}: ItemDefaultsPanelProps) => {
  const panelId = useId();
  const listId = `${panelId}-uoms`;
  const [drafts, setDrafts] = useState<ReadonlyMap<number, DefaultsDraft>>(new Map());
  const [open, setOpen] = useState<OpenList | null>(null);
  const draftFor = (item: ItemBrief): DefaultsDraft => drafts.get(item.itemId) ?? draftOf(item);
  const edit = (item: ItemBrief, field: DefaultsField, value: string): void =>
    setDrafts((current) =>
      new Map(current).set(item.itemId, { ...draftFor(item), [field]: value }),
    );

  const patches = items.flatMap((item) => {
    const patch = defaultsPatchOf(item, draftFor(item), uomIdOf);
    return patch === null ? [] : [patch];
  });
  const lotUomOf = (item: ItemBrief): string =>
    uomCodeOf(item.defaultLotStorageUomId ?? item.baseUomId) ?? '—';
  const uomInputId = (item: ItemBrief): string => `${panelId}-${String(item.itemId)}-uom`;
  const result = open === null ? null : uomResult(uoms, open.query);

  const pick = (item: ItemBrief, option: SuggestOption): void => {
    edit(item, 'packageUomCode', option.code);
    setOpen(null);
  };

  const onUomKeyDown = (item: ItemBrief, event: KeyboardEvent<HTMLInputElement>): void => {
    const listed = open !== null && open.itemId === item.itemId && result !== null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!listed) {
        setOpen({ itemId: item.itemId, query: '', active: 0 });
        return;
      }
      const last = result.options.length - 1;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setOpen({ ...open, active: Math.min(Math.max(open.active + step, 0), last) });
      return;
    }
    if (!listed) return;
    if (event.key === 'Enter') {
      const option = result.options[open.active];
      if (option === undefined) return;
      event.preventDefault();
      pick(item, option);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(null);
    }
  };

  const uomCell = (item: ItemBrief, draft: DefaultsDraft, error: boolean) => {
    const listed = open !== null && open.itemId === item.itemId;
    const inputId = uomInputId(item);
    return (
      <td className={cellClass(error)} data-kind="text" data-searchable>
        <input
          id={inputId}
          className="sdr-batch-input"
          role="combobox"
          aria-label={d.cellLabel(item.itemCode, d.columns.packageUom)}
          aria-invalid={error || undefined}
          aria-autocomplete="list"
          aria-expanded={listed}
          aria-controls={listed ? listId : undefined}
          aria-activedescendant={
            listed && open.active >= 0 ? `${listId}-${String(open.active)}` : undefined
          }
          autoComplete="off"
          spellCheck={false}
          value={draft.packageUomCode}
          onChange={(event) => {
            edit(item, 'packageUomCode', event.target.value);
            setOpen({ itemId: item.itemId, query: event.target.value, active: -1 });
          }}
          onKeyDown={(event) => onUomKeyDown(item, event)}
          onBlur={() => setOpen(null)}
        />
        <button
          type="button"
          className="sdr-batch-find"
          tabIndex={-1}
          aria-label={d.openUomList(item.itemCode)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            document.getElementById(inputId)?.focus();
            setOpen(listed ? null : { itemId: item.itemId, query: '', active: -1 });
          }}
        >
          <Icon name="expand_more" size={18} aria-hidden />
        </button>
        {listed && result !== null && (
          <SuggestList
            id={listId}
            anchorId={inputId}
            label={b.suggest.list(d.columns.packageUom)}
            result={result}
            active={open.active}
            onPick={(option) => pick(item, option)}
          />
        )}
      </td>
    );
  };

  return (
    <section
      className="pane sdr-batch-defaults-pane"
      role="region"
      aria-label={d.title(items.length)}
    >
      <div className="po-board-list-head">
        <h2 className="pane-title">{d.title(items.length)}</h2>
        <div className="po-board-list-action">
          <Button
            size="sm"
            variant="outlined"
            disabled={patches.length === 0 || saving}
            onClick={() => onApply(patches)}
          >
            {d.apply}
          </Button>
        </div>
      </div>
      <div className="sdr-batch-card-scroll">
        <table className="sdr-batch-grid">
          <colgroup>
            <col style={{ width: '44px' }} />
            <col style={{ width: '130px' }} />
            <col style={{ width: '170px' }} />
            <col style={{ width: '56px' }} />
            <col style={{ width: '104px' }} />
            <col style={{ width: '96px' }} />
            <col style={{ width: '96px' }} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{b.columns.index}</th>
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
            {items.map((item, index) => {
              const draft = draftFor(item);
              const issues = defaultsIssues(item, draft, uomIdOf);
              const issue = Object.values(issues)[0];
              const message =
                failures.get(item.itemId) ?? (issue === undefined ? '' : d.issues[issue]);
              const numberCell = (field: 'lotSize' | 'packageCount', label: string) => (
                <td className={cellClass(issues[field] !== undefined)} data-kind="number">
                  <input
                    className="sdr-batch-input"
                    aria-label={d.cellLabel(item.itemCode, label)}
                    aria-invalid={issues[field] !== undefined || undefined}
                    inputMode="decimal"
                    autoComplete="off"
                    spellCheck={false}
                    value={draft[field]}
                    onChange={(event) => edit(item, field, event.target.value)}
                  />
                </td>
              );
              return (
                <tr key={item.itemId}>
                  <td className="sdr-batch-ro" data-align="end">
                    {index + 1}
                  </td>
                  <td data-align="start" className="sdr-batch-ro">
                    {item.itemCode}
                  </td>
                  <td data-align="start" className="sdr-batch-ro">
                    {item.itemName}
                  </td>
                  <td className="sdr-batch-ro">{lotUomOf(item)}</td>
                  {lacksLotSize(item) ? (
                    numberCell('lotSize', d.columns.lotSize)
                  ) : (
                    <td className="sdr-batch-ro" data-align="end">
                      {formatQty(item.defaultLotSize ?? 0)}
                    </td>
                  )}
                  {lacksPackage(item) ? (
                    uomCell(item, draft, issues.packageUomCode !== undefined)
                  ) : (
                    <td className="sdr-batch-ro">
                      {uomCodeOf(item.defaultPackageUomId ?? 0) ?? '—'}
                    </td>
                  )}
                  {lacksPackage(item) ? (
                    numberCell('packageCount', d.columns.packageCount)
                  ) : (
                    <td className="sdr-batch-ro" data-align="end">
                      {formatQty(item.defaultPackageCount ?? 0)}
                    </td>
                  )}
                  <td data-align="start" className="sdr-batch-ro sdr-batch-result-error">
                    {message}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
