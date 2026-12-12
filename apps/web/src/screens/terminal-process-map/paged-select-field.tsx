import { forwardRef, useId, type ReactNode } from 'react';

import { PagedSelect, type SelectPage } from '../../patterns/select';
import { FieldLabel } from './field-label';

export interface PagedSelectFieldProps {
  label: string;
  optionalMark?: string;
  emptyLabel: string;
  value: string;
  valueLabel: string;
  queryKey: readonly unknown[];
  fetchPage: (query: string, page: number) => Promise<SelectPage>;
  error?: string;
  disabledLabel?: string;
  children?: ReactNode;
  onChange: (value: string, label: string) => void;
}

export const PagedSelectField = forwardRef<HTMLButtonElement, PagedSelectFieldProps>(
  function PagedSelectField(
    {
      label,
      optionalMark,
      emptyLabel,
      value,
      valueLabel,
      queryKey,
      fetchPage,
      error,
      disabledLabel,
      children,
      onChange,
    },
    ref,
  ) {
    const id = useId();
    const errorId = `${id}-error`;

    return (
      <div className="field-cell">
        <FieldLabel htmlFor={id} label={label} optionalMark={optionalMark} />
        <PagedSelect
          ref={ref}
          id={id}
          value={disabledLabel === undefined ? value : null}
          placeholder={disabledLabel ?? emptyLabel}
          disabled={disabledLabel !== undefined}
          invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : errorId}
          queryKey={queryKey}
          fetchPage={fetchPage}
          leadingOptions={disabledLabel === undefined ? [{ value: '', label: emptyLabel }] : []}
          selectedOption={
            value === '' || disabledLabel !== undefined
              ? null
              : { value, label: valueLabel || value }
          }
          onOptionChange={(option) => {
            onChange(option.value, option.value === '' ? '' : option.label);
          }}
        />
        {error !== undefined && (
          <span id={errorId} className="field-error">
            {error}
          </span>
        )}
        {children}
      </div>
    );
  },
);
