import { Link } from 'react-router';
import { AlertBanner, Button, DatePicker, Dialog, TextField } from '@crefle/web-ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { Select } from '../../patterns/select';
import { ItemPickerDialog } from '../../patterns/item-picker';
import { runRequest, toApiError } from '../../patterns/request';
import { productionOrderKeys, toProductionOrderFact } from './queries';
import { receiptWarehouseLabel } from './process/work-order-overview';
import type { ProductionOrderFact } from './types';
import { useUomReferenceLookup } from './reference-lookups';

function OrderError({ error }: { error: unknown }) {
  if (!error) return null;
  const failure = toApiError(error);
  const message =
    failure.kind === 'conflict'
      ? failure.message
      : 'errors' in failure && Array.isArray(failure.errors)
        ? failure.errors.map((entry) => entry.message).join(' ')
        : '';
  return (
    <AlertBanner variant="error">
      {message || '요청을 처리하지 못했습니다. 내용을 확인하고 다시 시도하세요.'}
    </AlertBanner>
  );
}

export function CreateInternalOrderDialog({
  plants,
  plantUnavailableMessage,
  onClose,
  onCreated,
}: {
  plants: readonly { value: string; label: string }[];
  plantUnavailableMessage: string;
  onClose: () => void;
  onCreated: (orderNo: string) => void;
}) {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [picking, setPicking] = useState(false);
  const units = useUomReferenceLookup();
  const [item, setItem] = useState<{ id: number; label: string; uomId: number } | null>(null);
  const unit = units.entries.find((entry) => entry.value === String(item?.uomId))?.label;
  const [qty, setQty] = useState('');
  const [chosenPlant, setChosenPlant] = useState('');
  const plant =
    plants.length === 1 ? plants[0] : plants.find((entry) => entry.value === chosenPlant);
  const plantId = plant ? Number(plant.value) : undefined;
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [storageLocationCode, setStorageLocationCode] = useState('');
  const warehouses = useQuery({
    queryKey: ['internal-order-warehouses', plantId],
    enabled: plantId !== undefined,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: { query: { plantId, size: 100 } },
        }),
      ),
    select: (data) =>
      data.items
        .filter(
          (row) =>
            row.isActive &&
            !row.isDefect &&
            !row.isExternal &&
            row.warehouseTypeCode !== 'MATERIAL' &&
            row.warehouseCode.length <= 7,
        )
        .map((row) => ({
          value: row.warehouseCode,
          label: `${row.warehouseName} (${row.warehouseCode})`,
        })),
  });
  const [requestKey, setRequestKey] = useState(() => createIdempotencyKey());
  const create = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/internal', {
          params: { header: { 'Idempotency-Key': requestKey } },
          body: {
            plantId,
            itemId: item!.id,
            orderQty: Number(qty),
            ...(plannedStartDate ? { plannedStartDate } : {}),
            ...(storageLocationCode ? { storageLocationCode } : {}),
          },
        }),
      ),
    onSuccess: (order) => {
      /* 새 오더가 작업 목록 · 상태별 건수에 바로 보이게(omf-all-around#388). */
      void queryClient.invalidateQueries({ queryKey: productionOrderKeys.all });
      onCreated(order.productionOrderNo);
    },
  });
  const valid = Boolean(
    plantId !== undefined && item && Number.isFinite(Number(qty)) && Number(qty) > 0,
  );
  if (plants.length === 0) {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        title="생산 오더 등록"
        showCloseButton={false}
        onClose={onClose}
        footer={
          <Button variant="outlined" onClick={onClose}>
            닫기
          </Button>
        }
      >
        <AlertBanner variant="warning" title={plantUnavailableMessage} />
      </Dialog>
    );
  }
  if (picking && plantId !== undefined) {
    return (
      <ItemPickerDialog
        multiple={false}
        compact
        showAvailability={false}
        productionPlantId={plantId}
        emptyText="조건에 맞는 생산 품목이 없습니다."
        confirmLabel="선택"
        onClose={() => setPicking(false)}
        onConfirm={([row]) => {
          if (row) {
            setItem({
              id: row.itemId,
              uomId: row.baseUomId,
              label: `${row.itemName} (${row.itemCode})`,
            });
            setRequestKey(createIdempotencyKey());
          }
          setPicking(false);
        }}
      />
    );
  }
  return (
    <Dialog
      open
      title="생산 오더 등록"
      className="dialog-icon-add erp-wo-plan-add-dialog mes-order-create-dialog"
      showCloseButton={false}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" disabled={create.isPending} onClick={onClose}>
            취소
          </Button>
          <Button form="mes-internal-order" type="submit" disabled={!valid || create.isPending}>
            등록 후 계획 열기
          </Button>
        </>
      }
    >
      <form
        id="mes-internal-order"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) create.mutate();
        }}
      >
        <div className="erp-wo-plan-add-form">
          {plants.length > 1 && (
            <div className="field-cell">
              <span className="field-label">담당 공장</span>
              <Select
                aria-label="담당 공장"
                value={chosenPlant}
                options={[{ value: '', label: '공장 선택' }, ...plants]}
                disabled={create.isPending}
                onChange={(value) => {
                  setChosenPlant(value);
                  setItem(null);
                  setStorageLocationCode('');
                  setRequestKey(createIdempotencyKey());
                  create.reset();
                }}
              />
            </div>
          )}
          <div className="field-cell">
            <span className="field-label" id="mes-production-item-label">
              생산 품목 *
            </span>
            <Button
              type="button"
              variant="outlined"
              aria-describedby="mes-production-item-label"
              aria-haspopup="dialog"
              disabled={plantId === undefined || create.isPending}
              onClick={() => setPicking(true)}
            >
              {item?.label ?? '품목 선택'}
            </Button>
          </div>
          <div className="mes-order-fields">
            <div className="field-cell">
              <label className="field-label" htmlFor="mes-order-qty">
                생산 수량{unit ? ` (${unit})` : ''}
              </label>
              <TextField
                id="mes-order-qty"
                fullWidth
                inputMode="decimal"
                required
                value={qty}
                disabled={create.isPending}
                onChange={(event) => {
                  setQty(event.target.value);
                  setRequestKey(createIdempotencyKey());
                }}
              />
            </div>
            <div className="field-cell">
              <span className="field-label">계획 시작일</span>
              <DatePicker
                aria-label="계획 시작일"
                placeholder="날짜 선택"
                value={plannedStartDate}
                disabled={create.isPending}
                onChange={(value) => {
                  setPlannedStartDate(value);
                  setRequestKey(createIdempotencyKey());
                }}
              />
            </div>
            <div className="field-cell">
              <span className="field-label">생산품 입고 창고</span>
              <Select
                aria-label="생산품 입고 창고"
                value={storageLocationCode}
                options={[{ value: '', label: '지정 안 함' }, ...(warehouses.data ?? [])]}
                disabled={plantId === undefined || warehouses.isPending || create.isPending}
                onChange={(value) => {
                  setStorageLocationCode(value);
                  setRequestKey(createIdempotencyKey());
                }}
              />
              <OrderError error={warehouses.error} />
            </div>
          </div>
        </div>
        <OrderError error={create.error} />
      </form>
    </Dialog>
  );
}

