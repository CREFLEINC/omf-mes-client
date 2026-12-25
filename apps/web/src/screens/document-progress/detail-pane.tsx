import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { documentTypeName } from './document-types';
import { returnPlanLabel } from '../disposition-decision/disposition-codes';
import type { CodeNameOf, SupplierReturnSummary } from './queries';
import { ItemsPane } from './items-pane';
import { judgeScreenOpen, type ScreenRouteTable } from './screen-routes';
import { StepsPane } from './steps-pane';
import { SuccessorsPane } from './successors-pane';
import type { DocumentProgressDetailView } from './types';

const t = messages.documentProgress;

export interface DetailPaneProps {
  detail: DocumentProgressDetailView;
  routes: ScreenRouteTable;
  onOpen: (path: string) => void;
  statusName: CodeNameOf;
  subTypeName: CodeNameOf;
  supplierReturn?: SupplierReturnSummary | undefined;
  children?: ReactNode;
}

export const DetailPane = ({
  detail,
  routes,
  onOpen,
  statusName,
  subTypeName,
  supplierReturn,
  children,
}: DetailPaneProps) => {
  const { progress } = detail;
  const openState = judgeScreenOpen(detail.screenId ?? '', routes);

  const cells: DetailHeadCell[] = [
    {
      key: 'documentType',
      label: t.fields.documentType,
      value: documentTypeName(progress.documentTypeCode),
    },
    { key: 'documentNo', label: t.fields.q, value: progress.documentNo },
    { key: 'documentDate', label: t.detail.documentDate, value: progress.documentDate },
    {
      key: 'subType',
      label: t.detail.subType,
      value:
        progress.documentSubTypeCode === null
          ? t.values.empty
          : subTypeName(progress.documentSubTypeCode),
    },
    { key: 'status', label: t.detail.status, value: statusName(progress.statusCode) },
    { key: 'plannedQty', label: t.detail.plannedQty, value: String(progress.plannedQty) },
    { key: 'processedQty', label: t.detail.processedQty, value: String(progress.processedQty) },
    { key: 'remainingQty', label: t.detail.remainingQty, value: String(progress.remainingQty) },
    ...(supplierReturn === undefined
      ? []
      : [
          {
            key: 'returnPlan',
            label: t.detail.returnPlan,
            value: returnPlanLabel(supplierReturn.returnPlanCode) ?? t.values.empty,
          },
          {
            key: 'replacedQty',
            label: t.detail.replacedQty,
            value: String(supplierReturn.replacedQty),
          },
        ]),
  ];

  return (
    <div className="document-progress-detail">
      <div role="group" aria-label={t.detail.summary(progress.documentNo)}>
        <DetailHead label={t.detail.summary(progress.documentNo)} cells={cells} />
      </div>
      {openState.kind === 'open' ? (
        <div className="filter-actions">
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              onOpen(openState.path);
            }}
          >
            {t.actions.openDocument}
          </Button>
        </div>
      ) : null}

      <ItemsPane items={detail.items} />

      {children}

      <StepsPane steps={detail.steps} stepName={statusName} />

      <SuccessorsPane successors={detail.successors} routes={routes} onOpen={onOpen} />
    </div>
  );
};
