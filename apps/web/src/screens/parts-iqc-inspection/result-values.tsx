import { Chip } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { useDraftRejectionRecords, useMeasurements } from '../iqc-inspection/queries';
import { useUomLookup } from '../iqc-inspection/uom-lookup';
import { specLines } from './measurement-table';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type Measurement = components['schemas']['InspectionMeasurement'];

const t = messages.iqcInboundLot.results.values;
const tm = messages.iqcInspection.measurements;

/**
 * 줄의 형편 — 번호 칸 왼쪽 막대 색과 칸 이름(`title`)으로 말하고, 판정 칸이 글로도 적는다.
 * 다 잼(done) 초록 · 규격 밖(err) 빨강 · 덜 잼(wait) 노랑 · 안 잼(empty) 회색.
 */
export type RowState = 'err' | 'empty' | 'wait' | 'done';

interface ValueRow {
  id: number;
  no: number;
  name: string;
  spec: ItemSpec | undefined;
  /** 이 항목이 요구하는 시료 수 — 기준이 정한다. 기준에 없는 옛 측정은 잰 만큼. */
  count: number;
  samples: Measurement[];
}

const valueText = (m: Measurement): string => {
  if (m.numericValue != null) return String(m.numericValue);
  if (m.textValue != null && m.textValue !== '') return m.textValue;
  if (m.booleanValue != null) return m.booleanValue ? tm.booleanTrue : tm.booleanFalse;
  return '-';
};

const stateOf = (row: ValueRow): RowState => {
  const put = row.samples.length;
  if (row.samples.some((m) => m.judgmentCode === 'REJECTED')) return 'err';
  return put === 0 ? 'empty' : put < row.count ? 'wait' : 'done';
};

/** 공차 막대 한 칸 — 0~100 의 자리(%). */
export interface Distribution {
  band: { start: number; end: number };
  nominal: number | null;
  dots: { at: number; ng: boolean }[];
}

const clamp = (value: number): number => Math.min(98, Math.max(2, value));

/**
 * 분포 칸(사용자 결정 2026-12-07 「A, B 섞어서」) — 규격 안을 연초록 띠, 기준치를 세로선, 시료를 점으로. 하한 · 상한이 둘 다
 * 있으면 띠는 20~80%, 한쪽만 있으면 띠를 그쪽 막대 끝까지 늘린다(「≤ 0.5」면 0~80%). 숫자 항목에 한계가 하나도 없으면 그리지 않는다.
 * 막대 밖으로 나간 값은 끝(2 · 98%)에 붙인다.
 */
export const distributionOf = (
  spec: ItemSpec | undefined,
  samples: readonly Measurement[],
): Distribution | null => {
  if (spec === undefined || spec.dataTypeCode !== 'NUMERIC') return null;
  const lower = spec.lowerLimit ?? null;
  const upper = spec.upperLimit ?? null;
  if (lower === null && upper === null) return null;
  const values = samples
    .filter((m) => m.numericValue != null)
    .map((m) => ({ value: m.numericValue as number, ng: m.judgmentCode === 'REJECTED' }));

  let at: (value: number) => number;
  let band: Distribution['band'];
  if (lower !== null && upper !== null && upper > lower) {
    at = (value) => 20 + ((value - lower) / (upper - lower)) * 60;
    band = { start: 20, end: 80 };
  } else {
    /* 한쪽 한계 — 한계에서 가장 먼 값이 막대 반대쪽 20% 자리에 오게 눈금을 잡는다. */
    const limit = (upper ?? lower) as number;
    const far = values.reduce((max, each) => Math.max(max, Math.abs(each.value - limit)), 0);
    const span = far > 0 ? far : Math.abs(limit) > 0 ? Math.abs(limit) : 1;
    at =
      upper !== null
        ? (value) => 80 - ((upper - value) / span) * 60
        : (value) => 20 + ((value - (lower as number)) / span) * 60;
    band = upper !== null ? { start: 0, end: 80 } : { start: 20, end: 100 };
  }
  const target = spec.targetValue ?? null;

  return {
    band,
    nominal: target === null ? null : clamp(at(target)),
    dots: values.map((each) => ({ at: clamp(at(each.value)), ng: each.ng })),
  };
};

const DistributionBar = ({ dist }: { dist: Distribution }) => (
  <span className="iqc-values-dist" aria-hidden="true">
    <span
      className="iqc-values-dist-band"
      style={{ left: `${dist.band.start}%`, width: `${dist.band.end - dist.band.start}%` }}
    />
    {dist.nominal === null ? null : (
      <span className="iqc-values-dist-nominal" style={{ left: `${dist.nominal}%` }} />
    )}
    {dist.dots.map((dot, index) => (
      <span
        key={index}
        className={`iqc-values-dist-dot${dot.ng ? ' is-ng' : ''}`}
        style={{ left: `${dot.at}%` }}
      />
    ))}
  </span>
);

