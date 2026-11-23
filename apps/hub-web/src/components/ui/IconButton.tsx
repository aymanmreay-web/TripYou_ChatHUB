import React from 'react';
import { Button, type ButtonVariant } from './Button';

/**
 * زر أيقونة موحّد (WP3 — G9): مربّع h-ctl (36px، و44px عند اللمس)،
 * والتسمية الوصفية aria-label إلزامية لأن الزر بلا نص مرئي.
 */
export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** تسمية وصفية إلزامية لزر بلا نص */
  'aria-label': string;
  variant?: ButtonVariant;
  icon: React.ReactNode;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton({ variant = 'ghost', icon, type = 'button', ...rest }, ref) {
    return (
      <Button ref={ref} type={type} variant={variant} size="icon" {...rest}>
        {icon}
      </Button>
    );
  },
);
