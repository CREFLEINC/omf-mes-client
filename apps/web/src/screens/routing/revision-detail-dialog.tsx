import { Button, Chip, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { toOperationDrafts } from './operation-order';
import { OperationsPane } from './operations-pane';
import { useRoutingOperations } from './queries';
import { resolveRoutingStatus } from './routing-status';
import type { Routing } from './types';

const t = messages.routing;

const noop = () => undefined;

export interface RevisionDetailDialogProps {
  revision: Routing;
  itemCode: string;
  itemName: string;
  processLabel: (processId: string) => string;
  renderLoadError: (error: unknown, onRetry: () => void) => ReactNode;
  onClose: () => void;
}

export const RevisionDetailDialog = ({
  revision,
  itemCode,
  itemName,
  processLabel,
  renderLoadError,
  onClose,
}: RevisionDetailDialogProps) => {
  const operations = useRoutingOperations(revision.routingId);
  const drafts = operations.data === undefined ? [] : toOperationDrafts(operations.data.items);
  const status = resolveRoutingStatus(revision.statusCode);

  return (
    <Dialog
      open
      size="lg"
      className="dialog-icon-view routing-history-dialog"
      showCloseButton={false}
      title={t.values.detailTitle(t.values.revision(revision.routingVersion))}
      onClose={onClose}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <div className="routing-detail-dialog">
        <InfoFacts
          rows={[
            [
              {
                label: t.fields.item,
                value: <InfoCodeName code={itemCode} name={itemName} />,
                title: `${itemCode} ${itemName}`,
                isKey: true,
              },
              { label: t.fields.routingCode, value: revision.routingCode, isKey: true },
            ],
            [
              {
                label: t.fields.status,
                value: (
                  <Chip variant="status" size="sm" status={status.tone}>
                    {status.label}
                  </Chip>
                ),
              },
              {
                label: t.fields.confirmedAt,
                value: formatPlantDateTime(revision.confirmedAt) ?? t.values.empty,
              },
            ],
          ]}
        />

        <OperationsPane
          title={
            <>
              {t.card.operationsTitle}
              <span className="routing-card-count">{t.card.operationsCount(drafts.length)}</span>
            </>
          }
          drafts={drafts}
          processLabel={processLabel}
          isLoading={operations.isPending}
          isRevisionSelected
          loadError={
            operations.isError
              ? renderLoadError(operations.error, () => void operations.refetch())
              : null
          }
          optionsNotice={null}
          isEditable={false}
          lockReason={t.actionReasons.operationsLocked}
          isDirty={false}
          isSaving={false}
          saveBlockedReason={null}
          removeBlockedReason={() => null}
          dependenciesBlockedReason={null}
          showSaveActions={false}
          showTools={false}
          banner={null}
          onAdd={noop}
          onEdit={noop}
          onRemove={noop}
          onReorder={noop}
          onSave={noop}
          onCancel={noop}
          onOpenDependencies={noop}
        />
      </div>
    </Dialog>
  );
};
