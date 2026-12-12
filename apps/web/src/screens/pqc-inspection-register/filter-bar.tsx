import { Button, Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type FormEvent } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { runRequest } from '../../patterns/request';

const t = messages.pqcInspectionRegister.filters;

const ALL_ITEMS = [{ value: '', label: t.all }];

export interface PqcFilters {
  itemId: number | null;
  workOrderId: number | null;
  workOrderNo: string;
  keyword: string;
}

export const EMPTY_PQC_FILTERS: PqcFilters = {
  itemId: null,
  workOrderId: null,
  workOrderNo: '',
  keyword: '',
};

export interface PqcFilterBarProps {
  applied: PqcFilters;
  pendingOnly: boolean;
  onTogglePendingOnly: (pendingOnly: boolean) => void;
  onSearch: (filters: PqcFilters) => void;
  onReset: () => void;
  showPendingOnly?: boolean;
  statusCode?: string | null;
}

export const PqcFilterBar = ({
  applied,
  pendingOnly,
  onTogglePendingOnly,
  onSearch,
  onReset,
  showPendingOnly = true,
  statusCode = null,
}: PqcFilterBarProps) => {
  const [itemId, setItemId] = useState<number | null>(applied.itemId);
  const [keyword, setKeyword] = useState(applied.keyword);
  const [workOrderNo, setWorkOrderNo] = useState(applied.workOrderNo);
  const [workOrderError, setWorkOrderError] = useState<string | null>(null);

  const {
    itemId: appliedItemId,
    workOrderNo: appliedWorkOrderNo,
    keyword: appliedKeyword,
  } = applied;
  useEffect(() => {
    setItemId(appliedItemId);
    setWorkOrderNo(appliedWorkOrderNo);
    setKeyword(appliedKeyword);
    setWorkOrderError(null);
  }, [appliedItemId, appliedWorkOrderNo, appliedKeyword]);

  const isChanged =
    hasChangedFilters(EMPTY_PQC_FILTERS, applied, {
      ...applied,
      itemId,
      workOrderNo: workOrderNo.trim(),
      keyword: keyword.trim(),
    }) ||
    !pendingOnly ||
    statusCode !== null;
  const [isFinding, setIsFinding] = useState(false);
  const { client } = useApiClient();
  const itemFieldId = useId();

  const findWorkOrder = async (no: string): Promise<number | null> => {
    const found = await runRequest(() =>
      client.GET('/production/work-orders', { params: { query: { q: no, page: 1, size: 20 } } }),
    );
    const exact = found.items.find((row) => row.workOrderNo.toUpperCase() === no.toUpperCase());
    if (exact !== undefined) return exact.workOrderId;
    const [only, ...rest] = found.items;
    if (only !== undefined && rest.length === 0) return only.workOrderId;
    setWorkOrderError(only === undefined ? t.workOrderNotFound : t.workOrderAmbiguous);
    return null;
  };

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const no = workOrderNo.trim();
    setWorkOrderError(null);
    if (no === '') {
      onSearch({ itemId, workOrderId: null, workOrderNo: '', keyword: keyword.trim() });
      return;
    }
    setIsFinding(true);
    try {
      const workOrderId = await findWorkOrder(no);
      if (workOrderId !== null)
        onSearch({ itemId, workOrderId, workOrderNo: no, keyword: keyword.trim() });
    } catch {
      setWorkOrderError(t.workOrderFailed);
    } finally {
      setIsFinding(false);
    }
  };

  return (
    <form className="filter-bar pqc-web-filter-bar" onSubmit={(event) => void submit(event)}>
      <div className="field-cell search-select-cell">
        <label className="field-label" htmlFor={itemFieldId}>
          {t.item}
        </label>
        <ItemSelect
          id={itemFieldId}
          includeInactive
          leadingOptions={ALL_ITEMS}
          value={itemId === null ? '' : String(itemId)}
          placeholder={t.all}
          onChange={(value) => {
            if (value !== '') {
              setItemId(Number(value));
              return;
            }
            setItemId(null);
            onSearch({ ...applied, itemId: null });
          }}
        />
      </div>
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        label={t.workOrder}
        placeholder={t.workOrderPlaceholder}
        value={workOrderNo}
        error={workOrderError ?? undefined}
        onChange={(event) => {
          setWorkOrderNo(event.target.value);
          setWorkOrderError(null);
        }}
      />
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        label={t.keyword}
        placeholder={t.keywordPlaceholder}
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
      />
      {showPendingOnly && (
        <div className="field-cell-unlabeled pqc-web-filter-check">
          <div className="check-group">
            <Checkbox
              checked={pendingOnly}
              onChange={(event) => onTogglePendingOnly(event.target.checked)}
            >
              {messages.pqcInspectionRegister.queue.pendingOnly}
            </Checkbox>
          </div>
        </div>
      )}
      <div className="filter-actions field-cell-unlabeled pqc-web-filter-actions">
        <Button type="submit" variant="filled" disabled={isFinding}>
          {t.apply}
        </Button>
        {isChanged && (
          <Button
            type="button"
            variant="outlined"
            onClick={() => {
              setItemId(null);
              setWorkOrderNo('');
              setWorkOrderError(null);
              setKeyword('');
              onReset();
            }}
          >
            {t.reset}
          </Button>
        )}
      </div>
    </form>
  );
};
