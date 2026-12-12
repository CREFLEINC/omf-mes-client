import { Button, Chip, type ChipStatus, type Column, Dialog, Icon, Tabs } from '@crefle/web-ui';
import type { InspectionSheet, InspectionSheetNg, InspectionSheetStep } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { InfoFacts, InfoTable } from '../../patterns/info-facts';
import { ListTable } from '../../patterns/list-table';
import { masterName } from '../../patterns/master-name';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { StatusWord } from '../../patterns/status-words';

const t = messages.inspectionSheet;
const d = t.detail;

const when = (iso: string | null): string =>
  iso === null ? d.none : (formatPlantDateTime(iso) ?? d.none);
export const STEP_WORDS: Record<'notRecorded' | 'signRequired' | 'signNotRequired', StatusWord> = {
  notRecorded: 'Wait',
  signRequired: 'Y',
  signNotRequired: 'N',
};

const judgmentOf = (step: InspectionSheetStep): string => {
  if (step.result === null) return STEP_WORDS.notRecorded;
  const { firstJudgmentCode: first, finalJudgmentCode: last } = step.result;
  return first === last ? first : `${first} → ${last}`;
};

const judgmentStatus = (code: string | null | undefined): ChipStatus =>
  code === 'OK' ? 'success' : code === 'NG' ? 'error' : 'idle';

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const HEADER_KEYS = [
  'modelText',
  'specText',
  'destinationText',
  'pcbLotNo',
  'sdLotNo',
  'stapleLotNo',
  'fwProductionVersion',
  'fwQualityVersion',
  'materialText',
  'structureText',
  'productNameText',
  'powerText',
  'motorText',
  'tempPackNote',
  'overallResultCode',
] as const;
const PP_ONLY = new Set(['productNameText', 'powerText', 'motorText']);

export interface SheetDetailProps {
  sheet: InspectionSheet;
  canSign: boolean;
  hasSignPermission: boolean;
  busy: boolean;
  changeTypeLabel: (code: string) => string;
  onSign: (step: InspectionSheetStep) => void;
  onTabChange?: (tab: DetailTab) => void;
  entry?: ReactNode;
  initialTab?: DetailTab;
}

export type DetailTab = 'basic' | 'items' | 'ngs' | 'events' | 'entry';

const PERMISSION_SETTINGS_PATH = '/system/users-roles';

