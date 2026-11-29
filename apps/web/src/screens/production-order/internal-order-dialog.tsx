import { Link } from 'react-router';
import { AlertBanner, Button, DatePicker, Dialog, TextField } from '@crefle/web-ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { Select } from '../../patterns/select';
import { ItemPickerDialog } from '../../patterns/item-picker';
import { runRequest, toApiError } from '../../patterns/request';
import { useUomReferenceLookup } from './reference-lookups';

function OrderError({ error }: { error: unknown }) {
  if (!error) return null;
  const failure = toApiError(error);
  const message = failure.kind === 'conflict' ? failure.message :
    'errors' in failure && Array.isArray(failure.errors)
      ? failure.errors.map((entry) => entry.message).join(' ')
      : '';
  return (
    <p role="alert">{message || '요청을 처리하지 못했습니다. 내용을 확인하고 다시 시도하세요.'}</p>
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
  const [picking, setPicking] = useState(false);
  const units = useUomReferenceLookup();
  const [item, setItem] = useState<{ id: number; label: string; uomId: number } | null>(null);
  const unit = units.entries.find((entry) => entry.value === String(item?.uomId))?.label;
  const [qty, setQty] = useState('');
  const [chosenPlant, setChosenPlant] = useState('');
  const plant = plants.length === 1 ? plants[0] : plants.find((entry) => entry.value === chosenPlant);
  const plantId = plant ? Number(plant.value) : undefined;
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [storageLocationCode, setStorageLocationCode] = useState('');
  const warehouses = useQuery({
    queryKey: ['internal-order-warehouses', plantId],
    enabled: plantId !== undefined,
    queryFn: () => runRequest(() => client.GET('/mdm/warehouses', {
      params: { query: { plantId, size: 100 } },
    })),
    select: (data) => data.items.filter((row) => row.isActive && !row.isDefect && !row.isExternal &&
      row.warehouseTypeCode !== 'MATERIAL' && row.warehouseCode.length <= 7)
      .map((row) => ({ value: row.warehouseCode, label: `${row.warehouseName} (${row.warehouseCode})` })),
  });
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const create = useMutation({
    mutationFn: () =>
      runRequest(() =>
        client.POST('/planning/production-orders/internal', {
          params: { header: { 'Idempotency-Key': requestKey } },
          body: { plantId, itemId: item!.id, orderQty: Number(qty),
            ...(plannedStartDate ? { plannedStartDate } : {}),
            ...(storageLocationCode ? { storageLocationCode } : {}),
          },
        }),
      ),
    onSuccess: (order) => onCreated(order.productionOrderNo),
  });
  const valid = Boolean(
    plantId !== undefined && item && Number.isFinite(Number(qty)) && Number(qty) > 0,
  );
  if (plants.length === 0) {
    return (
      <Dialog
        open
        title="생산 오더 등록"
        showCloseButton={false}
        onClose={onClose}
        footer={<Button onClick={onClose}>닫기</Button>}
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
            setRequestKey(crypto.randomUUID());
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
      className="erp-wo-plan-add-dialog mes-order-create-dialog"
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
          <div className="field-cell">
            <span className="field-label">담당 공장</span>
              {plants.length === 1 ? <strong>{plant?.label}</strong> : (
              <Select aria-label="담당 공장" value={chosenPlant} options={[{ value: '', label: '공장 선택' }, ...plants]}
                disabled={create.isPending} onChange={(value) => {
                  setChosenPlant(value);
                  setItem(null);
                  setStorageLocationCode('');
                  setRequestKey(crypto.randomUUID());
                  create.reset();
                }} />
            )}
          </div>
          <div className="field-cell">
            <span className="field-label" id="mes-production-item-label">생산 품목 *</span>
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
                  setRequestKey(crypto.randomUUID());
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
                  setRequestKey(crypto.randomUUID());
                }}
              />
            </div>
            <div className="field-cell">
              <span className="field-label">생산품 입고 창고</span>
              <Select aria-label="생산품 입고 창고" value={storageLocationCode}
                options={[{ value: '', label: '지정 안 함' }, ...(warehouses.data ?? [])]}
                disabled={plantId === undefined || warehouses.isPending || create.isPending}
                onChange={(value) => {
                  setStorageLocationCode(value);
                  setRequestKey(crypto.randomUUID());
                }} />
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

export function InternalOrderLinkDialog({
  id,
  uomId,
  orderNo,
  itemLabel,
  plannedQty,
  current,
  onClose,
}: {
  id: number;
  uomId: number;
  orderNo: string;
  itemLabel: string;
  plannedQty: number;
  current: { orderQty: number; versionNo?: number; plannedStartDate?: string | null; erpStorageLocationCode?: string | null };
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
    queryKey: ['mes-erp-link-candidates', id, term, page],
    enabled: review.isSuccess && !review.data?.erpOrderNo,
    queryFn: () =>
      runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              linkTargetFor: id,
              ...(term.trim() ? { q: term.trim() } : {}),
              page,
              size: 20,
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
          body: { erpOrderNo: erpOrderNo.trim(), mesVersion: current.versionNo, erpVersion: target?.versionNo, plannedQty },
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
      className="mes-erp-link-dialog"
      showCloseButton={false}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            {review.data?.erpOrderNo ? '닫기' : '취소'}
          </Button>
          {!review.data?.erpOrderNo && (
            <Button disabled={!target || busy} onClick={() => connect.mutate()}>
              연결
            </Button>
          )}
        </>
      }
    >
      <dl className="mes-link-summary">
        <div>
          <dt>생산 오더 번호</dt>
          <dd>{orderNo}</dd>
        </div>
        <div>
          <dt>품목</dt>
          <dd>{itemLabel}</dd>
        </div>
      </dl>
      {review.isPending && <p>연결 상태를 확인하는 중입니다.</p>}
      {review.data &&
        (review.data.erpOrderNo ? (
          <p role="status">연결된 ERP W/O {review.data.erpOrderNo}</p>
        ) : (
          <div className="erp-wo-plan-add-form">
            <div className="field-cell">
              <label htmlFor="mes-erp-search" className="field-label">
                ERP W/O 번호 검색
              </label>
              <TextField
                id="mes-erp-search"
                fullWidth
                placeholder="ERP W/O 번호 입력"
                value={term}
                disabled={busy}
                onChange={(event) => {
                  setTerm(event.target.value);
                  setPage(1);
                  setErpOrderNo('');
                }}
              />
            </div>
            <div className="mes-link-table">
              <table aria-label="연결 가능한 ERP W/O">
                <thead>
                  <tr>
                    <th aria-label="선택" />
                    <th>ERP W/O 번호</th>
                    <th>ERP W/O 수량</th>
                    <th>편성 수량</th>
                    <th>연결 후 미계획 수량</th>
                  </tr>
                </thead>
                <tbody>
                  {eligible.map((row) => (
                    <tr
                      key={row.productionOrderId}
                      onClick={() => !busy && setErpOrderNo(row.productionOrderNo)}
                    >
                      <td>
                        <input
                          type="radio"
                          name="mes-erp-order"
                          aria-label={row.productionOrderNo}
                          disabled={busy}
                          checked={erpOrderNo === row.productionOrderNo}
                          onChange={() => setErpOrderNo(row.productionOrderNo)}
                        />
                      </td>
                      <td>{row.productionOrderNo}</td>
                      <td>{format(row.orderQty)}</td>
                      <td>{format(plannedQty)}</td>
                      <td>{format(row.orderQty - plannedQty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {target && (
              <div className="mes-link-table">
                <table aria-label="연결 전 오더 비교">
                  <thead><tr><th>항목</th><th>현재 MES</th><th>연결 후 ERP 기준</th></tr></thead>
                  <tbody>
                    <tr><td>오더 수량</td><td>{format(current.orderQty)}</td><td>{format(target.orderQty)}</td></tr>
                    <tr><td>계획 시작일</td><td>{current.plannedStartDate || '미지정'}</td><td>{target.plannedStartDate || '미지정'}</td></tr>
                    <tr><td>생산품 입고 창고</td><td>{current.erpStorageLocationCode || '미지정'}</td><td>{target.erpStorageLocationCode || '미지정'}</td></tr>
                  </tbody>
                </table>
                <p>기존 생산계획과 작업지시의 날짜·입고 위치는 유지됩니다.</p>
              </div>
            )}
            {candidates.isPending && <p>연결 대상 조회 중</p>}
            {candidates.isSuccess && eligible.length === 0 && (
              <p>이 페이지에 연결 가능한 ERP W/O가 없습니다.</p>
            )}
            {(page > 1 || (candidates.data?.page.total ?? 0) > 20) && (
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
                  disabled={page * 20 >= (candidates.data?.page.total ?? 0) || busy}
                  onClick={() => {
                    setPage(page + 1);
                    setErpOrderNo('');
                  }}
                >
                  다음
                </Button>
              </div>
            )}
          </div>
        ))}
      {review.data?.erpOrderNo && (
        <section aria-label="연결 전 마감 실적">
          <h3>연결 전 마감 실적</h3>
          {review.data.receipts.length === 0 && <p>송신할 실적이 없습니다.</p>}
          {review.data.receipts.map((receipt) => (
            <div key={receipt.workOrderId}>
              <label>
                {receipt.status === 'AWAITING_APPROVAL' && (
                  <input
                    type="checkbox"
                    disabled={
                      busy || (!selected.includes(receipt.workOrderId) && selected.length >= 100)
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
                {receipt.workOrderNo} ({new Date(receipt.closedAt).toLocaleString('ko-KR')})
              </label>{' '}
              <strong>{receiptStatusLabel[receipt.status]}</strong>
              {receipt.error && <p className="field-note">{receipt.error}</p>}
            </div>
          ))}
          {review.data.receipts.some((receipt) => receipt.status === 'AWAITING_APPROVAL') && (
            <Button disabled={busy || selected.length === 0} onClick={() => send.mutate()}>
              선택 실적 송신 요청
            </Button>
          )}
          {review.data.receipts.some((receipt) => receipt.status === 'FAILED') && (
            <Link to="/master-data/integration-sync">ERP 연동 관리에서 재처리</Link>
          )}
          {send.isSuccess && <p role="status">선택한 실적을 ERP 송신 대기에 넣었습니다.</p>}
        </section>
      )}
      <OrderError error={review.error ?? candidates.error ?? connect.error ?? send.error} />
    </Dialog>
  );
}
