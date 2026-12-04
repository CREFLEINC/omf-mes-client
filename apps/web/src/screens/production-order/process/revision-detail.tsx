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
  RequiredCell,
  useMaterialAvailability,
  type AvailabilityRequest,
} from './material-availability';

/** BOM 상세에 재고 칸을 보일 공장·만들 수량(omf-all-around#320). */
export interface BomAvailabilityContext {
  plantId?: number | null;
  quantity?: number | null;
}

/** 공정 줄 「자재 투입 스캔」 이름 — Routing 화면과 같은 문구(피처 017 D-6 · 018 FR-014). */
const inputScanLabel = messages.routing.operationFlags.materialInputManaged;

const flag = (value: boolean | undefined) => (value == null ? '미제공' : value ? '예' : '아니요');
/** BOM 상세 펼침 칸 — 예/아니요 대신 뜻이 바로 읽히는 말. */
const said = (value: boolean | undefined, yes: string, no: string) =>
  value == null ? '정보 없음' : value ? yes : no;

const Properties = ({ values }: { values: [string, string][] }) => (
  <dl className="erp-wo-revision-properties">
    {values.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd data-enabled={value === '예'}>{value}</dd>
      </div>
    ))}
  </dl>
);

const linkedName = (source: LookupResult, id: number | null | undefined) => {
  if (id == null) return '미지정';
  if (source.isError) return '조회 실패';
  const found = source.entries.find((entry) => entry.value === String(id));
  return found?.label ?? (source.isLoading ? '조회 중' : '연결 정보 확인 필요');
};
const STATUS_CHIP: Record<string, ChipStatus> = {
  CONFIRMED: 'success',
  DRAFT: 'warning',
  OBSOLETE: 'idle',
};
const statusLabel = (status: string) =>
  ({ CONFIRMED: '확정', DRAFT: '작성중', OBSOLETE: '폐기' })[status] ?? status;

/** 「ROUTE-F534103708 (개정 1)」 — Routing 상세 머리에서 코드와 개정 번호를 가른다. */
const REVISION_LABEL = /^(.+) \(개정 (\d+)\)$/;

/** 공정 기준정보 이름만(선택지 이름은 「코드 · 이름」). 모르면 `null`. */
const processNameOf = (source: LookupResult, id: number | null | undefined): string | null => {
  if (id == null) return null;
  const found = source.entries.find((entry) => entry.value === String(id));
  if (found === undefined) return null;
  const prefix = `${found.code ?? ''} · `; // ui-check-ignore: C-13 선택지 이름(「코드 · 이름」)을 가르는 값, 화면 문구 아님
  return found.label.startsWith(prefix) ? found.label.slice(prefix.length) : found.label;
};

/** Routing 상세 표의 조건 칸 — 묶음 순서대로(A안, 사용자 결정 2026-12-03). 짧은 머리 이름 · 읽어 주는 전체 이름. */
const ROUTING_FLAGS = [
  { key: 'equipmentRequired', short: '설비', name: '설비 필수', group: '필수' },
  { key: 'moldRequired', short: '금형', name: '금형 필수', group: '필수' },
  { key: 'outputLotRequired', short: '산출 LOT', name: '산출 LOT 필수', group: '필수' },
  { key: 'mesManaged', short: 'MES', name: 'MES 관리', group: '관리' },
  { key: 'materialInputManaged', short: '투입 스캔', name: inputScanLabel, group: '관리' },
  { key: 'productionResultManaged', short: '실적', name: '실적 관리', group: '관리' },
  { key: 'isOutsourced', short: '외주', name: '외주', group: '관리' },
] as const;
/** 묶음의 첫 칸 — 왼쪽에 세로선을 그어 「필수 · 관리」를 가른다. */
const startsGroup = (index: number): boolean =>
  index === 0 || ROUTING_FLAGS[index - 1]?.group !== ROUTING_FLAGS[index]?.group;
const ROUTING_FLAG_GROUPS = ['필수', '관리'].map((name) => ({
  name,
  size: ROUTING_FLAGS.filter((flagColumn) => flagColumn.group === name).length,
}));

