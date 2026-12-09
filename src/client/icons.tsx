// Small rounded icons for the buttons. They take the button's text colour.
import type { SVGProps } from 'react';

const stroke: SVGProps<SVGPathElement> = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export const BackIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path {...stroke} d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
);

export const HintIcon = () => (
  <img src="icons/hint.png" alt="" draggable={false} />
);

export const UndoIcon = () => (
  <img src="icons/undo.png" alt="" draggable={false} />
);

export const RestartIcon = () => (
  <img src="icons/restart.png" alt="" draggable={false} />
);

type ArtIconProps = { className?: string };

/** A result star from the art. Unearned stars are a faint grey copy. */
export const StarIcon = ({
  filled,
  className = '',
}: ArtIconProps & { filled: boolean }) => (
  <img
    src="icons/star.png"
    alt=""
    draggable={false}
    className={`${filled ? '' : 'opacity-25 grayscale'} ${className}`}
  />
);

export const CheckIcon = ({ className = '' }: ArtIconProps) => (
  <img src="icons/check.png" alt="" draggable={false} className={className} />
);

export const FlameIcon = ({ className = '' }: ArtIconProps) => (
  <img src="icons/flame.png" alt="" draggable={false} className={className} />
);

export const SoundIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      {...stroke}
      d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"
      fill="currentColor"
      strokeWidth={2}
    />
    {on ? (
      <>
        <path {...stroke} d="M15.5 9a4 4 0 0 1 0 6" />
        <path {...stroke} d="M18 6.5a7.5 7.5 0 0 1 0 11" />
      </>
    ) : (
      <path {...stroke} d="m16 9.5 5 5m0-5-5 5" />
    )}
  </svg>
);
