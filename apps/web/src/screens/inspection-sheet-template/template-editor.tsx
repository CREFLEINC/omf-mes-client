import { Button, Checkbox, Chip, Dialog, Icon, TextField, useToast } from '@crefle/web-ui';
import type { InspectionSheetTemplate } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ItemSelect } from '../../patterns/item-select';
import { useInListTable } from '../../patterns/list-table';
import { requireIfMatch, SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { Select } from '../../patterns/select';
import { type StatusWords, statusWord } from '../../patterns/status-words';
import {
  emptyDraft,
  layoutSteps,
  LOT_SLOTS,
  type StepDraft,
  type TemplateDraft,
  toBody,
  toDraft,
  validateDraft,
} from './draft';
import { TemplateBasicDialog, type TemplateBasics } from './basic-dialog';
import { TemplateHistoryDialog } from './history-dialog';
import { templateDetailPath, templateKeys, useTemplateHistory } from './queries';
import { TemplateVersionCompareDialog } from './version-compare-dialog';
import { TemplateVersionListDialog } from './version-list-dialog';
import { StepEditor, StepList } from './step-editor';
import { StructureFields } from './structure-fields';

const t = messages.inspectionSheetTemplate;

export interface TemplateEditorProps {
  template: InspectionSheetTemplate | null;
  initialBasics?: TemplateBasics;
  versions?: readonly InspectionSheetTemplate[];
  onSelectVersion?: (inspectionSheetTemplateId: number) => void;
  businessUnitIds: readonly number[];
  businessUnitNames: ReadonlyMap<number, string>;
  stepCode: StepDraft['stepCode'] | null;
  onStepChange: (stepCode: StepDraft['stepCode']) => void;
  onOpened: (id: number) => void;
  onClose: () => void;
}

const STATUS_TONE: Record<string, 'info' | 'success' | 'idle'> = {
  DRAFT: 'info',
  CONFIRMED: 'success',
  OBSOLETE: 'idle',
};

export const STATUS_WORDS = {
  DRAFT: 'Draft',
  CONFIRMED: 'Final',
  OBSOLETE: 'Off',
} as const satisfies StatusWords;

export const TemplateStatusChip = ({ statusCode, size }: { statusCode: string; size?: 'sm' }) => {
  const inTable = useInListTable();
  const label = t.statuses[statusCode] ?? statusCode;

  return (
    <Chip variant="status" size={size} status={STATUS_TONE[statusCode] ?? 'idle'}>
      {inTable ? statusWord(STATUS_WORDS, statusCode, label) : label}
    </Chip>
  );
};

const splitLabel = (label: string): [string, string] => {
  const at = label.lastIndexOf(' (');
  return at < 0 || !label.endsWith(')')
    ? [label, '']
    : [label.slice(at + 2, -1), label.slice(0, at)];
};

const stepInvalid = (step: StepDraft, errors: Record<string, string>): boolean =>
  Boolean(errors[`${step.stepCode}.name`]) ||
  step.items.some((item) => Boolean(errors[`${item.key}.code`] || errors[`${item.key}.name`]));

export const TemplateEditor = ({
  template,
  initialBasics,
  versions = [],
  onSelectVersion,
  businessUnitIds,
  businessUnitNames,
  stepCode,
  onStepChange,
  onOpened,
  onClose,
}: TemplateEditorProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const ids = {
    version: useId(),
    material: useId(),
    remarks: useId(),
  };
  const pp = { name: useId(), power: useId(), motor: useId() };

  const [draft, setDraft] = useState<TemplateDraft>(() => {
    if (template !== null) return toDraft(template);
    const empty = emptyDraft(businessUnitIds[0] ?? null);
    return initialBasics === undefined
      ? empty
      : { ...empty, ...initialBasics, steps: layoutSteps(initialBasics.formLayoutCode) };
  });
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [isBasicOpen, setIsBasicOpen] = useState(false);
  const [isVersionListOpen, setIsVersionListOpen] = useState(false);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [transition, setTransition] = useState<'discard' | 'obsolete' | 'reactivate' | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);
  const [isRevisionCodeOpen, setIsRevisionCodeOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const history = useTemplateHistory(template?.inspectionSheetTemplateId ?? null);
  const sortedVersions = [
    ...(versions.length > 0 ? versions : template === null ? [] : [template]),
  ].sort((left, right) => right.templateVersion - left.templateVersion);
  const draftVersion =
    sortedVersions.find((version) => version.statusCode === 'DRAFT')?.templateVersion ?? null;

  const readOnly = template !== null && template.statusCode !== 'DRAFT';
  const patch = (next: Partial<TemplateDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setDirty(true);
  };

  const createRequest = (source: TemplateDraft, idempotencyKey: string) =>
    client.POST('/quality/inspection-sheet-templates', {
      params: { header: { 'Idempotency-Key': idempotencyKey } },
      body: {
        itemId: source.itemId ?? 0,
        businessUnitId: source.businessUnitId ?? 0,
        formLayoutCode: source.formLayoutCode,
        ...toBody(source),
        ...(source.templateCode.trim() === '' ? {} : { templateCode: source.templateCode.trim() }),
        templateName: source.templateName.trim(),
      },
    });

  const create = useMasterWrite<{ source: TemplateDraft }, InspectionSheetTemplate>({
    request: ({ source }, headers) => createRequest(source, headers['Idempotency-Key']),
    etagPath: null,
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      toast.show({
        variant: 'success',
        description: template === null ? t.editor.saved : t.editor.copied,
      });
      onOpened(saved.inspectionSheetTemplateId);
    },
  });

  const copy = useMasterWrite<{ source: TemplateDraft }, InspectionSheetTemplate>({
    request: ({ source }, headers) => createRequest(source, headers['Idempotency-Key']),
    etagPath: null,
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: (saved) => {
      toast.show({ variant: 'success', description: t.editor.copiedToModel });
      onOpened(saved.inspectionSheetTemplateId);
    },
  });

  const update = useMasterWrite<{ id: number; source: TemplateDraft }, InspectionSheetTemplate>({
    request: ({ id, source }, headers) =>
      client.PUT('/quality/inspection-sheet-templates/{inspectionSheetTemplateId}', {
        params: {
          path: { inspectionSheetTemplateId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body: toBody(source),
      }),
    etagPath: template === null ? null : templateDetailPath(template.inspectionSheetTemplateId),
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: () => {
      setDirty(false);
      toast.show({ variant: 'success', description: t.editor.saved });
    },
  });

  const confirm = useMasterWrite<{ id: number }, InspectionSheetTemplate>({
    request: ({ id }, headers) =>
      client.POST('/quality/inspection-sheet-templates/{inspectionSheetTemplateId}:confirm', {
        params: {
          path: { inspectionSheetTemplateId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: template === null ? null : templateDetailPath(template.inspectionSheetTemplateId),
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: () => {
      setConfirming(false);
      toast.show({ variant: 'success', description: t.editor.confirmed });
    },
  });

  const obsolete = useMasterWrite<{ id: number }, InspectionSheetTemplate>({
    request: ({ id }, headers) =>
      client.POST('/quality/inspection-sheet-templates/{inspectionSheetTemplateId}:obsolete', {
        params: {
          path: { inspectionSheetTemplateId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: template === null ? null : templateDetailPath(template.inspectionSheetTemplateId),
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: () => {
      setTransition(null);
      toast.show({ variant: 'success', description: t.editor.obsoleted });
    },
  });

  const reactivate = useMasterWrite<{ id: number }, InspectionSheetTemplate>({
    request: ({ id }, headers) =>
      client.POST('/quality/inspection-sheet-templates/{inspectionSheetTemplateId}:reactivate', {
        params: {
          path: { inspectionSheetTemplateId: id },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: template === null ? null : templateDetailPath(template.inspectionSheetTemplateId),
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: () => {
      setTransition(null);
      toast.show({ variant: 'success', description: t.editor.reactivated });
    },
  });

  const discard = useMasterWrite<{ id: number }, unknown>({
    request: ({ id }, headers) =>
      client.DELETE('/quality/inspection-sheet-templates/{inspectionSheetTemplateId}', {
        params: {
          path: { inspectionSheetTemplateId: id },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [templateKeys.all],
    knownFields: [],
    onSuccess: () => {
      setTransition(null);
      const remaining = sortedVersions.find(
        (version) => version.inspectionSheetTemplateId !== template?.inspectionSheetTemplateId,
      );
      if (remaining === undefined || onSelectVersion === undefined) onClose();
      else onSelectVersion(remaining.inspectionSheetTemplateId);
      toast.show({ variant: 'success', description: t.editor.discarded });
    },
  });

  const saving =
    create.isSaving ||
    copy.isSaving ||
    update.isSaving ||
    confirm.isSaving ||
    obsolete.isSaving ||
    reactivate.isSaving ||
    discard.isSaving;
  const writeError = create.error ?? copy.error ?? update.error ?? confirm.error;
  const transitionWrite =
    transition === 'discard' ? discard : transition === 'reactivate' ? reactivate : obsolete;
  const transitionText =
    transition === 'discard'
      ? t.discardDialog
      : transition === 'reactivate'
        ? t.reactivateDialog
        : t.obsoleteDialog;
  const closeTransition = () => {
    setTransition(null);
    obsolete.reset();
    reactivate.reset();
    discard.reset();
  };

  const save = () => {
    const found = validateDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const failed = draft.steps.find((step) => stepInvalid(step, found));
      if (failed !== undefined) onStepChange(failed.stepCode);
      return;
    }
    if (template === null) create.write({ source: draft });
    else update.write({ id: template.inspectionSheetTemplateId, source: draft });
  };

  const setStep = (next: StepDraft) =>
    patch({ steps: draft.steps.map((step) => (step.stepCode === next.stepCode ? next : step)) });

  const currentStep =
    draft.steps.find((step) => step.stepCode === stepCode) ??
    draft.steps.find((step) => step.enabled) ??
    draft.steps[0]!;

  return (
    <section className="pane inspection-sheet-template-editor" aria-label={t.editor.newHeading}>
      <div className="inspection-standard-plan-head-card">
        <div className="inspection-standard-plan-head">
          <div className="inspection-standard-plan-chips">
            <h2 className="pane-title">
              {template === null ? t.editor.newHeading : t.editor.detailTitle}
            </h2>
          </div>
          <div className="inspection-standard-plan-head-actions">
            {!readOnly && (
              <Button
                variant="outlined"
                leadingIcon={<Icon name="edit" size={18} />}
                onClick={() => setIsBasicOpen(true)}
              >
                {t.editor.editBasic}
              </Button>
            )}
          </div>
        </div>
        <dl className="inspection-standard-facts-line inspection-sheet-template-facts">
          {[
            { label: t.editor.templateCode, value: draft.templateCode || '-' },
            { label: t.editor.templateName, value: draft.templateName || '-' },
            { label: t.editor.subjectItemCode, value: splitLabel(draft.itemLabel)[0] || '—' },
            { label: t.editor.subjectItemName, value: splitLabel(draft.itemLabel)[1] || '—' },
            {
              label: t.editor.businessUnit,
              value:
                draft.businessUnitId === null
                  ? '—'
                  : (businessUnitNames.get(draft.businessUnitId) ?? String(draft.businessUnitId)),
            },
            {
              label: t.editor.layout,
              value: t.layouts[draft.formLayoutCode] ?? draft.formLayoutCode,
            },
          ].map((fact) => (
            <div key={fact.label}>
              <dt className="field-label">{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {template !== null && (
        <div className="inspection-standard-version-bar">
          <div className="inspection-standard-version-bar-row">
            <div className="field-cell wide-select">
              <label className="field-label" htmlFor={ids.version}>
                {t.versionBar.label}
              </label>
              <Select
                id={ids.version}
                options={sortedVersions.map((version) => ({
                  value: String(version.inspectionSheetTemplateId),
                  label: t.editor.versionChip(version.templateVersion),
                }))}
                value={String(template.inspectionSheetTemplateId)}
                disabled={sortedVersions.length < 2 || onSelectVersion === undefined}
                onChange={(value) => onSelectVersion?.(Number(value))}
              />
            </div>
            <TemplateStatusChip statusCode={template.statusCode} />
            <Button variant="outlined" onClick={() => setIsVersionListOpen(true)}>
              {t.versionBar.openList}
            </Button>
            {sortedVersions.length > 1 && (
              <Button variant="outlined" onClick={() => setIsCompareOpen(true)}>
                {t.versionBar.compare}
              </Button>
            )}
            {(history.data?.items.length ?? 0) > 0 && (
              <Button variant="outlined" onClick={() => setIsHistoryOpen(true)}>
                {t.editor.history}
              </Button>
            )}
            <div className="inspection-standard-version-actions">
              {!readOnly && (
                <Button
                  variant="outlined"
                  disabled={saving}
                  onClick={() => setTransition('discard')}
                >
                  {t.editor.discard}
                </Button>
              )}
              {template.statusCode === 'CONFIRMED' && (
                <Button
                  variant="outlined"
                  disabled={saving}
                  onClick={() => setTransition('obsolete')}
                >
                  {t.editor.obsolete}
                </Button>
              )}
              {template.statusCode === 'OBSOLETE' && (
                <Button
                  variant="outlined"
                  disabled={saving}
                  onClick={() => setTransition('reactivate')}
                >
                  {t.editor.reactivate}
                </Button>
              )}
              <Button
                variant="outlined"
                leadingIcon={<Icon name="content_copy" size={18} />}
                disabled={saving}
                onClick={() => setIsCopyOpen(true)}
              >
                {t.editor.copyToModel}
              </Button>
              {!readOnly && (
                <Button disabled={saving || dirty} onClick={() => setConfirming(true)}>
                  {t.editor.confirm}
                </Button>
              )}
              {readOnly && draftVersion === null && (
                <Button
                  leadingIcon={<Icon name="add" size={18} />}
                  disabled={saving}
                  loading={create.isSaving}
                  onClick={() =>
                    draft.templateName.trim() === ''
                      ? setIsRevisionCodeOpen(true)
                      : create.write({
                          source: {
                            ...draft,
                            itemId: template.itemId,
                            businessUnitId: template.businessUnitId,
                          },
                        })
                  }
                >
                  {t.editor.copyAsNew}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {readOnly && (
        <p className="iqc-inspection-action-note" data-tone="info">
          <Icon name="info" size={14} aria-hidden />
          {t.editor.readOnly}
        </p>
      )}
      <SaveErrorBanner
        error={writeError}
        onReload={() => {
          create.reset();
          copy.reset();
          update.reset();
          confirm.reset();
        }}
      />

      <div className="inspection-sheet-template-body">
        <section className="inspection-sheet-template-section">
          <h3 className="pane-subtitle">{t.editor.headerSection}</h3>
          <div className="inspection-sheet-template-grid">
            <div className="inspection-sheet-template-wide">
              <TextField
                fullWidth
                label={t.editor.materialText}
                id={ids.material}
                value={draft.materialText}
                placeholder={t.editor.materialPlaceholder}
                maxLength={500}
                disabled={readOnly}
                onChange={(e) => patch({ materialText: e.target.value })}
              />
            </div>
            <StructureFields
              text={draft.structureText}
              disabled={readOnly}
              onChange={(structureText) => patch({ structureText })}
            />
            {draft.formLayoutCode === 'PP' && (
              <div className="field-cell inspection-sheet-template-check">
                <Checkbox
                  checked={draft.rohsFlag}
                  disabled={readOnly}
                  onChange={(e) => patch({ rohsFlag: e.target.checked })}
                >
                  {t.editor.rohsFlag}
                </Checkbox>
              </div>
            )}
            {draft.formLayoutCode === 'PP' && (
              <>
                <TextField
                  label={t.editor.productNameText}
                  id={pp.name}
                  value={draft.productNameText}
                  maxLength={200}
                  disabled={readOnly}
                  onChange={(e) => patch({ productNameText: e.target.value })}
                />
                <TextField
                  label={t.editor.powerText}
                  id={pp.power}
                  value={draft.powerText}
                  maxLength={200}
                  disabled={readOnly}
                  onChange={(e) => patch({ powerText: e.target.value })}
                />
                <TextField
                  label={t.editor.motorText}
                  id={pp.motor}
                  value={draft.motorText}
                  maxLength={200}
                  disabled={readOnly}
                  onChange={(e) => patch({ motorText: e.target.value })}
                />
              </>
            )}
            <div className="inspection-sheet-template-wide">
              <TextField
                label={t.editor.remarks}
                id={ids.remarks}
                value={draft.remarks}
                placeholder={t.editor.remarksPlaceholder}
                maxLength={500}
                disabled={readOnly}
                fullWidth
                onChange={(e) => patch({ remarks: e.target.value })}
              />
            </div>
          </div>
        </section>

        <section className="inspection-sheet-template-section">
          <h3 className="pane-subtitle">{t.editor.lotSection}</h3>
          <div className="inspection-sheet-template-lots">
            {LOT_SLOTS.map((slot) => {
              const sources = draft.lotSources.filter((source) => source.slotCode === slot);
              return (
                <div className="inspection-sheet-template-lot-row" key={slot}>
                  <span className="inspection-sheet-template-lot-title">{t.slots[slot]}</span>
                  <ul className="inspection-sheet-template-chips">
                    {sources.length === 0 && (
                      <li className="inspection-sheet-template-muted">{t.editor.noLotItem}</li>
                    )}
                    {sources.map((source) => {
                      const [code, name] = splitLabel(source.label);
                      const content = (
                        <span className="inspection-sheet-template-chip" title={source.label}>
                          <strong>{code}</strong>
                          {name && <span className="inspection-sheet-template-muted">{name}</span>}
                        </span>
                      );
                      return (
                        <li key={source.itemId}>
                          {readOnly ? (
                            <Chip size="sm">{content}</Chip>
                          ) : (
                            <Chip
                              size="sm"
                              removeLabel={t.editor.removeLotItem(source.label)}
                              onRemove={() =>
                                patch({
                                  lotSources: draft.lotSources.filter(
                                    (row) =>
                                      !(row.slotCode === slot && row.itemId === source.itemId),
                                  ),
                                })
                              }
                            >
                              {content}
                            </Chip>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {!readOnly && (
                    <div className="inspection-sheet-template-lot-add">
                      <ItemSelect
                        aria-label={t.editor.addLotItem(t.slots[slot] ?? slot)}
                        placeholder={t.editor.addLot}
                        value={null}
                        onItemChange={(item) => {
                          if (
                            draft.lotSources.some(
                              (row) => row.slotCode === slot && row.itemId === item.itemId,
                            )
                          )
                            return;
                          patch({
                            lotSources: [
                              ...draft.lotSources,
                              {
                                slotCode: slot,
                                itemId: item.itemId,
                                label: `${item.itemName} (${item.itemCode})`,
                              },
                            ],
                          });
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="inspection-sheet-template-section">
          <h3 className="pane-subtitle">{t.editor.stepSection}</h3>
          {errors.steps && <p className="field-error">{errors.steps}</p>}
          <div className="inspection-sheet-template-steps">
            <StepList
              steps={readOnly ? draft.steps.filter((step) => step.enabled) : draft.steps}
              selected={currentStep.stepCode}
              isInvalid={(step) => stepInvalid(step, errors)}
              onSelect={onStepChange}
            />
            <StepEditor
              key={currentStep.stepCode}
              step={currentStep}
              readOnly={readOnly}
              errors={errors}
              onChange={setStep}
            />
          </div>
        </section>
      </div>

      <div className="inspection-sheet-template-actions">
        <Button variant="outlined" onClick={onClose}>
          {t.editor.close}
        </Button>
        {!readOnly && (
          <Button disabled={saving} loading={create.isSaving || update.isSaving} onClick={save}>
            {t.editor.save}
          </Button>
        )}
      </div>

      {confirming && template !== null && (
        <Dialog
          className="dialog-icon-check"
          open
          onClose={() => setConfirming(false)}
          title={t.confirmDialog.title}
          showCloseButton={false}
          footer={
            <>
              <Button variant="outlined" onClick={() => setConfirming(false)}>
                {messages.common.cancel}
              </Button>
              <Button
                disabled={confirm.isSaving}
                loading={confirm.isSaving}
                onClick={() => confirm.write({ id: template.inspectionSheetTemplateId })}
              >
                {t.confirmDialog.ok}
              </Button>
            </>
          }
        >
          <p>{t.confirmDialog.body(template.itemCode, template.templateVersion)}</p>
        </Dialog>
      )}

      {transition !== null && template !== null && (
        <Dialog
          className={
            transition === 'discard'
              ? 'dialog-icon-delete'
              : transition === 'reactivate'
                ? 'dialog-icon-restart'
                : 'dialog-icon-block'
          }
          open
          onClose={closeTransition}
          title={transitionText.title}
          closeOnBackdropClick={false}
          showCloseButton={false}
          footer={
            <>
              <Button variant="outlined" disabled={saving} onClick={closeTransition}>
                {messages.common.cancel}
              </Button>
              <Button
                disabled={saving}
                loading={saving}
                onClick={() => transitionWrite.write({ id: template.inspectionSheetTemplateId })}
              >
                {transitionText.ok}
              </Button>
            </>
          }
        >
          <SaveErrorBanner error={transitionWrite.error} onReload={closeTransition} />
          <p>{transitionText.body(template.itemCode, template.templateVersion)}</p>
        </Dialog>
      )}

      {isHistoryOpen && template !== null && (
        <TemplateHistoryDialog
          events={history.data?.items}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}

      {isCopyOpen && template !== null && (
        <TemplateBasicDialog
          title={t.editor.copyHeading}
          initial={{
            templateCode: '',
            templateName: '',
            itemId: null,
            itemLabel: '',
            businessUnitId: template.businessUnitId,
            formLayoutCode: template.formLayoutCode,
          }}
          businessUnitIds={businessUnitIds}
          businessUnitNames={businessUnitNames}
          onCancel={() => setIsCopyOpen(false)}
          onConfirm={(basics) => {
            setIsCopyOpen(false);
            const saved = toDraft(template);
            copy.write({
              source: {
                ...saved,
                ...basics,
                steps:
                  basics.formLayoutCode === saved.formLayoutCode
                    ? saved.steps
                    : layoutSteps(basics.formLayoutCode, saved.steps),
              },
            });
          }}
        />
      )}

      {isRevisionCodeOpen && template !== null && (
        <TemplateBasicDialog
          title={t.editor.codeHeading}
          part="code"
          initial={{
            templateCode: draft.templateCode,
            templateName: draft.templateName,
            itemId: template.itemId,
            itemLabel: draft.itemLabel,
            businessUnitId: template.businessUnitId,
            formLayoutCode: template.formLayoutCode,
          }}
          businessUnitIds={businessUnitIds}
          businessUnitNames={businessUnitNames}
          onCancel={() => setIsRevisionCodeOpen(false)}
          onConfirm={({ templateCode, templateName }) => {
            setIsRevisionCodeOpen(false);
            create.write({
              source: {
                ...draft,
                templateCode,
                templateName,
                itemId: template.itemId,
                businessUnitId: template.businessUnitId,
              },
            });
          }}
        />
      )}

      {isBasicOpen && (
        <TemplateBasicDialog
          {...(template === null ? {} : { title: t.editor.codeHeading, part: 'code' as const })}
          initial={{
            templateCode: draft.templateCode,
            templateName: draft.templateName,
            itemId: draft.itemId,
            itemLabel: draft.itemLabel,
            businessUnitId: draft.businessUnitId,
            formLayoutCode: draft.formLayoutCode,
          }}
          businessUnitIds={businessUnitIds}
          businessUnitNames={businessUnitNames}
          onCancel={() => setIsBasicOpen(false)}
          onConfirm={(basics) => {
            setIsBasicOpen(false);
            patch({
              ...basics,
              steps:
                basics.formLayoutCode === draft.formLayoutCode
                  ? draft.steps
                  : layoutSteps(basics.formLayoutCode, draft.steps),
            });
            setErrors((prev) => ({ ...prev, item: '' }));
          }}
        />
      )}

      {isVersionListOpen && template !== null && (
        <TemplateVersionListDialog
          versions={sortedVersions}
          selectedId={template.inspectionSheetTemplateId}
          draftVersion={draftVersion}
          onSelect={(id) => {
            setIsVersionListOpen(false);
            if (id !== template.inspectionSheetTemplateId) onSelectVersion?.(id);
          }}
          onClose={() => setIsVersionListOpen(false)}
        />
      )}

      {isCompareOpen && template !== null && sortedVersions.length > 1 && (
        <TemplateVersionCompareDialog
          versions={sortedVersions}
          initialTargetId={template.inspectionSheetTemplateId}
          initialBaseId={
            (sortedVersions.find((version) => version.templateVersion < template.templateVersion) ??
              sortedVersions.find(
                (version) =>
                  version.inspectionSheetTemplateId !== template.inspectionSheetTemplateId,
              ))!.inspectionSheetTemplateId
          }
          onClose={() => setIsCompareOpen(false)}
        />
      )}
    </section>
  );
};
