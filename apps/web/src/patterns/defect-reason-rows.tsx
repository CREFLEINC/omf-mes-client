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

/** 불합격 사유 한 줄의 입력 값 — 입력 중에는 글자로 둔다. */
export interface DefectRowDraft {
  key: string;
  defectCodeId: string;
  qty: string;
  description: string;
}

/** 저장 본문 한 줄(IQC · 출하 OQC 의 `defects[]`). */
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

/** 저장된 불량 기록을 입력 줄로 — 다시 열었을 때 채운다. */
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

/** 빈 줄은 빼고 저장 본문으로. */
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

/** 코드 · 수량 중 하나만 적은 줄이 있는가 — 저장을 막고 알린다(서버도 수량 0 초과 · 코드 필수). */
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

/** 고를 불량코드 — 기준 목록(사용 중인 것)이 있으면 그것, 없으면 전체와 그 까닭. */
export interface DefectChoices {
  groups: DefectGroup[] | undefined;
  /** 전체로 대신한 까닭 — 기준 목록을 쓰면 `null`. */
  notice: string | null;
  isError: boolean;
  refetch: () => void;
}

/**
 * 의뢰의 검사 기준 버전으로 불량코드 목록을 고른다(사용자 결정 2026-12-09 · 서버 #1278) — 버전 상세의 `defectCodes` 는
 * 그 버전이 속한 기준의 목록이다. 기준이 없거나 목록이 비면 사용 중인 상세 코드 전체로 대신하고 안내 한 줄을 낸다.
 */
export const useDefectChoices = (planVersionId: number | null, enabled = true): DefectChoices => {
  const { client } = useApiClient();
  const planList = useQuery({
    queryKey: ['defect-codes', 'plan-version', planVersionId ?? 0] as const,
    enabled: enabled && planVersionId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-plan-versions/{inspectionPlanVersionId}', {
          params: { path: { inspectionPlanVersionId: planVersionId ?? 0 } },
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
  /** 수량 칸 뒤 단위(EA 등) */
  uomCode?: string;
}

/**
 * 불합격 사유 줄 — 불량코드(검색해 고름) · 수량 · 내용. 줄은 [+ 불량]으로 더하고 휴지통으로 지운다.
 * 불합격 판정일 때만 부르는 쪽이 띄운다. 수량 합계는 불합격 수량과 맞추지 않는다(발견한 불량 개수).
 */
export const DefectReasonRows = ({
  choices,
  rows,
  onChange,
  disabled = false,
  uomCode,
}: DefectReasonRowsProps) => {
  const options = flattenGroups(choices.groups ?? []).map((choice) => ({
    value: String(choice.id),
    label: `${choice.name} (${choice.group.name})`,
  }));
  /* 기준 목록에서 빠진 코드로 저장된 줄도 이름이 보이게 — 고른 값이 선택지에 없으면 번호로 남긴다. */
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
        <h4>{t.title}</h4>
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
        <div className="defect-reason-rows" role="group" aria-label={t.title}>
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
