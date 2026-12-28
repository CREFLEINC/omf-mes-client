import { Link } from 'react-router';
import { createPortal } from 'react-dom';
import { Fragment, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { messages } from '@omf-mes/i18n';
import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  Icon,
  IconButton,
  SkeletonText,
  type ChipStatus,
} from '@crefle/web-ui';
import { useApiClient } from '../../../patterns/api-context';
import { ItemSpec, ItemSpecSuffix } from '../../../patterns/item-spec';
import { runRequest } from '../../../patterns/request';
import { useItemCodeNames, useProductionOrderItemNames } from '../item-lookups';
import { AdjustableNativeTable } from './adjustable-table';
import { useUomReferenceLookup } from '../reference-lookups';
import { useRoutingOperations, useRoutingDetail } from '../../routing/queries';
import {
  useProcessOptions,
  useRoutingOperationOptions,
  type LookupResult,
} from '../../item-extended-attrs/lookups';
import {
  AvailabilityError,
  AvailabilityStatusCell,
  AvailableCell,
  PlannedIssueCell,
  RequiredCell,
  useMaterialAvailability,
  type AvailabilityRequest,
} from './material-availability';

export interface BomAvailabilityContext {
  plantId?: number | null;
  quantity?: number | null;
  released?: boolean;
}

const inputScanLabel = messages.routing.operationFlags.materialInputManaged;
const c = messages.erpWoMaster.common;
const t = messages.erpWoMaster.detail;
const f = t.flags;

const flag = (value: boolean | undefined) => (value == null ? c.notProvided : value ? c.yes : c.no);
const said = (value: boolean | undefined, yes: string, no: string) =>
  value == null ? c.noInfo : value ? yes : no;

const Properties = ({ values }: { values: [string, string][] }) => (
  <dl className="erp-wo-revision-properties">
    {values.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd data-enabled={value === c.yes}>{value}</dd>
      </div>
    ))}
  </dl>
);

const linkedName = (source: LookupResult, id: number | null | undefined) => {
  if (id == null) return c.unassigned;
  if (source.isError) return c.lookupFailed;
  const found = source.entries.find((entry) => entry.value === String(id));
  return found?.label ?? (source.isLoading ? c.loading : c.linkCheck);
};
const STATUS_CHIP: Record<string, ChipStatus> = {
  CONFIRMED: 'success',
  DRAFT: 'warning',
  OBSOLETE: 'idle',
};
const statusLabel = (status: string) =>
  (c.status as Record<string, string | undefined>)[status] ?? status;

/** 「이름 (개정 N)」 형태 라벨에서 이름·번호를 가른다. 언어별 「개정」 낱말에는 묶이지 않는다(omf-all-around#501). */
const REVISION_LABEL = /^(.+) \([^()\d]+ (\d+)\)$/;

const processNameOf = (source: LookupResult, id: number | null | undefined): string | null => {
  if (id == null) return null;
  const found = source.entries.find((entry) => entry.value === String(id));
  if (found === undefined) return null;
  const prefix = `${found.code ?? ''} · `; // ui-check-ignore: C-13 선택지 이름(「코드 · 이름」)을 가르는 값, 화면 문구 아님
  return found.label.startsWith(prefix) ? found.label.slice(prefix.length) : found.label;
};

const ROUTING_FLAGS = [
  { key: 'equipmentRequired', short: f.equipment, name: f.equipmentRequired, group: 'required' },
  { key: 'moldRequired', short: f.mold, name: f.moldRequired, group: 'required' },
  { key: 'outputLotRequired', short: f.outputLot, name: f.outputLotRequired, group: 'required' },
  { key: 'mesManaged', short: f.mes, name: f.mesManaged, group: 'managed' },
  { key: 'materialInputManaged', short: f.inputScan, name: inputScanLabel, group: 'managed' },
  { key: 'productionResultManaged', short: f.result, name: f.resultManaged, group: 'managed' },
  { key: 'isOutsourced', short: f.outsourced, name: f.outsourced, group: 'managed' },
] as const;
const startsGroup = (index: number): boolean =>
  index === 0 || ROUTING_FLAGS[index - 1]?.group !== ROUTING_FLAGS[index]?.group;
