import { messages } from '@omf-mes/i18n';

import {
  PcButton,
  PcChoices,
  PcGrid,
  pcMidColumn,
  pcQtyColumn,
  PcSection,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { listDateTimeText } from '../../patterns/pop-list-order';
import { restartPop, staleEquipmentNoticeOf } from '../../patterns/pop-terminal-revoked';
import { HOME_STATUS_CODES, type HomeStatusCode, type WorkOrder } from './queries';
import {
  itemCodeOf,
  itemNameOf,
  useAnchoredWorkOrders,
  useWorkStatus,
  type OpenHomeWork,
  type OpenWorkOrder,
  type WorkView,
} from './use-work-status';

const t = messages.popChrome.home;
const stale = messages.popChrome.staleEquipment;
const stock = messages.popStockInquiry;

const VIEW_TEXT: Record<WorkView, string> = { run: t.inProgress, wait: t.waiting, done: t.done };
const VIEWS: readonly WorkView[] = ['run', 'wait', 'done'];

const qtyText = (qty: number | undefined): string =>
  qty === undefined ? stock.none : qty.toLocaleString('ko-KR');

const COLUMNS: PcColumn<WorkOrder>[] = [
  pcMidColumn('no', stock.columns.no, 52, (_order, index) => index + 1),
  pcTextColumn(
    'workOrderNo',
    messages.materialReturn.pc.workOrderNo,
    170,
    (order) => order.workOrderNo,
  ),
  pcTextColumn('itemCode', stock.columns.itemCode, 150, itemCodeOf),
  pcTextColumn('itemName', stock.columns.itemName, undefined, itemNameOf),
  pcMidColumn(
    'plannedStart',
    t.listPlannedStart,
    120,
    (order) => listDateTimeText(order.plannedStartAt) ?? stock.none,
  ),
  pcQtyColumn('goodQty', t.listGoodQty, 100, (order) => qtyText(order.progress?.goodQty)),
  pcQtyColumn('orderQty', t.listOrderQty, 100, (order) => qtyText(order.orderQty)),
];

const StaleNotice = ({ children }: { children: string }) => (
  <>
    <span role="alert">{children}</span>
    <PcButton onClick={restartPop}>{stale.restart}</PcButton>
  </>
);

const WorkOrderGrid = ({
  label,
  equipmentId,
  statusCode,
  earlierCount,
  onOpen,
}: {
  label: string;
  equipmentId: number | null;
  statusCode: HomeStatusCode;
  earlierCount: number;
  onOpen: OpenWorkOrder | null;
}) => {
  const { list, anchorId, loadMore } = useAnchoredWorkOrders(equipmentId, statusCode, earlierCount);
  const notice = list.error === null ? null : staleEquipmentNoticeOf(list.error, stale.fallback);

  return (
    <PcGrid
      label={label}
      storageKey="omf-mes:pop-pc:columns:home:work-orders"
      columns={COLUMNS}
      rows={list.error === null ? list.items : []}
      rowKey={(order) => String(order.workOrderId)}
      rowClass={() => onOpen === null && 'is-fixed'}
      isCurrent={(order) => order.workOrderId === anchorId}
      revealKey={anchorId}
      revealAt="start"
      isCursor
      isLoading={list.isPending}
      onRowClick={onOpen ?? undefined}
      onNearEnd={loadMore}
      empty={
        list.error === null ? (
          t.listEmpty
        ) : notice === null ? (
          <span role="alert">{t.statusFailed}</span>
        ) : (
          <StaleNotice>{notice}</StaleNotice>
        )
      }
    />
  );
};

export const PcWorkStatus = ({ onNext }: { onNext: OpenHomeWork }) => {
  const work = useWorkStatus(onNext);
  const { data, equipment, next, open, view } = work;
  const countOf: Record<WorkView, number | undefined> = {
    run: data?.inProgress,
    wait: data?.waiting,
    done: data?.done,
  };

  return (
    <PcSection
      title={t.statusTitle}
      head={
        <>
          <PcChoices
            label={t.statusTitle}
            value={view}
            options={VIEWS.map((value) => ({
              value,
              text: `${VIEW_TEXT[value]} ${countOf[value]?.toLocaleString('ko-KR') ?? stock.none}`,
            }))}
            onChange={work.setView}
          />
          {equipment === null ? null : (
            <PcChoices
              label={t.statusScopeLabel}
              value={work.allEquipment ? 'all' : 'mine'}
              options={[
                {
                  value: 'mine',
                  text: t.statusMyEquipment(
                    equipment.equipmentName ??
                      equipment.equipmentCode ??
                      `#${String(equipment.equipmentId)}`,
                  ),
                },
                { value: 'all', text: t.statusEveryEquipment },
              ]}
              onChange={(value) => {
                work.chooseScope(value === 'all');
              }}
            />
          )}
        </>
      }
      tools={
        next === null ? undefined : (
          <PcButton
            disabled={open === null}
            onClick={() => {
              open?.(next);
            }}
          >
            {t.nextTitle} {next.workOrderNo} {itemNameOf(next)}
          </PcButton>
        )
      }
    >
      {work.isError ? (
        <div className="psi-grid">
          <div className="psi-grid-empty">
            {work.staleNotice === null ? (
              <span role="alert">{t.statusFailed}</span>
            ) : (
              <StaleNotice>{work.staleNotice}</StaleNotice>
            )}
          </div>
        </div>
      ) : data === undefined || work.earlierCount === undefined ? (
        <div className="psi-grid" aria-busy="true" />
      ) : (
        <WorkOrderGrid
          key={`${String(work.scopeEquipmentId)}|${view}|${new Date().toDateString()}`}
          label={t.listLabel(VIEW_TEXT[view])}
          equipmentId={work.scopeEquipmentId}
          statusCode={HOME_STATUS_CODES[view]}
          earlierCount={work.earlierCount}
          onOpen={open}
        />
      )}
    </PcSection>
  );
};