const receiptStatusLabel = {
  AWAITING_APPROVAL: '승인 대기',
  QUEUED: '송신 대기',
  SENT: '송신 완료',
  FAILED: '송신 실패',
  ON_HOLD: '송신 보류 (ERP W/O 취소)',
  NO_RESULTS: '송신할 수량 없음',
};

function dateLabel(date?: string | null) {
  return date ? (
    <time className="nowrap-cell" dateTime={date}>
      {date}
    </time>
  ) : (
    '미지정'
  );
}

const ERP_CANDIDATES_PER_PAGE = 5;

export function InternalOrderLinkDialog({
  id,
  uomId,
  item,
  plannedQty,
  current,
  onClose,
}: {
  id: number;
  uomId: number;
  item?: { itemCode: string; itemName: string };
  plannedQty: number;
  current: ProductionOrderFact;
  onClose: () => void;
}) {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [erpOrderNo, setErpOrderNo] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const path = { productionOrderId: id };
  const queryKey = ['internal-order-erp-link', id];
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const review = useQuery({
    queryKey,
    refetchInterval: (query) =>
      query.state.data?.receipts.some((row) => row.status === 'QUEUED') ? 5000 : false,
    queryFn: () =>
      runRequest(() =>
        client.GET('/planning/production-orders/{productionOrderId}/erp-link', {
          params: { path },
        }),
      ),
  });
  const candidates = useQuery({
    queryKey: ['mes-erp-link-candidates', id, term, page, ERP_CANDIDATES_PER_PAGE],
    enabled: review.isSuccess && !review.data?.erpOrderNo,
    queryFn: () =>
      runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              linkTargetFor: id,
              ...(term.trim() ? { q: term.trim() } : {}),
              page,
              size: ERP_CANDIDATES_PER_PAGE,
            },
          },
        }),
      ),
  });
  const eligible = candidates.data?.items ?? [];
  const target = eligible.find((row) => row.productionOrderNo === erpOrderNo);
  const units = useUomReferenceLookup();
  const unit = units.entries.find((entry) => entry.value === String(uomId))?.label ?? '';
  const format = (quantity: number) =>
    `${new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(quantity)} ${unit}`.trim();
  const connect = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/{productionOrderId}/erp-link', {
          params: { path },
          body: {
            erpOrderNo: erpOrderNo.trim(),
            mesVersion: current.versionNo,
            erpVersion: target?.versionNo,
            plannedQty,
          },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      void queryClient.invalidateQueries({ queryKey: ['production-orders'] });
    },
  });
  const send = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/{productionOrderId}/erp-link/receipts', {
          params: { path },
          body: { workOrderIds: selected },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setSelected([]);
    },
  });
  const busy = connect.isPending || send.isPending;
  return (
    <Dialog
      open
      title={review.data?.erpOrderNo ? 'ERP W/O 연결 정보' : 'ERP W/O 연결'}
      className="dialog-icon-link mes-erp-link-dialog"
      showCloseButton={false}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            닫기
          </Button>
          {!review.data?.erpOrderNo && (
            <Button disabled={!target || busy} onClick={() => connect.mutate()}>
              연결
            </Button>
          )}
        </>
      }
    >
      <dl className="mes-link-overview">
        <div className="mes-link-status">
          <dt>ERP W/O 번호</dt>
          <dd>{(review.data ? review.data.erpOrderNo : current.erpOrderNo) ?? '미연결'}</dd>
        </div>
        <div>
          <dt>품목 코드</dt>
          <dd>{item?.itemCode ?? '—'}</dd>
        </div>
        <div>
          <dt>품목명</dt>
          <dd>{item?.itemName ?? '—'}</dd>
        </div>
        <div>
          <dt>오더 수량</dt>
          <dd>{format(current.orderQty)}</dd>
        </div>
        <div>
          <dt>계획 시작일</dt>
          <dd>{current.plannedStartDate ?? '미지정'}</dd>
        </div>
      </dl>
      {review.isPending && (
        <p className="mes-link-note" role="status">
          연결 상태를 확인하는 중입니다.
        </p>
      )}
      {review.data && !review.data.erpOrderNo && (
        <div className="erp-wo-plan-add-form">
          <div className="field-cell">
            <label htmlFor="mes-erp-search" className="field-label">
              ERP W/O 번호 검색
            </label>
            <TextField
              id="mes-erp-search"
              fullWidth
              placeholder="번호 입력"
              value={term}
              disabled={busy}
              onChange={(event) => {
                setTerm(event.target.value);
                setPage(1);
                setErpOrderNo('');
              }}
            />
          </div>
          <div className="erp-wo-dense-table-scroll">
            <table className="erp-wo-dense-table" aria-label="연결 가능한 ERP W/O">
              <thead>
                <tr>
                  <th scope="col">ERP W/O 번호</th>
                  <th className="numeric">오더 수량</th>
                  <th className="numeric">연결 후 미계획 수량</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map((row) => (
                  <tr
                    key={row.productionOrderId}
                    onClick={() => !busy && setErpOrderNo(row.productionOrderNo)}
                  >
                    <td>
                      <label className="mes-link-candidate">
                        <input
                          type="radio"
                          name="mes-erp-order"
                          disabled={busy}
                          checked={erpOrderNo === row.productionOrderNo}
                          onChange={() => setErpOrderNo(row.productionOrderNo)}
                        />
                        {row.productionOrderNo}
                      </label>
                    </td>
                    <td className="numeric" data-align="end">
                      {format(row.orderQty)}
                    </td>
                    <td className="numeric" data-align="end">
                      {format(row.orderQty - plannedQty)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {candidates.isPending && (
            <p className="mes-link-note" role="status">
              연결 가능한 ERP W/O를 조회하는 중입니다.
            </p>
          )}
          {candidates.isSuccess && eligible.length === 0 && (
            <p className="mes-link-note" role="status">
              {term.trim()
                ? '검색 조건에 맞는 ERP W/O가 없습니다.'
                : '연결 가능한 ERP W/O가 없습니다.'}
            </p>
          )}
          {(page > 1 || (candidates.data?.page.total ?? 0) > ERP_CANDIDATES_PER_PAGE) && (
            <div className="mes-order-fields">
              <Button
                variant="outlined"
                disabled={page === 1 || busy}
                onClick={() => {
                  setPage(page - 1);
                  setErpOrderNo('');
                }}
              >
                이전
              </Button>
              <Button
                variant="outlined"
                disabled={
                  page * ERP_CANDIDATES_PER_PAGE >= (candidates.data?.page.total ?? 0) || busy
                }
                onClick={() => {
                  setPage(page + 1);
                  setErpOrderNo('');
                }}
              >
                다음
              </Button>
            </div>
          )}
          <section className="mes-link-comparison" aria-labelledby="mes-link-comparison-title">
            <h3 id="mes-link-comparison-title">연결 전후 비교</h3>
            <div className="erp-wo-dense-table-scroll">
              <table className="erp-wo-dense-table" aria-labelledby="mes-link-comparison-title">
                <thead>
                  <tr>
                    <th>항목</th>
                    <th>현재</th>
                    <th>연결 후</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">오더 수량</th>
                    <td data-align="end">{format(current.orderQty)}</td>
                    <td data-align="end">{target ? format(target.orderQty) : '—'}</td>
                  </tr>
                  <tr>
                    <th scope="row">계획 시작일</th>
                    <td data-align="center">{dateLabel(current.plannedStartDate)}</td>
                    <td data-align="center">{target ? dateLabel(target.plannedStartDate) : '—'}</td>
                  </tr>
                  <tr>
                    <th scope="row">생산품 입고 창고</th>
                    <td>{receiptWarehouseLabel(current)}</td>
                    <td>{target ? receiptWarehouseLabel(toProductionOrderFact(target)) : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <AlertBanner variant="info">
              연결 후에도 기존 생산계획과 작업지시의 날짜 및 입고 위치는 유지됩니다.
            </AlertBanner>
          </section>
        </div>
      )}
      {review.data?.erpOrderNo && review.data.receipts.length > 0 && (
        <section aria-label="연결 전 마감 실적">
          <h3>연결 전 마감 실적</h3>
          <div className="erp-wo-dense-table-scroll">
            <table className="erp-wo-dense-table" aria-label="연결 전 마감 실적">
              <thead>
                <tr>
                  <th aria-label="선택" />
                  <th>작업지시 번호</th>
                  <th>마감 일시</th>
                  <th>송신 상태</th>
                </tr>
              </thead>
              <tbody>
                {review.data.receipts.map((receipt) => (
                  <tr key={receipt.workOrderId}>
                    <td data-align="center">
                      {receipt.status === 'AWAITING_APPROVAL' && (
                        <input
                          type="checkbox"
                          aria-label={receipt.workOrderNo}
                          disabled={
                            busy ||
                            (!selected.includes(receipt.workOrderId) && selected.length >= 100)
                          }
                          checked={selected.includes(receipt.workOrderId)}
                          onChange={(event) =>
                            setSelected((ids) =>
                              event.target.checked
                                ? [...ids, receipt.workOrderId]
                                : ids.filter((id) => id !== receipt.workOrderId),
                            )
                          }
                        />
                      )}
                    </td>
                    <td>{receipt.workOrderNo}</td>
                    <td data-align="center">
                      <time className="nowrap-cell" dateTime={receipt.closedAt}>
                        {new Date(receipt.closedAt).toLocaleString('ko-KR')}
                      </time>
                    </td>
                    <td data-align="center">
                      {receiptStatusLabel[receipt.status]}
                      {receipt.error && <p className="mes-link-note">{receipt.error}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {review.data.receipts.some((receipt) => receipt.status === 'AWAITING_APPROVAL') && (
            <Button disabled={busy || selected.length === 0} onClick={() => send.mutate()}>
              선택 실적 송신 요청
            </Button>
          )}
          {review.data.receipts.some((receipt) => receipt.status === 'FAILED') && (
            <Link to="/master-data/integration-sync">ERP 연동 관리에서 재처리</Link>
          )}
          {send.isSuccess && (
            <AlertBanner variant="success">선택한 실적을 ERP 송신 대기에 넣었습니다.</AlertBanner>
          )}
        </section>
      )}
      <OrderError error={review.error ?? candidates.error ?? connect.error ?? send.error} />
    </Dialog>
  );
}
