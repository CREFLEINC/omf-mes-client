import { messages } from '@omf-mes/i18n';

import type { useWarehouses } from './queries';

const t = messages.popStockInquiry;

const STOCK_VIEWS = ['item', 'location', 'movement'] as const;
export type StockView = (typeof STOCK_VIEWS)[number];

export const WarehouseField = ({
  value,
  warehouses,
  onChange,
}: {
  value: number | null;
  warehouses: ReturnType<typeof useWarehouses>;
  onChange: (warehouseId: number) => void;
}) => (
  <label className="psi-cell">
    {t.warehouse.label}
    <select
      className="psi-input psi-wh"
      value={value === null ? '' : String(value)}
      disabled={warehouses.isError}
      onChange={(event) => {
        onChange(Number(event.target.value));
      }}
    >
      {value === null ? <option value="">{t.warehouse.placeholder}</option> : null}
      {(warehouses.data ?? []).map((warehouse) => (
        <option key={warehouse.warehouseId} value={String(warehouse.warehouseId)}>
          {`${warehouse.warehouseCode} ${warehouse.warehouseName}`}
        </option>
      ))}
    </select>
  </label>
);

export const StockViewChoices = ({
  value,
  onChange,
}: {
  value: StockView;
  onChange: (view: StockView) => void;
}) => (
  <div className="psi-choices" role="group" aria-label={t.views.label}>
    {STOCK_VIEWS.map((each) => (
      <button
        key={each}
        type="button"
        aria-pressed={value === each}
        onClick={() => {
          onChange(each);
        }}
      >
        {t.views[each]}
      </button>
    ))}
  </div>
);
