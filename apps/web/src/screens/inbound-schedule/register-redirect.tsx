import { Navigate, useSearchParams } from 'react-router';

const INBOUND_SCHEDULE_PATH = '/logistics/inbound-schedule';

const PO_ID = /^[1-9]\d{0,15}$/;

export const OverReceiptSplitRedirect = () => {
  const [searchParams] = useSearchParams();
  const po = searchParams.get('po');
  const to =
    po !== null && PO_ID.test(po)
      ? `${INBOUND_SCHEDULE_PATH}?${new URLSearchParams({ po }).toString()}`
      : INBOUND_SCHEDULE_PATH;

  return <Navigate to={to} replace />;
};
