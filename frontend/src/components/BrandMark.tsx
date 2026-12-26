import React from 'react';
import type { PresenceStatus } from '../types/chat';

export const BrandMark: React.FC<{ size?: number; className?: string }> = ({
  size = 44,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="ops-brand-grad" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F2A0AC" />
        <stop offset="55%" stopColor="#E07A8A" />
        <stop offset="100%" stopColor="#8B7FD6" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="18" fill="url(#ops-brand-grad)" fillOpacity="0.14" />
    <rect
      x="1"
      y="1"
      width="62"
      height="62"
      rx="17"
      stroke="url(#ops-brand-grad)"
      strokeOpacity="0.32"
      strokeWidth="1.5"
    />
    <path
      d="M23 28V22.5C23 17.8056 26.8056 14 31.5 14H32.5C37.1944 14 41 17.8056 41 22.5V28"
      stroke="url(#ops-brand-grad)"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
    <rect
      x="16.5"
      y="27"
      width="31"
      height="24"
      rx="7"
      fill="url(#ops-brand-grad)"
      fillOpacity="0.18"
      stroke="url(#ops-brand-grad)"
      strokeWidth="3"
    />
    <path
      d="M32 43.8C32 43.8 25.5 39.7 25.5 35.4C25.5 33.2 27.2 31.6 29.3 31.6C30.6 31.6 31.5 32.3 32 33.2C32.5 32.3 33.4 31.6 34.7 31.6C36.8 31.6 38.5 33.2 38.5 35.4C38.5 39.7 32 43.8 32 43.8Z"
      fill="url(#ops-brand-grad)"
    />
  </svg>
);

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  presence?: PresenceStatus;
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
};

const DOT_CLASSES: Record<PresenceStatus, string> = {
  online: 'bg-success',
  unavailable: 'bg-warning',
  offline: 'bg-ink-subtle/70',
};

export const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'md', presence }) => {
  const initial = (name.trim()[0] || '?').toUpperCase();
  return (
    <div className="relative shrink-0">
      {src ? (
        <img
          src={src}
          alt={name}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover ring-1 ring-border`}
        />
      ) : (
        <div
          className={`${SIZE_CLASSES[size]} flex items-center justify-center rounded-full bg-gradient-to-br from-accent/30 to-violet/35 font-semibold text-ink ring-1 ring-border`}
        >
          {initial}
        </div>
      )}
      {presence && (
        <span
          className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${DOT_CLASSES[presence]}`}
          title={presence === 'online' ? 'Online' : presence === 'unavailable' ? 'Away' : 'Offline'}
        />
      )}
    </div>
  );
};
