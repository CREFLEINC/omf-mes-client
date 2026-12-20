import { AlertBanner, Button, IconButton, Skeleton, Switch } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { ItemSpecSuffix } from '../../patterns/item-spec';
import type { LocationItem } from './types';

const t = messages.warehouseLocation.itemsSection;

export interface LocationItemsDraft {
  items: LocationItem[];
}

export const draftItemIds = (draft: LocationItemsDraft): number[] =>
  draft.items.map((item) => item.itemId);

export const isItemsDraftChanged = (
  draft: LocationItemsDraft,
  stored: readonly LocationItem[],
): boolean => {
  const ids = new Set(draftItemIds(draft));
  return ids.size !== stored.length || stored.some((item) => !ids.has(item.itemId));
};

export interface RestrictionToggleProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  lockReason?: string | undefined;
  locked?: boolean;
  error?: string | undefined;
  disabled?: boolean;
}

export const RestrictionToggle = ({
  checked,
  onChange,
  lockReason,
  locked = false,
  error,
  disabled = false,
}: RestrictionToggleProps) => {
  const id = useId();

  return (
    <div className="location-restrict">
      <div className="location-restrict-row">
        <Switch
          id={id}
          checked={checked}
          disabled={disabled || locked || lockReason !== undefined}
          onChange={(event) => onChange?.(event.target.checked)}
        />
        <label htmlFor={id} className="location-restrict-label">
          {t.restrict.label}
        </label>
      </div>
      {error !== undefined && <span className="field-error">{error}</span>}
    </div>
  );
};

export interface LocationItemsSectionProps {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  draft: LocationItemsDraft | null;
  onChange: (draft: LocationItemsDraft) => void;
  error?: string | undefined;
  disabled: boolean;
  itemTypeCodes?: readonly string[] | undefined;
  restriction?: RestrictionToggleProps | undefined;
}

export const LocationItemsSection = ({
  isLoading,
  isError,
  onRetry,
  draft,
  onChange,
  error,
  disabled,
  itemTypeCodes,
  restriction,
}: LocationItemsSectionProps) => {
  const body = () => {
    if (isError) {
      return (
        <AlertBanner
          variant="error"
          title={t.loadFailed}
          action={
            <Button variant="outlined" size="sm" onClick={onRetry}>
              {messages.common.retry}
            </Button>
          }
        />
      );
    }

    if (isLoading || draft === null) {
      return (
        <div role="status" aria-label={t.loading}>
          <Skeleton variant="rect" height={72} />
        </div>
      );
    }

    return (
      <>
        <ItemSelect
          aria-label={t.addItem}
          placeholder={t.addItem}
          value={null}
          disabled={disabled}
          {...(itemTypeCodes === undefined ? {} : { itemTypeCodes })}
          onItemChange={(item) => {
            if (draft.items.some((row) => row.itemId === item.itemId)) return;
            onChange({
              items: [
                ...draft.items,
                { itemId: item.itemId, itemCode: item.itemCode, itemName: item.itemName },
              ],
            });
          }}
        />
        <ul className="location-items-list" aria-label={t.list}>
          {draft.items.length === 0 && <li className="location-items-empty">{t.none}</li>}
          {draft.items.map((item) => (
            <li key={item.itemId} className="location-items-row">
              <span className="location-items-code">{item.itemCode}</span>
              <span className="location-items-name">
                {item.itemName}
                <ItemSpecSuffix of={{ itemId: item.itemId }} />
              </span>
              <IconButton
                size="sm"
                icon="close"
                aria-label={t.remove(item.itemCode)}
                title={t.remove(item.itemCode)}
                disabled={disabled}
                onClick={() =>
                  onChange({ items: draft.items.filter((row) => row.itemId !== item.itemId) })
                }
              />
            </li>
          ))}
        </ul>
        {error !== undefined && <span className="field-error">{error}</span>}
        {restriction !== undefined && <RestrictionToggle {...restriction} />}
      </>
    );
  };

  return (
    <section className="location-section location-items-section" aria-label={t.title}>
      <h3 className="location-section-title">
        {t.title}
        {draft !== null && <span className="location-items-count">{draft.items.length}</span>}
      </h3>
      {body()}
    </section>
  );
};
