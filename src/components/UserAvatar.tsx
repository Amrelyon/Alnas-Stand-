import React from 'react';
import { isSafeAvatarUrl } from '../utils/media';

interface UserAvatarProps {
  avatarUrl?: string;
  displayName: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-20 h-20 text-xl',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  displayName,
  size = 'md',
}) => {
  const safeUrl = avatarUrl && isSafeAvatarUrl(avatarUrl) ? avatarUrl : '';
  const initials = (displayName || 'A')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'A';

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt={displayName}
        referrerPolicy="no-referrer"
        className={`${SIZE_MAP[size]} rounded-full object-cover border border-[#D4AF37]/60 shrink-0 bg-zinc-200 dark:bg-zinc-800`}
      />
    );
  }

  return (
    <div
      aria-label={displayName}
      className={`${SIZE_MAP[size]} rounded-full border border-[#D4AF37]/60 bg-amber-100/70 dark:bg-[#232118] text-[#B48612] dark:text-[#E2BE53] font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {initials}
    </div>
  );
};
