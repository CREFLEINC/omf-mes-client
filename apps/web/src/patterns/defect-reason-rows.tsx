import { AlertBanner, Button, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import {
  flattenGroups,
  groupPlanDefectCodes,
  useActiveDefectGroups,
  type DefectGroup,
} from './defect-code-groups';
import { runRequest } from './request';
import { Select } from './select';

const t = messages.defectReason;

export interface DefectRowDraft {
  key: string;
  defectCodeId: string;
  qty: string;
  description: string;
}

export interface DefectReasonInput {
  defectCodeId: number;
  defectQty: number;
  defectDescription?: string;
}

let rowSeq = 0;
const nextKey = (): string => {
  rowSeq += 1;
  return `defect-row-${String(rowSeq)}`;
};

export const emptyDefectRow = (): DefectRowDraft => ({
  key: nextKey(),
  defectCodeId: '',
  qty: '',
  description: '',
});

export const toDefectRows = (
  defects:
    | readonly { defectCodeId: number; defectQty: number; defectDescription?: string | null }[]
    | undefined,
): DefectRowDraft[] =>
  (defects ?? []).map((defect) => ({
    key: nextKey(),
    defectCodeId: String(defect.defectCodeId),
    qty: String(defect.defectQty),
    description: defect.defectDescription ?? '',
  }));

const qtyOf = (text: string): number | null => {
  const value = Number(text.trim());
  return text.trim() === '' || !Number.isFinite(value) || value <= 0 ? null : value;
};

export const toDefectInputs = (rows: readonly DefectRowDraft[]): DefectReasonInput[] =>
  rows.flatMap((row) => {
    const qty = qtyOf(row.qty);
    if (row.defectCodeId === '' || qty === null) return [];
    const description = row.description.trim();
    return [
      {
        defectCodeId: Number(row.defectCodeId),
        defectQty: qty,
        ...(description === '' ? {} : { defectDescription: description }),
      },
    ];
  });

export const hasIncompleteDefectRow = (rows: readonly DefectRowDraft[]): boolean =>
  rows.some((row) => {
    const touched =
      row.defectCodeId !== '' || row.qty.trim() !== '' || row.description.trim() !== '';
    return touched && (row.defectCodeId === '' || qtyOf(row.qty) === null);
  });

export const sameDefectRows = (
  a: readonly DefectRowDraft[],
  b: readonly DefectRowDraft[],
): boolean =>
  JSON.stringify(toDefectInputs(a)) === JSON.stringify(toDefectInputs(b)) &&
  hasIncompleteDefectRow(a) === hasIncompleteDefectRow(b);

export interface DefectChoices {
  groups: DefectGroup[] | undefined;
  notice: string | null;
  isError: boolean;
  refetch: () => void;
}

export const useDefectChoices = (planVersionId: number | null, enabled = true): DefectChoices => {
  const { client } = useApiClient();
  const planList = useQuery({
    queryKey: ['defect-codes', 'plan-version', planVersionId ?? 0] as const,
    enabled: enabled && planVersionId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: planVersionId ?? 0 } },
          signal,
        }),
      ).then((response) => groupPlanDefectCodes(response.defectCodes ?? [], true)),
  });
  const planGroups = planList.data;
  const useMaster =
    enabled && (planVersionId === null || (planGroups !== undefined && planGroups.length === 0));
  const master = useActiveDefectGroups(useMaster);

  if (planVersionId !== null && planGroups !== undefined && planGroups.length > 0) {
    return {
      groups: planGroups,
      notice: null,
      isError: false,
      refetch: () => void planList.refetch(),
    };
  }
  return {
    groups: useMaster ? master.data : undefined,
    notice: planVersionId === null ? t.noPlan : t.emptyList,
    isError: planList.isError || master.isError,
    refetch: () => {
      void planList.refetch();
      void master.refetch();
    },
  };
};

export interface DefectReasonRowsProps {
  choices: DefectChoices;
  rows: readonly DefectRowDraft[];
  onChange: (rows: DefectRowDraft[]) => void;
  disabled?: boolean;
  uomCode?: string;
  title?: string;
}

export const DefectReasonRows = ({
  choices,
  rows,
  onChange,
  disabled = false,
  uomCode,
  title = t.title,
}: DefectReasonRowsProps) => {
  const options = flattenGroups(choices.groups ?? []).map((choice) => ({
    value: String(choice.id),
    label: `${choice.name} (${choice.group.name})`,
  }));
  const optionsFor = (row: DefectRowDraft) =>
    row.defectCodeId === '' || options.some((option) => option.value === row.defectCodeId)
      ? options
      : [...options, { value: row.defectCodeId, label: `#${row.defectCodeId}` }];
  const patch = (key: string, next: Partial<DefectRowDraft>): void =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...next } : row)));
  const incomplete = hasIncompleteDefectRow(rows);

  return (
    <div className="defect-reason">
      <div className="defect-reason-head">
        <h4>{title}</h4>
        {choices.notice !== null && choices.groups !== undefined && (
          <span className="defect-reason-notice" role="status">
            <Icon name="info" size={16} aria-hidden />
            {choices.notice}
          </span>
        )}
        <Button
          variant="outlined"
          size="sm"
          className="defect-reason-add"
          leadingIcon={<Icon name="add" />}
          disabled={disabled || choices.groups === undefined}
          onClick={() => onChange([...rows, emptyDefectRow()])}
        >
          {t.add}
        </Button>
      </div>
      {choices.isError && (
        <AlertBanner variant="error">
          {t.loadFailed}{' '}
          <Button variant="text" size="sm" onClick={choices.refetch}>
            {messages.common.retry}
          </Button>
        </AlertBanner>
      )}
      {rows.length > 0 && (
        <div className="defect-reason-rows" role="group" aria-label={title}>
          {rows.map((row, index) => (
            <div key={row.key} className="defect-reason-row">
              <Select
                aria-label={t.code}
                placeholder={t.codePlaceholder}
                options={optionsFor(row)}
                value={row.defectCodeId}
                disabled={disabled}
                onChange={(value) => patch(row.key, { defectCodeId: value })}
              />
              <TextField
                aria-label={t.qty}
                inputMode="decimal"
                value={row.qty}
                disabled={disabled}
                containerClassName="defect-reason-qty"
                trailingIcon={
                  uomCode === undefined || uomCode === '' ? undefined : (
                    <span className="defect-reason-uom">{uomCode}</span>
                  )
                }
                onChange={(event) => patch(row.key, { qty: event.target.value })}
              />
              <TextField
                aria-label={t.description}
                placeholder={t.descriptionPlaceholder}
                value={row.description}
                maxLength={500}
                disabled={disabled}
                onChange={(event) => patch(row.key, { description: event.target.value })}
              />
              <IconButton
                icon="delete"
                aria-label={t.remove(index + 1)}
                disabled={disabled}
                onClick={() => onChange(rows.filter((each) => each.key !== row.key))}
              />
            </div>
          ))}
        </div>
      )}
      {incomplete && (
        <p className="field-error" role="alert">
          {t.incomplete}
        </p>
      )}
    </div>
  );
};
