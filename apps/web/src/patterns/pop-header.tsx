import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useContext, type ReactNode } from 'react';

import { PopTopPrinter, PopTopStatus, PopTopStatusTarget } from './pop-top-status';

export interface PopHeaderProps {
  titleId: string;
  title: string;
  equipmentCode: string | null;
  equipmentName: string | null;
  workOrderNo?: string | null;
  processName?: string | null;
  isEmergency?: boolean;
  moldText?: string | null;
  isMoldMissing?: boolean;
  isConnected?: boolean;
  unsentCount?: number;
  printer?: ReactNode;
  actions?: ReactNode;
}

const hasText = (value: string | null | undefined): value is string =>
  value !== null && value !== undefined && value.trim() !== '';

export const PaneWorkContext = ({
  workOrderNo = null,
  processName = null,
  isEmergency = false,
}: {
  workOrderNo?: string | null;
  processName?: string | null;
  isEmergency?: boolean;
}) => {
  const t = messages.popChrome.header;
  if (!hasText(workOrderNo) && !hasText(processName) && !isEmergency) return null;

  return (
    <span className="pop-pane-context">
      {hasText(workOrderNo) && <span className="pop-pane-context__wo">{workOrderNo}</span>}
      {isEmergency && (
        <Chip variant="status" size="md" status="error">
          {t.emergency}
        </Chip>
      )}
      {hasText(processName) && <span className="pop-pane-context__process">{processName}</span>}
    </span>
  );
};

export const PopHeader = ({
  titleId,
  title,
  equipmentCode,
  equipmentName,
  workOrderNo = null,
  processName = null,
  isEmergency = false,
  moldText = null,
  isMoldMissing = false,
  unsentCount = 0,
  isConnected,
  printer,
  actions,
}: PopHeaderProps) => {
  const isInShell = useContext(PopTopStatusTarget) !== undefined;
  const t = messages.popChrome.header;
  const RightGroup = printer === undefined ? 'p' : 'div';

  return (
    <header className="pop-header">
      <h1 id={titleId} className="pop-title pop-header-title">
        {title}
      </h1>

      {hasText(equipmentCode) && (
        <p className="pop-context" title={t.equipmentTitle(equipmentCode, equipmentName ?? '')}>
          {t.equipmentLabel(equipmentCode, equipmentName ?? '')}
        </p>
      )}

      {hasText(workOrderNo) && (
        <p className="pop-context pop-header-work-order">
          {isEmergency && (
            <Chip variant="status" size="md" status="error">
              {t.emergency}
            </Chip>
          )}
          <span>{t.workOrderLabel(workOrderNo)}</span>
          {hasText(processName) && <span>{processName}</span>}
        </p>
      )}

      {(hasText(moldText) || isMoldMissing) && (
        <p className="pop-context pop-header-work-order">
          {hasText(moldText) ? (
            <span>{t.moldLabel(moldText)}</span>
          ) : (
            <Chip variant="status" size="md" status="warning">
              {t.moldMissing}
            </Chip>
          )}
        </p>
      )}

      <RightGroup className="pop-context pop-context-right">
        {printer !== undefined && <PopTopPrinter>{printer}</PopTopPrinter>}
        <PopTopStatus>
          {!isInShell && isConnected !== undefined && (
            <Chip variant="status" size="md" status={isConnected ? 'success' : 'error'}>
              {isConnected ? t.connected : t.disconnected}
            </Chip>
          )}
          {unsentCount > 0 && (
            <Chip variant="status" size="md" status="warning">
              {t.unsent(unsentCount)}
            </Chip>
          )}
        </PopTopStatus>
      </RightGroup>

      {actions !== undefined && actions !== null && (
        <span className="pop-header-tools">{actions}</span>
      )}
    </header>
  );
};
