import { messages } from '@omf-mes/i18n';

import type { StatusWord } from '../../patterns/status-words';

export interface CodeOption {
  value: string;
  label: string;
}

export const SOURCE_CODES = ['RETURN', 'PRODUCT'] as const;
export type SourceCode = (typeof SOURCE_CODES)[number];

export const isSourceCode = (value: string): value is SourceCode =>
  (SOURCE_CODES as readonly string[]).includes(value);

export const sourceCodeOptions = (): CodeOption[] =>
  SOURCE_CODES.map((code) => ({
    value: code,
    label: messages.dispositionRequest.values.sourceCode[code],
  }));

export const sourceCodeLabel = (code: string): string =>
  isSourceCode(code) ? messages.dispositionRequest.values.sourceCode[code] : code;

export const STAGES = ['NONE', 'NOT_REQUESTED', 'PENDING_DECISION', 'DECIDED'] as const;
export type Stage = (typeof STAGES)[number];

export const isStage = (value: string): value is Stage =>
  (STAGES as readonly string[]).includes(value);

export const stageOptions = (): CodeOption[] =>
  STAGES.map((stage) => ({ value: stage, label: messages.dispositionRequest.values.stage[stage] }));

export const stageOf = (statusCode: string | null | undefined): Stage | null => {
  if (statusCode === null || statusCode === undefined) return 'NONE';
  return isStage(statusCode) && statusCode !== 'NONE' ? statusCode : null;
};

export const stageLabel = (stage: Stage | null, rawCode: string | null | undefined): string =>
  stage === null ? (rawCode ?? '') : messages.dispositionRequest.values.stage[stage];

export const DISPOSITION_TYPE_CODES = ['REWORK', 'SCRAP', 'NORMAL', 'SORT', 'CONCESSION'] as const;
export type DispositionTypeCode = (typeof DISPOSITION_TYPE_CODES)[number];

export const DISPOSITION_TYPE_WORDS: Record<DispositionTypeCode, StatusWord> = {
  REWORK: 'Rework',
  SCRAP: 'Scrap',
  NORMAL: 'OK',
  SORT: 'Sort',
  CONCESSION: 'Waiver',
};

export const dispositionTypeLabel = (code: string): string =>
  (DISPOSITION_TYPE_CODES as readonly string[]).includes(code)
    ? messages.dispositionRequest.values.dispositionType[code as DispositionTypeCode]
    : code;

export const stageTone = (stage: Stage | null): 'idle' | 'warning' | 'info' | 'success' => {
  switch (stage) {
    case 'NOT_REQUESTED':
      return 'warning';
    case 'PENDING_DECISION':
      return 'info';
    case 'DECIDED':
      return 'success';
    case 'NONE':
    case null:
      return 'idle';
  }
};

export const FOLLOW_UP_CODES = ['NOT_STARTED', 'PARTIAL', 'COMPLETED'] as const;
export type FollowUpCode = (typeof FOLLOW_UP_CODES)[number];

export const FOLLOW_UP_WORDS: Record<FollowUpCode, StatusWord> = {
  NOT_STARTED: 'Wait',
  PARTIAL: 'Active',
  COMPLETED: 'Done',
};

export const followUpLabel = (code: string): string =>
  (FOLLOW_UP_CODES as readonly string[]).includes(code)
    ? messages.dispositionRequest.values.followUp[code as FollowUpCode]
    : code;

export const SEVERITY_CODE_GROUP = 'NONCONFORMANCE_SEVERITY';

export const DESCRIPTION_SHORT_THRESHOLD = 10;
