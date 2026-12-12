import { useId, type ReactNode } from 'react';

export interface FilterFieldProps {
  label: string;
  className?: string;
  children: (id: string) => ReactNode;
}

export const FilterField = ({ label, className, children }: FilterFieldProps) => {
  const id = useId();

  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
    </div>
  );
};
