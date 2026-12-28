import {
  AlertBanner,
  Button,
  Checkbox,
  type Column,
  Dialog,
  EmptyState,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import {
  failedLine,
  formatObservedAt,
  isAlreadyMapped,
  isSelectable,
  orNotRecorded,
  type ImportSummary,
} from './observation';
import type { CollectionChannelObservation } from './types';

const t = messages.collectionChannel.importLog;

export interface ImportDialogProps {
  observations: CollectionChannelObservation[];
  isLoading: boolean;
  isError: boolean;
  unmappedOnly: boolean;
  onChangeUnmappedOnly: (unmappedOnly: boolean) => void;
  selected: readonly string[];
  onToggle: (observation: CollectionChannelObservation) => void;
  summary: ImportSummary | null;
  isSaving: boolean;
  onClose: () => void;
  onImport: () => void;
}

export const ImportDialog = ({
  observations,
  isLoading,
  isError,
  unmappedOnly,
  onChangeUnmappedOnly,
  selected,
  onToggle,
  summary,
  isSaving,
  onClose,
  onImport,
}: ImportDialogProps) => {
  const columns: Column<CollectionChannelObservation>[] = [
    {
      key: 'pick',
      header: '',
      width: '52px',
      align: 'center',
      render: (row) => (
        <Checkbox
          checked={selected.includes(row.channelKey)}
          disabled={!isSelectable(row)}
          onChange={() => onToggle(row)}
          aria-label={row.channelKey}
        />
      ),
    },
    {
      key: 'channelKey',
      header: t.fields.channelKey,
      align: 'center',
      render: (row) =>
        isAlreadyMapped(row) ? `${row.channelKey} (${t.alreadyMapped})` : row.channelKey,
    },
    {
      key: 'lastValue',
      header: t.fields.lastValue,
      width: '120px',
      align: 'center',
      render: (row) => orNotRecorded(row.lastValue),
    },
    {
      key: 'observedAt',
      header: t.fields.observedAt,
      align: 'center',
      width: '168px',
      render: (row) => formatObservedAt(row.observedAt),
    },
  ];

  const listSlot = (): ReactNode => {
    if (isError) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.loadFailed}</AlertBanner>
        </div>
      );
    }

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <Table
        density="compact"
        columns={columns}
        rows={observations}
        getRowId={(row) => row.channelKey}
        empty={<EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />}
      />
    );
  };

  return (
    <Dialog
      className="dialog-icon-upload"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      size="lg"
      title={t.title}
      footer={
        <>
          <Button variant="outlined" onClick={onClose} disabled={isSaving}>
            {messages.common.close}
          </Button>
          <Button onClick={onImport} loading={isSaving} disabled={selected.length === 0}>
            {t.confirm}
          </Button>
        </>
      }
    >
      <div className="dialog-scroll">
        {summary !== null && (
          <div className="banner-slot">
            <AlertBanner
              variant={summary.failed.length === 0 ? 'success' : 'warning'}
              title={t.resultTitle}
            >
              <>
                <p>{t.createdCount(summary.createdCount)}</p>
                {summary.failed.length > 0 && (
                  <>
                    <p>{t.failedCount(summary.failed.length)}</p>
                    <ul>
                      {summary.failed.map((outcome) => (
                        <li key={outcome.channelKey}>{failedLine(outcome)}</li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            </AlertBanner>
          </div>
        )}

        <div className="filter-bar">
          <div className="field-cell field-cell-unlabeled">
            <div className="check-group">
              <Checkbox
                checked={unmappedOnly}
                onChange={(event) => onChangeUnmappedOnly(event.target.checked)}
              >
                {t.unmappedOnly}
              </Checkbox>
            </div>
          </div>
          <div className="field-cell field-cell-unlabeled">
            <p className="field-note">{t.selectedCount(selected.length)}</p>
          </div>
        </div>

        {listSlot()}
      </div>
    </Dialog>
  );
};
