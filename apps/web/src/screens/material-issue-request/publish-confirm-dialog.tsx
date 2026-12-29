import { getItem } from '@omf-mes/api-client';
import { AlertBanner, Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { InfoFacts } from '../../patterns/info-facts';
import { runRequest } from '../../patterns/request';
import { splitCodeName } from '../../patterns/split-code-name';

const t = messages.materialIssueRequest;

export interface PublishSummary {
  workOrderNo: string;
  warehouse: string | null;
  sourceWarehouse: string | null;
  destination: string | null;
  requiredAt: string | null;
  lineCount: number;
  itemIds: readonly number[];
}

export interface PublishConfirmDialogProps {
  summary: PublishSummary;
  returnPendingItems: readonly { itemId: number; qty: string }[];
  itemLabel: (itemId: number) => string | undefined;
  onConfirm: () => void;
  onClose: () => void;
}

export const PublishConfirmDialog = ({
  summary,
  returnPendingItems,
  itemLabel,
  onConfirm,
  onClose,
}: PublishConfirmDialogProps) => {
  const { client } = useApiClient();
  const unknownItems = returnPendingItems
    .map((row) => row.itemId)
    .filter((itemId) => itemLabel(itemId) === undefined);
  const itemDetails = useQueries({
    queries: unknownItems.map((itemId) => ({
      queryKey: ['material-issue-request', 'conflict-item', itemId] as const,
      retry: false,
      queryFn: async () => (await runRequest(() => getItem(client, itemId))).item,
    })),
  });
  const nameOf = (itemId: number): string => {
    const known = itemLabel(itemId);
    if (known !== undefined) return splitCodeName(known, '').name;
    return itemDetails[unknownItems.indexOf(itemId)]?.data?.itemName ?? '';
  };

  return (
    <Dialog
      className="dialog-icon-send"
      open
      onClose={onClose}
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.confirm.title}
      footer={
        <div className="confirm-foot">
          <span className="confirm-foot-actions">
            <Button variant="outlined" onClick={onClose}>
              {messages.common.cancel}
            </Button>
            <Button onClick={onConfirm}>{t.confirm.submit}</Button>
          </span>
        </div>
      }
    >
      <div className="dialog-stack">
        {returnPendingItems.length > 0 && (
          <AlertBanner variant="warning">
            {t.confirm.returnPending(
              returnPendingItems.map((row) => `${nameOf(row.itemId)} ${row.qty}`.trim()).join(', '),
            )}
          </AlertBanner>
        )}
        <InfoFacts
          rows={[
            [{ label: t.confirm.workOrder, value: summary.workOrderNo, isKey: true }],
            [
              ...(summary.warehouse !== null
                ? [{ label: t.confirm.warehouse, value: summary.warehouse }]
                : []),
              ...(summary.sourceWarehouse !== null
                ? [{ label: t.lineTable.sourceWarehouse, value: summary.sourceWarehouse }]
                : []),
              ...(summary.destination !== null
                ? [{ label: t.confirm.destination, value: summary.destination }]
                : []),
              ...(summary.requiredAt !== null
                ? [{ label: t.confirm.requiredAt, value: summary.requiredAt }]
                : []),
              { label: t.confirm.lines, value: t.confirm.lineCount(summary.lineCount) },
            ],
          ]}
        />
      </div>
    </Dialog>
  );
};
