import type { components } from '@omf-mes/api-client';

/** 상태를 바꿀 LOT 한 줄 — `/quality/lot-statuses` 의 행(잠금 번호 · 수량 · 자리까지 든다). */
export type LotStatusCandidate = components['schemas']['LotQualityStatus'];
