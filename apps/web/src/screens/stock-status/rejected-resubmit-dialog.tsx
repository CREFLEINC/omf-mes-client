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
  /** 재고 직접 등록 권한(W-01-17) — 없으면 그 탭을 세우지 않는다. */
  canDirectRegistration: boolean;
  /** 폐기 권한 — 없으면 「폐기」 탭을 세우지 않는다. */
  canDisposal: boolean;
  onClose: () => void;
  /** 다시 올린 뒤 — 잔액 목록 · 상세 박스를 다시 부른다. */
  onChanged: () => void;
}

/**
 * 「재고 작업」 › [반려 건 재상신](omf-all-around#400) — 현황 관리 화면 기능의 반려 건을 한 창에서 다시 올린다.
 * 탭마다 그 기능이 이미 쓰는 재상신 길을 그대로 쓴다.
 * - 재고 직접 등록: 반려된 등록 → [재상신](고쳐서 다시 상신).
 * - 재고조정: 마지막 결재가 반려인 미반영 전표(재고실사 차이 조정 포함) → 상세의 [조정 상신].
 * - 폐기: 반려되고 아직 다시 요청하지 않은 전표 → 그 판정으로 [폐기 요청].
 * 권한이 없는 기능의 탭은 세우지 않는다.
 */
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
