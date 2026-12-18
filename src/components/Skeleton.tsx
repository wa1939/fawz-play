import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse bg-foreground/10 rounded ${className}`} />
);

export const MatchCardSkeleton: React.FC = () => (
  <div className="min-w-[240px] snap-start bg-card rounded-md border border-border shadow-card p-3">
    <div className="flex items-center justify-between mb-2">
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-3 w-10" />
    </div>
    <div className="space-y-2">
      <div className="flex items-center justify-between"><Skeleton className="h-4 w-24" /><Skeleton className="h-5 w-6" /></div>
      <div className="flex items-center justify-between"><Skeleton className="h-4 w-28" /><Skeleton className="h-5 w-6" /></div>
    </div>
  </div>
);

export const RailSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="rail-scroll flex gap-3 overflow-x-auto snap-x snap-mandatory px-4 pb-1">
    {Array.from({ length: count }).map((_, i) => <MatchCardSkeleton key={i} />)}
  </div>
);

export const TileSkeleton: React.FC = () => (
  <div className="bg-card rounded-md p-3 border border-border shadow-card space-y-2">
    <Skeleton className="h-6 w-6" />
    <Skeleton className="h-4 w-24" />
    <Skeleton className="h-3 w-16" />
  </div>
);
