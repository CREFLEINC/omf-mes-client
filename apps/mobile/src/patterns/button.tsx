import { Button as DsButton, type ButtonProps } from '@crefle/web-ui';
import { forwardRef } from 'react';

import './button.css';

export type { ButtonProps };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'filled', size = 'md', className, ...rest }, ref) => (
    <DsButton
      ref={ref}
      variant={variant}
      size={size}
      className={['pda-button', `pda-button--${variant}`, `pda-button--${size}`, className]
        .filter((name) => name !== undefined && name !== '')
        .join(' ')}
      {...rest}
    />
  ),
);

Button.displayName = 'Button';
