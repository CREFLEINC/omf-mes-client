import { plantShortDateTime } from './plant-time';

export const DateTimeLines = ({ iso }: { iso: string | null }) => {
  const [date = '', time = ''] = (iso === null ? '' : plantShortDateTime(iso)).split(' ');

  return (
    <>
      <span>{date}</span>
      <span>{time}</span>
    </>
  );
};
