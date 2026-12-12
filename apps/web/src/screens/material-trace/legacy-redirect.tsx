import { Navigate, useSearchParams } from 'react-router';

import { legacyTraceHref } from '../../patterns/trace-tree/href';

export const LotTraceLegacyRedirect = () => {
  const [searchParams] = useSearchParams();
  return <Navigate to={legacyTraceHref(searchParams)} replace />;
};
