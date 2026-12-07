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

/** 운영 조건 표의 예/아니오 — 기본 생략 · 사용 유무는 Y / N 으로 적는다(사용자 지시 2026-12-07). */
const YES = 'Y';
const NO = 'N';
const yn = (value: boolean): string => (value ? YES : NO);

/** 고른 검사 수준 · 사유. 고르지 않았으면(지금 수준 그대로) `null`. */
export interface LevelDraft {
  itemId: number;
  level: InspectionLevelCode;
  reason: string;
}

export interface PlanConditionArgs {
  /** IQC 기준이고 품목이 있으면 그 품목 — 검사 수준 칸을 둔다(omf-all-around#357). */
  levelItemId: number | null;
  onLevelHistory: () => void;
  defaultSkip: boolean;
  isActive: boolean;
  /** RoHS 대상(#1265) — `null` 이면 서버가 아직 싣지 않아 칸을 두지 않는다. */
  rohsFlag: boolean | null;
  /** 사용 유무 칸 안 「사용 중지」 · 「다시 사용」(안 S2). 고치는 중이면 넘기지 않는다 — 단추가 서지 않는다. */
  onToggleActive?: () => void;
  isTogglingActive?: boolean;
  /** 버전 [수정] 중 — 검사 수준 · 기본 생략이 입력 칸이 된다. */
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

/**
 * 운영 조건 기준 칸 — 기본 생략 · 사용 유무 · RoHS 가 첫 줄, 검사 수준(IQC · 품목)은 화면이 검사 조건 · 시료 수 뒤로 보낸다(사용자 지시 2026-12-07). 기준 단위 값이라 버전과
 * 따로 저장된다 — 버전 [수정]에서 함께 고치고 [임시 저장]이 기준 수정 요청으로 보낸다. 검사 수준을 바꾸면 사유 칸(선택)이 한 줄 더 선다.
 */
export const planConditionCells = ({
  levelItemId,
  onLevelHistory,
  defaultSkip,
  isActive,
  rohsFlag,
  onToggleActive,
  isTogglingActive = false,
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
                    /* 미지정 품목만 「미지정」을 둔다 — 지정한 수준을 없애는 길은 없다(서버에 삭제가 없다). */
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
                  {/* 종전 「검사 수준 변경 이력」 탭(#357) — 칸 옆 글 단추로 창을 연다. */}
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
      valueClassName: 'inspection-standard-active-fact',
      value: (
        <>
          <span>{yn(isActive)}</span>
          {/* 바꾸는 값 바로 옆 글 단추(사용자 결정 2026-12-07 안 S2). 확인 창을 거친다. */}
          {onToggleActive !== undefined && (
            <Button
              variant="text"
              size="sm"
              className={`inspection-standard-active-toggle${isActive ? ' is-stop' : ''}`}
              disabled={isTogglingActive}
              onClick={onToggleActive}
            >
              {isActive ? messages.common.deactivate : t.actions.reactivate}
            </Button>
          )}
        </>
      ),
    },
    /* RoHS Y/N(사용자 결정 2026-12-07, 기본 Y) — 사용 유무 다음, 검사 조건 앞. */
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
  /** 첫 줄(검사 수준 · 기본 생략 · 사용 유무) 다음에 버전의 판정 수 · AQL 칸 */
  cells: DetailHeadCell[];
  /** 칸이 입력이 되었는가 — 버전 [수정] 중 */
  isEditing: boolean;
  /** 저장 실패 알림 */
  banner?: ReactNode;
  /** 칸 오류 문구 — 표 안이 아니라 표 위 알림 한 곳에(사용자 지시 2026-12-07). */
  errorLines?: { key: string; text: string }[];
  /** 구획의 접근 이름 — 버전 수정 중이면 「버전 정보」(입력 칸 묶음), 아니면 「운영 조건」 */
  ariaLabel?: string;
}

/**
 * 「운영 조건」 — 종전 「검사 조건」을 넓혔다(사용자 결정 2026-12-07): 검사 수준 · 기본 생략 · 사용 유무 + 판정 수 · AQL.
 * 이름 | 값 표(공용 `DetailHead`), 세 칸씩 한 줄.
 */
export const OperatingConditions = ({
  cells,
  isEditing,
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
