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
 * 줄의 형편 — 번호 칸 바탕색과 칸 이름(`title`)으로 말한다(dx-vina IQC 치수 측정 표와 같은 규칙). 판정 칸이 글로도 적는다.
 * 규격 밖(err) · 덜 적음(wait)은 붉게, 다 잼(done)은 초록, 안 잼(empty)은 바탕 그대로.
 */
type RowState = 'err' | 'empty' | 'wait' | 'done';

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
 * 검사 결과 한 건의 입력 값(읽기 전용) — dx-vina IQC 작성 화면의 치수 측정 표 짜임(사용자 지시 2026-12-07): 제목 오른쪽 「n/전체
 * 항목」, 번호 칸 바탕색이 줄의 형편, 규격 두 층, 시료 n1…n, 판정(OK · NG · 덜 잰 수). 아래에 불량 유형 칩 · 비고.
 * 재지 않은 항목도 줄로 둔다 — 무엇을 안 쟀는지가 보여야 한다.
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

  const head = (count: string | null) => (
    <div className="iqc-values-head">
      <h4>{t.caption(seqNo)}</h4>
      {count === null ? null : <span className="iqc-values-count">{count}</span>}
    </div>
  );

  if (measurements.isPending) {
    return (
      <div className="iqc-values">
        {head(null)}
        <p className="field-note">{t.loading}</p>
      </div>
    );
  }
  if (measurements.isError) {
    return (
      <div className="iqc-values">
        {head(null)}
        <p className="field-note">{t.failed}</p>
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
  const filled = rows.filter((row) => row.samples.length > 0).length;
  const defectName = (id: number) =>
    defectCodes.find((code) => code.defectCodeId === id)?.defectName ?? `#${String(id)}`;
  const unit = uoms.codeOf(uomId);
  const remarks = full.data?.remarks ?? '';

  return (
    <div className="iqc-values">
      {head(rows.length === 0 ? null : t.filled(filled, rows.length))}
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
              {rows.map((row) => {
                const state = stateOf(row);
                const put = row.samples.length;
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
                    <td className="is-item">{row.name}</td>
                    <td className="is-spec" data-align="end">
                      <SpecCell
                        spec={row.spec}
                        unit={
                          row.spec === undefined ? null : uoms.codeOf(row.spec.uomId ?? undefined)
                        }
                      />
                    </td>
                    {Array.from({ length: columns }, (_, index) => {
                      if (index >= row.count) {
                        return <td key={index} className="is-sample is-off" aria-hidden="true" />;
                      }
                      const sample = row.samples.find((m) => m.sampleNo === index + 1);
                      return (
                        <td
                          key={index}
                          data-align="end"
                          className={`is-sample${sample?.judgmentCode === 'REJECTED' ? ' is-ng' : ''}`}
                        >
                          {sample === undefined ? '' : valueText(sample)}
                        </td>
                      );
                    })}
                    <td className="is-verdict" data-align="center" data-state={state}>
                      {state === 'empty'
                        ? '-'
                        : state === 'err'
                          ? t.ng
                          : state === 'wait'
                            ? t.partial(put, row.count)
                            : t.ok}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {(defects.data ?? []).length === 0 ? null : (
        <div className="iqc-values-line">
          <span className="iqc-values-label">{t.defects}</span>
          <span className="iqc-values-chips">
            {(defects.data ?? []).map((record) => (
              <Chip
                key={record.defectRecordId}
                size="sm"
                status="error"
                title={record.defectDescription ?? undefined}
              >
                {t.defect(
                  defectName(record.defectCodeId),
                  unit === null ? String(record.defectQty) : `${String(record.defectQty)} ${unit}`,
                )}
              </Chip>
            ))}
          </span>
        </div>
      )}
      {remarks === '' ? null : (
        <div className="iqc-values-line">
          <span className="iqc-values-label">{t.remarks}</span>
          <span>{remarks}</span>
        </div>
      )}
    </div>
  );
};
