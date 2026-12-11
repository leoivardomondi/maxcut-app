import React from 'react';
import logoUrl from '../assets/maxcut-logo.jpg';

interface MaxCutLogoProps {
  className?: string;
  size?: number | string;
  alt?: string;
}

export const MaxCutLogo: React.FC<MaxCutLogoProps> = ({
  className = 'w-4 h-4',
  size,
  alt = 'MaxCut Logo',
}) => {
  const style = size
    ? { width: typeof size === 'number' ? `${size}px` : size, height: typeof size === 'number' ? `${size}px` : size }
    : undefined;

  return (
    <img
      src={logoUrl}
      alt={alt}
      style={style}
      className={`object-cover shrink-0 select-none ${className}`}
      draggable={false}
    />
  );
};
