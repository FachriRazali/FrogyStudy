import React from 'react';

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-[14px] bg-[var(--soft)] ${className}`}
    />
  );
}

export function CardSkeleton({ className = 'h-36' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3 ${className}`}
    >
      <div className="flex items-center gap-3">
        <Skeleton className="w-11 h-11 rounded-[12px] shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-3/4 rounded-md" />
          <Skeleton className="h-3 w-1/2 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-3 w-2/3 rounded-md" />
    </div>
  );
}
