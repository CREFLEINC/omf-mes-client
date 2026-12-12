import { Button, Icon, Stepper, type StepStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

const t = messages.screenPatterns;

export interface ProcessStep {
  key: string;
  label: string;
  status: StepStatus;
  canReturn?: boolean;
}

export interface ProcessStepperProps {
  steps: ProcessStep[];
  onSelect: (key: string) => void;
}

export const ProcessStepper = ({ steps, onSelect }: ProcessStepperProps) => (
  <Stepper
    className="process-stepper"
    aria-label={t.processPage.steps}
    size="sm"
    steps={steps.map((step) => ({
      status: step.status,
      label:
        step.status === 'complete' && step.canReturn !== false ? (
          <button
            type="button"
            className="process-stepper-return"
            aria-label={t.processPage.stepDone(step.label)}
            onClick={() => onSelect(step.key)}
          >
            {step.label}
          </button>
        ) : (
          <span aria-current={step.status === 'current' ? 'step' : undefined}>{step.label}</span>
        ),
    }))}
  />
);

export interface EffectItem {
  key: string;
  label: string;
  excludedReason?: string;
}

export const EffectList = ({ task, items }: { task: string; items: EffectItem[] }) => (
  <section className="effect-list" aria-label={t.effectList.title(task)}>
    <h3 className="effect-list-title">{t.effectList.title(task)}</h3>
    <ul>
      {items.map((item) => (
        <li
          key={item.key}
          className={item.excludedReason === undefined ? undefined : 'is-excluded'}
        >
          {item.excludedReason === undefined ? (
            item.label
          ) : (
            <>
              <s>{item.label}</s>
              <span className="effect-list-excluded">
                {t.effectList.excluded}: {item.excludedReason}
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  </section>
);

export interface PastSummaryPair {
  label: string;
  value: string;
  unset?: boolean;
}

export interface PastSummaryGroup {
  step: string;
  pairs: PastSummaryPair[];
}

export const PastSummary = ({ groups }: { groups: PastSummaryGroup[] }) => {
  const ref = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify(groups);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const measure = () => {
      element.classList.remove('is-stacked');
      element.classList.toggle('is-stacked', element.scrollWidth > element.clientWidth + 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [signature]);
  return (
    <div
      ref={ref}
      className="process-page-past"
      role="group"
      aria-label={t.processPage.pastSummary}
    >
      {groups.map((group) => (
        <div key={group.step} className="process-past-group">
          <span className="process-past-step">{group.step}</span>
          <dl className="process-past-pairs">
            {group.pairs.map((pair, index) => (
              <div key={`${pair.label}-${String(index)}`} className="process-past-pair">
                <dt>{pair.label}</dt>
                <dd className={pair.unset === true ? 'is-unset' : undefined}>{pair.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
};

export interface ProcessPageProps {
  backLabel: string;
  onBack: () => void;
  title: string;
  badges?: ReactNode;
  summary: ReactNode;
  headerActions?: ReactNode;
  stepNavigation?: ReactNode;
  steps: ProcessStep[];
  onSelectStep: (key: string) => void;
  pastSummary?: PastSummaryGroup[];
  pastSummaryInBody?: boolean;
  compactHead?: boolean;
  bodyScrollKey?: string;
  children: ReactNode;
  actionBar: ReactNode;
}

export const ProcessPage = ({
  backLabel,
  onBack,
  title,
  badges,
  summary,
  headerActions,
  stepNavigation,
  steps,
  onSelectStep,
  pastSummary,
  pastSummaryInBody = false,
  compactHead = false,
  bodyScrollKey,
  children,
  actionBar,
}: ProcessPageProps) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (bodyScrollKey !== undefined && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [bodyScrollKey]);
  return (
    <div className="process-page">
      <header className={`process-page-head${compactHead ? ' is-compact' : ''}`}>
        <div className="process-page-title-row">
          <Button
            variant="text"
            size="sm"
            className="process-page-back"
            leadingIcon={<Icon name="arrow_back" size={18} aria-hidden="true" />}
            onClick={onBack}
            {...(compactHead ? { 'aria-label': backLabel, title: backLabel } : {})}
          >
            {compactHead ? null : backLabel}
          </Button>
          <h1 className="process-page-title">{title}</h1>
          {compactHead && badges !== undefined && (
            <div className="process-page-badges">{badges}</div>
          )}
          {compactHead && <div className="process-page-summary">{summary}</div>}
          {!compactHead && badges !== undefined && (
            <div className="process-page-badges">{badges}</div>
          )}
          {headerActions !== undefined && (
            <div className="process-page-head-actions">{headerActions}</div>
          )}
        </div>
        {!compactHead && <div className="process-page-summary">{summary}</div>}
      </header>
      {stepNavigation ?? <ProcessStepper steps={steps} onSelect={onSelectStep} />}
      {!pastSummaryInBody && pastSummary !== undefined && pastSummary.length > 0 && (
        <PastSummary groups={pastSummary} />
      )}
      <div ref={bodyRef} className="process-page-body">
        {pastSummaryInBody && pastSummary !== undefined && pastSummary.length > 0 && (
          <PastSummary groups={pastSummary} />
        )}
        {children}
      </div>
      {actionBar}
    </div>
  );
};
