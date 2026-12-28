import { Button, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { ListTable } from '../../patterns/list-table';
import type { CodeAdapter } from './adapters';
import { isCategory } from './hierarchy';
import type { HierarchyCode } from './types';

const t = messages.defectCauseCode;

export interface LinkedProcess {
  processId: number;
  processName: string;
  processCode: string;
}

export interface CodeDetailPaneProps {
  adapter: CodeAdapter;
  code: HierarchyCode;
  parent: HierarchyCode | null;
  children: readonly HierarchyCode[];
  referenceCountOf: (id: number) => number | null;
  referenceCappedOf?: (id: number) => boolean;
  linkedProcessCountOf: (id: number) => number | null;
  linkedProcesses: readonly LinkedProcess[] | null;
  actionsReady: boolean;
  onEdit: () => void;
  onToggleActive: () => void;
  onAddChild: () => void;
  onPickChild: (id: number) => void;
  onGoMapping: () => void;
}

const orEmpty = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const CodeDetailPane = ({
  adapter,
  code,
  parent,
  children,
  referenceCountOf,
  referenceCappedOf,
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
      value: code.isActive ? t.values.yes : t.values.no,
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
    { key: 'nameKo', label: t.fields.nameKo, value: orEmpty(code.nameKo) },
    { key: 'nameVi', label: t.fields.nameVi, value: orEmpty(code.nameVi) },
    {
      key: 'referenceCount',
      label: t.fields.referenceCount,
      value:
        referenceCount === null
          ? t.values.empty
          : t.values.referenceCount(referenceCount, referenceCappedOf?.(code.id) === true),
    },
  ];

  const childColumns: Column<HierarchyCode>[] = [
    {
      key: 'code',
      header: adapter.labels.listCode,
      width: '112px',
      align: 'center',
      render: (row) => oneLine(row.code),
    },
    {
      key: 'name',
      header: adapter.labels.listName,
      width: '160px',
      render: (row) => oneLine(row.name),
    },
    {
      key: 'nameVi',
      header: t.fields.nameVi,
      width: '160px',
      render: (row) => oneLine(orEmpty(row.nameVi)),
    },
    {
      key: 'linkedProcesses',
      align: 'center',
      header: t.listColumns.linkedProcesses,
      width: '88px',
      render: (row) => {
        const count = linkedProcessCountOf(row.id);
        return count === null || count === 0 ? t.values.empty : t.values.processCount(count);
      },
    },
    {
      key: 'isActive',
      header: t.listColumns.isActive,
      width: '80px',
      align: 'center',
      render: (row) => (row.isActive ? t.values.yes : t.values.no),
    },
  ];

  const processColumns: Column<LinkedProcess>[] = [
    {
      key: 'processName',
      header: t.detail.processName,
      align: 'center',
      render: (row) => oneLine(row.processName),
    },
    {
      key: 'processCode',
      header: t.detail.processCode,
      width: '144px',
      align: 'center',
      render: (row) => oneLine(orEmpty(row.processCode)),
    },
  ];

  const childrenSection = (): ReactNode => (
    <section className="defect-cause-section" aria-label={t.detail.childrenTitle}>
      <div className="defect-cause-section-head">
        <h3 className="defect-cause-section-title">{t.detail.childrenTitle}</h3>
        <span className="defect-cause-section-count">
          {t.detail.childCountValue(children.length)}
        </span>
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
        <ListTable
          label={t.detail.childrenTitle}
          storageKey="omf-mes:defect-cause-code:columns:children"
          scrollX={false}
          columns={childColumns}
          rows={[...children]}
          getRowId={(row) => String(row.id)}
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
        <ListTable
          label={t.detail.processesTitle}
          storageKey="omf-mes:defect-cause-code:columns:linked-processes"
          scrollX={false}
          columns={processColumns}
          rows={[...linkedProcesses]}
          getRowId={(row) => String(row.processId)}
        />
      )}
    </section>
  );

  return (
    <div className="defect-cause-detail">
      <div className="defect-cause-detail-actions">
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

export const CodeDetailEmpty = () => (
  <EmptyState
    size="sm"
    title={t.empty.codeNotSelectedTitle}
    description={t.empty.codeNotSelectedDescription}
  />
);
