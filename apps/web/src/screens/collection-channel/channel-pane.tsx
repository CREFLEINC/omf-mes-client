import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { UsageName } from '../../patterns/usage-chip';
import { countUnmapped, isUnmapped, unmappedScopeNote, visibleChannels } from './channel-notes';
import {
  countWarnings,
  inspectionItemText,
  lacksItemName,
  mappingWarnings,
  warningRowText,
  warningSummaryLines,
} from './mapping-state';
import { scopeLines } from './scope';
import type { ChannelFilters, CollectionChannel, Equipment } from './types';

const t = messages.collectionChannel;

export interface ChannelPaneProps {
  equipment: Equipment | null;
  channels: CollectionChannel[];
  isLoading: boolean;
  filters: ChannelFilters;
  onChangeFilters: (next: ChannelFilters) => void;
  limitNote: string | null;
  onAdd: () => void;
  onEdit: (channel: CollectionChannel) => void;
  canImport: boolean;
  onImport: () => void;
  onChangeActivation: (channel: CollectionChannel) => void;
  loadError: ReactNode;
}

const mappingCell = (row: CollectionChannel): ReactNode => {
  if (isUnmapped(row)) {
    return (
      <Chip variant="status" status="warning">
        {t.mapping.unmapped}
      </Chip>
    );
  }

  const warnings = mappingWarnings(row);

  return (
    <span className="stacked-cell">
      <span>{inspectionItemText(row)}</span>
      {warnings.map((warning) => (
        <Chip key={warning} variant="status" status="warning" title={warningRowText(row, warning)}>
          {warning === 'staleRevision' ? t.warnings.staleRevisionChip : t.warnings.unitMismatchChip}
        </Chip>
      ))}
    </span>
  );
};

const orNotRecorded = (value: string | undefined): string =>
  value === undefined || value === '' ? t.fields.notRecorded : value;

export const ChannelPane = ({
  equipment,
  channels,
  isLoading,
  filters,
  onChangeFilters,
  limitNote,
  onAdd,
  onEdit,
  canImport,
  onImport,
  onChangeActivation,
  loadError,
}: ChannelPaneProps) => {
  const columns: Column<CollectionChannel>[] = [
    {
      key: 'channelKey',
      header: t.fields.channelKey,
      width: '152px',
      render: (row) => (
        <UsageName isActive={row.isActive}>
          <button type="button" className="link-cell" onClick={() => onEdit(row)}>
            {row.channelKey}
          </button>
        </UsageName>
      ),
    },
    {
      key: 'signalName',
      header: t.fields.signalName,
      render: (row) => orNotRecorded(row.signalName),
    },
    {
      key: 'scope',
      header: t.scope.columnHeader,
      render: (row) => (
        <span className="stacked-cell">
          {scopeLines(row).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      ),
    },
    {
      key: 'unitCode',
      header: t.fields.unit,
      width: '80px',
      render: (row) => orNotRecorded(row.unitCode),
    },
    {
      key: 'inspectionItemId',
      header: t.fields.inspectionItem,
      width: '116px',
      render: mappingCell,
    },
    {
      key: 'isActive',
      header: t.fields.activation,
      align: 'center',
      width: '100px',
      render: (row) => (
        <Button
          variant="outlined"
          size="sm"
          onClick={() => onChangeActivation(row)}
          aria-label={
            row.isActive
              ? t.activation.deactivateLabel(row.channelKey)
              : t.activation.resumeLabel(row.channelKey)
          }
        >
          {row.isActive ? t.activation.deactivateAction : t.activation.resumeAction}
        </Button>
      ),
    },
  ];

  if (equipment === null) {
    return (
      <section className="pane collection-channel-pane" aria-label={t.channels.paneTitle}>
        <h2 className="pane-title">{t.channels.paneTitle}</h2>
        <EmptyState
          size="sm"
          live
          title={t.channels.noEquipmentTitle}
          description={t.channels.noEquipmentDescription}
        />
      </section>
    );
  }

  const rows = visibleChannels(channels, filters);
  const hasUnnamedRow = rows.some(lacksItemName);
  const unmappedCount = countUnmapped(channels);
  const scopeNote = unmappedScopeNote(filters.unmappedOnly, limitNote);
  const warningLines = warningSummaryLines(countWarnings(channels));

  const emptySlot = filters.unmappedOnly ? (
    <EmptyState
      size="sm"
      live
      title={t.channels.noMatchTitle}
      description={t.channels.noMatchDescription}
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.channels.emptyTitle}
      description={t.channels.emptyDescription}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.channels.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="wide-table collection-channel-table collection-channel-mapping-table">
        <Table
          density="compact"
          caption={
            <span className="collection-channel-table-caption">
              {t.channels.paneOf(equipment.equipmentCode, equipment.equipmentName)}
            </span>
          }
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.collectionChannelId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  return (
    <section className="pane collection-channel-pane" aria-label={t.channels.paneTitle}>
      <h2 className="pane-title">{t.channels.paneTitle}</h2>
      <h3 className="collection-channel-context-title">
        {t.channels.paneOf(equipment.equipmentCode, equipment.equipmentName)}
      </h3>

      <div className="filter-bar collection-channel-toolbar">
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions">
            <Button variant="outlined" onClick={onAdd}>
              {t.actions.addChannel}
            </Button>
            <Button variant="outlined" onClick={onImport} disabled={!canImport}>
              {t.actions.importFromLog}
            </Button>
          </div>
          {!canImport && <span className="field-note">{t.importLog.noObservationsReason}</span>}
        </div>
        <div className="field-cell field-cell-unlabeled">
          <div className="check-group">
            <Checkbox
              checked={filters.unmappedOnly}
              onChange={(event) =>
                onChangeFilters({ ...filters, unmappedOnly: event.target.checked })
              }
            >
              {t.channels.unmappedOnly}
            </Checkbox>
            <Checkbox
              checked={filters.includeInactive}
              onChange={(event) =>
                onChangeFilters({ ...filters, includeInactive: event.target.checked })
              }
            >
              {messages.common.includeInactive}
            </Checkbox>
          </div>
        </div>
      </div>

      {loadError === null && unmappedCount > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={t.channels.unmappedSummaryTitle}>
            {t.channels.unmappedSummary(unmappedCount)}
          </AlertBanner>
        </div>
      )}

      {loadError === null && warningLines.length > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={t.warnings.summaryTitle}>
            {warningLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </AlertBanner>
        </div>
      )}

      {limitNote !== null && (
        <p className="field-note" role="status">
          {limitNote}
        </p>
      )}
      {scopeNote !== null && (
        <p className="field-note" role="status">
          {scopeNote}
        </p>
      )}
      {hasUnnamedRow && <p className="field-note">{t.mapping.nameUnavailable}</p>}

      {listSlot()}
    </section>
  );
};
