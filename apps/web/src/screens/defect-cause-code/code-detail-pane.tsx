import { Button, Chip, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import type { CodeAdapter } from './adapters';
import { isCategory } from './hierarchy';
import type { HierarchyCode } from './types';

const t = messages.defectCauseCode;

/** 상세 코드에 연결된 공정 한 줄. */
export interface LinkedProcess {
  processId: number;
  processName: string;
  /** 공정 목록에서 찾지 못하면 빈 글 */
  processCode: string;
}

export interface CodeDetailPaneProps {
  adapter: CodeAdapter;
  /** 고른 코드 — 목록 줄 값(상세 응답을 받기 전에도 바로 그린다). */
  code: HierarchyCode;
  /** 상세 코드의 상위 대분류. 대분류이거나 찾지 못하면 null */
  parent: HierarchyCode | null;
  /** 대분류의 하위 코드(미사용 포함 전체 목록 기준) */
  children: readonly HierarchyCode[];
  referenceCountOf: (id: number) => number | null;
  linkedProcessCountOf: (id: number) => number | null;
  /** 상세 코드의 연결 공정 — 받는 중이면 null */
  linkedProcesses: readonly LinkedProcess[] | null;
  /** 수정 · 사용 중지는 상세 응답(잠금 토큰)을 받은 뒤에 누를 수 있다. */
  actionsReady: boolean;
  onEdit: () => void;
  onToggleActive: () => void;
  onAddChild: () => void;
  onPickChild: (id: number) => void;
  onGoMapping: () => void;
}

const orEmpty = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

/**
 * 불량코드 상세 — 입고 관리 상세처럼 위에 격자 표, 아래에 딸린 표(2026-12-09 사용자 결정).
 * 대분류는 하위 코드 표 + [+ 하위 코드], 상세 코드는 연결 공정 표(읽기만 — 고치기는 공정 연결 탭).
 * 목록 줄 끝에 있던 [사용 중지 · 재사용] [수정]은 이 상세 위 한 곳으로 옮겼다.
 */
export const CodeDetailPane = ({
  adapter,
  code,
  parent,
  children,
  referenceCountOf,
  linkedProcessCountOf,
  linkedProcesses,
  actionsReady,
  onEdit,
  onToggleActive,
  onAddChild,
  onPickChild,
  onGoMapping,
}: CodeDetailPaneProps) => {
  const category = isCategory(code);
  const referenceCount = referenceCountOf(code.id);

  const cells: DetailHeadCell[] = [
    { key: 'code', label: adapter.labels.code, value: code.code, code: true },
    {
      key: 'kind',
      label: t.fields.kind,
      value: category ? t.detail.kindCategory : t.detail.kindChild,
    },
    {
      key: 'isActive',
      label: t.listColumns.isActive,
      value: (
        <Chip variant="status" size="sm" status={code.isActive ? 'success' : 'idle'}>
          {code.isActive ? t.detail.chipActive : t.detail.chipInactive}
        </Chip>
      ),
    },
    { key: 'name', label: adapter.labels.name, value: code.name },
    category
      ? {
          key: 'children',
          label: t.detail.childrenTitle,
          value: t.detail.childCountValue(children.length),
        }
      : {
          key: 'parent',
          label: t.fields.parent,
          value: parent === null ? t.values.empty : t.values.groupHeader(parent.code, parent.name),
        },
    ...(adapter.hasDisposition
      ? [
          {
            key: 'disposition',
            label: t.fields.disposition,
            value:
              code.dispositionTypeCode === null || code.dispositionTypeCode === undefined
                ? t.values.empty
                : t.values.disposition[code.dispositionTypeCode],
          },
        ]
      : []),
    { key: 'nameKo', label: t.fields.nameKo, value: orEmpty(code.nameKo) },
    { key: 'nameVi', label: t.fields.nameVi, value: orEmpty(code.nameVi) },
    {
      key: 'referenceCount',
      label: t.fields.referenceCount,
      value: referenceCount === null ? t.values.empty : t.values.referenceCount(referenceCount),
    },
  ];

  const childColumns: Column<HierarchyCode>[] = [
    { key: 'code', align: 'start', header: adapter.labels.listCode, width: '112px' },
    {
      key: 'name',
      header: adapter.labels.listName,
      width: '160px',
      render: (row) => <span title={row.name}>{row.name}</span>,
    },
    {
      key: 'nameVi',
      header: t.fields.nameVi,
      width: '160px',
      render: (row) => <span title={row.nameVi ?? undefined}>{orEmpty(row.nameVi)}</span>,
    },
    {
      key: 'linkedProcesses',
      align: 'end',
      header: t.listColumns.linkedProcesses,
      width: '88px',
      render: (row) => {
        const count = linkedProcessCountOf(row.id);
        return count === null || count === 0 ? t.values.empty : t.values.processCount(count);
      },
    },
    {
      key: 'isActive',
      align: 'center',
      header: t.listColumns.isActive,
      width: '80px',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'idle'}>
          {row.isActive ? t.detail.chipActive : t.detail.chipInactive}
        </Chip>
      ),
    },
  ];

  const processColumns: Column<LinkedProcess>[] = [
    { key: 'processName', align: 'start', header: t.detail.processName },
    {
      key: 'processCode',
      align: 'start',
      header: t.detail.processCode,
      render: (row) => orEmpty(row.processCode),
    },
  ];

  const childrenSection = (): ReactNode => (
    <section className="defect-cause-section" aria-label={t.detail.childrenTitle}>
      <div className="defect-cause-section-head">
        <h3 className="defect-cause-section-title">{t.detail.childrenTitle}</h3>
        <span className="defect-cause-section-count">
          {t.detail.childCountValue(children.length)}
        </span>
        {/* 미사용 대분류에는 하위를 더하지 않는다(#209). */}
        {code.isActive && (
          <Button
            variant="outlined"
            size="sm"
            className="defect-cause-section-action"
            leadingIcon={<Icon name="add" size={16} aria-hidden />}
            onClick={onAddChild}
          >
            {t.actions.addChild}
          </Button>
        )}
      </div>
      {children.length === 0 ? (
        <p className="field-note">{t.detail.childrenNone}</p>
      ) : (
        <BoardTable
          label={t.detail.childrenTitle}
          columns={childColumns}
          rows={[...children]}
          getRowId={(row) => String(row.id)}
          fit
          pick={{
            columnKey: 'code',
            label: (row) => row.code,
            currentId: null,
            onPick: (row) => onPickChild(row.id),
          }}
        />
      )}
    </section>
  );

  const processesSection = (): ReactNode => (
    <section className="defect-cause-section" aria-label={t.detail.processesTitle}>
      <div className="defect-cause-section-head">
        <h3 className="defect-cause-section-title">{t.detail.processesTitle}</h3>
        {linkedProcesses !== null && (
          <span className="defect-cause-section-count">
            {t.values.processCount(linkedProcesses.length)}
          </span>
        )}
        <Button
          variant="text"
          size="sm"
          className="defect-cause-section-action"
          trailingIcon={<Icon name="arrow_forward" size={16} aria-hidden />}
          onClick={onGoMapping}
        >
          {t.detail.goMapping}
        </Button>
      </div>
      {linkedProcesses === null ? (
        <SkeletonText lines={2} />
      ) : linkedProcesses.length === 0 ? (
        <p className="field-note">{t.detail.processesNone}</p>
      ) : (
        <BoardTable
          label={t.detail.processesTitle}
          columns={processColumns}
          rows={[...linkedProcesses]}
          getRowId={(row) => String(row.processId)}
          fit
        />
      )}
    </section>
  );

  return (
    <div className="defect-cause-detail">
      <div className="defect-cause-detail-actions">
        {/* 사용 중이면 사용 중지, 미사용이면 같은 자리에 재사용(#209). */}
        <Button
          variant="outlined"
          size="sm"
          disabled={!actionsReady}
          leadingIcon={
            <Icon name={code.isActive ? 'block' : 'restart_alt'} size={16} aria-hidden />
          }
          onClick={onToggleActive}
        >
          {code.isActive ? messages.common.deactivate : t.activate.confirm}
        </Button>
        <Button
          variant="outlined"
          size="sm"
          disabled={!actionsReady}
          leadingIcon={<Icon name="edit" size={16} aria-hidden />}
          onClick={onEdit}
        >
          {t.detail.edit}
        </Button>
      </div>
      <DetailHead label={t.detail.title(adapter.labels.tab)} cells={cells} />
      {category ? childrenSection() : processesSection()}
    </div>
  );
};

/** 아무것도 고르지 않았을 때 — 다른 목록 · 상세 화면과 같은 안내. */
export const CodeDetailEmpty = () => (
  <EmptyState
    size="sm"
    title={t.empty.codeNotSelectedTitle}
    description={t.empty.codeNotSelectedDescription}
  />
);
