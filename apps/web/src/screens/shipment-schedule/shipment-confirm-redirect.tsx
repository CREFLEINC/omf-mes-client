import { Navigate, useSearchParams } from 'react-router';

export const SHIPMENT_SCHEDULE_PATH = '/shipment/shipment-schedule';

const ID = /^\d+$/u;

const LINK_KEYS = ['shipmentId', 'approvalRequestId'] as const;

export const ShipmentConfirmRedirect = () => {
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams();

  for (const key of LINK_KEYS) {
    const value = searchParams.get(key);
    if (value !== null && ID.test(value)) next.set(key, value);
  }

  const query = next.toString();

  return (
    <Navigate
      to={query === '' ? SHIPMENT_SCHEDULE_PATH : `${SHIPMENT_SCHEDULE_PATH}?${query}`}
      replace
    />
  );
};