const ROUTING_FLAG_GROUPS = (
  [
    ['required', f.groupRequired],
    ['managed', f.groupManaged],
  ] as const
).map(([group, name]) => ({
  name,
  size: ROUTING_FLAGS.filter((flagColumn) => flagColumn.group === group).length,
}));

const FlagMark = ({ value }: { value: boolean | undefined | null }) =>
  value == null ? (
    <span className="erp-wo-routing-flag is-unknown">{c.notProvided}</span>
  ) : value ? (
    <Icon className="erp-wo-routing-flag is-on" name="check" size={18} label={c.yes} />
  ) : (
    <span className="erp-wo-routing-flag is-off" role="img" aria-label={c.no}>
      —
    </span>
  );

export const BomContents = ({
  id,
  plain = false,
  availabilityContext,
}: {
  id: number;
  plain?: boolean;
  availabilityContext?: BomAvailabilityContext;
}) => {
  const { client } = useApiClient();
  const header = useQuery({
    queryKey: ['plan-revision-detail', 'bom', id],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/planning/boms/{bomId}', { params: { path: { bomId: id } }, signal }),
      ),
  });
  const rows = useQuery({
    queryKey: ['plan-revision-detail', 'components', id],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/planning/boms/{bomId}/components', {
          params: { path: { bomId: id } },
          signal,
        }),
      ),
  });
  const itemIds = [
    ...(rows.data?.items ?? []).map((row) => row.componentItemId),
    ...(header.data?.bom.parentItemId ? [header.data.bom.parentItemId] : []),
  ];
  const names = useProductionOrderItemNames(itemIds);
  const items = useItemCodeNames(itemIds);
  const operations = useRoutingOperationOptions(
    header.data?.bom.parentItemId ?? null,
    (rows.data?.items ?? []).some((row) => row.routingOperationId != null),
  );
  const processes = useProcessOptions(
    (rows.data?.items ?? []).some((row) => row.actualUseProcessId != null),
  );
  const uoms = useUomReferenceLookup();
  const unit = (id: number) =>
    uoms.entries.find((entry) => entry.value === String(id))?.label ??
    (uoms.isLoading ? t.unitLoading : t.unitCheck);
  const plantId = availabilityContext?.plantId;
  const quantity = availabilityContext?.quantity;
  const withAvailability = !plain && plantId != null && quantity != null && quantity > 0;
  const requestOf = (row: {
    bomComponentId: number;
    requiredQty: number;
  }): AvailabilityRequest | null =>
    plantId != null && quantity != null && quantity > 0 && row.requiredQty > 0
      ? { plantId, bomComponentId: row.bomComponentId, quantity }
      : null;
  const codeNames = useItemCodeNames([
    ...(rows.data?.items ?? []).map((row) => row.componentItemId),
    ...(header.data?.bom.parentItemId ? [header.data.bom.parentItemId] : []),
  ]);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const availability = useMaterialAvailability(
    withAvailability
      ? (rows.data?.items ?? []).flatMap((row) => {
          const request = requestOf(row);
          return request === null ? [] : [request];
        })
      : [],
  );
  if (header.isError || rows.isError)
    return (
      <AlertBanner
        variant="error"
        action={
          <Button
            onClick={() => {
              void header.refetch();
              void rows.refetch();
            }}
          >
            {c.reload}
          </Button>
        }
      >
        {t.bomLoadFailed}
      </AlertBanner>
    );
  if (!header.data || !rows.data) return <SkeletonText lines={4} />;
  const bom = header.data.bom;
  if (plain)
    return (
      <>
        <div className="erp-wo-plain-revision">
          <strong>{t.bomRevisionTitle(bom.bomCode, bom.bomVersion)}</strong>
          <span>{t.usePeriod(bom.effectiveFrom ?? '', bom.effectiveTo ?? c.noEndDate)}</span>
        </div>
        <div className="section-heading-row">
          <h3 className="section-title">{t.materialQty}</h3>
          <strong>
            {t.productBasis(
              unit(bom.baseUomId) === 'EA'
                ? t.eachQty(String(bom.baseQty))
                : `${bom.baseQty} ${unit(bom.baseUomId)}`,
            )}
          </strong>
        </div>
        {rows.data.items.length ? (
          <div className="erp-wo-revision-table erp-wo-plain-materials erp-wo-split-item">
            <table>
              <caption className="visually-hidden">{t.materialQty}</caption>
              <thead>
                <tr>
                  <th>{t.itemCode}</th>
                  <th>{t.itemName}</th>
                  <th>{messages.common.itemSpec}</th>
                  <th>{t.neededQty}</th>
                  <th>{t.mandatory}</th>
                </tr>
              </thead>
              <tbody>
                {[...rows.data.items]
                  .sort((a, b) => a.sequenceNo - b.sequenceNo)
                  .map((row) => (
                    <tr key={row.bomComponentId}>
                      <td data-align="start" data-label={t.itemCode}>
                        {items.get(row.componentItemId)?.itemCode ?? t.materialChecking}
                      </td>
                      <td data-align="start" data-label={t.itemName}>
                        {items.get(row.componentItemId)?.itemName ?? '—'}
                      </td>
                      <td data-align="start" data-label={messages.common.itemSpec}>
                        <ItemSpec of={{ itemId: row.componentItemId }} />
                      </td>
                      <td data-label={t.neededQty} data-align="end">
                        <strong>
                          {row.requiredQty} {unit(row.uomId)}
                        </strong>
                      </td>
                      <td data-label={t.mandatory} data-align="center">
                        {row.isMandatory ? c.required : c.optional}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>{t.noComponents}</p>
        )}
        <details className="erp-wo-plain-details">
          <summary>{t.inputSettings}</summary>
          <div className="erp-wo-plain-settings">
            {rows.data.items.map((row) => (
              <section key={row.bomComponentId}>
                <strong>
                  {names.items.find((item) => item.itemId === row.componentItemId)?.label ??
                    t.materialCheck}
                </strong>
                <Properties
                  values={[
                    [t.managingProcessLong, linkedName(operations, row.routingOperationId)],
                    [t.actualProcessLong, linkedName(processes, row.actualUseProcessId)],
                    [t.lotCheckOnInput, row.lotTraceRequired ? c.needed : c.notNeeded],
                    [t.autoDeductOnResult, row.backflushAllowed ? c.use : c.notUse],
                    [t.scrapRateLong, `${Number((row.scrapRate * 100).toFixed(6))}%`],
                  ]}
                />
              </section>
            ))}
          </div>
        </details>
        <details className="erp-wo-plain-details">
          <summary>{t.erpSummary}</summary>
          <div className="erp-wo-plain-settings">
            <h3 className="section-title">{t.erpInfo}</h3>
            {rows.data.items.map((row) => (
              <div key={row.bomComponentId}>
                <strong>
                  {names.items.find((item) => item.itemId === row.componentItemId)?.label ??
                    t.materialCheck}
                </strong>
                <Properties
                  values={[
                    [
                      t.erpChildSeq,
                      row.erpChildItemSeq == null ? t.noStoredValue : String(row.erpChildItemSeq),
                    ],
                    [t.displayOrder, String(row.sequenceNo)],
                  ]}
                />
              </div>
            ))}
            <h3 className="section-title">{t.mesBasis}</h3>
            <Properties
              values={[
                [t.qtyBasis, t.qtyBasisValue(String(bom.baseQty), unit(bom.baseUomId))],
                [t.itemAndUnit, t.itemAndUnitValue],
                [t.bomStatus, statusLabel(bom.statusCode)],
                [t.defaultBom, flag(bom.isDefault)],
              ]}
            />
          </div>
        </details>
      </>
    );
  const sorted = [...rows.data.items].sort((a, b) => a.sequenceNo - b.sequenceNo);
  const parent = codeNames.get(bom.parentItemId);
  const parentFallback =
    names.items.find((item) => item.itemId === bom.parentItemId)?.label ?? t.itemCheck;
  const columns = [
    t.childItem,
    t.baseRequiredQty,
    ...(withAvailability ? [t.neededQty, t.availableQty, t.priorRequests, t.stockStatus] : []),
    t.details,
  ];
  const toggle = (id: number) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <>
      <div className="bom-detail-title">
        <strong>{bom.bomCode}</strong>
        <Chip size="sm" status="info">
          Rev {bom.bomVersion}
        </Chip>
        <Chip variant="status" size="sm" status={STATUS_CHIP[bom.statusCode] ?? 'idle'}>
          {statusLabel(bom.statusCode)}
        </Chip>
        {bom.isDefault && (
          <Chip size="sm" status="idle">
            {t.defaultRevision}
          </Chip>
        )}
      </div>
      <dl className="parts-iqc-facts iqc-inbound-facts" aria-label={t.bomBasicAria}>
        <div className="parts-iqc-fact">
          <dt className="field-label">{t.parentItem}</dt>
          <dd className="parts-iqc-fact-key">
            {parent ? (
              <>
                {parent.itemName}
                <span className="parts-iqc-fact-sub">
                  {parent.itemCode}
                  <ItemSpecSuffix of={{ itemCode: parent.itemCode }} />
                </span>
              </>
            ) : (
              parentFallback
            )}
          </dd>
        </div>
        {(
          [
            [t.baseQty, `${bom.baseQty} ${unit(bom.baseUomId)}`],
            [t.validFrom, bom.effectiveFrom ?? c.notSet],
            [t.validTo, bom.effectiveTo ?? c.noEndDate],
          ] as const
        ).map(([label, value]) => (
          <div className="parts-iqc-fact" key={label}>
            <dt className="field-label">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="bom-detail-heading">
        <h3>{t.childCount(sorted.length)}</h3>
        {withAvailability && (
          <span>
            {t.neededBasis(
              (quantity ?? 0).toLocaleString('ko-KR', { maximumFractionDigits: 6 }),
              unit(bom.baseUomId),
            )}
          </span>
        )}
      </div>
      {withAvailability && <AvailabilityError availability={availability} />}
      {!sorted.length ? (
        <p>{t.noComponents}</p>
      ) : (
        <AdjustableNativeTable
          storageKey={withAvailability ? 'bom-detail-components-stock' : 'bom-detail-components'}
          className="bom-detail-table"
          labels={columns}
          widths={withAvailability ? [260, 120, 120, 120, 120, 64] : [320, 140, 64]}
        >
          <tbody>
            {sorted.map((row) => {
              const item = codeNames.get(row.componentItemId);
              const name = names.items.find((entry) => entry.itemId === row.componentItemId);
              const open = expanded.has(row.bomComponentId);
              const request = requestOf(row);
              const detailId = `bom-detail-${id}-${row.bomComponentId}`;
              return (
                <Fragment key={row.bomComponentId}>
                  <tr>
                    <td data-align="start" className="bom-detail-item">
                      {item ? (
                        <>
                          <strong>{item.itemName}</strong>
                          <span>
                            {item.itemCode}
                            <ItemSpecSuffix of={{ itemId: row.componentItemId }} />
                          </span>
                        </>
                      ) : (
                        (name?.label ??
                        (name?.status === 'loading' ? t.materialLoading : t.materialCheck))
                      )}
                    </td>
                    <td className="numeric" data-align="end">
                      {row.requiredQty} {unit(row.uomId)}
                    </td>
                    {withAvailability && (
                      <>
                        <td className="numeric" data-align="end">
                          <RequiredCell availability={availability} request={request} />
                        </td>
                        <td className="numeric" data-align="end">
                          <AvailableCell availability={availability} request={request} />
                        </td>
                        <td className="numeric" data-align="end">
                          <PlannedIssueCell availability={availability} request={request} />
                        </td>
                        <td>
                          <AvailabilityStatusCell
                            availability={availability}
                            request={request}
                            released={availabilityContext?.released}
                          />
                        </td>
                      </>
                    )}
                    <td data-align="center">
                      <IconButton
                        icon={open ? 'expand_less' : 'expand_more'}
                        size="sm"
                        variant="standard"
                        aria-label={t.toggleAria(item?.itemCode ?? t.childItem, open)}
                        aria-expanded={open}
                        aria-controls={detailId}
                        onClick={() => toggle(row.bomComponentId)}
                      />
                    </td>
                  </tr>
                  {open && (
                    <tr className="bom-detail-expanded" id={detailId}>
                      <td colSpan={columns.length}>
                        <dl className="bom-detail-props">
                          {(
                            [
                              [t.managingProcess, linkedName(operations, row.routingOperationId)],
                              [t.actualProcess, linkedName(processes, row.actualUseProcessId)],
                              [t.scrapRate, `${Number((row.scrapRate * 100).toFixed(6))}%`],
                              [t.mandatoryMaterial, said(row.isMandatory, c.required, c.optional)],
                              [t.lotTrace, said(row.lotTraceRequired, c.needed, c.notNeeded)],
                              [t.autoDeduct, said(row.backflushAllowed, c.use, c.notUse)],
                            ] as const
                          ).map(([label, value]) => (
                            <div key={label}>
                              <dt>{label}</dt>
                              <dd
                                data-enabled={label === t.mandatoryMaterial && value === c.required}
                              >
                                {value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </AdjustableNativeTable>
      )}
    </>
  );
};

export const RoutingContents = ({
  id,
  label,
  showHeader = false,
  plain = false,
}: {
  id: number;
  label?: string;
  showHeader?: boolean;
  plain?: boolean;
}) => {
  const header = useRoutingDetail(showHeader ? id : null);
  const rows = useRoutingOperations(id);
  const processNames = useProcessOptions(
    (rows.data?.items ?? []).some((row) => row.processId != null),
  );
  if (rows.isError)
    return (
      <AlertBanner
        variant="error"
        action={<Button onClick={() => void rows.refetch()}>{c.reload}</Button>}
      >
        {t.routingLoadFailed}
      </AlertBanner>
    );
  if (!rows.data) return <SkeletonText lines={4} />;
  if (plain)
    return (
      <>
        <div className="erp-wo-plain-revision">
          <strong>{label ?? t.checkingRouting}</strong>
          {header.data?.routing && (
            <span>
              {t.usePeriod(
                header.data.routing.effectiveFrom ?? c.notSet,
                header.data.routing.effectiveTo ?? c.noEndDate,
              )}
            </span>
          )}
        </div>
        {header.isError && (
          <AlertBanner
            variant="error"
            action={<Button onClick={() => void header.refetch()}>{c.reload}</Button>}
          >
            {t.revisionLoadFailed}
          </AlertBanner>
        )}
        {[...rows.data.items]
          .sort((a, b) => a.operationSeq - b.operationSeq)
          .map((row, index) => (
            <section className="erp-wo-operation-card" key={row.routingOperationId}>
              <div className="erp-wo-operation-heading">
                <span>{index + 1}</span>
                <h3 className="section-title">{row.operationName}</h3>
              </div>
              <Properties
                values={[
                  [t.equipmentAssign, row.equipmentRequired ? c.required : c.optional],
                  [t.moldAssign, row.moldRequired ? c.required : c.optional],
                  [
                    t.standardCycleTime,
                    row.standardCycleTimeSec == null
                      ? c.notSet
                      : c.seconds(String(row.standardCycleTimeSec)),
                  ],
                  [
                    inputScanLabel,
                    row.materialInputManaged
                      ? messages.routing.values.inputScanUsed
                      : messages.routing.values.inputScanNotUsed,
                  ],
                ]}
              />
            </section>
          ))}
        {!rows.data.items.length && <p>{t.noOperations}</p>}
        {rows.data.items.length > 0 && (
          <p className="field-note">{messages.routing.values.inputScanWorkOrderNote}</p>
        )}
        <details className="erp-wo-plain-details">
          <summary>{t.processSettings}</summary>
          <div className="erp-wo-plain-settings">
            {rows.data.items.map((row) => (
              <section key={row.routingOperationId}>
                <strong>{row.operationName}</strong>
                <Properties
                  values={[
                    [t.processMaster, linkedName(processNames, row.processId)],
                    [t.operationSeq, String(row.operationSeq)],
                    [t.mesProcessManaged, flag(row.mesManaged)],
                    [t.resultManaged, flag(row.productionResultManaged)],
                    [t.outsourcedProcess, flag(row.isOutsourced)],
                    [t.outputLotRequired, flag(row.outputLotRequired)],
                    [
                      t.standardYield,
                      row.standardYieldRate == null
                        ? c.notSet
                        : `${Number((row.standardYieldRate * 100).toFixed(6))}%`,
                    ],
                    [t.nameKo, row.nameKo ?? c.notSet],
                    [t.nameVi, row.nameVi ?? c.notSet],
                  ]}
                />
              </section>
            ))}
            <Properties
              values={[
                [t.source, t.sourceValue],
                ...(header.data?.routing
                  ? ([
                      [t.routingCode, header.data.routing.routingCode],
                      [t.revision, String(header.data.routing.routingVersion)],
                      [t.status, statusLabel(header.data.routing.statusCode)],
                      [t.defaultRevision, flag(header.data.routing.isDefault)],
                    ] as [string, string][])
                  : []),
              ]}
            />
          </div>
        </details>
      </>
    );
  const ordered = [...rows.data.items].sort((a, b) => a.operationSeq - b.operationSeq);
  const revision = label === undefined ? null : REVISION_LABEL.exec(label);
  return (
    <>
      {label !== '' && (
        <p className="erp-wo-routing-head">
          <strong>{revision?.[1] ?? label ?? t.selectedRouting}</strong>
          {revision && (
            <Chip size="sm" status="idle">
              {t.revisionChip(revision[2] ?? '')}
            </Chip>
          )}
          <span>{t.operationCount(ordered.length)}</span>
        </p>
      )}
      {showHeader && header.isError && (
        <AlertBanner
          variant="error"
          action={<Button onClick={() => void header.refetch()}>{c.reload}</Button>}
        >
          {t.routingRevisionLoadFailed}
        </AlertBanner>
      )}
      {header.data?.routing && (
        <Properties
          values={[
            [t.mesRoutingCode, header.data.routing.routingCode],
            [t.revision, String(header.data.routing.routingVersion)],
            [t.status, statusLabel(header.data.routing.statusCode)],
            [t.defaultRevision, flag(header.data.routing.isDefault)],
            [t.validFrom, header.data.routing.effectiveFrom ?? c.notSet],
            [t.validTo, header.data.routing.effectiveTo ?? c.noEndDate],
          ]}
        />
      )}

      {!ordered.length ? (
        <p>{t.noOperations}</p>
      ) : (
        <>
          <div className="erp-wo-revision-table erp-wo-routing-table">
            <table>
              <caption className="visually-hidden">{t.operationCaption}</caption>
              <colgroup>
                <col className="is-seq" />
                <col />
                <col className="is-cycle" />
                <col className="is-yield" />
                {ROUTING_FLAGS.map(({ key }) => (
                  <col key={key} className={`is-flag is-${key}`} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} scope="col">
                    {t.sequence}
                  </th>
                  <th rowSpan={2} scope="col">
                    {t.process}
                  </th>
                  <th colSpan={2} scope="colgroup" className="is-group-start">
                    {t.standard}
                  </th>
                  {ROUTING_FLAG_GROUPS.map((group) => (
                    <th
                      key={group.name}
                      colSpan={group.size}
                      scope="colgroup"
                      className="is-group-start"
                    >
                      {group.name}
                    </th>
                  ))}
                </tr>
                <tr>
                  <th scope="col" className="is-group-start">
                    {t.cycle}
                  </th>
                  <th scope="col">{t.yield}</th>
                  {ROUTING_FLAGS.map(({ key, short, name }, index) => (
                    <th
                      key={key}
                      scope="col"
                      aria-label={name}
                      className={startsGroup(index) ? 'is-group-start' : undefined}
                    >
                      {short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ordered.map((row) => {
                  const processName = processNameOf(processNames, row.processId);
                  return (
                    <tr key={row.routingOperationId}>
                      <td data-align="end">{row.operationSeq}</td>
                      <td data-align="start" className="is-start erp-wo-routing-operation">
                        <strong>{row.operationName}</strong>
                        {[processName, row.nameKo, row.nameVi]
                          .filter((part): part is string => part != null && part !== '')
                          .map((part) => (
                            <span key={part}>{part}</span>
                          ))}
                      </td>
                      <td className="is-end is-group-start" data-align="end">
                        {row.standardCycleTimeSec == null
                          ? c.notSet
                          : c.seconds(String(row.standardCycleTimeSec))}
                      </td>
                      <td className="is-end" data-align="end">
                        {row.standardYieldRate == null
                          ? c.notSet
                          : `${Number((row.standardYieldRate * 100).toFixed(6))}%`}
                      </td>
                      {ROUTING_FLAGS.map(({ key }, index) => (
                        <td
                          key={key}
                          className={startsGroup(index) ? 'is-group-start' : undefined}
                          data-align="center"
                        >
                          <FlagMark value={row[key]} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="erp-wo-routing-legend">
            <span>
              <FlagMark value /> {c.yes}
            </span>
            <span>
              <FlagMark value={false} /> {c.no}
            </span>
          </p>
        </>
      )}
    </>
  );
};

export const RevisionDetailButton = ({
  kind,
  value,
  label,
  itemId,
  iconOnly = false,
  content,
  availabilityContext,
}: {
  kind: 'BOM' | 'Routing';
  value: string;
  label?: string;
  itemId?: number;
  iconOnly?: boolean;
  content?: ReactNode;
  availabilityContext?: BomAvailabilityContext;
}) => {
  const [open, setOpen] = useState(false);
  const id = Number(value);
  return (
    <>
      {iconOnly ? (
        <IconButton
          icon="more_horiz"
          title={t.viewDetail(kind)}
          size="sm"
          variant="standard"
          aria-label={t.viewDetail(kind)}
          aria-haspopup="dialog"
          disabled={content === undefined && (!Number.isSafeInteger(id) || id <= 0)}
          onClick={() => setOpen(true)}
        />
      ) : (
        <Button
          size="sm"
          variant="text"
          disabled={!Number.isSafeInteger(id) || id <= 0}
          className="erp-wo-revision-detail-trigger"
          aria-label={t.viewDetail(kind)}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {t.viewDetail(kind)}
        </Button>
      )}
      {open &&
        createPortal(
          <Dialog
            open
            size="lg"
            className={
              kind === 'BOM'
                ? 'dialog-icon-view bom-detail-dialog'
                : 'dialog-icon-view routing-detail-dialog'
            }
            title={t.detailTitle(kind)}
            showCloseButton={false}
            onClose={() => setOpen(false)}
            footer={
              <>
                {kind === 'Routing' && itemId != null && itemId > 0 && (
                  <Link
                    to={`/master-data/routing?item=${itemId}&rev=${id}&status=ALL`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="action-link-button erp-wo-revision-master-link"
                    aria-label={messages.erpWoMaster.master.openRoutingManageAria}
                  >
                    {messages.erpWoMaster.master.openRoutingManage}
                  </Link>
                )}
                <Button variant="outlined" onClick={() => setOpen(false)}>
                  {c.close}
                </Button>
              </>
            }
          >
            <div className="erp-wo-revision-detail">
              {content ??
                (kind === 'BOM' ? (
                  <BomContents id={id} availabilityContext={availabilityContext} />
                ) : (
                  <RoutingContents id={id} label={label} />
                ))}
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
};