/** 조건 값 — 예는 ✓, 아니요는 —, 받지 못했으면 「미제공」. 색은 파랑 하나(빨강은 쓰지 않는다). */
const FlagMark = ({ value }: { value: boolean | undefined | null }) =>
  value == null ? (
    <span className="erp-wo-routing-flag is-unknown">미제공</span>
  ) : value ? (
    <Icon className="erp-wo-routing-flag is-on" name="check" size={18} label="예" />
  ) : (
    <span className="erp-wo-routing-flag is-off" role="img" aria-label="아니요">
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
    queryFn: () =>
      runRequest(() => client.GET('/planning/boms/{bomId}', { params: { path: { bomId: id } } })),
  });
  const rows = useQuery({
    queryKey: ['plan-revision-detail', 'components', id],
    queryFn: () =>
      runRequest(() =>
        client.GET('/planning/boms/{bomId}/components', { params: { path: { bomId: id } } }),
      ),
  });
  const itemIds = [
    ...(rows.data?.items ?? []).map((row) => row.componentItemId),
    ...(header.data?.bom.parentItemId ? [header.data.bom.parentItemId] : []),
  ];
  const names = useProductionOrderItemNames(itemIds);
  /* 품목코드 · 품목명을 두 칸으로 나눠 보인다(사용자 지시 2026-11-24) — 같은 품목 상세 캐시를 쓴다. */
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
    (uoms.isLoading ? '단위 조회 중' : '단위 확인 필요');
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
            다시 조회
          </Button>
        }
      >
        BOM 상세를 불러오지 못했습니다.
      </AlertBanner>
    );
  if (!header.data || !rows.data) return <SkeletonText lines={4} />;
  const bom = header.data.bom;
  if (plain)
    return (
      <>
        <div className="erp-wo-plain-revision">
          <strong>
            {bom.bomCode} · 개정 {bom.bomVersion}
          </strong>
          <span>
            사용 기간 {bom.effectiveFrom} ~ {bom.effectiveTo ?? '종료일 없음'}
          </span>
        </div>
        <div className="section-heading-row">
          <h3 className="section-title">자재별 필요 수량</h3>
          <strong>
            제품{' '}
            {unit(bom.baseUomId) === 'EA'
              ? `${bom.baseQty}개 (${bom.baseQty} EA)`
              : `${bom.baseQty} ${unit(bom.baseUomId)}`}{' '}
            기준
          </strong>
        </div>
        {rows.data.items.length ? (
          <div className="erp-wo-revision-table erp-wo-plain-materials erp-wo-split-item">
            <table>
              <caption className="visually-hidden">자재별 필요 수량</caption>
              <thead>
                <tr>
                  <th>품목코드</th>
                  <th>품목명</th>
                  <th>필요 수량</th>
                  <th>필수 여부</th>
                </tr>
              </thead>
              <tbody>
                {[...rows.data.items]
                  .sort((a, b) => a.sequenceNo - b.sequenceNo)
                  .map((row) => (
                    <tr key={row.bomComponentId}>
                      <td data-label="품목코드">
                        {items.get(row.componentItemId)?.itemCode ?? '자재 정보 확인 중'}
                      </td>
                      <td data-label="품목명">{items.get(row.componentItemId)?.itemName ?? '—'}</td>
                      <td data-label="필요 수량" data-align="end">
                        <strong>
                          {row.requiredQty} {unit(row.uomId)}
                        </strong>
                      </td>
                      <td data-label="필수 여부" data-align="center">
                        {row.isMandatory ? '필수' : '선택'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>등록된 구성 자재가 없습니다.</p>
        )}
        <details className="erp-wo-plain-details">
          <summary>자재 투입 설정 확인</summary>
          <div className="erp-wo-plain-settings">
            {rows.data.items.map((row) => (
              <section key={row.bomComponentId}>
                <strong>
                  {names.items.find((item) => item.itemId === row.componentItemId)?.label ??
                    '자재 정보 확인 필요'}
                </strong>
                <Properties
                  values={[
                    ['자재를 관리하는 공정', linkedName(operations, row.routingOperationId)],
                    ['실제로 사용하는 공정', linkedName(processes, row.actualUseProcessId)],
                    ['투입할 때 LOT 확인', row.lotTraceRequired ? '필요' : '필요 없음'],
                    ['실적 등록 시 자동 차감', row.backflushAllowed ? '사용' : '사용 안 함'],
                    ['자재 손실률 (로스율)', `${Number((row.scrapRate * 100).toFixed(6))}%`],
                  ]}
                />
              </section>
            ))}
          </div>
        </details>
        <details className="erp-wo-plain-details">
          <summary>ERP에서 받은 정보와 적용 기준 확인</summary>
          <div className="erp-wo-plain-settings">
            <h3 className="section-title">ERP에서 받은 정보</h3>
            {rows.data.items.map((row) => (
              <div key={row.bomComponentId}>
                <strong>
                  {names.items.find((item) => item.itemId === row.componentItemId)?.label ??
                    '자재 정보 확인 필요'}
                </strong>
                <Properties
                  values={[
                    [
                      'ERP 자재 순번',
                      row.erpChildItemSeq == null ? '보관값 없음' : String(row.erpChildItemSeq),
                    ],
                    ['화면 표시 순서', String(row.sequenceNo)],
                  ]}
                />
              </div>
            ))}
            <h3 className="section-title">MES에서 적용한 기준</h3>
            <Properties
              values={[
                [
                  '자재 수량의 표시 기준',
                  `제품 ${bom.baseQty} ${unit(bom.baseUomId)} 생산 기준으로 정리`,
                ],
                ['품목명과 단위', 'MES에 연결된 품목·단위로 표시'],
                ['BOM 상태', statusLabel(bom.statusCode)],
                ['기본 BOM', flag(bom.isDefault)],
              ]}
            />
          </div>
        </details>
      </>
    );
  const sorted = [...rows.data.items].sort((a, b) => a.sequenceNo - b.sequenceNo);
  const parent = codeNames.get(bom.parentItemId);
  const parentFallback =
    names.items.find((item) => item.itemId === bom.parentItemId)?.label ?? '품목 정보 확인 필요';
  const columns = [
    '자품목',
    '기준 소요량',
    ...(withAvailability ? ['필요 수량', '가용 수량', '재고 상태'] : []),
    '상세',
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
            기본 개정
          </Chip>
        )}
      </div>
      {/* 기본 정보 상자는 검사 조회·판정 상세 요약(parts-iqc-facts)과 같은 모양. */}
      <dl className="parts-iqc-facts iqc-inbound-facts" aria-label="BOM 기본 정보">
        <div className="parts-iqc-fact">
          <dt className="field-label">모품목</dt>
          <dd className="parts-iqc-fact-key">
            {parent ? (
              <>
                {parent.itemName}
                <span className="parts-iqc-fact-sub">{parent.itemCode}</span>
              </>
            ) : (
              parentFallback
            )}
          </dd>
        </div>
        {(
          [
            ['기준 수량', `${bom.baseQty} ${unit(bom.baseUomId)}`],
            ['유효 시작일', bom.effectiveFrom ?? '미설정'],
            ['유효 종료일', bom.effectiveTo ?? '종료일 없음'],
          ] as const
        ).map(([label, value]) => (
          <div className="parts-iqc-fact" key={label}>
            <dt className="field-label">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="bom-detail-heading">
        <h3>자품목 {sorted.length}개</h3>
        {withAvailability && (
          <span>
            필요 수량은 {(quantity ?? 0).toLocaleString(undefined, { maximumFractionDigits: 6 })}{' '}
            {unit(bom.baseUomId)} 생산 기준입니다.
          </span>
        )}
      </div>
      {withAvailability && <AvailabilityError availability={availability} />}
      {!sorted.length ? (
        <p>등록된 구성 자재가 없습니다.</p>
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
                    <td className="bom-detail-item">
                      {item ? (
                        <>
                          <strong>{item.itemName}</strong>
                          <span>{item.itemCode}</span>
                        </>
                      ) : (
                        (name?.label ??
                        (name?.status === 'loading' ? '자재 조회 중' : '자재 정보 확인 필요'))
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
                        <td data-align="center">
                          <AvailabilityStatusCell availability={availability} request={request} />
                        </td>
                      </>
                    )}
                    <td data-align="center">
                      <IconButton
                        icon={open ? 'expand_less' : 'expand_more'}
                        size="sm"
                        variant="standard"
                        aria-label={`${item?.itemCode ?? '자품목'} 상세 ${open ? '접기' : '펼치기'}`}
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
                              ['관리 공정', linkedName(operations, row.routingOperationId)],
                              ['실제 사용 공정', linkedName(processes, row.actualUseProcessId)],
                              ['로스율', `${Number((row.scrapRate * 100).toFixed(6))}%`],
                              ['필수 자재', said(row.isMandatory, '필수', '선택')],
                              ['LOT 추적', said(row.lotTraceRequired, '필요', '필요 없음')],
                              ['자동 차감', said(row.backflushAllowed, '사용', '사용 안 함')],
                            ] as const
                          ).map(([label, value]) => (
                            <div key={label}>
                              <dt>{label}</dt>
                              <dd data-enabled={label === '필수 자재' && value === '필수'}>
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
        action={<Button onClick={() => void rows.refetch()}>다시 조회</Button>}
      >
        Routing 상세를 불러오지 못했습니다.
      </AlertBanner>
    );
  if (!rows.data) return <SkeletonText lines={4} />;
  if (plain)
    return (
      <>
        <div className="erp-wo-plain-revision">
          <strong>{label ?? '확인 중인 작업 순서'}</strong>
          {header.data?.routing && (
            <span>
              사용 기간 {header.data.routing.effectiveFrom ?? '미설정'} ~{' '}
              {header.data.routing.effectiveTo ?? '종료일 없음'}
            </span>
          )}
        </div>
        {header.isError && (
          <AlertBanner
            variant="error"
            action={<Button onClick={() => void header.refetch()}>다시 조회</Button>}
          >
            개정 정보를 불러오지 못했습니다.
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
                  ['설비 배정', row.equipmentRequired ? '필수' : '선택'],
                  ['금형 배정', row.moldRequired ? '필수' : '선택'],
                  [
                    '표준 작업시간 (1사이클)',
                    row.standardCycleTimeSec == null ? '미설정' : `${row.standardCycleTimeSec}초`,
                  ],
                  /* 피처 017 D-6 · 018 FR-014 — 「자재 투입 스캔」(Routing 화면과 같은 이름). */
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
        {!rows.data.items.length && <p>등록된 공정이 없습니다.</p>}
        {rows.data.items.length > 0 && (
          <p className="field-note">{messages.routing.values.inputScanWorkOrderNote}</p>
        )}
        <details className="erp-wo-plain-details">
          <summary>공정 관리 설정과 정보 출처 확인</summary>
          <div className="erp-wo-plain-settings">
            {rows.data.items.map((row) => (
              <section key={row.routingOperationId}>
                <strong>{row.operationName}</strong>
                <Properties
                  values={[
                    ['공정 기준정보', linkedName(processNames, row.processId)],
                    ['등록된 공정 순번', String(row.operationSeq)],
                    ['MES 공정 관리', flag(row.mesManaged)],
                    ['실적 관리', flag(row.productionResultManaged)],
                    ['외주 공정', flag(row.isOutsourced)],
                    ['산출 LOT 기록 필수', flag(row.outputLotRequired)],
                    [
                      '표준 수율',
                      row.standardYieldRate == null
                        ? '미설정'
                        : `${Number((row.standardYieldRate * 100).toFixed(6))}%`,
                    ],
                    ['한국어 표시명', row.nameKo ?? '미설정'],
                    ['베트남어 표시명', row.nameVi ?? '미설정'],
                  ]}
                />
              </section>
            ))}
            <Properties
              values={[
                ['정보 출처', 'MES Routing 기준정보 · ERP 실시간 수신 자료 아님'],
                ...(header.data?.routing
                  ? ([
                      ['Routing 코드', header.data.routing.routingCode],
                      ['개정', String(header.data.routing.routingVersion)],
                      ['상태', statusLabel(header.data.routing.statusCode)],
                      ['기본 개정', flag(header.data.routing.isDefault)],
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
      {/* 머리 — Routing 코드 · 개정 칩 · 공정 수(A안, 사용자 결정 2026-12-03). */}
      {label !== '' && (
        <p className="erp-wo-routing-head">
          <strong>{revision?.[1] ?? label ?? '선택한 Routing'}</strong>
          {revision && (
            <Chip size="sm" status="idle">
              개정 {revision[2]}
            </Chip>
          )}
          <span>공정 {ordered.length}개</span>
        </p>
      )}
      {showHeader && header.isError && (
        <AlertBanner
          variant="error"
          action={<Button onClick={() => void header.refetch()}>다시 조회</Button>}
        >
          Routing 개정 정보를 불러오지 못했습니다.
        </AlertBanner>
      )}
      {header.data?.routing && (
        <Properties
          values={[
            ['MES Routing 코드', header.data.routing.routingCode],
            ['개정', String(header.data.routing.routingVersion)],
            ['상태', statusLabel(header.data.routing.statusCode)],
            ['기본 개정', flag(header.data.routing.isDefault)],
            ['유효 시작일', header.data.routing.effectiveFrom ?? '미설정'],
            ['유효 종료일', header.data.routing.effectiveTo ?? '종료일 없음'],
          ]}
        />
      )}

      {!ordered.length ? (
        <p>등록된 공정이 없습니다.</p>
      ) : (
        /*
         * 공정 하나 = 표 한 줄(A안, 사용자 결정 2026-12-03). 조건은 「표준 · 필수 · 관리」로 묶은 머리 아래 ✓ / — 로 —
         * 이름표와 값을 위아래로 쌓지 않는다. 표시명은 정해진 것만 공정 이름 뒤에 흐리게.
         */
        <>
          <div className="erp-wo-revision-table erp-wo-routing-table">
            <table>
              <caption className="visually-hidden">공정 순서 및 공정별 정보</caption>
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
                    순서
                  </th>
                  <th rowSpan={2} scope="col">
                    공정
                  </th>
                  <th colSpan={2} scope="colgroup" className="is-group-start">
                    표준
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
                    사이클
                  </th>
                  <th scope="col">수율</th>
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
                      <td className="is-start erp-wo-routing-operation">
                        <strong>{row.operationName}</strong>
                        {[processName, row.nameKo, row.nameVi]
                          .filter((part): part is string => part != null && part !== '')
                          .map((part) => (
                            <span key={part}>{part}</span>
                          ))}
                      </td>
                      <td className="is-end is-group-start" data-align="end">
                        {row.standardCycleTimeSec == null
                          ? '미설정'
                          : `${row.standardCycleTimeSec}초`}
                      </td>
                      <td className="is-end" data-align="end">
                        {row.standardYieldRate == null
                          ? '미설정'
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
              <FlagMark value /> 예
            </span>
            <span>
              <FlagMark value={false} /> 아니요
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
  /** BOM 상세에 구성 자재 재고(필요·가용 수량, 재고 상태)를 함께 보인다(omf-all-around#320). */
  availabilityContext?: BomAvailabilityContext;
}) => {
  const [open, setOpen] = useState(false);
  const id = Number(value);
  return (
    <>
      {iconOnly ? (
        <IconButton
          icon="more_horiz"
          title={`${kind} 상세 보기`}
          size="sm"
          variant="standard"
          aria-label={`${kind} 상세 보기`}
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
          aria-label={`${kind} 상세 보기`}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {kind} 상세 보기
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
            title={`${kind} 상세`}
            showCloseButton={false}
            onClose={() => setOpen(false)}
            footer={
              <>
                {kind === 'Routing' && itemId != null && itemId > 0 && (
                  <Link
                    to={`/master-data/routing?item=${itemId}&rev=${id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="action-link-button erp-wo-revision-master-link"
                    aria-label="Routing 관리 화면 열기 (새 탭)"
                  >
                    Routing 관리 화면 열기 ↗
                  </Link>
                )}
                <Button variant="outlined" onClick={() => setOpen(false)}>
                  닫기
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
