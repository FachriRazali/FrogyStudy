import React from 'react';
import { FrogyMascot } from '../FrogyMascot';
import { Card } from './Card';

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  equippedMascot?: string | null;
  equippedHat?: string | null;
  equippedGlasses?: string | null;
  equippedBackground?: string | null;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  secondaryAction,
  equippedMascot,
  equippedHat,
  equippedGlasses,
  equippedBackground,
  className = '',
}: EmptyStateProps) {
  return (
    <Card
      padding="lg"
      className={`flex flex-col items-center justify-center text-center py-10 px-6 ${className}`}
    >
      <FrogyMascot
        mood="happy"
        size="md"
        equippedMascot={equippedMascot}
        equippedHat={equippedHat}
        equippedGlasses={equippedGlasses}
        equippedBackground={equippedBackground}
      />
      <h3 className="mt-4 text-[19px] sm:text-[21px] font-display font-semibold text-[var(--ink)] max-w-md">
        {title}
      </h3>
      <p className="mt-1.5 text-[15px] text-[var(--muted)] max-w-md leading-relaxed">
        {description}
      </p>
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {action}
          {secondaryAction}
        </div>
      )}
    </Card>
  );
}
