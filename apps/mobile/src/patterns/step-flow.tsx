import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { useBackStep } from './back-step';
import './step-flow.css';

const t = messages.taskFlow;

export interface StepFlow<S extends string> {
  step: S;
  index: number;
  total: number;
  go: (next: S) => void;
  back: () => void;
  reset: () => void;
}

export const useStepFlow = <S extends string>(steps: readonly S[], first: S): StepFlow<S> => {
  const [trail, setTrail] = useState<S[]>([first]);
  const step = trail[trail.length - 1] ?? first;

  const go = useCallback((next: S) => {
    setTrail((current) => (current[current.length - 1] === next ? current : [...current, next]));
  }, []);

  const back = useCallback(() => {
    setTrail((current) => (current.length > 1 ? current.slice(0, -1) : current));
  }, []);

  const reset = useCallback(() => {
    setTrail([first]);
  }, [first]);

  useBackStep(trail.length > 1, back);

  return { step, index: steps.indexOf(step) + 1, total: steps.length, go, back, reset };
};

export interface StepSectionProps {
  title: string;
  index: number;
  total: number;
  badge?: string;
  children?: ReactNode;
}

export const StepSection = ({ title, index, total, badge, children }: StepSectionProps) => {
  const ref = useRef<HTMLElement | null>(null);
  const headingId = useId();

  useEffect(() => {
    const node = ref.current;

    if (node === null || typeof node.scrollIntoView !== 'function') {
      return;
    }

    node.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <section ref={ref} className="step-section" aria-labelledby={headingId}>
      <p className="step-section__count">{t.step(index, total)}</p>
      <span className="step-section__badge" aria-hidden="true">
        {badge ?? index}
      </span>
      <h2 id={headingId} className="step-section__title">
        {title}
      </h2>
      {children}
    </section>
  );
};