/** 규격 두 층 — 위는 도면 표기(6.76 ±0.1, 단위), 아래는 판정에 쓰는 한계값. 같은 말이면 한 층. */
const SpecCell = ({ spec, unit }: { spec: ItemSpec | undefined; unit: string | null }) => {
  if (spec === undefined) return <>-</>;
  const [nominal, range] = specLines(spec);
  const top = nominal || range;
  return (
    <>
      {top === '-' || unit === null ? top : `${top} ${unit}`}
      {nominal !== '' && range !== '-' && range !== nominal && (
        <span className="iqc-values-limit">{range}</span>
      )}
    </>
  );
};

const SUMMARY: readonly { state: RowState; status: 'success' | 'error' | 'idle' }[] = [
  { state: 'done', status: 'success' },
  { state: 'err', status: 'error' },
  { state: 'wait', status: 'idle' },
  { state: 'empty', status: 'idle' },
];

export interface ResultValuesProps {
  inspectionResultId: number;
  seqNo: number;
  /** 의뢰 단위 — 불량 수량 뒤에 붙인다. */
  uomId: number;
  /** 의뢰 검사 기준의 항목 — 재지 않은 항목도 줄로 세운다. */
  specs: readonly ItemSpec[];
  defectCodes: readonly { defectCodeId: number; defectName: string }[];
}

/**
 * 검사 결과 한 건의 입력 값(읽기 전용) — 시안 A(정돈된 표) + B(규격 막대)(사용자 결정 2026-12-07 「A, B 섞어서」).
 * 제목 오른쪽 판정 요약 칩, 번호 칸 왼쪽 상태 막대, 규격 두 층, 치수 항목만 분포 막대, 시료 값 상자(규격 밖은 빨강 채움 · 안 잰
 * 칸은 점선), 판정 칩(덜 잰 줄은 「1/3」). 아래 불량 유형 칩 · 비고. 재지 않은 항목도 줄로 둔다 — 무엇을 안 쟀는지가 보여야 한다.
 * 상자가 좁으면(1024 화면) 분포 칸을 먼저 접는다(app.css 컨테이너 질의).
 */
