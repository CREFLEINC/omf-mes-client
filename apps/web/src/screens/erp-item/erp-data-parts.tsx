import { Button, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';

import './erp-data-parts.css';

export const ERP_DATA_ORIENTATION_KEY = 'omf-mes:erp-data:split-orientation';

export const ErpFilterActions = ({
  onReset,
  showReset,
}: {
  onReset: () => void;
  showReset: boolean;
}) => (
  <div className="filter-actions field-cell-unlabeled">
    <Button type="submit">{messages.common.search}</Button>
    {showReset && (
      <Button variant="outlined" onClick={onReset}>
        {messages.common.reset}
      </Button>
    )}
  </div>
);

export const ErpPickEmpty = ({
  icon,
  title,
  description,
}: {
  icon: string;
  title: string;
  description?: string;
}) => (
  <EmptyState
    size="sm"
    className="users-roles-pick-empty"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name={icon} size={20} />
      </span>
    }
    title={title}
    {...(description === undefined ? {} : { description })}
  />
);

export interface ErpDetailField {
  key: string;
  label: string;
  value: ReactNode;
}

export const ErpDetailFields = ({
  title,
  fields,
}: {
  title?: string;
  fields: readonly ErpDetailField[];
}) => (
  <div className="erp-data-detail">
    {title !== undefined && <h2 className="pane-title">{title}</h2>}
    <dl className="parts-iqc-facts iqc-inbound-facts erp-data-detail-fields">
      {fields.map((field) => (
        <div className="parts-iqc-fact" key={field.key}>
          <dt className="field-label">{field.label}</dt>
          <dd>{field.value}</dd>
        </div>
      ))}
    </dl>
  </div>
);

export const ErpDetailGrid = ({
  title,
  fields,
}: {
  title: string;
  fields: readonly DetailHeadCell[];
}) => (
  <div className="erp-data-detail">
    <h2 className="pane-title">{title}</h2>
    <DetailHead label={title} cells={fields} className="erp-detail-grid" />
  </div>
);
