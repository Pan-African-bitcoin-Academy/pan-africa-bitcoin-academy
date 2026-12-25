'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Shield } from 'lucide-react';
import { useSession } from '@/hooks/useSession';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { SessionExpiredModal } from '@/components/SessionExpiredModal';
import { SocialMediaDashboard } from '@/components/admin/social-media/SocialMediaDashboard';

function SocialMediaPageInner() {
  const { isAuthenticated, email, loading, showSessionExpired, setShowSessionExpired, logout } =
    useSession('admin');
  const searchParams = useSearchParams();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated || !email) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-4">
        <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 text-center shadow-sm">
          <Shield className="mx-auto h-10 w-10 text-[#F97602]" />
          <h1 className="mt-3 text-lg font-bold text-zinc-900">Admin Access Required</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Please sign in through the Admin Dashboard to access the Social Media Manager.
          </p>
          <Link
            href="/admin"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#F97602] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#e06a00]"
          >
            Go to Admin Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <SessionExpiredModal
        isOpen={showSessionExpired}
        userType="admin"
        onClose={() => {
          setShowSessionExpired(false);
          logout();
        }}
      />
      <SocialMediaDashboard
        adminEmail={email}
        initialTab={searchParams.get('tab') || undefined}
        oauthConnected={searchParams.get('connected') || undefined}
        oauthError={searchParams.get('oauth_error') || undefined}
      />
    </>
  );
}

export default function AdminSocialMediaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white">
          <LoadingSpinner size="lg" />
        </div>
      }
    >
      <SocialMediaPageInner />
    </Suspense>
  );
}
