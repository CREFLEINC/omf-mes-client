import type { MaterialStockPage, MaterialStockQuery } from '@omf-mes/api-client';
import { Button, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { CountChip } from '../../patterns/count-chip';
import type { BalanceFilters } from './filters';
import { MATERIAL_STOCK_TONES, materialStatusChoices } from './material-stock';
import { downloadMaterialStocks } from './material-stock-export';
import { fetchAllMaterialStocks } from './material-stock-queries';

const t = messages.stockStatus.material;

type StockStatus = BalanceFilters['stockStatus'];

export interface MaterialStockSummaryProps {
  data: MaterialStockPage | undefined;
  query: MaterialStockQuery;
  hasFinishedItem: boolean;
  isBlind: boolean;
  status: StockStatus;
  onStatusChange: (status: StockStatus) => void;
}

export const MaterialStockSummary = ({
  data,
  query,
  hasFinishedItem,
  isBlind,
  status,
  onStatusChange,
}: MaterialStockSummaryProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const [isExporting, setIsExporting] = useState(false);

  if (isBlind) return null;

  const exportAll = async (): Promise<void> => {
    setIsExporting(true);
    try {
      await downloadMaterialStocks(
        await fetchAllMaterialStocks(client, query),
        hasFinishedItem,
        new Date(),
      );
    } catch {
      toast.show({ variant: 'error', description: t.exportFailed });
    } finally {
      setIsExporting(false);
    }
  };

  const describe = (choice: StockStatus) => {
    const counts = data?.counts;
    switch (choice) {
      case '':
        return { label: t.status.all, count: counts?.all ?? 0, tone: 'idle' as const };
      case 'NONE':
        return { label: t.status.none, count: counts?.none ?? 0, tone: MATERIAL_STOCK_TONES.none };
      case 'SHORT':
        return {
          label: t.status.short,
          count: counts?.short ?? 0,
          tone: MATERIAL_STOCK_TONES.short,
        };
      case 'ENOUGH':
        return {
          label: hasFinishedItem ? t.status.enough : t.status.inStock,
          count: counts?.enough ?? 0,
          tone: MATERIAL_STOCK_TONES.enough,
        };
      case 'NOT_REQUIRED':
        return {
          label: t.status.notRequired,
          count: counts?.notRequired ?? 0,
          tone: MATERIAL_STOCK_TONES.notRequired,
        };
    }
  };

  return (
    <>
      {data !== undefined && (
        <div className="material-stock-status" role="group" aria-label={t.statusLabel}>
          {materialStatusChoices(hasFinishedItem).map((choice) => {
            const { label, count, tone } = describe(choice);
            if (choice === 'NOT_REQUIRED' && count === 0 && status !== choice) return null;
            return (
              <CountChip
                key={choice}
                tone={tone}
                label={t.statusCount(label, count)}
                selected={status === choice}
                onSelect={() => {
                  onStatusChange(choice);
                }}
              />
            );
          })}
        </div>
      )}
      {hasFinishedItem && data?.producibleQty != null && (
        <span className="material-stock-producible">{t.producible(data.producibleQty)}</span>
      )}
      <Button
        size="sm"
        variant="outlined"
        leadingIcon={<Icon name="download" size={18} aria-hidden="true" />}
        disabled={isExporting || data === undefined || data.page.total === 0}
        onClick={() => {
          void exportAll();
        }}
      >
        {isExporting ? t.exporting : t.export}
      </Button>
    </>
  );
};