const Card = ({
  title,
  showTitle = true,
  info,
  note,
  action,
  className,
  children,
}: {
  title: string;
  showTitle?: boolean;
  info?: string;
  note?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <section
    className={['result-detail-card inspection-sheet-card', className].filter(Boolean).join(' ')}
    aria-label={title}
  >
    {showTitle && (
      <div className="result-detail-section-head inspection-sheet-card-head">
        <h3>
          {title}
          {info !== undefined && <InfoTip text={info} />}
        </h3>
        {note !== undefined && (
          <p className="iqc-inspection-action-note" data-tone="info">
            <Icon name="info" size={14} aria-hidden />
            {note}
          </p>
        )}
        {action}
      </div>
    )}
    {children}
  </section>
);

const FactsBox = ({
  facts,
  even = false,
}: {
  facts: readonly (readonly [string, string])[];
  even?: boolean;
}) => (
  <dl className={even ? 'inspection-sheet-grid is-even' : 'inspection-sheet-grid'}>
    {facts.map(([label, value]) => (
      <div key={label}>
        <dt className="field-label">{label}</dt>
        <dd title={value}>{value}</dd>
      </div>
    ))}
  </dl>
);

const LabelRows = ({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) => (
  <dl className="inspection-sheet-rows">
    {rows.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

export const SheetDetail = ({
  sheet,
  canSign,
  hasSignPermission,
  busy,
  changeTypeLabel,
  onSign,
  onTabChange,
  entry,
  initialTab = 'basic',
}: SheetDetailProps) => {
  const [picked, setTab] = useState<DetailTab>(initialTab);
  const tab: DetailTab = picked === 'entry' && entry === undefined ? 'basic' : picked;
  const navigate = useNavigate();
  const [detailStep, setDetailStep] = useState<string | null>(null);
  const [signStep, setSignStep] = useState<string | null>(null);
  const signingStep = sheet.steps.find((step) => step.stepCode === signStep) ?? null;
  const openedStep = sheet.steps.find((step) => step.stepCode === detailStep) ?? null;
  const itemCount = sheet.steps.reduce((sum, step) => sum + step.items.length, 0);
  const permissionNote = hasSignPermission ? undefined : t.actions.noPermission;
  const permissionAction = hasSignPermission ? undefined : (
    <Button size="sm" variant="outlined" onClick={() => void navigate(PERMISSION_SETTINGS_PATH)}>
      {t.actions.permissionSettings}
    </Button>
  );
  const emptyRow = (text: string) => <p className="field-note">{text}</p>;

  const stepColumns: Column<InspectionSheetStep>[] = [
    {
      key: 'step',
      header: d.stepColumns.step,
      render: (step) => oneLine(masterName(step, step.nameKo)),
    },
    {
      key: 'signRequired',
      header: d.stepColumns.signRequired,
      align: 'center',
      width: '120px',
      render: (step) => (
        <Chip variant="status" size="sm" status={step.signRequired ? 'warning' : 'idle'}>
          {STEP_WORDS[step.signRequired ? 'signRequired' : 'signNotRequired']}
        </Chip>
      ),
    },
    {
      key: 'judgment',
      header: d.stepColumns.judgment,
      align: 'center',
      width: '110px',
      render: (step) => (
        <Chip variant="status" size="sm" status={judgmentStatus(step.result?.finalJudgmentCode)}>
          {`${judgmentOf(step)}${step.result?.sourceCode === 'OQC' ? ` ${d.oqc}` : ''}`}
        </Chip>
      ),
    },
    {
      key: 'inspector',
      header: d.stepColumns.inspector,
      width: '104px',
      render: (step) => oneLine(step.result?.inspectedWorkerName ?? d.none),
    },
    {
      key: 'inspectedAt',
      header: d.stepColumns.inspectedAt,
      align: 'center',
      width: '150px',
      render: (step) => when(step.result?.inspectedAt ?? null),
    },
    {
      key: 'sign',
      header: d.stepColumns.sign,
      width: '200px',
      render: (step) =>
        oneLine(
          step.result?.signedAt
            ? `${step.result.signedByName ?? ''}, ${when(step.result.signedAt)}`
            : d.none,
        ),
    },
    {
      key: 'actions',
      header: d.stepColumns.actions,
      align: 'center',
      width: '200px',
      render: (step) => {
        const name = masterName(step, step.nameKo);
        return (
          <div className="inspection-sheet-row-actions">
            <Button
              size="sm"
              variant="outlined"
              aria-label={d.stepDetail.open(name)}
              onClick={() => setDetailStep(step.stepCode)}
            >
              {d.stepDetail.button}
            </Button>
            {canSign && step.signRequired && step.result !== null && !step.result.signedAt && (
              <Button
                size="sm"
                disabled={busy}
                aria-label={t.actions.signRow(name)}
                onClick={() => setSignStep(step.stepCode)}
              >
                {t.actions.sign}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  type FourMChange = InspectionSheet['fourMChanges'][number];
  const fourMColumns: Column<FourMChange>[] = [
    {
      key: 'changeType',
      header: d.fourMColumns.changeType,
      align: 'center',
      width: '120px',
      render: (change) =>
        oneLine(
          change.changeTypeCode === undefined ? d.none : changeTypeLabel(change.changeTypeCode),
        ),
    },
    {
      key: 'item',
      header: d.fourMColumns.itemCode,
      width: '144px',
      render: (change) => oneLine(change.itemCode),
    },
    {
      key: 'itemName',
      header: d.fourMColumns.itemName,
      render: (change) => oneLine(change.itemName),
    },
    {
      key: 'lot',
      header: d.fourMColumns.lot,
      width: '160px',
      render: (change) => oneLine(change.lotNo),
    },
    {
      key: 'remarks',
      header: d.fourMColumns.remarks,
      width: '200px',
      render: (change) => oneLine(change.remarks ?? d.none),
    },
  ];

  const ngColumns: Column<InspectionSheetNg>[] = [
    {
      key: 'no',
      header: d.ngColumns.no,
      align: 'end',
      width: '56px',
      render: (ng) => ng.sequenceNo,
    },
    {
      key: 'found',
      header: d.ngColumns.found,
      width: '200px',
      render: (ng) =>
        oneLine(
          [
            ng.foundDepartmentCode &&
              messages.inspectionSheetEntry.ng.departments[ng.foundDepartmentCode],
            ng.foundStepCode && sheet.steps.find((s) => s.stepCode === ng.foundStepCode)?.nameKo,
            ng.checkItemCode,
          ]
            .filter(Boolean)
            .join(', ') || d.none,
        ),
    },
    {
      key: 'content',
      header: d.ngColumns.content,
      render: (ng) => {
        const content = `${ng.ngContent}${
          ng.ngTypeCode
            ? ` (${messages.inspectionSheetEntry.ng.types[ng.ngTypeCode] ?? ng.ngTypeCode})`
            : ''
        }`;
        const full = ng.investigationText ? `${content} ${ng.investigationText}` : content;
        return (
          <CutHint className="cut-hint-text" text={full}>
            {content}
            {ng.investigationText && (
              <span className="inspection-sheet-muted">{` ${ng.investigationText}`}</span>
            )}
          </CutHint>
        );
      },
    },
    {
      key: 'repair',
      header: d.ngColumns.repair,
      width: '240px',
      render: (ng) =>
        oneLine(
          [
            ng.repairDepartmentCode &&
              messages.inspectionSheetEntry.ng.departments[ng.repairDepartmentCode],
            ng.repairWorkerName,
            ng.repairedAt && when(ng.repairedAt),
          ]
            .filter(Boolean)
            .join(', ') || d.none,
        ),
    },
    {
      key: 'recheck',
      header: d.ngColumns.recheck,
      width: '220px',
      render: (ng) =>
        oneLine(
          [ng.recheckResultCode, ng.recheckWorkerName, ng.recheckedAt && when(ng.recheckedAt)]
            .filter(Boolean)
            .join(', ') || d.none,
        ),
    },
  ];

  const recorded = sheet.steps.filter((step) => step.result !== null).length;
  const inspected = recorded === sheet.steps.length;
  const ngSteps = sheet.steps.filter((step) => step.result?.firstJudgmentCode === 'NG').length;
  const o = d.overview;

  const basic = (
    <>
      <div className="inspection-sheet-overview">
        <Card title={o.basic} className="inspection-sheet-basic">
          <FactsBox
            facts={[
              [d.serialNo, sheet.serialNo],
              [d.modelCode, sheet.itemCode],
              [d.modelName, sheet.itemName],
              [d.lot, sheet.lotNo],
              [d.workOrder, sheet.workOrderNo ?? d.none],
              [
                d.layout,
                messages.inspectionSheetTemplate.layouts[sheet.formLayoutCode] ??
                  sheet.formLayoutCode,
              ],
              [d.writer, sheet.writtenWorkerName ?? d.none],
              [d.createdAt, when(sheet.createdAt)],
              [
                d.approved,
                sheet.approvedByName
                  ? `${sheet.approvedByName}, ${when(sheet.approvedAt)}`
                  : d.none,
              ],
              [
                d.checked,
                sheet.checkedByName ? `${sheet.checkedByName}, ${when(sheet.checkedAt)}` : d.none,
              ],
            ]}
          />
        </Card>
        <Card
          title={o.progress}
          note={permissionNote}
          action={permissionAction}
          className="inspection-sheet-progress-card"
        >
          <LabelRows
            rows={[
              [
                o.inspection,
                <strong key="value">{`${String(recorded)} / ${String(sheet.steps.length)}`}</strong>,
              ],
            ]}
          />
          <div
            className="inspection-sheet-progress-bar"
            role="progressbar"
            aria-label={o.inspection}
            aria-valuemin={0}
            aria-valuemax={sheet.steps.length}
            aria-valuenow={recorded}
          >
            <span
              style={{
                width: `${String(sheet.steps.length === 0 ? 0 : (recorded / sheet.steps.length) * 100)}%`,
              }}
            />
          </div>
          <LabelRows rows={[[o.ngSteps, String(ngSteps)]]} />
          {sheet.statusCode !== 'COMPLETED' && (
            <p className="iqc-inspection-action-note" data-tone="info">
              <Icon name="info" size={14} aria-hidden />
              {inspected ? d.finalizeNote : o.waitInspection}
            </p>
          )}
        </Card>
      </div>

      <Card title={d.header}>
        <FactsBox
          even
          facts={[
            ...HEADER_KEYS.filter((key) => sheet.formLayoutCode === 'PP' || !PP_ONLY.has(key)).map(
              (key): readonly [string, string] => [
                d.headerFields[key] ?? key,
                sheet[key] ?? d.none,
              ],
            ),
            ['RoHS', d.rohs(sheet.rohsFlag)],
          ]}
        />
      </Card>

      <Card title={d.steps} note={permissionNote} action={permissionAction}>
        <ListTable
          label={d.stepsCaption}
          storageKey="omf-mes:inspection-sheet:columns:steps"
          scrollX={false}
          columns={stepColumns}
          rows={sheet.steps}
          getRowId={(step) => step.stepCode}
          empty={emptyRow(d.none)}
        />
      </Card>

      <Card title={d.fourM} info={sheet.fourMChanges.length > 0 ? d.fourMNote : undefined}>
        <ListTable
          label={d.fourM}
          storageKey="omf-mes:inspection-sheet:columns:four-m"
          scrollX={false}
          columns={fourMColumns}
          rows={sheet.fourMChanges}
          getRowId={(change) => change.lotNo}
          empty={
            <p className="field-note">
              {sheet.fourMTraceBlockedCode === 'NOT_FINALIZED' ? d.fourMNotFinalized : d.fourMNone}
            </p>
          }
        />
      </Card>
    </>
  );

  const byOrder = (items: InspectionSheetStep['items']) =>
    [...items].sort((a, b) => a.sequenceNo - b.sequenceNo);
  const itemColumns: Column<InspectionSheetStep['items'][number]>[] = [
    {
      key: 'sequenceNo',
      header: d.itemColumns.sequenceNo,
      align: 'end',
      width: '64px',
      render: (item) => item.sequenceNo,
    },
    {
      key: 'code',
      header: d.itemColumns.code,
      width: '100px',
      render: (item) => oneLine(item.checkItemCode),
    },
    {
      key: 'name',
      header: d.itemColumns.name,
      render: (item) => oneLine(masterName(item, item.nameKo)),
    },
    {
      key: 'method',
      header: d.itemColumns.method,
      align: 'center',
      width: '90px',
      render: (item) => d.methods[item.methodCode] ?? item.methodCode,
    },
    {
      key: 'judgment',
      header: d.itemColumns.judgment,
      align: 'center',
      width: '80px',
      render: (item) =>
        item.judgmentCode === null || item.judgmentCode === undefined ? (
          d.none
        ) : (
          <Chip variant="status" size="sm" status={judgmentStatus(item.judgmentCode)}>
            {item.judgmentCode}
          </Chip>
        ),
    },
  ];

  type SheetEvent = InspectionSheet['events'][number];
  const eventColumns: Column<SheetEvent>[] = [
    {
      key: 'actedAt',
      header: d.eventColumns.actedAt,
      align: 'center',
      width: '160px',
      render: (event) => when(event.actedAt),
    },
    {
      key: 'event',
      header: d.eventColumns.event,
      align: 'center',
      width: '160px',
      render: (event) => oneLine(d.eventLabels[event.eventCode] ?? event.eventCode),
    },
    {
      key: 'step',
      header: d.eventColumns.step,
      width: '120px',
      render: (event) =>
        oneLine(
          event.stepCode
            ? (sheet.steps.find((s) => s.stepCode === event.stepCode)?.nameKo ?? event.stepCode)
            : d.none,
        ),
    },
    {
      key: 'actor',
      header: d.eventColumns.actor,
      width: '104px',
      render: (event) => oneLine(event.actedByName ?? d.none),
    },
    {
      key: 'reason',
      header: d.eventColumns.reason,
      render: (event) => oneLine(event.reason ?? d.none),
    },
  ];

  const items =
    sheet.steps.length === 0 ? (
      <Card title={d.tabs.items(0)}>
        <ListTable
          label={d.tabs.items(0)}
          storageKey="omf-mes:inspection-sheet:columns:items"
          scrollX={false}
          columns={itemColumns}
          rows={[]}
          getRowId={(item) => String(item.inspectionSheetTemplateItemId)}
          empty={emptyRow(d.itemsEmpty)}
        />
      </Card>
    ) : (
      sheet.steps.map((step) => (
        <Card key={step.stepCode} title={masterName(step, step.nameKo)}>
          <ListTable
            label={d.items(masterName(step, step.nameKo))}
            storageKey="omf-mes:inspection-sheet:columns:items"
            scrollX={false}
            columns={itemColumns}
            rows={byOrder(step.items)}
            getRowId={(item) => String(item.inspectionSheetTemplateItemId)}
            empty={emptyRow(d.itemsEmpty)}
          />
        </Card>
      ))
    );

  const ngs = (
    <Card title={d.ngs} showTitle={false}>
      <ListTable
        label={d.ngs}
        storageKey="omf-mes:inspection-sheet:columns:ngs"
        scrollX={false}
        columns={ngColumns}
        rows={sheet.ngs}
        getRowId={(ng) => String(ng.sequenceNo)}
        empty={emptyRow(d.ngsEmpty)}
      />
    </Card>
  );

  const events = (
    <Card title={d.events} showTitle={false}>
      <ListTable
        label={d.events}
        storageKey="omf-mes:inspection-sheet:columns:events"
        scrollX={false}
        columns={eventColumns}
        rows={sheet.events}
        getRowId={(event) => `${event.actedAt}-${event.eventCode}-${event.stepCode ?? ''}`}
        empty={emptyRow(d.eventsEmpty)}
      />
    </Card>
  );

  return (
    <>
      <Tabs
        aria-label={d.tabsLabel}
        value={tab}
        onChange={(value) => {
          setTab(value as DetailTab);
          onTabChange?.(value as DetailTab);
        }}
        items={[
          { value: 'basic', label: d.tabs.basic, content: basic },
          { value: 'items', label: d.tabs.items(itemCount), content: items },
          { value: 'ngs', label: d.tabs.ngs(sheet.ngs.length), content: ngs },
          { value: 'events', label: d.tabs.events(sheet.events.length), content: events },
          ...(entry === undefined ? [] : [{ value: 'entry', label: d.tabs.entry, content: entry }]),
        ]}
      />
      {signingStep !== null && (
        <Dialog
          className="dialog-icon-check"
          open
          size="sm"
          showCloseButton={false}
          title={t.signDialog.title}
          onClose={() => setSignStep(null)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setSignStep(null)}>
                {d.close}
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  onSign(signingStep);
                  setSignStep(null);
                }}
              >
                {t.signDialog.ok}
              </Button>
            </>
          }
        >
          <p>{t.signDialog.body(masterName(signingStep, signingStep.nameKo))}</p>
        </Dialog>
      )}
      {openedStep !== null && (
        <Dialog
          className="dialog-icon-view"
          open
          size="lg"
          showCloseButton={false}
          onClose={() => setDetailStep(null)}
          title={d.stepDetail.title(masterName(openedStep, openedStep.nameKo))}
          footer={
            <Button variant="outlined" onClick={() => setDetailStep(null)}>
              {d.close}
            </Button>
          }
        >
          <InfoFacts
            rows={[
              [
                {
                  label: d.stepColumns.signRequired,
                  value: openedStep.signRequired ? d.signRequiredYes : d.signRequiredNo,
                },
                { label: d.stepColumns.judgment, value: judgmentOf(openedStep) },
                {
                  label: d.stepColumns.inspector,
                  value: openedStep.result?.inspectedWorkerName ?? d.none,
                },
                {
                  label: d.stepColumns.inspectedAt,
                  value: when(openedStep.result?.inspectedAt ?? null),
                },
                {
                  label: d.stepColumns.sign,
                  value: openedStep.result?.signedAt
                    ? `${openedStep.result.signedByName ?? ''}, ${when(openedStep.result.signedAt)}`
                    : d.none,
                },
              ],
            ]}
          />
          <InfoTable
            title={d.items(masterName(openedStep, openedStep.nameKo))}
            storageKey="omf-mes:inspection-sheet:columns:items"
            columns={itemColumns.map((column) => ({
              ...column,
              align:
                column.key === 'judgment' || column.key === 'method'
                  ? 'center'
                  : column.key === 'sequenceNo'
                    ? 'end'
                    : undefined,
            }))}
            rows={byOrder(openedStep.items)}
            getRowId={(item) => String(item.inspectionSheetTemplateItemId)}
            emptyTitle={d.itemsEmpty}
          />
        </Dialog>
      )}
    </>
  );
};
