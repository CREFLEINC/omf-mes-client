import { Chip } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';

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

export const RequestDetailPane = ({ view, target }: RequestDetailPaneProps) => (
  <div className="approval-inbox-detail-request" role="group" aria-label={t.panes.request}>
    <dl className="parts-iqc-facts iqc-inbound-facts approval-inbox-detail-facts">
      <div className="parts-iqc-fact">
        <dt className="field-label">{t.fields.approvalRequestNo}</dt>
        <dd className="parts-iqc-fact-key">{view.approvalRequestNo}</dd>
      </div>
      <div className="parts-iqc-fact">
        <dt className="field-label">{t.fields.approvalTypeCode}</dt>
        <dd className="parts-iqc-fact-key">{approvalTypeLabelOf(view.approvalTypeCode)}</dd>
      </div>
      <div className="parts-iqc-fact">
        <dt className="field-label">{t.fields.requestedByName}</dt>
        <dd className="parts-iqc-fact-key">{view.requesterName}</dd>
      </div>
      <div className="parts-iqc-fact">
        <dt className="field-label">{t.fields.requestedAt}</dt>
        <dd className="parts-iqc-fact-key">{view.requestedAtText}</dd>
      </div>
      <div className="parts-iqc-fact">
        <dt className="field-label">{t.fields.status}</dt>
        <dd className="parts-iqc-fact-key">
          <Chip variant="status" size="sm" status={requestStatusToneOf(view.statusCode)}>
            {requestStatusLabelOf(view.statusCode)}
          </Chip>
        </dd>
      </div>
    </dl>

    <section className="approval-inbox-detail-section">
      <h3>{t.panes.request}</h3>
      <dl className="approval-inbox-info-list">
        {target !== undefined && (
          <div>
            <dt className="field-label">{t.fields.targetDocument}</dt>
            <dd>{target}</dd>
          </div>
        )}
        <div>
          <dt className="field-label">{t.panes.reason}</dt>
          <dd>
            <div role="group" aria-label={t.panes.reason}>
              {view.reasonLines.map((line, index) => (
                <p key={`${String(index)}:${line}`}>{toVisibleLine(line)}</p>
              ))}
            </div>
          </dd>
        </div>
      </dl>
    </section>
  </div>
);
