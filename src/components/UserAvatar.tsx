import { useEffect, useState } from 'react';
import { VybeUserProfile } from '../types/music';

export function getUserInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface UserAvatarProps {
  user: Pick<
    VybeUserProfile,
    'id' | 'displayName' | 'avatarColor' | 'hasCustomAvatar' | 'avatarUpdatedAt'
  >;
  displayNameOverride?: string;
  colorOverride?: string;
  sizeClass?: string;
  roundedClass?: string;
  textClass?: string;
  className?: string;
}

export function UserAvatar({
  user,
  displayNameOverride,
  colorOverride,
  sizeClass = 'w-10 h-10',
  roundedClass = 'rounded-xl',
  textClass = 'text-sm',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const versionKey = `${user.id}:${user.avatarUpdatedAt || 0}:${user.hasCustomAvatar ? 1 : 0}`;

  useEffect(() => {
    setImgFailed(false);
  }, [versionKey]);

  const showImage = Boolean(user.hasCustomAvatar && !imgFailed);
  const label = displayNameOverride || user.displayName;
  const bgColor = colorOverride || user.avatarColor || '#4A3BD1';
  const avatarSrc = `/api/account/avatar/${encodeURIComponent(user.id)}?v=${
    user.avatarUpdatedAt || 1
  }`;

  return (
    <span
      className={`relative overflow-hidden inline-flex items-center justify-center font-display font-semibold text-[#F8F7FF] shrink-0 select-none ${sizeClass} ${roundedClass} ${textClass} ${className}`}
      style={{ backgroundColor: showImage ? '#14111F' : bgColor }}
    >
      {showImage ? (
        <img
          src={avatarSrc}
          alt={label}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{getUserInitials(label)}</span>
      )}
    </span>
  );
}
