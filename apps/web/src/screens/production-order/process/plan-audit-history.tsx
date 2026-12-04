import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { createProposalReadClient } from '@omf-mes/api-client';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { formatPlantDateTime } from '../../../patterns/plant-time';
import { PageNav } from '../../../patterns/page-nav';
import { pageSizesWith } from '../../../patterns/page-nav/page-size-param';
import { AdjustableNativeTable } from './adjustable-table';
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const eventLabels: Record<string, string> = {
  ERP_WORK_ORDER_LINKED: 'ERP W/O 연결',
  PLAN_UNCONFIRMED: '생산계획 편성 수정',
  PLAN_DRAFT_REPLACED: '작성중 계획 대체',
  PLAN_DATE_USER_ON_HOLIDAY: '휴일 계획일 지정',
  FG_WAREHOUSE_OVERRIDDEN: '생산품 입고 창고 변경',
};
const AUDIT_PAGE_SIZE = 20;
export const ProposalAuditHistory = ({ id, number }: { id: string; number: string }) => {
  const { baseUrl } = useApiClient();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  /* 쪽 크기 — 기본은 종전대로 20건(품질 화면과 같은 10 · 20 · 50 선택 · #360). */
  const [size, setSize] = useState(AUDIT_PAGE_SIZE);
  const query = useQuery({
    queryKey: ['production-order-proposal-audit', id, page, size],
    enabled: open,
    retry: false,
    queryFn: () =>
      runRequest(() =>
        createProposalReadClient(baseUrl).GET(
          '/planning/production-orders/{productionOrderId}/audit-events',
          { params: { path: { productionOrderId: Number(id) }, query: { page, size } } },
        ),
      ),
  });
  return (
    <>
      {/* 외곽선 없는 글자 단추 + 이력 아이콘(사용자 지시 2026-12-02). */}
      <Button
        variant="text"
        size="sm"
        leadingIcon={<Icon name="history" size={16} />}
        onClick={() => setOpen(true)}
      >
        변경 이력
      </Button>
      {open && (
        <Dialog
          className="dialog-icon-history"
          open
          title={`${number} 변경 이력`}
          onClose={() => setOpen(false)}
          footer={
            <Button variant="outlined" onClick={() => setOpen(false)}>
              닫기
            </Button>
          }
        >
          {query.isPending ? (
            <p>변경 이력 조회 중</p>
          ) : query.isError ? (
            <AlertBanner
              variant="error"
              title="변경 이력을 조회하지 못했습니다."
              action={<Button onClick={() => void query.refetch()}>다시 조회</Button>}
            />
          ) : (
            <>
              <AdjustableNativeTable
                storageKey="proposal-audit-history"
                labels={['처리 일시', '변경 내용', '계획번호', '사유', '처리자 ID']}
                widths={[180, 200, 150, 200, 100]}
              >
                <tbody>
                  {query.data.items.map((event) => {
                    const after = object(event.afterValue);
                    const detail = object(after.detail);
                    return (
                      <tr key={event.auditEventId}>
                        <td data-align="center">
                          {formatPlantDateTime(event.occurredAt) ?? event.occurredAt}
                        </td>
                        <td data-align="center">
                          {eventLabels[String(after.eventCode)] ?? '계획 변경'}
                        </td>
                        <td>{typeof detail.planNo === 'string' ? detail.planNo : '—'}</td>
                        <td>{event.reason ?? '—'}</td>
                        <td>{event.performedBy ?? '시스템'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </AdjustableNativeTable>
              {!query.data.items.length && <p>변경 이력이 없습니다.</p>}
              <PageNav
                meta={query.data.page}
                sizes={pageSizesWith(AUDIT_PAGE_SIZE)}
                onChangePage={setPage}
                onChangeSize={(next) => {
                  setSize(next);
                  setPage(1);
                }}
              />
            </>
          )}
        </Dialog>
      )}
    </>
  );
};
