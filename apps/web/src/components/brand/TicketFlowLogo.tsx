import React from 'react';
import { cn } from '../../lib/utils.ts';

interface TicketFlowLogoProps {
  className?: string;
  /** `color` añade el punto activo (`fill-ring`); `mono` deja todas las perforaciones abiertas (1 bit / impresión). */
  variant?: 'color' | 'mono';
  /** `sm` usa el corte reforzado para contenedores compactos (`16–28 px`). */
  size?: 'default' | 'sm';
  title?: string;
}

const DEFAULT_PLATE_PATH =
  'M 40 44 H 76 A 20 20 0 0 0 116 44 H 216 A 20 20 0 0 1 236 64 V 192 A 20 20 0 0 1 216 212 H 116 A 20 20 0 0 0 76 212 H 40 A 20 20 0 0 1 20 192 V 64 A 20 20 0 0 1 40 44 Z M 58 113 A 15 15 0 1 1 57.9 113 Z M 129 86 H 197 A 7 7 0 0 1 204 93 V 107 A 7 7 0 0 1 197 114 H 129 A 7 7 0 0 1 122 107 V 93 A 7 7 0 0 1 129 86 Z M 143 142 H 203 A 7 7 0 0 1 210 149 V 163 A 7 7 0 0 1 203 170 H 143 A 7 7 0 0 1 136 163 V 149 A 7 7 0 0 1 143 142 Z';

const SMALL_PLATE_PATH =
  'M 36 38 H 71 A 23 23 0 0 0 117 38 H 220 A 22 22 0 0 1 242 60 V 196 A 22 22 0 0 1 220 218 H 117 A 23 23 0 0 0 71 218 H 36 A 22 22 0 0 1 14 196 V 60 A 22 22 0 0 1 36 38 Z M 54 110 A 18 18 0 1 1 53.9 110 Z M 128 80 H 202 A 8 8 0 0 1 210 88 V 106 A 8 8 0 0 1 202 114 H 128 A 8 8 0 0 1 120 106 V 88 A 8 8 0 0 1 128 80 Z M 144 142 H 210 A 8 8 0 0 1 218 150 V 168 A 8 8 0 0 1 210 176 H 144 A 8 8 0 0 1 136 168 V 150 A 8 8 0 0 1 144 142 Z';

export const TicketFlowLogo: React.FC<TicketFlowLogoProps> = ({
  className,
  variant = 'color',
  size = 'sm',
  title,
}) => {
  const isSmall = size === 'sm';
  const dotCx = isSmall ? 54 : 58;
  const dotR = isSmall ? 18 : 15;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0', className)}
    >
      {title ? <title>{title}</title> : null}
      <path
        fill="currentColor"
        fillRule="evenodd"
        d={isSmall ? SMALL_PLATE_PATH : DEFAULT_PLATE_PATH}
      />
      {variant === 'color' ? (
        <circle cx={dotCx} cy={128} r={dotR} className="fill-ring" />
      ) : null}
    </svg>
  );
};
