import React, { useId } from 'react';

const FUR = '#C99661';
const INK = '#171210';
const BOBO_WHITE = '#FFFFFF';
const BOBO_SHADE = '#EAE6DC';
const BUTTER = '#F7CE6A';
const OAT_STAGE = '#DBD7CA';

function ChalkFilter({ id, scale = 1.9 }: { id: string; scale?: number }) {
  return (
    <defs>
      <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.62"
          numOctaves="4"
          seed="7"
          result="grain"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="grain"
          scale={scale}
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  );
}

export const QuokkaFaceBadge: React.FC<{ className?: string }> = ({
  className = 'w-9 h-9',
}) => {
  const fid = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <ChalkFilter id={fid} scale={2.0} />
      <rect width="120" height="120" rx="32" fill={BUTTER} />
      <g filter={`url(#${fid})`}>
        <path
          d="M 59.5 34
             C 51 17, 29 22, 33 43
             C 23 53, 21 82, 31 95
             C 42 104, 78 104, 89 95
             C 99 82, 97 53, 87 43
             C 91 22, 69 17, 60.5 34 Z"
          fill={FUR}
        />
        <circle cx="52.5" cy="56" r="2.9" fill={INK} />
        <circle cx="67.5" cy="56" r="2.9" fill={INK} />
        <ellipse cx="60" cy="69.5" rx="7.2" ry="8.4" fill={INK} />
      </g>
    </svg>
  );
};

export const BoboFaceBadge: React.FC<{ className?: string }> = ({
  className = 'w-9 h-9',
}) => {
  const fid = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <ChalkFilter id={fid} scale={2.0} />
      <rect width="120" height="120" rx="32" fill={OAT_STAGE} />
      <g filter={`url(#${fid})`}>
        <path
          d="M 43 39
             C 29 29, 21 41, 28 55
             C 21 67, 22 88, 36 96
             C 50 102, 73 102, 86 95
             C 99 87, 99 67, 92 55
             C 99 41, 91 29, 77 39
             C 68 37, 52 37, 43 39 Z"
          fill={BOBO_SHADE}
          transform="translate(1.5, 2)"
        />
        <path
          d="M 43 39
             C 29 29, 21 41, 28 55
             C 21 67, 22 88, 36 96
             C 50 102, 73 102, 86 95
             C 99 87, 99 67, 92 55
             C 99 41, 91 29, 77 39
             C 68 37, 52 37, 43 39 Z"
          fill={BOBO_WHITE}
        />
        <circle cx="53.5" cy="56.5" r="2.7" fill={INK} />
        <circle cx="66.5" cy="56.5" r="2.7" fill={INK} />
        <path
          d="M 60 62.5 L 60 67.5 M 52.2 67.2 Q 56 72.5 60 67.2 Q 64 72.5 67.8 67.2"
          fill="none"
          stroke={INK}
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};
