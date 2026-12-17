import { Chip } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { approvalTypeLabelOf, requestStatusLabelOf, requestStatusToneOf } from './code-options';
import type { RequestDetailView } from './types';

const t = messages.approvalInbox;

export const NO_BREAK_SPACE = ' ';

export const toVisibleLine = (line: string): string => {
  if (line === '') return NO_BREAK_SPACE;

  const indentLength = line.length - line.trimStart().length;

  return indentLength === 0 ? line : NO_BREAK_SPACE.repeat(indentLength) + line.slice(indentLength);
};

export interface RequestDetailPaneProps {
  view: RequestDetailView;
  target?: ReactNode;
}

export const RequestDetailPane = ({ view, target }: RequestDetailPaneProps) => {
  const cells: DetailHeadCell[] = [
    {
      key: 'approvalRequestNo',
      label: t.fields.approvalRequestNo,
      value: view.approvalRequestNo,
      size: 'wide',
    },
    {
      key: 'approvalTypeCode',
      label: t.fields.approvalTypeCode,
      value: approvalTypeLabelOf(view.approvalTypeCode),
    },
    {
      key: 'status',
      label: t.fields.status,
      value: (
        <Chip variant="status" size="sm" status={requestStatusToneOf(view.statusCode)}>
          {requestStatusLabelOf(view.statusCode)}
        </Chip>
      ),
    },
    { key: 'requester', label: t.fields.requestedByName, value: view.requesterName },
    { key: 'requestedAt', label: t.fields.requestedAt, value: view.requestedAtText },
    ...(target === undefined
      ? []
      : [
          {
            key: 'target',
            label: t.fields.targetDocument,
            value: target,
            size: 'row' as const,
          },
        ]),
    {
      key: 'reason',
      label: t.panes.reason,
      size: 'row',
      value: (
        <div className="approval-inbox-reason" role="group" aria-label={t.panes.reason}>
          {view.reasonLines.map((line, index) => (
            <p key={`${String(index)}:${line}`}>{toVisibleLine(line)}</p>
          ))}
        </div>
      ),
    },
  ];

  return (
    <div role="group" aria-label={t.panes.request}>
      <DetailHead label={t.panes.request} cells={cells} />
    </div>
  );
};
