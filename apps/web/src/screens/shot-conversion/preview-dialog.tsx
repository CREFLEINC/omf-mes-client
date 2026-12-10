import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PreviewPane, type PreviewPaneProps } from './preview-pane';

const t = messages.shotConversion;

export interface PreviewDialogProps extends PreviewPaneProps {
  /** 선택 목록이 잘리거나 못 받았을 때의 안내 — 이 창과 등록 창 안에서만 보인다. */
  optionsNote: ReactNode;
  onClose: () => void;
}

/**
 * [적용 확인] 창 — 툴 · 품목 · 공정 · 생산 수량을 고르면 서버가 어느 정책을 적용하는지와 타발수를 보인다
 * (종전 오른쪽 「미리보기」 · 2026-12-11 안 A). 고른 값은 저장되지 않는다.
 */
export const PreviewDialog = ({ optionsNote, onClose, ...pane }: PreviewDialogProps) => (
  <Dialog
    open
    onClose={onClose}
    size="md"
    title={t.board.previewAction}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
  >
    <div className="dialog-scroll shot-conversion-preview-dialog">
      {optionsNote}
      <PreviewPane {...pane} />
    </div>
  </Dialog>
);
