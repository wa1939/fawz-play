import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import SpeedBars from './SpeedBars';

interface Props {
  /** `dark` = ink lock-up on light surfaces · `light` = paper lock-up on ink surfaces */
  variant?: 'light' | 'dark';
  orientation?: 'horizontal' | 'vertical' | 'mark';
  className?: string;
  alt?: string;
}

/** Matchday desk lock-up: speed-bar mark, live wordmark, monospaced desk label. */
const FawzLogo: React.FC<Props> = ({
  variant = 'dark',
  orientation = 'horizontal',
  className = 'h-10 w-auto',
  alt = 'Fawz',
}) => {
  const { lang } = useLanguage();
  const ink = variant === 'light' ? 'text-paper' : 'text-ink';
  const sub = variant === 'light' ? 'text-paper/60' : 'text-ink/60';

  if (orientation === 'mark') {
    return <SpeedBars tone={variant === 'light' ? 'paper' : 'ink'} className={className} title={alt} />;
  }

  const stacked = orientation === 'vertical';
  const mark = stacked ? 'h-16 w-16 md:h-24 md:w-24' : 'h-7 w-7';

  return (
    <span
      className={`inline-flex items-center ${stacked ? 'flex-col gap-4' : 'gap-2.5'} ${ink} ${className}`}
      role="img"
      aria-label={alt}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <SpeedBars tone={variant === 'light' ? 'paper' : 'ink'} className={`${mark} shrink-0`} />
      <span className="leading-none">
        <span className={`block font-black tracking-[-0.04em] ${stacked ? 'text-6xl md:text-8xl' : 'text-2xl'}`}>
          {lang === 'ar' ? 'فوز' : 'fawz'}
        </span>
        {!stacked && (
          <span className={`mt-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.22em] ${sub}`}>
            {lang === 'ar' ? 'مكتب المباريات' : 'matchday desk'}
          </span>
        )}
      </span>
    </span>
  );
};

export default FawzLogo;
