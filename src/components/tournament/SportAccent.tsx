// Sport-tinted CSS var accent. Reads from index.css --sport-* tokens via lib/sports.
import React from 'react';
import { metaFor } from '@/lib/sports';

export const sportColor = (key?: string | null) => {
  const meta = metaFor(key);
  return meta?.color || 'hsl(var(--primary))';
};

export const SportAccentBar: React.FC<{ sportKey?: string | null; className?: string }> = ({ sportKey, className = '' }) => (
  <div
    className={`absolute top-0 bottom-0 start-0 w-1 rounded-s-2xl ${className}`}
    style={{ background: sportColor(sportKey) }}
    aria-hidden
  />
);
