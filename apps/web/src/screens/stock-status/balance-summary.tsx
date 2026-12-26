import { messages } from '@omf-mes/i18n';

import { useApiClient } from '../../patterns/api-context';
import { CountChip } from '../../patterns/count-chip';
import type { StockScope } from '../../patterns/stock-scope';
import { balanceWorkbook, type BalanceExportNames } from './balance-export';
import { ExportButton } from './export-button';
import { fetchWholeBalances, type BalanceListQuery } from './queries';
import type { ViewAxis } from './view-axis';
import { dateStamp, saveWorkbook } from './xlsx-download';

const t = messages.stockStatus;
const EXPORT_MAX_PAGES = 100;

export interface BalanceSummaryProps {
  scope: StockScope;
  view: ViewAxis;
  query: BalanceListQuery;
  total: number;
  names: BalanceExportNames;
  showsEmpty: boolean;
  onShowsEmptyChange?: (showsEmpty: boolean) => void;
}

export const BalanceSummary = ({
  scope,
  view,
  query,
  total,
  names,
  showsEmpty,
  onShowsEmptyChange,
}: BalanceSummaryProps) => {
  const { client } = useApiClient();

  const exportAll = async (): Promise<void> => {
    const whole = await fetchWholeBalances(client, query, { maxPages: EXPORT_MAX_PAGES });
    if (whole.truncated) throw new Error('balances truncated');
    const stamp = dateStamp(new Date());
    await saveWorkbook(
      await balanceWorkbook(whole.items, view, names),
      scope === 'product'
        ? t.material.productExportFileName(stamp)
        : t.material.exportFileName(stamp),
    );
  };

  return (
    <>
      {onShowsEmptyChange !== undefined && (
        <div className="material-stock-status" role="group" aria-label={t.material.statusLabel}>
          <CountChip
            tone="success"
            label={t.material.status.inStock}
            selected={!showsEmpty}
            onSelect={() => onShowsEmptyChange(false)}
          />
          <CountChip
            tone="idle"
            label={t.filters.chipIncludeZero}
            selected={showsEmpty}
            onSelect={() => onShowsEmptyChange(true)}
          />
        </div>
      )}
      <ExportButton
        disabled={total === 0 || names.uoms.isLoading || names.warehouses.isLoading}
        onExport={exportAll}
      />
    </>
  );
};
