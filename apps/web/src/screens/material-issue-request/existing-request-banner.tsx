import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { ExistingRequestView } from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.materialIssueRequest;

export const formatRequiredAt = (value: string | null): string => {
  if (value === null) return t.values.empty;

  return formatPlantDateTime(value) ?? value;
};

const SHOWN = 2;

export interface ExistingRequestBannerProps {
  requests: readonly ExistingRequestView[];
  total: number;
  onShow?: () => void;
}

export const ExistingRequestBanner = ({ requests, total, onShow }: ExistingRequestBannerProps) => {
  if (total === 0) return null;

  const shown = requests
    .slice(0, SHOWN)
    .map((request) => t.warnings.existingRequestItem(request.issueRequestNo, request.statusLabel));
  const rest = total - shown.length;
  const list = [...shown, ...(rest > 0 ? [t.warnings.existingRequestsMore(rest)] : [])].join(', ');
  const text = t.warnings.existingRequests(total, list);

  return (
    <p className="material-issue-request-existing" role="status">
      <Icon name="warning" size={16} aria-hidden />
      <span className="material-issue-request-existing-text" title={text}>
        {text}
      </span>
      {onShow !== undefined && (
        <button type="button" className="action-link-button" onClick={onShow}>
          {t.warnings.existingRequestsShow}
        </button>
      )}
    </p>
  );
};
