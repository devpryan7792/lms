import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantStyles: Record<Variant, string> = {
  primary:
    'bg-accent text-text-inverse hover:bg-accent-600 focus-visible:bg-accent-600',
  secondary:
    'bg-bg-emphasis text-text-primary hover:bg-bg-muted border border-border',
  ghost:
    'bg-transparent text-text-primary hover:bg-bg-subtle border border-transparent',
};

const sizeStyles: Record<Size, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
};

/**
 * Primary button primitive. All semantic CTA actions use `variant="primary"`
 * (the single amber accent per design brief). Use `secondary` for surface
 * actions and `ghost` for in-context controls.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', className, ...rest }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-crisp ease-crisp disabled:cursor-not-allowed disabled:opacity-50',
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
      {...rest}
    />
  ),
);
Button.displayName = 'Button';
