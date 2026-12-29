import './pop-lot-no.css';

import type { MaterialUnit } from '@omf-mes/domain';
import { Fragment } from 'react';

import { useFitFont } from './fit-line';
import { lotNoPartsOf } from './lot-short-no';
import { LotUnit } from './lot-unit';

export const PopLotNo = ({
  lotNo,
  inline = false,
  unit = null,
}: {
  lotNo: string;
  inline?: boolean;
  unit?: MaterialUnit | null;
}) => {
  const parts = lotNoPartsOf(lotNo);

  if (parts === null)
    return (
      <span className="pop-lot">
        <span className="pop-lot__only">
          {lotNo.split(/(?<=\|)/u).map((segment, index) => (
            <Fragment key={`${String(index)}-${segment}`}>
              {index > 0 && <wbr />}
              {segment}
            </Fragment>
          ))}
          <LotUnit unit={unit} />
        </span>
      </span>
    );

  return (
    <span className={inline ? 'pop-lot pop-lot--inline' : 'pop-lot'}>
      <b>
        {parts.short}
        <LotUnit unit={unit} />
      </b>
      <span className="pop-lot__full">
        {parts.head}
        <wbr />
        {parts.tail}
      </span>
    </span>
  );
};

export const PopItemName = ({
  text,
  as: Tag = 'b',
  className = '',
}: {
  text: string;
  as?: 'b' | 'span';
  className?: string;
}) => {
  const ref = useFitFont<HTMLElement>(text);

  return (
    <Tag ref={ref} className={`pop-item-name ${className}`}>
      {text}
    </Tag>
  );
};
