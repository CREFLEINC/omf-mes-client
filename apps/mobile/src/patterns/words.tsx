import { Fragment } from 'react';

import { keepHyphens } from './keep-hyphens';
import './words.css';

export const Words = ({ text }: { text: string }) => (
  <>
    {keepHyphens(text)
      .split(' ')
      .filter((word) => word !== '')
      .map((word, index) => (
        <Fragment key={`${String(index)}-${word}`}>
          {index === 0 ? null : ' '}
          <span className="word-chunk">{word}</span>
        </Fragment>
      ))}
  </>
);
