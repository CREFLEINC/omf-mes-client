import { Button, Dialog, Tabs, type TabItem } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { RejectedRegistrationsPanel } from '../stock-direct-registration/rejected-panel';
import { RejectedAdjustPanel } from './rejected-adjust-panel';
import { RejectedDisposalPanel } from './rejected-disposal-panel';

const t = messages.stockStatus.rejected;

type RejectedTab = 'direct' | 'adjust' | 'disposal';

export interface RejectedResubmitDialogProps {
  scope: StockScope;
  canDirectRegistration: boolean;
  canDisposal: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export const RejectedResubmitDialog = ({
  scope,
  canDirectRegistration,
  canDisposal,
  onClose,
  onChanged,
}: RejectedResubmitDialogProps) => {
  const available: RejectedTab[] = [
    ...(canDirectRegistration ? (['direct'] as const) : []),
    'adjust',
    ...(canDisposal ? (['disposal'] as const) : []),
  ];
  const [tab, setTab] = useState<RejectedTab>(available[0] ?? 'adjust');

  const items: TabItem[] = available.map((value) => ({
    value,
    label: t.tabs[value],
    content:
      tab !== value ? null : value === 'direct' ? (
        <RejectedRegistrationsPanel />
      ) : value === 'adjust' ? (
        <RejectedAdjustPanel itemTypeCode={[...STOCK_SCOPE_ITEM_TYPES[scope]]} />
      ) : (
        <RejectedDisposalPanel scope={scope} onChanged={onChanged} />
      ),
  }));

  return (
    <Dialog
      className="stock-rejected-dialog"
      open
      size="lg"
      onClose={onClose}
      closeOnBackdropClick={false}
      title={t.title}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <Tabs
        aria-label={t.title}
        items={items}
        value={tab}
        onChange={(next) => {
          if (available.includes(next as RejectedTab)) setTab(next as RejectedTab);
        }}
      />
    </Dialog>
  );
};
