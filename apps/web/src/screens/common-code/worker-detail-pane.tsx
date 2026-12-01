import { messages } from '@omf-mes/i18n';
import { Fragment, useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import type { LookupSource } from '../../patterns/lookup-display';
import { UsageChip } from '../../patterns/usage-chip';
import { lookupLabel } from './code-options';
import type { LookupEntry, Worker } from './types';

const t = messages.commonCode;

export interface WorkerDetailPaneProps {
  worker: Worker;
  businessUnits: LookupSource<LookupEntry>;
  plants: LookupSource<LookupEntry>;
  departments: LookupSource<LookupEntry>;
  /** 제목 오른쪽 안내 알약(선택 목록이 잘렸거나 못 불러왔을 때). 없으면 null. */
  headingNote?: ReactNode;
}

/**
 * 표의 한 줄 — 항목 | 값 | 항목 | 값(단말 정보 표와 같은 모양 · 사용자 지시 2026-12-01). **폼 컨트롤이 아니다** — 잠긴
 * 입력칸은 「언젠가 열린다」는 뜻이 된다. 값 칸은 항목 칸을 이름으로 가리킨다(보조기술이 무엇의 값인지 읽게).
 */
type InfoCell = { label: string; value: ReactNode; isKey?: boolean };

const InfoRow = ({ cells }: { cells: [InfoCell, InfoCell] }) => {
  const baseId = useId();

  return (
    <tr>
      {cells.map((cell, index) => (
        <Fragment key={cell.label}>
          <th scope="row" id={`${baseId}-${index}`}>
            {cell.label}
          </th>
          <td
            aria-labelledby={`${baseId}-${index}`}
            className={cell.isKey === true ? 'common-code-info-key' : undefined}
            /* 칸이 좁아 말줄임되면 마우스를 올려 전체 글을 본다. */
            title={typeof cell.value === 'string' ? cell.value : undefined}
          >
            {cell.value}
          </td>
        </Fragment>
      ))}
    </tr>
  );
};

/** 값이 없는 칸을 비워 두면 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되지 않는다. */
const orEmptyMark = (value: string): string => (value === '' ? t.values.empty : value);

/** 인사 상태를 사람 말로(재직·휴직·퇴사). 모르는 값은 지어내지 않고 원본 그대로 낸다. */
const statusLabel = (code: string): string => t.worker.values.status[code] ?? orEmptyMark(code);

/**
 * 우 칸 위쪽 — 작업자 기본 정보. **값 표기만 있다.**
 *
 * 계약에 쓰기 경로가 **아예 없다**(`POST /mdm/workers`도 `PUT /mdm/workers/{id}`도 없다).
 * 그래서 폼 컨트롤을 잠그는 것이 아니라 두지 않는다 — 배치 규범 3이 정한 처리다.
 * 비활성 저장 버튼 + 사유로 두면 「언젠가 풀린다」는 뜻이 되는데 계약에 그 경로가 없다.
 *
 * 안내는 **`editability`가 아니라 고정 문구**다. 계약은 「항상 `RECEIVED_FROM_ERP`」라고 적었으나
 * 목 서버는 `reason:'EDITABLE'`을 준다 — 쓰기 경로가 없다는 사실이 그보다 강한 근거다.
 *
 * **번호를 화면에 내지 않는다.** 사업부·공장·부서는 이름으로, 계정 연결은 연결 여부로 낸다.
 * 상태는 재직·휴직·퇴사로 옮겨 낸다. 그 밖의 값은 이름을 지어내지 않고 원본 문자열을 그대로 낸다.
 */
export const WorkerDetailPane = ({
  worker,
  businessUnits,
  plants,
  departments,
  headingNote = null,
}: WorkerDetailPaneProps) => (
  <section className="pane" aria-label={t.panes.workerDetail}>
    {/*
     * 사용자 관리 상세와 같은 머리(제목 줄). 읽기 전용 안내는 제목 옆 ⓘ — 마우스를 올리면 같은 문구가 보인다
     * (생산 창고 제목 옆 ⓘ 와 같은 방식 · 사용자 지시 2026-11-26).
     */}
    <div className="pane-heading-row users-roles-heading common-code-heading-with-note common-code-heading-wrap">
      <div className="info-label">
        <h3 className="pane-title">{t.panes.workerDetail}</h3>
        <InfoTip text={t.worker.readOnlyNotice} />
      </div>
      {headingNote}
    </div>

    {/* 사용유무는 다른 화면처럼 사용·미사용 라벨로(사용자 지시 2026-12-01). */}
    <table className="common-code-info-table">
      <tbody>
        <InfoRow
          cells={[
            { label: t.worker.fields.workerNo, value: orEmptyMark(worker.workerNo), isKey: true },
            { label: t.worker.fields.workerName, value: orEmptyMark(worker.workerName) },
          ]}
        />
        <InfoRow
          cells={[
            {
              label: t.worker.fields.businessUnit,
              value: lookupLabel(businessUnits, worker.businessUnitId),
            },
            { label: t.worker.fields.plant, value: lookupLabel(plants, worker.plantId) },
          ]}
        />
        <InfoRow
          cells={[
            {
              label: t.worker.fields.department,
              value: lookupLabel(departments, worker.departmentId),
            },
            { label: t.worker.fields.status, value: statusLabel(worker.statusCode) },
          ]}
        />
        <InfoRow
          cells={[
            {
              label: t.worker.fields.appUser,
              value:
                worker.appUserId === null || worker.appUserId === undefined
                  ? t.worker.values.appUserNotLinked
                  : t.worker.values.appUserLinked,
            },
            {
              label: t.worker.fields.isActive,
              value: <UsageChip isActive={worker.isActive} />,
            },
          ]}
        />
      </tbody>
    </table>
  </section>
);
