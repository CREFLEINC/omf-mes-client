import { AlertBanner, Button, SkeletonText, type Column } from '@crefle/web-ui';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useColumnWidths } from '../../../patterns/column-resize';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { useItemCodeNames, useProductionOrderItemNames } from '../item-lookups';
import { useUomReferenceLookup } from '../reference-lookups';
import {
  AvailabilityError,
  AvailabilityStatusCell,
  AvailableCell,
  PlannedIssueCell,
  RequiredCell,
  useMaterialAvailability,
  type AvailabilityRequest,
} from './material-availability';
import { useRoutingOperations } from '../../routing/queries';
import {
  useProcessOptions,
  useRoutingOperationOptions,
  type LookupResult,
} from '../../item-extended-attrs/lookups';

const named = (source: LookupResult, id: number | null | undefined) =>
  id == null
    ? '미지정'
    : (source.entries.find((entry) => entry.value === String(id))?.label ??
      (source.isLoading ? '조회 중' : source.isError ? '조회 실패' : '연결 정보 확인 필요'));
function RevisionSummary({
  kind,
  code,
  version,
  baseQuantity,
}: {
  kind: 'BOM' | 'Routing';
  code: string;
  version: number;
  baseQuantity?: string;
}) {
  return (
    <div className="erp-wo-revision-summary" role="group" aria-label={`${kind} 개정 요약`}>
      <dl>
        <div>
          <dt>{kind} 코드</dt>
          <dd>{code}</dd>
        </div>
        <div>
          <dt>개정</dt>
          <dd>{version}</dd>
        </div>
        {baseQuantity !== undefined && (
          <div>
            <dt>기준 수량</dt>
            <dd>{baseQuantity}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

const Grid = ({
  label,
  storageName = label,
  columns,
  widths,
  compact = false,
  className,
  children,
}: {
  label: string;
  storageName?: string;
  columns: string[];
  widths: number[];
  compact?: boolean;
  className?: string;
  children: ReactNode;
}) => {
  const resized = useColumnWidths(
    `omf-mes:work-planning:revision-columns:${storageName}`,
    columns.map((column, index): Column<unknown> => ({
      key: String(index),
      header: column,
      width: `${widths[index]}px`,
    })),
  );
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const code = element.querySelector<HTMLElement>('th.fixed-code');
    const name = element.querySelector<HTMLElement>('th.fixed-name');
    const measure = () => {
      const codeWidth = code?.getBoundingClientRect().width ?? 104;
      const nameWidth = name?.getBoundingClientRect().width ?? 180;
      element.style.setProperty('--revision-code-width', `${codeWidth}px`);
      const host = element.parentElement?.closest<HTMLElement>('.erp-wo-master-details');
      if (host && codeWidth > 0 && nameWidth > 0) {
        for (const [key, width] of [
          ['--revision-code-min', codeWidth],
          ['--revision-name-min', nameWidth],
        ] as const) {
          const current = Number.parseFloat(host.style.getPropertyValue(key)) || 0;
          if (width > current + 0.5) host.style.setProperty(key, `${Math.ceil(width)}px`);
        }
      }
      if (element.clientWidth > 0)
        element.dataset.freezeName = String(codeWidth + nameWidth + 80 <= element.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (code) observer.observe(code);
    if (name) observer.observe(name);
    return () => observer.disconnect();
  }, [children]);
  return (
    <>
      <div
        ref={scroller}
        style={resized.style}
        className={`erp-wo-dense-table-scroll${compact ? ' is-compact' : ''}`}
        role="region"
        aria-label={`${label} 가로 스크롤 표`}
      >
        <table
          className={`erp-wo-dense-table${className === undefined ? '' : ` ${className}`}`}
          style={{
            minWidth: compact
              ? `${resized.columns.reduce((sum, col) => sum + Number.parseFloat(col.width ?? '0'), 0)}px`
              : `max(100%, ${resized.columns.reduce((sum, col) => sum + Number.parseFloat(col.width ?? '0'), 0)}px)`,
          }}
        >
          <caption className="visually-hidden">{label}</caption>
          <colgroup>
            {resized.columns.map((column, index) => (
              <col
                key={index}
                style={{
                  width:
                    index === 0
                      ? `max(${column.width}, var(--revision-code-min, 0px))`
                      : index === 1
                        ? `max(${column.width}, var(--revision-name-min, 0px))`
                        : column.width,
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={index === 0 ? 'fixed-code' : index === 1 ? 'fixed-name' : undefined}
                >
                  {resized.columns[index]?.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </>
  );
};
const quantityText = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 6 });
const mode = (value: boolean | undefined, yes = '사용', no = '미사용') =>
  value == null ? '미제공' : value ? yes : no;
const yesNo = (value: boolean | undefined) => mode(value, 'Y', 'N');

export const BomTable = ({
  id,
  plantId,
  quantity,
  heading,
  headingAside,
}: {
  id: number;
  plantId?: number | null;
  quantity?: number | null;
  heading?: ReactNode;
  headingAside?: ReactNode;
}) => {
  const { client } = useApiClient();
  const header = useQuery({
    queryKey: ['plan-revision-detail', 'bom', id],
    queryFn: () =>
      runRequest(() => client.GET('/planning/boms/{bomId}', { params: { path: { bomId: id } } })),
  });
  const components = useQuery({
    queryKey: ['plan-revision-detail', 'components', id],
    queryFn: () =>
      runRequest(() =>
        client.GET('/planning/boms/{bomId}/components', { params: { path: { bomId: id } } }),
      ),
  });
  const rows = [...(components.data?.items ?? [])].sort((a, b) => a.sequenceNo - b.sequenceNo);
  const withAvailability = plantId != null && quantity != null && quantity > 0;
  const requestOf = (row: (typeof rows)[number]): AvailabilityRequest | null =>
    plantId != null && quantity != null && quantity > 0 && row.requiredQty > 0
      ? { plantId, bomComponentId: row.bomComponentId, quantity }
      : null;
  const availability = useMaterialAvailability(
    rows.flatMap((row) => {
      const request = requestOf(row);
      return request === null ? [] : [request];
    }),
  );
  const shown = rows;
  const items = useItemCodeNames(shown.map((row) => row.componentItemId));
  const names = useProductionOrderItemNames(shown.map((row) => row.componentItemId));
  const itemFallback = (id: number) => {
    const status = names.items.find((item) => item.itemId === id)?.status;
    return status === 'loading'
      ? '조회 중'
      : status === 'failed'
        ? '조회 실패'
        : '자재 정보 확인 필요';
  };
  const operations = useRoutingOperationOptions(
    header.data?.bom.parentItemId ?? null,
    shown.some((row) => row.routingOperationId != null),
  );
  const processes = useProcessOptions(
    shown.some((row) => row.actualUseProcessId != null || row.routingOperationId != null),
  );
  const processCodeOf = (processId: string | undefined) => {
    const entry = processes.entries.find((item) => item.value === processId);
    return (
      entry?.code ??
      entry?.label ??
      (processes.isLoading ? '조회 중' : processes.isError ? '조회 실패' : '연결 정보 확인 필요')
    );
  };
  const operationCodeOf = (id: number | null | undefined) =>
    id == null
      ? '미지정'
      : operations.isLoading && !operations.processByOperation.has(String(id))
        ? '조회 중'
        : processCodeOf(operations.processByOperation.get(String(id)));
  const actualCodeOf = (id: number | null | undefined) =>
    id == null ? '미지정' : processCodeOf(String(id));
  const units = useUomReferenceLookup();
  const unit = (id: number) =>
    units.entries.find((entry) => entry.value === String(id))?.label ??
    (units.isLoading ? '조회 중' : '단위 확인 필요');
  const headingRow = (baseQuantity?: string) =>
    heading === undefined ? null : (
      <div className="section-heading-row erp-wo-bom-heading">
        {heading}
        {baseQuantity !== undefined && (
          <span className="erp-wo-bom-base">
            기준 수량 <strong>{baseQuantity}</strong>
          </span>
        )}
        {headingAside}
      </div>
    );
  if (header.isError || components.isError)
    return (
      <>
        {headingRow()}
        <AlertBanner
          variant="error"
          action={
            <Button
              onClick={() => {
                void header.refetch();
                void components.refetch();
              }}
            >
              다시 조회
            </Button>
          }
        >
          BOM 정보를 불러오지 못했습니다.
        </AlertBanner>
      </>
    );
  if (!header.data || !components.data)
    return (
      <>
        {headingRow()}
        <SkeletonText lines={4} />
      </>
    );
  const bom = header.data.bom;
  const baseQuantity = `${bom.baseQty} ${unit(bom.baseUomId)}`.trim();
  return (
    <>
      {heading === undefined ? (
        <RevisionSummary
          kind="BOM"
          code={bom.bomCode}
          version={bom.bomVersion}
          baseQuantity={baseQuantity}
        />
      ) : (
        headingRow(baseQuantity)
      )}
      {withAvailability && rows.length > 0 && <AvailabilityError availability={availability} />}
      {rows.length ? (
        <Grid
          label="BOM 구성"
          storageName={withAvailability ? 'BOM 구성 가용 수량 v3' : 'BOM 구성 v2'}
          compact
          className="erp-wo-bom-table"
          columns={[
            '품목코드',
            '품목명',
            '소요량',
            '단위',
            ...(withAvailability ? ['필요 수량', '가용 수량', '앞선 요청', '재고 상태'] : []),
            '로스율',
            '필수 여부',
            '관리 공정',
            '실제 사용 공정',
            'LOT 추적',
            '자동 차감',
          ]}
          widths={[
            96,
            180,
            60,
            44,
            ...(withAvailability ? [84, 84, 84, 64] : []),
            56,
            64,
            84,
            100,
            64,
            64,
          ]}
        >
          {shown.map((row) => {
            const item = items.get(row.componentItemId);
            const request = requestOf(row);
            return (
              <tr key={row.bomComponentId}>
                <td className="fixed-code">
                  {item?.itemCode ?? itemFallback(row.componentItemId)}
                </td>
                <td className="fixed-name">
                  {item?.itemName ?? itemFallback(row.componentItemId)}
                </td>
                <td className="numeric" data-align="end">
                  {row.requiredQty}
                </td>
                <td>{unit(row.uomId)}</td>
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
                      <AvailabilityStatusCell availability={availability} request={request} />
                    </td>
                  </>
                )}
                <td className="numeric" data-align="end">
                  {Number((row.scrapRate * 100).toFixed(6))}%
                </td>
                <td data-align="center">{mode(row.isMandatory, '필수', '선택')}</td>
                <td>{operationCodeOf(row.routingOperationId)}</td>
                <td>{actualCodeOf(row.actualUseProcessId)}</td>
                <td data-align="center">{mode(row.lotTraceRequired)}</td>
                <td data-align="center">{mode(row.backflushAllowed)}</td>
              </tr>
            );
          })}
        </Grid>
      ) : (
        <p className="erp-wo-missing-line">이 BOM에 구성 자재가 없습니다</p>
      )}
    </>
  );
};

export const RoutingTable = ({
  id,
  hideHeading = false,
}: {
  id: number;
  hideHeading?: boolean;
}) => {
  const { client } = useApiClient();
  const operations = useRoutingOperations(id);
  const rows = [...(operations.data?.items ?? [])].sort((a, b) => a.operationSeq - b.operationSeq);
  const shown = rows;
  const ids = [
    ...new Set(
      shown.map((row) => row.processId).filter((id) => Number.isSafeInteger(id) && id > 0),
    ),
  ];
  const lookups = useQueries({
    queries: ids.map((processId) => ({
      queryKey: ['plan-process-code', processId],
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/processes/{processId}', { params: { path: { processId } } }),
        ),
    })),
  });
  const processCode = (id: number) => {
    const lookup = lookups[ids.indexOf(id)];
    return lookup?.data?.process.processCode ?? (lookup?.isPending ? '조회 중' : '코드 확인 필요');
  };
  if (operations.isError)
    return (
      <AlertBanner
        variant="error"
        action={<Button onClick={() => void operations.refetch()}>다시 조회</Button>}
      >
        Routing 공정을 불러오지 못했습니다.
      </AlertBanner>
    );
  if (!operations.data) return <SkeletonText lines={4} />;
  return (
    <>
      {rows.length ? (
        <Grid
          label="Routing 공정"
          storageName="Routing 공정 v2"
          compact
          columns={[
            '공정 코드',
            '공정명',
            '순서',
            '설비',
            '금형',
            '자재 투입',
            '실적 관리',
            '외주',
            '산출 LOT',
            '표준 사이클',
            '표준 수율',
            'MES 관리',
            '한국어 표시명',
            '베트남어 표시명',
          ]}
          widths={[88, 160, 44, 44, 44, 64, 64, 44, 64, 80, 68, 64, 96, 108]}
        >
          {shown.map((row, index) => (
            <tr key={row.routingOperationId}>
              <td className="fixed-code">{processCode(row.processId)}</td>
              <td className="fixed-name">{row.operationName}</td>
              <td className="numeric" data-align="end">
                {index + 1}
              </td>
              <td data-align="center">{yesNo(row.equipmentRequired)}</td>
              <td data-align="center">{yesNo(row.moldRequired)}</td>
              <td data-align="center">{yesNo(row.materialInputManaged)}</td>
              <td data-align="center">{yesNo(row.productionResultManaged)}</td>
              <td data-align="center">{yesNo(row.isOutsourced)}</td>
              <td data-align="center">{yesNo(row.outputLotRequired)}</td>
              <td className="numeric" data-align="end">
                {row.standardCycleTimeSec == null ? '미설정' : `${row.standardCycleTimeSec}초`}
              </td>
              <td className="numeric" data-align="end">
                {row.standardYieldRate == null
                  ? '미설정'
                  : `${Number((row.standardYieldRate * 100).toFixed(6))}%`}
              </td>
              <td data-align="center">{yesNo(row.mesManaged)}</td>
              <td>{row.nameKo ?? '미설정'}</td>
              <td>{row.nameVi ?? '미설정'}</td>
            </tr>
          ))}
        </Grid>
      ) : (
        <p className="erp-wo-missing-line">이 Routing에 공정이 없습니다</p>
      )}
    </>
  );
};
