import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

/**
 * 여러 건 처리의 실패 한 줄 — 서버 사유를 짧게(전체 배너 대신 건마다). 사유가 비었으면 `fallback`.
 * [폐기 요청] 여러 판정과 여러 전표 [기타출고 처리]가 함께 쓴다(omf-all-around#395).
 */
export const apiErrorText = (error: ApiError, fallback: string): string => {
  switch (error.kind) {
    case 'conflict':
      return messages.conflict[error.cause];
    case 'validation':
    case 'stateLocked':
      return error.errors.map((item) => item.message).join(' ') || fallback;
    case 'http':
      return error.message === undefined || error.message === '' ? fallback : error.message;
    case 'network':
      return messages.httpError.offline;
  }
};
