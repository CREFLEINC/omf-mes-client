import { Chip } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { useDraftRejectionRecords, useMeasurements } from '../iqc-inspection/queries';
import { useUomLookup } from '../iqc-inspection/uom-lookup';
import { kindOf } from './judgment';
import { specLines } from './measurement-table';
import { xrfPartsOfSpecs } from './xrf';
import { XrfResultView, xrfViewPartsOf } from './xrf-result-view';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type Measurement = components['schemas']['InspectionMeasurement'];

const t = messages.iqcInboundLot.results.values;
const tm = messages.iqcInspection.measurements;

export type RowState = 'err' | 'empty' | 'wait' | 'done';

interface ValueRow {
  id: number;
  no: number;
  name: string;
  spec: ItemSpec | undefined;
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

export interface Distribution {
  band: { start: number; end: number };
  nominal: number | null;
  dots: { at: number; ng: boolean }[];
}

const clamp = (value: number): number => Math.min(98, Math.max(2, value));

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
  uomId: number;
  specs: readonly ItemSpec[];
  defectCodes: readonly { defectCodeId: number; defectName: string }[];
  /** 입력 창과 같은 순서(숫자 측정 항목 먼저, 그다음 OK/NG 항목) — IQC 결과 탭(omf-all-around#503). */
  inputOrder?: boolean;
}

/** 순번 순으로 세운 뒤, inputOrder 면 입력 창처럼 치수 항목을 앞으로 모은다(각 묶음 안은 순번 순). */
export const orderSpecs = (specs: readonly ItemSpec[], inputOrder: boolean): ItemSpec[] => {
  const bySequence = [...specs].sort((a, b) => a.sequenceNo - b.sequenceNo);
  if (!inputOrder) return bySequence;
  return [
    ...bySequence.filter((spec) => kindOf(spec) === 'dimension'),
    ...bySequence.filter((spec) => kindOf(spec) === 'check'),
  ];
};

export const ResultValues = ({
  inspectionResultId,
  seqNo,
  uomId,
  specs,
  defectCodes,
  inputOrder = false,
}: ResultValuesProps) => {
  const { client } = useApiClient();
  const uoms = useUomLookup();
  const measurements = useMeasurements(inspectionResultId);
  const defects = useDraftRejectionRecords(inspectionResultId);
  const full = useQuery({
    queryKey: ['iqc-inbound-lot', 'result', inspectionResultId] as const,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId } },
          signal,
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

  const xrfParts = xrfViewPartsOf(
    xrfPartsOfSpecs(specs),
    measurements.data,
    (id) => `#${String(id)}`,
  );
  const xrfIds = new Set(xrfParts.map((part) => part.itemId));
  const tableMeasurements = measurements.data.filter((m) => !xrfIds.has(m.inspectionItemSpecId));
  const byItem = new Map<number, Measurement[]>();
  for (const m of tableMeasurements) {
    byItem.set(m.inspectionItemSpecId, [...(byItem.get(m.inspectionItemSpecId) ?? []), m]);
  }
  const ordered = orderSpecs(specs, inputOrder).filter((spec) => kindOf(spec) !== 'xrf');
  const known = new Set(ordered.map((spec) => spec.inspectionItemSpecId));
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
    ...tableMeasurements.map((m) => m.sampleNo),
  );
  const states = rows.map(stateOf);
  const summary = SUMMARY.map(({ state }) => ({
    state,
    count: states.filter((each) => each === state).length,
  })).filter((each) => each.count > 0);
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
        xrfParts.length > 0 ? null : (
          <p className="field-note">{t.none}</p>
        )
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
                    <td data-align="start" className="is-item" data-state={state}>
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
                    <td className="is-verdict" data-state={state}>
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
      <XrfResultView
        inspectionResultId={inspectionResultId}
        parts={xrfParts}
        measurements={measurements.data}
      />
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
