import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { documentTypeName } from './document-types';
import type { DocumentSuccessorView } from './types';

const t = messages.documentProgress;

export interface BlockedExecutionPaneProps {
  successors: readonly DocumentSuccessorView[];
}

export const BlockedExecutionPane = ({ successors }: BlockedExecutionPaneProps) => (
  <div className="banner-slot">
    <AlertBanner variant="error" title={t.blockedExecution.title}>
      <p>{t.blockedExecution.description}</p>

      {successors.length === 0 ? (
        <p>{t.blockedExecution.successorsEmpty}</p>
      ) : (
        <>
          <p>{t.blockedExecution.successorsLabel}</p>
          <ul>
            {successors.map((successor) => (
              <li key={successor.successorId}>
                {t.blockedExecution.successorLine(
                  successor.successorNo,
                  documentTypeName(successor.successorTypeCode),
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </AlertBanner>
  </div>
);
