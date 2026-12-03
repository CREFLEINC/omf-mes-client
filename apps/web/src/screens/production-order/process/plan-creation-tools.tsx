import type { ReactNode } from 'react';
import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

export const PlanCreationTools = ({
  disabled,
  addDisabled,
  onAdd,
  children,
  viewControl,
  context,
  replaceActions,
  leadingActions,
  hideAdd,
}: {
  disabled: boolean;
  addDisabled?: boolean;
  onAdd: () => void;
  children?: ReactNode;
  viewControl?: ReactNode;
  context?: ReactNode;
  /** 주면 분배 단추 대신 이것을 둔다 — 확정한 계획의 확정 취소(사용자 지시 2026-12-03). null 이면 비운다. */
  replaceActions?: ReactNode;
  /** 분배 단추 앞에 함께 둘 동작 — 확정 계획이 있지만 미계획 수량이 남았을 때의 확정 취소(#250). */
  leadingActions?: ReactNode;
  /**
   * [수동 분배] 단추를 두지 않는다 — 달력 판의 빈 칸을 눌러 넣는 화면(사용자 결정 2026-12-03 「C안」). 「빈 칸을 눌러 추가」
   * 안내도 두지 않는다(사용자 지시 2026-12-03).
   */
  hideAdd?: boolean;
}) => (
  <section className="erp-wo-plan-create" aria-label="계획 편성 도구">
    {(viewControl || context) && (
      <div className="erp-wo-plan-create-view">
        {viewControl}
        {context}
      </div>
    )}
    {replaceActions !== undefined ? (
      replaceActions !== null && <div className="erp-wo-plan-create-actions">{replaceActions}</div>
    ) : (
      <div className="erp-wo-plan-create-actions">
        {leadingActions}
        {/* 자동 분배가 기본 동작으로 보이게 채운 단추는 자동 분배에 두고, 수동 분배는 테두리 단추다(사용자 지시 2026-11-27). */}
        {!hideAdd && (
          <Button variant="outlined" disabled={disabled || addDisabled} onClick={onAdd}>
            {messages.erpWorkOrderFlow.process.plan.add}
          </Button>
        )}
        {children}
      </div>
    )}
  </section>
);
