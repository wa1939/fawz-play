import React from 'react';

/**
 * Court-line motif: two diagonal speed bars. Pure geometry, no raster assets.
 * `tone` picks ink (default), paper (on dark) or court (selected states).
 */
type Tone = 'ink' | 'paper' | 'court';

interface Props {
  tone?: Tone;
  className?: string;
  title?: string;
}

const fill: Record<Tone, string> = {
  ink: 'currentColor',
  paper: 'currentColor',
  court: '#c9f84c',
};

const SpeedBars: React.FC<Props> = ({ tone = 'ink', className = 'h-6 w-6', title }) => (
  <svg
    viewBox="0 0 48 48"
    className={className}
    aria-hidden={title ? undefined : 'true'}
    role={title ? 'img' : undefined}
    focusable="false"
  >
    {title ? <title>{title}</title> : null}
    <polygon points="6,42 20,6 30,6 16,42" fill={fill[tone]} />
    <polygon points="22,42 36,6 46,6 32,42" fill={fill[tone]} opacity={tone === 'court' ? 0.85 : 0.55} />
  </svg>
);

export default SpeedBars;
