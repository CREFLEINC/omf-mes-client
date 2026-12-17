import { Button, Chip, Icon } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { REJECTED } from './judgment';
import type { XrfPart } from './xrf';
import { useXrfReports } from './xrf-report';

type SavedXrfReading = components['schemas']['XrfReading'];

const t = messages.partsIqcInspection;

export interface XrfMeasured {
  inspectionItemSpecId: number;
  measuredAt?: string | null;
  xrf?: SavedXrfReading | null;
}

export interface XrfElementRow {
  elementCode: string;
  contentPpm: number | null;
  notDetected: boolean;
  limitPpm: number | null;
  judgmentCode: string | null;
}

export const xrfElementRowsOf = (
  part: XrfPart,
  reading: SavedXrfReading | null | undefined,
): XrfElementRow[] => {
  const saved = reading?.elements ?? [];
  const planned = new Set(part.elements.map((limit) => limit.elementCode));
  return [
    ...part.elements.map((limit) => {
      const element = saved.find((each) => each.elementCode === limit.elementCode);
      return {
        elementCode: limit.elementCode,
        contentPpm: element?.contentPpm ?? null,
        notDetected: element?.notDetected === true,
        limitPpm: element?.limitPpm ?? limit.upperLimitPpm,
        judgmentCode: element?.judgmentCode ?? null,
      };
    }),
    ...saved
      .filter((element) => !planned.has(element.elementCode))
      .map((element) => ({
        elementCode: element.elementCode,
        contentPpm: element.contentPpm ?? null,
        notDetected: element.notDetected,
        limitPpm: element.limitPpm,
        judgmentCode: element.judgmentCode ?? null,
      })),
  ];
};

export const xrfViewPartsOf = (
  parts: readonly XrfPart[],
  measurements: readonly XrfMeasured[],
  nameOf: (inspectionItemSpecId: number) => string,
): XrfPart[] => {
  const known = new Set(parts.map((part) => part.itemId));
  const extra = measurements.flatMap((row) =>
    row.xrf === null || row.xrf === undefined || known.has(row.inspectionItemSpecId)
      ? []
      : [row.inspectionItemSpecId],
  );
  return [
    ...parts,
    ...[...new Set(extra)].map((itemId) => ({
      itemId,
      name: nameOf(itemId),
      materialName: '',
      elements: [],
    })),
  ];
};

const contentOf = (row: XrfElementRow): string => {
  if (row.notDetected) return t.xrf.nd;
  return row.contentPpm === null ? '—' : String(row.contentPpm);
};

export interface XrfResultViewProps {
  inspectionResultId: number;
  parts: readonly XrfPart[];
  measurements: readonly XrfMeasured[];
  dense?: boolean;
}

export const XrfResultView = ({
  inspectionResultId,
  parts,
  measurements,
  dense = false,
}: XrfResultViewProps) => {
  const baseId = useId();
  const [openFailed, setOpenFailed] = useState(false);
  const readings = new Map(
    measurements.flatMap((row) =>
      row.xrf === null || row.xrf === undefined ? [] : [[row.inspectionItemSpecId, row] as const],
    ),
  );
  const hasReport = [...readings.values()].some(
    (row) => row.xrf?.attachmentId !== undefined && row.xrf.attachmentId !== null,
  );
  const reports = useXrfReports(hasReport ? inspectionResultId : null);
  if (parts.length === 0) return null;

  const blocks = parts.map((part) => {
    const measured = readings.get(part.itemId);
    return { part, measured, rows: xrfElementRowsOf(part, measured?.xrf) };
  });
  const exceeded = blocks
    .flatMap((block) => block.rows)
    .filter((row) => row.judgmentCode === REJECTED).length;
  const judged = blocks.filter(
    (block) => block.rows.length > 0 && block.rows.every((row) => row.judgmentCode !== null),
  ).length;
  const headingId = `${baseId}-xrf`;

  const open = async (attachmentId: number) => {
    setOpenFailed(false);
    if (!(await reports.open(attachmentId))) setOpenFailed(true);
  };

  return (
    <section
      className={dense ? 'iqc-values-xrf is-dense' : 'iqc-values-xrf'}
      aria-labelledby={headingId}
    >
      <div className="iqc-values-head">
        <h4 id={headingId}>{t.xrf.heading}</h4>
        <span className="parts-iqc-muted">{t.xrf.progress(judged, parts.length, exceeded)}</span>
      </div>
      {openFailed && (
        <p className="field-error" role="alert">
          {t.xrf.reportOpenFailed}
        </p>
      )}
      <div className="parts-iqc-xrf-parts">
        {blocks.map(({ part, measured, rows }) => {
          const partId = `${baseId}-${String(part.itemId)}`;
          const attachmentId = measured?.xrf?.attachmentId ?? null;
          return (
            <div
              key={part.itemId}
              className="parts-iqc-xrf-part"
              role="group"
              aria-labelledby={partId}
            >
              <div className="parts-iqc-xrf-part-head">
                <h5 id={partId}>{part.name}</h5>
                {part.materialName === '' ? null : (
                  <span className="parts-iqc-muted">{t.xrf.material(part.materialName)}</span>
                )}
              </div>
              <dl className="iqc-values-foot iqc-values-xrf-meta">
                <dt>{t.xrf.sampleName}</dt>
                <dd>{measured?.xrf?.sampleName ?? '-'}</dd>
                <dt>{t.xrf.testedAt}</dt>
                <dd>{formatPlantDateTime(measured?.measuredAt) ?? '-'}</dd>
                <dt>{t.xrf.report}</dt>
                <dd>
                  {attachmentId === null ? (
                    '-'
                  ) : (
                    <Button
                      type="button"
                      variant="text"
                      size="sm"
                      leadingIcon={<Icon name="attach_file" size={18} />}
                      onClick={() => void open(attachmentId)}
                    >
                      {reports.fileNameOf(attachmentId) ?? t.xrf.report}
                    </Button>
                  )}
                </dd>
              </dl>
              <table className="iqc-values-table" aria-label={t.xrf.partValues(part.name)}>
                <thead>
                  <tr>
                    <th scope="col">{t.xrf.element}</th>
                    <th scope="col">{t.xrf.content}</th>
                    <th scope="col">{t.xrf.limit}</th>
                    <th scope="col" className="is-verdict">
                      {t.xrf.judgment}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.elementCode}>
                      <td>{row.elementCode}</td>
                      <td data-align="end">
                        <span
                          className={
                            row.judgmentCode === REJECTED
                              ? 'is-ng'
                              : row.judgmentCode === null
                                ? 'is-missing'
                                : undefined
                          }
                        >
                          {contentOf(row)}
                        </span>
                      </td>
                      <td data-align="end">
                        {row.limitPpm === null ? '-' : t.xrf.limitValue(row.limitPpm)}
                      </td>
                      <td className="is-verdict">
                        {row.judgmentCode === null ? (
                          '-'
                        ) : dense ? (
                          <span className={row.judgmentCode === REJECTED ? 'is-ng' : 'is-ok'}>
                            {t.judgment[row.judgmentCode]}
                          </span>
                        ) : (
                          <Chip
                            size="sm"
                            status={row.judgmentCode === REJECTED ? 'error' : 'success'}
                          >
                            {t.judgment[row.judgmentCode]}
                          </Chip>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </section>
  );
};
