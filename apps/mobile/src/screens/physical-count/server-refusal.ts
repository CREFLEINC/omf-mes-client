import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { reasonOf } from '../outbox-rejections/record';

const refused = messages.physicalCount.scan.refused;

/** 서버(#2139)가 실사에 새로 더한 LOT 을 거절할 때 쓰는 오류 코드 → 스캔 거절과 같은 말투의 문구. */
const LOT_TEXTS: Readonly<Record<string, (lotNo: string) => string>> = {
  LOT_WAITING: refused.waiting,
  LOT_VOIDED: refused.voided,
  ITEM_TYPE_NOT_ALLOWED: refused.itemTypeAny,
  LOT_IN_OTHER_WAREHOUSE: refused.otherWarehouseAny,
  LOT_NO_STOCK: refused.noStock,
};

const LINE_LOT_FIELD = /^lines\.(\d+)\.lotId$/;

/**
 * 실사 저장을 서버가 거절했을 때 보여 줄 이유. LOT 거절이면 보낸 줄 순서(`lines.<i>.lotId`)로 LOT 번호를 찾아
 * 스캔 거절과 같은 문구로, 그 밖에는 서버 문구를 그대로 보여 준다.
 */
export const countRejectionText = (
  error: ApiError,
  lotNoAt: (index: number) => string | null,
): string => {
  if (error.kind === 'validation') {
    for (const item of error.errors) {
      const index = LINE_LOT_FIELD.exec(item.field ?? '')?.[1];
      const text = LOT_TEXTS[item.code];
      const lotNo = index === undefined ? null : lotNoAt(Number(index));

      if (text !== undefined && lotNo !== null) {
        return text(lotNo);
      }
    }
  }

  return reasonOf(error);
};
