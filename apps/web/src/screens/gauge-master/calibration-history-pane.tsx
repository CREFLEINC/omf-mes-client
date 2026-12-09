import { AlertBanner, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { ListAddButton } from '../../patterns/po-board';
import type { ActionAvailability } from './asset-actions';
import { byRecentFirst, historyLimitNote } from './calibration-history';
import { type CodeOption, codeLabel } from './code-options';

type Calibration = components['schemas']['Calibration'];

const t = messages.gaugeMaster.history;

export interface CalibrationHistoryPaneProps {
  items: Calibration[];
  /** 전체 건수. **모르면 `null`** — 계약이 선택으로 두었다 */
  totalCount: number | null;
  pageSize: number;
  isLoading: boolean;
  isError: boolean;
  /** 구분 · 결과 이름 — 서버 코드값(CALIBRATION_HISTORY_TYPE · CALIBRATION_RESULT). 모르는 코드는 코드 그대로 */
  historyTypeOptions: CodeOption[];
  resultOptions: CodeOption[];
  /** [+ 검교정] — 폐기된 계측기면 잠근다 */
  add: ActionAvailability;
  onAdd: () => void;
}

/** 값이 없는 칸. 빈칸으로 두지 않고 「기록 없음」을 밝힌다(공유계약 G-9). */
const orNotRecorded = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === ''
    ? messages.gaugeMaster.fields.notRecorded
    : value;

/**
 * 한 계측기의 검교정 이력과 기록 단추.
 *
 * 2026-12-09 사용자 결정 안 B — W-05-10 메뉴가 감춰져 날짜를 채울 곳이 없어, 기록은 여기 [+ 검교정]이 연 창에서 한다.
 * 이력은 고치거나 지우지 않는다(서버가 받지 않는다).
 */
export const CalibrationHistoryPane = ({
  items,
  totalCount,
  pageSize,
  isLoading,
  isError,
  historyTypeOptions,
  resultOptions,
  add,
  onAdd,
}: CalibrationHistoryPaneProps) => {
  const columns: Column<Calibration>[] = [
    { key: 'performedOn', header: t.fields.performedOn, align: 'center' },
    /* 구분 · 결과는 서버 코드값 이름으로 — 목록에 없는 코드는 코드 그대로(지어내지 않는다). */
    {
      key: 'historyTypeCode',
      header: t.fields.historyType,
      align: 'center',
      render: (row) => codeLabel(row.historyTypeCode, historyTypeOptions),
    },
    {
      key: 'resultCode',
      header: t.fields.result,
      align: 'center',
      render: (row) => codeLabel(row.resultCode, resultOptions),
    },
    {
      key: 'nextDueOn',
      header: t.fields.nextDueOn,
      align: 'center',
      render: (row) => orNotRecorded(row.nextDueOn),
    },
    {
      key: 'agencyName',
      header: t.fields.agency,
      render: (row) => orNotRecorded(row.agencyName),
    },
    {
      key: 'certificateNo',
      header: t.fields.certificateNo,
      render: (row) => orNotRecorded(row.certificateNo),
    },
  ];

  const limitNote = historyLimitNote(items.length, totalCount, pageSize);

  const body = () => {
    if (isError) {
      return <AlertBanner variant="error">{t.loadFailed}</AlertBanner>;
    }

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    return (
      <Table
        density="compact"
        columns={columns}
        rows={byRecentFirst(items)}
        getRowId={(row) => String(row.calibrationId)}
        empty={<EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />}
      />
    );
  };

  return (
    <section className="pane gauge-master-history" aria-label={t.title}>
      <div className="gauge-master-history-head">
        <h3>
          {t.title}
          {totalCount !== null && <span className="gauge-master-history-count">{totalCount}</span>}
        </h3>
        {/* 목록 「+ 대상」 단추와 같은 모양(사용자 결정 2026-12-05). */}
        <ListAddButton label={t.add} disabled={!add.enabled} onClick={onAdd} />
      </div>
      {/* 읽기 전용 안내 문장은 걷었다 — 검교정 일자 칸 ⓘ 가 같은 말을 한다(사용자 지시 · #360). */}
      {limitNote !== null && <AlertBanner variant="warning">{limitNote}</AlertBanner>}
      {body()}
    </section>
  );
};
