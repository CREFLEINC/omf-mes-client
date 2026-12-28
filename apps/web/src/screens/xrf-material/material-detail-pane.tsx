import { Button, type Column, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import type { XrfMaterial } from './material-form';

const t = messages.xrfMaterial;
const EMPTY = messages.common.reference.empty;

type Limit = XrfMaterial['limits'][number];

export interface MaterialDetailPaneProps {
  material: XrfMaterial;
  isSaving: boolean;
  onEdit: () => void;
  onDeactivate: () => void;
  onActivate: () => void;
}

const LIMIT_COLUMNS: Column<Limit>[] = [
  { key: 'elementCode', header: t.fields.element, width: '120px', align: 'center' },
  {
    key: 'upperLimitPpm',
    header: t.fields.upperLimit,
    align: 'center',
    width: '160px',
    render: (row) => formatQty(row.upperLimitPpm),
  },
];

export const MaterialDetailPane = ({
  material,
  isSaving,
  onEdit,
  onDeactivate,
  onActivate,
}: MaterialDetailPaneProps) => {
  const cells: DetailHeadCell[] = [
    { key: 'materialCode', label: t.fields.materialCode, value: material.materialCode, code: true },
    { key: 'materialName', label: t.fields.materialName, value: material.materialName },
    {
      key: 'nameVi',
      label: t.fields.nameVi,
      value: material.nameVi === null || material.nameVi === '' ? EMPTY : material.nameVi,
    },
    {
      key: 'isActive',
      label: t.fields.isActive,
      value: material.isActive ? messages.common.usage.active : messages.common.usage.inactive,
    },
  ];

  return (
    <div className="xrf-material-detail">
      <div className="xrf-material-detail-actions">
        {material.isActive ? (
          <Button
            variant="outlined"
            size="sm"
            disabled={isSaving}
            leadingIcon={<Icon name="block" size={16} aria-hidden />}
            onClick={onDeactivate}
          >
            {t.detail.deactivate}
          </Button>
        ) : (
          <Button
            variant="outlined"
            size="sm"
            disabled={isSaving}
            leadingIcon={<Icon name="restart_alt" size={16} aria-hidden />}
            onClick={onActivate}
          >
            {t.detail.activate}
          </Button>
        )}
        <Button
          variant="outlined"
          size="sm"
          leadingIcon={<Icon name="edit" size={16} aria-hidden />}
          onClick={onEdit}
        >
          {t.detail.edit}
        </Button>
      </div>
      <DetailHead label={t.detail.title} cells={cells} />
      <section className="xrf-material-limits" aria-label={t.detail.limitsTitle}>
        <h3 className="xrf-material-limits-title">{t.detail.limitsTitle}</h3>
        <ListTable
          label={t.detail.limitsLabel}
          storageKey="omf-mes:xrf-material:limits:v1"
          className="xrf-material-limit-table"
          scrollX={false}
          fitContent
          columns={LIMIT_COLUMNS}
          rows={material.limits}
          getRowId={(row) => row.elementCode}
        />
      </section>
    </div>
  );
};

export const MaterialDetailEmpty = () => (
  <EmptyState
    size="sm"
    title={t.detail.notSelectedTitle}
    description={t.detail.notSelectedDescription}
  />
);
