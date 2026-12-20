import React from 'react';
import { Spinner } from '../ui/spinner.tsx';
import { cn } from '../../lib/utils.ts';

interface BackgroundRefetchIndicatorProps {
  isFetching: boolean;
  isPending?: boolean;
  label?: string;
  className?: string;
}

export const BackgroundRefetchIndicator: React.FC<BackgroundRefetchIndicatorProps> = ({
  isFetching,
  isPending = false,
  label = 'Sincronizando con el servidor...',
  className,
}) => {
  // Only show background indicator when data is ALREADY available in cache (not initial pending)
  if (!isFetching || isPending) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border bg-popover backdrop-blur-xl px-2.5 py-1 text-xs font-medium text-popover-foreground motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-150',
        className
      )}
    >
      <Spinner className="size-3.5 text-muted-foreground" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
};
