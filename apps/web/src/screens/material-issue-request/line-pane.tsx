import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { countOutsideBomLines } from './bom-origin';
import { LineTable, type LineTableProps } from './line-table';
import type { LookupSource } from '../../patterns/lookup-display';
import type { ItemLookupResult, LookupResult } from './lookups';
import type { MaterialIssueLineDraft, SelectOption } from './types';

const t = messages.materialIssueRequest;

export interface LinePaneProps {
  rows: MaterialIssueLineDraft[];
  errors: Record<string, string>;
  itemLookup: ItemLookupResult;
  itemNameSources: ReadonlyMap<string, LookupSource>;
  uomLookup: LookupResult;
  uomOptions: SelectOption[];
  isLocked: boolean;
  isLoadingShortage: boolean;
  shortageErrorBanner: ReactNode;
  linesError?: string;
  onLoadShortage: () => void;
  onAddLine: () => void;
  onPatchLine: (key: string, patch: Partial<Omit<MaterialIssueLineDraft, 'key'>>) => void;
  onRemoveLine: (key: string) => void;
  sourceOf?: LineTableProps['sourceOf'];
  isBomEmpty?: boolean;
  aside?: ReactNode;
}

export const LinePane = ({
  rows,
  errors,
  itemLookup,
  itemNameSources,
  uomLookup,
  uomOptions,
  isLocked,
  isLoadingShortage,
  shortageErrorBanner,
  linesError,
  onLoadShortage,
  onAddLine,
  onPatchLine,
  onRemoveLine,
  sourceOf,
  isBomEmpty = false,
  aside,
}: LinePaneProps) => {
  const outsideBomCount = countOutsideBomLines(rows);
  const linesErrorId = useId();

  return (
    <section
      className="pane material-issue-request-pane"
      aria-label={t.panes.lines}
      aria-describedby={linesError === undefined ? undefined : linesErrorId}
    >
      <div className="material-issue-request-pane-heading">
        <h2 className="pane-title">{t.panes.lines}</h2>
        {aside}
        <span className="material-issue-request-pane-actions">
          <Button
            variant="outlined"
            size="sm"
            disabled={isLocked || isLoadingShortage}
            onClick={onLoadShortage}
          >
            {t.actions.loadShortage}
          </Button>
          <Button variant="outlined" size="sm" disabled={isLocked} onClick={onAddLine}>
            {t.actions.addLine}
          </Button>
        </span>
      </div>

      {shortageErrorBanner}

      {linesError !== undefined && (
        <span id={linesErrorId} className="field-error">
          {linesError}
        </span>
      )}

      {isLoadingShortage ? (
        <div role="status" aria-label={t.loading.shortage}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <LineTable
          rows={rows}
          errors={errors}
          itemLookup={itemLookup}
          itemNameSources={itemNameSources}
          uomLookup={uomLookup}
          uomOptions={uomOptions}
          isLocked={isLocked}
          onPatch={onPatchLine}
          onRemove={onRemoveLine}
          isBomEmpty={isBomEmpty}
          {...(sourceOf === undefined ? {} : { sourceOf })}
        />
      )}

      {outsideBomCount > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={t.warnings.outsideBomTitle}>
            {t.warnings.outsideBomCount(outsideBomCount)}
          </AlertBanner>
        </div>
      )}
    </section>
  );
};
