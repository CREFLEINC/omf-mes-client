import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { HubActions, useHubActionsTarget } from './hub-actions';
import { STOCK_SCOPE_PATHS } from './stock-scope';

/**
 * 반품·클레임 탭 막대 오른쪽의 바로가기(omf-all-around#375) — 판정 뒤 재등록 · 폐기 요청은 제품 재고 관리 › 제품 현황 관리로
 * 옮겼다. 누르면 그 탭을 「처리 대기만」으로 연다. 반품·클레임의 두 탭(입고 등록 · 판정 의뢰)이 함께 세운다.
 * 탭 막대 밖(셸 없이 그린 화면)에서는 세우지 않는다.
 */
export const ProductStockShortcut = () => {
  const target = useHubActionsTarget();

  if (target === null) return null;

  return (
    <HubActions target={target}>
      <Link className="action-link-button" to={`${STOCK_SCOPE_PATHS.product.status}?pending=true`}>
        {messages.stockStatus.actions.returnsShortcut}
      </Link>
    </HubActions>
  );
};
