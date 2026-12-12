import { AlertBanner, Button, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { Select } from '../../patterns/select';
import { LEVEL_CODES } from '../inspection-level/level-dialog';
import { ItemLevelFact } from './item-level-fact';

type ItemInspectionLevel = components['schemas']['ItemInspectionLevel'];
export type InspectionLevelCode = ItemInspectionLevel['inspectionLevelCode'];

const t = messages.inspectionStandard;
const levelNames = messages.inspectionLevel.levels;

const YES = 'Y';
const NO = 'N';
const yn = (value: boolean): string => (value ? YES : NO);

export interface LevelDraft {
  itemId: number;
  level: InspectionLevelCode;
  reason: string;
}

export interface PlanConditionArgs {
  levelItemId: number | null;
  onLevelHistory: () => void;
  defaultSkip: boolean;
  isActive: boolean;
  rohsFlag: boolean | null;
  edit?: {
    level: {
      current: ItemInspectionLevel | null;
      status: 'pending' | 'error' | 'ready';
      canEdit: boolean;
      draft: LevelDraft | null;
      onChange: (next: LevelDraft | null) => void;
    } | null;
    onDefaultSkip: (value: boolean) => void;
    onRohs: (value: boolean) => void;
    fieldErrors: Record<string, string>;
  };
}

export const planConditionCells = ({
  levelItemId,
  onLevelHistory,
  defaultSkip,
  isActive,
  rohsFlag,
  edit,
}: PlanConditionArgs): DetailHeadCell[] => {
  const level = edit?.level ?? null;
  const currentCode = level?.current?.inspectionLevelCode ?? '';
  const levelValue = level?.draft?.level ?? currentCode;
  const levelChanged = level?.draft != null && level.draft.level !== currentCode;

  const levelCell: DetailHeadCell[] =
    levelItemId === null
      ? []
      : [
          {
            key: 'level',
            label: t.itemLevel.label,
            valueClassName: 'inspection-standard-conditions-inputs',
            value:
              level !== null && level.status === 'ready' && level.canEdit ? (
                <Select
                  size="sm"
                  aria-label={t.itemLevel.label}
                  options={[
                    ...(currentCode === '' ? [{ value: '', label: t.itemLevel.unset }] : []),
                    ...LEVEL_CODES.map((code) => ({
                      value: code,
                      label: levelNames[code] ?? code,
                    })),
                  ]}
                  value={levelValue}
                  invalid={edit?.fieldErrors.inspectionLevelCode !== undefined}
                  onChange={(next) =>
                    level.onChange(
                      next === '' || next === currentCode
                        ? null
                        : {
                            itemId: levelItemId,
                            level: next as InspectionLevelCode,
                            reason: level.draft?.reason ?? '',
                          },
                    )
                  }
                />
              ) : (
                <>
                  <ItemLevelFact key={levelItemId} itemId={levelItemId} />
                  <Button
                    variant="text"
                    size="sm"
                    className="inspection-standard-level-history"
                    onClick={onLevelHistory}
                  >
                    {t.itemLevel.historyLink}
                  </Button>
                </>
              ),
          },
        ];

  return [
    ...levelCell,
    {
      key: 'defaultSkip',
      label: t.detail.defaultSkipLabel,
      valueClassName: 'inspection-standard-conditions-inputs',
      value:
        edit !== undefined ? (
          <Select
            size="sm"
            aria-label={t.detail.defaultSkipLabel}
            options={[
              { value: YES, label: YES },
              { value: NO, label: NO },
            ]}
            value={yn(defaultSkip)}
            onChange={(next) => edit.onDefaultSkip(next === YES)}
          />
        ) : (
          yn(defaultSkip)
        ),
    },
    {
      key: 'active',
      label: t.detail.activeLabel,
      value: yn(isActive),
    },
    ...(rohsFlag === null
      ? []
      : [
          {
            key: 'rohs',
            label: t.detail.rohsLabel,
            valueClassName: 'inspection-standard-conditions-inputs',
            value:
              edit !== undefined ? (
                <Select
                  size="sm"
                  aria-label={t.detail.rohsLabel}
                  options={[
                    { value: YES, label: YES },
                    { value: NO, label: NO },
                  ]}
                  value={yn(rohsFlag)}
                  onChange={(next) => edit.onRohs(next === YES)}
                />
              ) : (
                yn(rohsFlag)
              ),
          },
        ]),
    ...(levelChanged && level?.draft != null
      ? [
          {
            key: 'levelReason',
            label: t.itemLevel.reason,
            size: 'row' as const,
            valueClassName: 'inspection-standard-conditions-inputs',
            value: (
              <TextField
                size="sm"
                containerClassName="inspection-standard-conditions-wide"
                aria-label={t.itemLevel.reason}
                placeholder={t.itemLevel.reasonPlaceholder}
                value={level.draft.reason}
                maxLength={500}
                onChange={(event) =>
                  level.draft !== null &&
                  level.onChange({ ...level.draft, reason: event.target.value })
                }
              />
            ),
          },
        ]
      : []),
  ];
};

export interface OperatingConditionsProps {
  cells: DetailHeadCell[];
  isEditing: boolean;
  headNote?: ReactNode;
  banner?: ReactNode;
  errorLines?: { key: string; text: string }[];
  ariaLabel?: string;
}

export const OperatingConditions = ({
  cells,
  isEditing,
  headNote,
  banner,
  errorLines = [],
  ariaLabel = t.versionSection.conditionsTitle,
}: OperatingConditionsProps) => (
  <section
    className="detail-section inspection-standard-version-settings-block"
    aria-label={ariaLabel}
  >
    <div className="detail-section-head">
      <h3>{t.versionSection.conditionsTitle}</h3>
      {headNote}
    </div>
    {banner}
    {errorLines.length > 0 && (
      <div className="banner-slot">
        <AlertBanner variant="error">
          {errorLines.map((line) => (
            <div key={line.key}>{line.text}</div>
          ))}
        </AlertBanner>
      </div>
    )}
    <DetailHead
      label={t.versionSection.conditionsTitle}
      className={`inspection-standard-conditions${isEditing ? ' is-editing' : ''}`}
      cells={cells}
    />
  </section>
);
