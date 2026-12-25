'use client';

import { SocialPlatform } from '@/lib/social/platforms';

const PLATFORM_BADGE_MAP: Record<
  SocialPlatform,
  { label: string; bg: string; text: string; abbr: string }
> = {
  facebook: {
    label: 'Facebook',
    bg: 'bg-blue-50 border-blue-200',
    text: 'text-blue-700',
    abbr: 'FB',
  },
  instagram: {
    label: 'Instagram',
    bg: 'bg-pink-50 border-pink-200',
    text: 'text-pink-700',
    abbr: 'IG',
  },
  x: {
    label: 'X',
    bg: 'bg-zinc-100 border-zinc-300',
    text: 'text-zinc-900',
    abbr: 'X',
  },
  linkedin: {
    label: 'LinkedIn',
    bg: 'bg-sky-50 border-sky-200',
    text: 'text-sky-700',
    abbr: 'IN',
  },
  tiktok: {
    label: 'TikTok',
    bg: 'bg-neutral-100 border-neutral-300',
    text: 'text-neutral-900',
    abbr: 'TT',
  },
  youtube: {
    label: 'YouTube',
    bg: 'bg-red-50 border-red-200',
    text: 'text-red-700',
    abbr: 'YT',
  },
};

export function PlatformBadge({ platform }: { platform: SocialPlatform }) {
  const cfg = PLATFORM_BADGE_MAP[platform];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${cfg.bg} ${cfg.text}`}
    >
      <span className="font-bold">{cfg.abbr}</span>
      <span>{cfg.label}</span>
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    connected: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    scheduled: 'bg-orange-50 text-[#F97602] border-orange-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    publishing: 'bg-sky-50 text-sky-700 border-sky-200',
    partially_published: 'bg-amber-50 text-amber-800 border-amber-300',
    draft: 'bg-zinc-100 text-zinc-700 border-zinc-200',
    failed: 'bg-red-50 text-red-700 border-red-200',
    expired: 'bg-red-50 text-red-700 border-red-200',
    revoked: 'bg-red-50 text-red-700 border-red-200',
    error: 'bg-red-50 text-red-700 border-red-200',
    cancelled: 'bg-zinc-100 text-zinc-500 border-zinc-200',
    disconnected: 'bg-zinc-100 text-zinc-500 border-zinc-200',
  };

  const label = status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
        styles[status] || 'bg-zinc-100 text-zinc-700 border-zinc-200'
      }`}
    >
      {label}
    </span>
  );
}