export const ResultValues = ({
  inspectionResultId,
  seqNo,
  uomId,
  specs,
  defectCodes,
}: ResultValuesProps) => {
  const { client } = useApiClient();
  const uoms = useUomLookup();
  const measurements = useMeasurements(inspectionResultId);
  const defects = useDraftRejectionRecords(inspectionResultId);
  /* 비고는 결과 요약에 없다 — 결과 입력 창과 같은 캐시로 결과를 읽는다. */
  const full = useQuery({
    queryKey: ['iqc-inbound-lot', 'result', inspectionResultId] as const,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId } },
        }),
      ),
  });

  const head = (summary: readonly { state: RowState; count: number }[]) => (
    <div className="iqc-values-head">
      <h4>{t.caption(seqNo)}</h4>
      {summary.length === 0 ? null : (
        <span className="iqc-values-summary">
          {summary.map((each) => (
            <Chip
              key={each.state}
              size="sm"
              status={SUMMARY.find((item) => item.state === each.state)?.status ?? 'idle'}
            >
              {t.summary[each.state](each.count)}
            </Chip>
          ))}
        </span>
      )}
    </div>
  );

  if (measurements.isPending || measurements.isError) {
    return (
      <div className="iqc-values">
        {head([])}
        <p className="field-note">{measurements.isPending ? t.loading : t.failed}</p>
      </div>
    );
  }

  const byItem = new Map<number, Measurement[]>();
  for (const m of measurements.data) {
    byItem.set(m.inspectionItemSpecId, [...(byItem.get(m.inspectionItemSpecId) ?? []), m]);
  }
  const ordered = [...specs].sort((a, b) => a.sequenceNo - b.sequenceNo);
  const known = new Set(ordered.map((spec) => spec.inspectionItemSpecId));
  /* 기준에 없는 측정(기준이 바뀐 뒤의 옛 결과)은 뒤에 붙인다. */
  const extraIds = [...byItem.keys()].filter((id) => !known.has(id));
  const rows: ValueRow[] = [
    ...ordered.map((spec) => ({
      id: spec.inspectionItemSpecId,
      name: spec.inspectionItemName,
      spec,
      count: Math.max(1, spec.measurementCount),
      samples: byItem.get(spec.inspectionItemSpecId) ?? [],
    })),
    ...extraIds.map((id) => {
      const samples = byItem.get(id) ?? [];
      return {
        id,
        name: `#${String(id)}`,
        spec: undefined,
        count: Math.max(1, ...samples.map((m) => m.sampleNo)),
        samples,
      };
    }),
  ].map((row, index) => ({ ...row, no: index + 1 }));
  const columns = Math.max(
    1,
    ...rows.map((row) => row.count),
    ...measurements.data.map((m) => m.sampleNo),
  );
  const states = rows.map(stateOf);
  const summary = SUMMARY.map(({ state }) => ({
    state,
    count: states.filter((each) => each === state).length,
  })).filter((each) => each.count > 0);
  /* 치수 항목이 하나도 없으면 분포 칸째 두지 않는다. */
  const dists = rows.map((row) => distributionOf(row.spec, row.samples));
  const showDist = dists.some((each) => each !== null);
  const defectName = (id: number) =>
    defectCodes.find((code) => code.defectCodeId === id)?.defectName ?? `#${String(id)}`;
  const unit = uoms.codeOf(uomId);
  const remarks = full.data?.remarks ?? '';
  const defectRows = defects.data ?? [];

  return (
    <div className="iqc-values">
      {head(summary)}
      {rows.length === 0 ? (
        <p className="field-note">{t.none}</p>
      ) : (
        <div className="iqc-values-scroll">
          <table className="iqc-values-table" aria-label={t.caption(seqNo)}>
            <thead>
              <tr>
                <th scope="col" className="is-no">
                  {t.columns.no}
                </th>
                <th scope="col" className="is-item">
                  {t.columns.item}
                </th>
                <th scope="col" className="is-spec">
                  {t.columns.spec}
                </th>
                {showDist ? (
                  <th scope="col" className="is-dist">
                    {t.columns.dist}
                  </th>
                ) : null}
                {Array.from({ length: columns }, (_, index) => (
                  <th key={index} scope="col" className="is-sample">
                    {t.columns.sample(index + 1)}
                  </th>
                ))}
                <th scope="col" className="is-verdict">
                  {t.columns.judgment}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => {
                const state = states[rowIndex] ?? 'empty';
                const dist = dists[rowIndex] ?? null;
                return (
                  <tr key={row.id}>
                    <td
                      className="is-no"
                      data-align="center"
                      data-state={state}
                      title={t.state[state]}
                    >
                      {row.no}
                    </td>
                    <td className="is-item" data-state={state}>
                      {row.name}
                    </td>
                    <td className="is-spec" data-align="end">
                      <SpecCell
                        spec={row.spec}
                        unit={
                          row.spec === undefined ? null : uoms.codeOf(row.spec.uomId ?? undefined)
                        }
                      />
                    </td>
                    {showDist ? (
                      <td className="is-dist">
                        {dist === null ? null : <DistributionBar dist={dist} />}
                      </td>
                    ) : null}
                    {Array.from({ length: columns }, (_, index) => {
                      if (index >= row.count) {
                        return <td key={index} className="is-sample is-off" aria-hidden="true" />;
                      }
                      const sample = row.samples.find((m) => m.sampleNo === index + 1);
                      return (
                        <td key={index} className="is-sample" data-align="center">
                          <span
                            className={`iqc-values-box${
                              sample === undefined
                                ? ' is-missing'
                                : sample.judgmentCode === 'REJECTED'
                                  ? ' is-ng'
                                  : ''
                            }`}
                          >
                            {sample === undefined ? '—' : valueText(sample)}
                          </span>
                        </td>
                      );
                    })}
                    <td className="is-verdict" data-align="center" data-state={state}>
                      {state === 'done' ? (
                        <Chip size="sm" status="success">
                          {t.accepted}
                        </Chip>
                      ) : state === 'err' ? (
                        <Chip size="sm" status="error">
                          {t.rejected}
                        </Chip>
                      ) : state === 'wait' ? (
                        t.partial(row.samples.length, row.count)
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {defectRows.length === 0 && remarks === '' ? null : (
        <dl className="iqc-values-foot">
          {defectRows.length === 0 ? null : (
            <>
              <dt>{t.defects}</dt>
              <dd className="iqc-values-chips">
                {defectRows.map((record) => (
                  <Chip
                    key={record.defectRecordId}
                    size="sm"
                    status="error"
                    title={record.defectDescription ?? undefined}
                  >
                    {t.defect(
                      defectName(record.defectCodeId),
                      unit === null
                        ? String(record.defectQty)
                        : `${String(record.defectQty)} ${unit}`,
                    )}
                  </Chip>
                ))}
              </dd>
            </>
          )}
          {remarks === '' ? null : (
            <>
              <dt>{t.remarks}</dt>
              <dd>{remarks}</dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
};
