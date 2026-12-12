import { AlertBanner, Button, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { PackageFitItems } from '../../patterns/package-fit-tip';

import type { CreatedRequestView } from './types';

const t = messages.materialIssueRequest;

export interface ResultPaneProps {
  publishBlockReason: string | null;
  banner: ReactNode;
  created: CreatedRequestView | null;
  onPublish: () => void;
}

export const ResultPane = ({ publishBlockReason, banner, created, onPublish }: ResultPaneProps) => {
  const reasonId = useId();

  return (
    <section className="pane material-issue-request-pane" aria-label={t.panes.result}>
      {created !== null && (
        <div className="banner-slot">
          <AlertBanner variant="success" title={t.result.splitTitle(created.requests.length)}>
            <ul className="material-issue-request-created">
              {created.requests.map((request) => (
                <li key={request.issueRequestNo}>
                  <span>{t.result.issueRequestNo(request.issueRequestNo)}</span>
                  {request.sourceWarehouseName !== null && (
                    <span>{request.sourceWarehouseName}</span>
                  )}
                  <Chip size="sm" status="info">
                    {request.statusLabel}
                  </Chip>
                  {request.lineCount !== null && (
                    <span>{t.result.lineCount(request.lineCount)}</span>
                  )}
                </li>
              ))}
            </ul>
            {created.overridden && <p className="field-note">{t.result.overrideNote}</p>}
            <PackageFitItems notes={created.packageNotes} />
          </AlertBanner>
        </div>
      )}

      {banner}

      <div className="material-issue-request-publish-row">
        {publishBlockReason !== null && (
          <span
            id={reasonId}
            className={
              publishBlockReason === t.sourceWarehouse.none ||
              publishBlockReason === t.actionReasons.alreadyPublished
                ? 'field-note'
                : 'visually-hidden'
            }
          >
            {publishBlockReason}
          </span>
        )}

        <Button
          disabled={publishBlockReason !== null}
          aria-describedby={publishBlockReason === null ? undefined : reasonId}
          onClick={onPublish}
        >
          {t.actions.publish}
        </Button>
      </div>
    </section>
  );
};
