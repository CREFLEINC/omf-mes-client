import { Button as DsButton, type ButtonProps as DsButtonProps } from '@crefle/web-ui';
import { forwardRef } from 'react';

import './button.css';

export interface ButtonProps extends DsButtonProps {
  note?: string | undefined;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'filled', size = 'md', className, note, children, ...rest }, ref) => (
    <DsButton
      ref={ref}
      variant={variant}
      size={size}
      className={['pda-button', `pda-button--${variant}`, `pda-button--${size}`, className]
        .filter((name) => name !== undefined && name !== '')
        .join(' ')}
      {...rest}
    >
      {note === undefined ? (
        children
      ) : (
        <span className="pda-button__lines">
          <span>{children}</span> <small>{note}</small>
        </span>
      )}
    </DsButton>
  ),
);

Button.displayName = 'Button';
