import React from 'react';
import { LitLogo } from './LitLogo';

interface FrogyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Compatibility shim: renders the LIT app icon mark so no legacy frog logo appears anywhere.
 */
export function FrogyLogo({ size = 'md', className = '' }: FrogyLogoProps) {
  return <LitLogo size={size} iconOnly className={className} />;
}
