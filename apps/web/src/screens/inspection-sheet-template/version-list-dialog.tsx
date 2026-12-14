import { Button, type Column, Dialog, Icon, Table } from '@crefle/web-ui';
import type { InspectionSheetTemplate } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { TemplateStatusChip } from './template-editor';

const t = messages.inspectionSheetTemplate;

export interface TemplateVersionListDialogProps {
  versions: readonly InspectionSheetTemplate[];
  selectedId: number;
  draftVersion: number | null;
  onSelect: (inspectionSheetTemplateId: number) => void;
  onClose: () => void;
}

export const TemplateVersionListDialog = ({
  versions,
  selectedId,
  draftVersion,
  onSelect,
  onClose,
}: TemplateVersionListDialogProps) => {
  const rows = [...versions].sort((left, right) => right.templateVersion - left.templateVersion);
  const columns: Column<InspectionSheetTemplate>[] = [
    {
      key: 'version',
      header: t.columns.version,
      render: (row) => (
        <button
          type="button"
          className="inspection-standard-plan-open"
          aria-current={row.inspectionSheetTemplateId === selectedId ? 'true' : undefined}
          onClick={() => onSelect(row.inspectionSheetTemplateId)}
        >
          {t.editor.versionChip(row.templateVersion)}
        </button>
      ),
    },
    {
      key: 'status',
      header: t.columns.status,
      render: (row) => (
        <span className="inspection-standard-status-cell">
          <TemplateStatusChip size="sm" statusCode={row.statusCode} />
        </span>
      ),
    },
    {
      key: 'confirmedAt',
      header: t.columns.confirmedAt,
      align: 'center',
      render: (row) =>
        row.confirmedAt === null ? '' : (formatPlantDateTime(row.confirmedAt) ?? ''),
    },
  ];

  return (
    <Dialog
      className="dialog-icon-history"
      open
      size="lg"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.versionBar.openList}
      onClose={onClose}
    >
      <div className="inspection-standard-version-dialog">
        <div
          className="inspection-queue-table inspection-standard-plan-rows"
          onClick={(event) => {
            const target = event.target as Element;
            if (target.closest('button, a, input, select, textarea') !== null) return;
            target
              .closest('tbody tr')
              ?.querySelector<HTMLButtonElement>('.inspection-standard-plan-open')
              ?.click();
          }}
        >
          <Table
            density="compact"
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.inspectionSheetTemplateId)}
          />
        </div>
        <div className="inspection-standard-dialog-close">
          {draftVersion !== null && (
            <p className="inspection-standard-notice-label">
              <Icon name="info" size={18} aria-hidden />
              {t.versionBar.draftNotice(draftVersion)}
            </p>
          )}
          <Button variant="outlined" onClick={onClose}>
            {messages.common.close}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
