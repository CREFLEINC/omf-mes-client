import { Button, Dialog, Icon, Skeleton, Table, type Column } from '@crefle/web-ui';
import type { DashboardItemGroupProduction, DashboardProduction } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useContext, useState } from 'react';

import { FilterQueryContext, useSingleDay } from './period';
import { useDashboardItemGroupDefects } from './queries';
import type { TrendGroupPalette } from './trend-groups';
import { formatFigure } from './types';
import { NoRecords, Panel, RankBars } from './viz';

const t = messages.dashboard.itemGroup;
const k = messages.dashboard.kpi;

type ItemGroupRow = DashboardItemGroupProduction & { key: string; sum?: boolean };

const groupNameOf = (
  row: Pick<DashboardItemGroupProduction, 'itemGroupCode' | 'itemGroupName'>,
): string =>
  row.itemGroupCode === null ? t.unclassified : (row.itemGroupName ?? row.itemGroupCode);

const restOf = (group: { otherTypedQty?: number; untypedNgQty: number }): string =>
  t.restLine([
    ...((group.otherTypedQty ?? 0) > 0
      ? [t.otherTypesQty(formatFigure(group.otherTypedQty ?? 0))]
      : []),
    ...(group.untypedNgQty > 0 ? [t.untypedQty(formatFigure(group.untypedNgQty))] : []),
  ]);

const rateText = (rate: number | null): string =>
  rate === null ? k.none : `${formatFigure(rate)}%`;

const columnsOf = (palette: TrendGroupPalette | null): Column<ItemGroupRow>[] => [
  {
    key: 'group',
    header: t.group,
    render: (row) => {
      if (row.sum === true) return <strong>{t.sum}</strong>;
      const color = palette?.colorOf(row.itemGroupCode);

      return (
        <span className="dash-group-key">
          {color !== undefined && (
            <span className="dash-group-swatch" style={{ background: color }} aria-hidden="true" />
          )}
          {groupNameOf(row)}
        </span>
      );
    },
  },
  {
    key: 'totalQty',
    header: t.totalQty,
    align: 'end',
    render: (row) => formatFigure(row.totalQty),
  },
  { key: 'goodQty', header: t.goodQty, align: 'end', render: (row) => formatFigure(row.goodQty) },
  { key: 'ngQty', header: t.ngQty, align: 'end', render: (row) => formatFigure(row.ngQty) },
  {
    key: 'defectRate',
    header: t.defectRate,
    align: 'end',
    render: (row) => rateText(row.defectRate),
  },
];

export const ItemGroupPanel = ({
  production,
  palette,
  isLoading,
}: {
  production: DashboardProduction | null;
  palette: TrendGroupPalette | null;
  isLoading: boolean;
}) => {
  const singleDay = useSingleDay();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const groups = production?.byItemGroup;
  if (!isLoading && groups === undefined) return null;

  const rows: ItemGroupRow[] =
    production === null || groups === undefined || groups.length === 0
      ? []
      : [
          ...groups.map((group) => ({ ...group, key: `group:${group.itemGroupCode ?? ''}` })),
          {
            key: 'sum:',
            sum: true,
            itemGroupCode: null,
            itemGroupName: null,
            totalQty: production.totalQty,
            goodQty: production.goodQty,
            ngQty: production.ngQty,
            defectRate: production.defectRate,
          },
        ];

  return (
    <Panel title={t.title} sub={t.sub} tag={singleDay ? k.tagToday : k.tagPeriod}>
      {isLoading ? (
        <Skeleton variant="rect" height="5rem" />
      ) : (
        <>
          <div className="dash-table-wrap dash-item-group-table">
            <Table
              columns={columnsOf(palette)}
              rows={rows}
              getRowId={(row) => row.key}
              density="compact"
              aria-label={t.title}
              empty={<NoRecords description={t.empty} />}
            />
          </div>
          {rows.length > 0 && (
            <div className="dash-item-group-footer">
              <Button
                variant="text"
                size="sm"
                aria-label={t.detailButtonLabel}
                trailingIcon={<Icon name="chevron_right" size={18} aria-hidden="true" />}
                onClick={() => {
                  setOpen(true);
                  setMounted(true);
                }}
              >
                {t.detailButton}
              </Button>
            </div>
          )}
        </>
      )}
      {mounted && (
        <ItemGroupDefectsDialog
          open={open}
          production={production}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </Panel>
  );
};

export const ItemGroupDefectsDialog = ({
  open,
  onClose,
  production,
}: {
  open: boolean;
  onClose: () => void;
  production: DashboardProduction | null;
}) => {
  const query = useContext(FilterQueryContext);
  const defects = useDashboardItemGroupDefects(open, query);
  const data = defects.data;

  const body = (() => {
    if (defects.isPending) {
      return (
        <div className="dash-lots-state dash-lots-loading" aria-live="polite">
          <span>{t.loading}</span>
          <Skeleton variant="rect" height="6rem" />
        </div>
      );
    }
    if (defects.isError || data === undefined) {
      return (
        <div className="dash-lots-state" role="alert">
          <span>{t.failed}</span>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              void defects.refetch();
            }}
          >
            {messages.common.retry}
          </Button>
        </div>
      );
    }
    if (data.groups.length === 0) return <p className="dash-lots-state">{t.empty}</p>;

    return (
      <div className="dash-group-list">
        <div className="dash-group-colhead" aria-hidden="true">
          <span>{t.group}</span>
          <span>{t.rateColumn}</span>
          <span>{t.ngColumn}</span>
          <span>{t.totalColumn}</span>
        </div>
        <ul aria-label={t.dialogTitle}>
          {data.groups.map((group) => (
            <li key={`group:${group.itemGroupCode ?? ''}`} className="dash-group-row">
              <section aria-label={groupNameOf(group)} className="dash-group-section">
                <h3 className="dash-group-name">{groupNameOf(group)}</h3>
                <span className="dash-group-rate">{rateText(group.defectRate)}</span>
                <span className="dash-group-qty">{`${formatFigure(group.ngQty)} EA`}</span>
                <span className="dash-group-qty">{`${formatFigure(group.totalQty)} EA`}</span>
                <div className="dash-group-types">
                  {group.topDefects.length === 0 ? (
                    <p className="dash-detail-none">{t.noTypes}</p>
                  ) : (
                    <RankBars
                      entries={group.topDefects.map((defect) => ({
                        key: String(defect.defectCodeId),
                        label: defect.defectName,
                        value: defect.qty,
                      }))}
                      formatValue={(value) => `${formatFigure(value)} EA`}
                      showShare={false}
                    />
                  )}
                  {restOf(group) !== '' && <p className="dash-detail-none">{restOf(group)}</p>}
                </div>
              </section>
            </li>
          ))}
        </ul>
      </div>
    );
  })();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
      title={
        <span className="dash-detail-head">
          <span className="dash-detail-head-row">{t.dialogTitle}</span>
          {production !== null && (
            <span className="dash-detail-sub">
              {t.dialogSub(
                production.defectRate === null ? k.none : `${formatFigure(production.defectRate)}%`,
                formatFigure(production.ngQty),
              )}
            </span>
          )}
        </span>
      }
      size="md"
      className="dash-detail-dialog dash-lots-dialog"
    >
      {open && body}
    </Dialog>
  );
};
