import { AlertBanner, SkeletonText, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import type { CodeOption } from './options';
import {
  appliedRatio,
  cavityMismatch,
  cavityOf,
  matchedScopeText,
  parseQuantity,
  shotCount,
} from './preview';
import { SelectField } from './select-field';
import type { Mold, OperationPolicyEffective } from './types';

const t = messages.shotConversion.preview;

interface ReadOnlyRowProps {
  label: string;
  value: string;
  note?: string;
  info?: string;
}

const ReadOnlyRow = ({ label, value, note, info }: ReadOnlyRowProps) => {
  const labelId = useId();
  const labelNode = (
    <span className="field-label" id={labelId}>
      {label}
    </span>
  );

  return (
    <div className="field-cell">
      {info === undefined ? (
        labelNode
      ) : (
        <span className="info-label">
          {labelNode}
          <InfoTip text={info} />
        </span>
      )}
      <p aria-labelledby={labelId}>{value}</p>
      {note !== undefined && <span className="field-note">{note}</span>}
    </div>
  );
};

export interface PreviewPaneProps {
  toolId: string;
  onChangeTool: (toolId: string) => void;
  itemId: string;
  onChangeItem: (itemId: string) => void;
  processId: string;
  onChangeProcess: (processId: string) => void;
  quantity: string;
  onChangeQuantity: (quantity: string) => void;
  toolOptions: CodeOption[];
  processOptions: CodeOption[];
  tool: Mold | null;
  effective: OperationPolicyEffective | null;
  isLoading: boolean;
  isError: boolean;
}

export const PreviewPane = ({
  toolId,
  onChangeTool,
  itemId,
  onChangeItem,
  processId,
  onChangeProcess,
  quantity,
  onChangeQuantity,
  toolOptions,
  processOptions,
  tool,
  effective,
  isLoading,
  isError,
}: PreviewPaneProps) => {
  const ratio = appliedRatio(effective);
  const cavity = cavityOf(tool);
  const parsedQuantity = parseQuantity(quantity);
  const shots = shotCount(parsedQuantity, ratio);
  const mismatch = cavityMismatch(cavity, ratio);
  const matched = matchedScopeText(effective);

  const result = (): ReactNode => {
    if (toolId === '' && itemId === '' && processId === '') {
      return (
        <div className="form-grid-full">
          <p className="dialog-lead">{messages.shotConversion.board.previewNeedsInput}</p>
        </div>
      );
    }

    if (isError) {
      return (
        <div className="form-grid-full">
          <div className="banner-slot">
            <AlertBanner variant="error">{t.loadFailed}</AlertBanner>
          </div>
        </div>
      );
    }

    if (isLoading) {
      return (
        <div className="form-grid-full" role="status" aria-label={t.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    if (ratio === null) {
      return (
        <div className="form-grid-full">
          <div className="banner-slot">
            <AlertBanner variant="warning" title={t.unresolvedTitle}>
              {t.unresolved}
            </AlertBanner>
          </div>
        </div>
      );
    }

    return (
      <>
        <ReadOnlyRow
          label={t.ratioLabel}
          value={String(ratio)}
          note={matched === null ? undefined : t.matchedBy(matched)}
        />
        <ReadOnlyRow
          label={t.cavityLabel}
          value={cavity === null ? t.cavityNeedsTool : String(cavity)}
          info={cavity === null ? undefined : t.cavitySource}
        />

        {mismatch !== null && (
          <div className="form-grid-full">
            <div className="banner-slot">
              <AlertBanner variant="warning">{mismatch}</AlertBanner>
            </div>
          </div>
        )}

        {shots === null ? (
          <div className="form-grid-full">
            <p className="dialog-lead">
              {parsedQuantity === null && quantity.trim() !== ''
                ? t.quantityNumber
                : t.needsQuantity}
            </p>
          </div>
        ) : (
          <ReadOnlyRow
            label={t.shotLabel}
            value={t.shotCount(shots)}
            note={`${t.formula(parsedQuantity ?? 0, ratio, shots)}${
              cavity === null ? '' : ` · ${t.cavityNote(cavity)}`
            }`}
          />
        )}
      </>
    );
  };

  return (
    <>
      <div className="form-grid shot-conversion-preview-grid">
        <SelectField
          label={t.toolLabel}
          options={toolOptions}
          value={toolId}
          onChange={onChangeTool}
          placeholder={t.toolPlaceholder}
        />
        <SelectField
          label={t.itemLabel}
          options={[{ value: '', label: t.anyScope }]}
          searchItems
          value={itemId}
          onChange={onChangeItem}
        />
        <SelectField
          label={t.processLabel}
          options={[{ value: '', label: t.anyScope }, ...processOptions]}
          value={processId}
          onChange={onChangeProcess}
        />
        <TextField
          label={t.quantityLabel}
          value={quantity}
          onChange={(event) => onChangeQuantity(event.target.value)}
          placeholder={t.quantityPlaceholder}
        />

        {result()}
      </div>
    </>
  );
};
