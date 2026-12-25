'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  PenSquare,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  ALL_PLATFORMS,
  PLATFORM_SPECS,
  SocialPlatform,
  VERCEL_SERVERLESS_PAYLOAD_LIMIT_BYTES,
  countHashtags,
  countMentions,
  validatePlatformPost,
} from '@/lib/social/platforms';
import { PlatformBadge, StatusPill } from './PlatformIcon';
import {
  HashtagCategory,
  HashtagGroup,
  HashtagMentionLibraryTab,
  MentionList,
  PlatformHashtagMentionPicker,
  SavedHashtag,
  SavedMention,
} from './HashtagMentionLibrary';

type TabId =
  | 'overview'
  | 'accounts'
  | 'compose'
  | 'library'
  | 'scheduled'
  | 'published'
  | 'drafts'
  | 'failed';

interface SocialAccount {
  id: string;
  platform: SocialPlatform;
  account_name: string;
  platform_account_id: string;
  account_username: string | null;
  avatar_url: string | null;
  token_expires_at: string | null;
  scopes?: string[];
  connection_status: 'connected' | 'expired' | 'revoked' | 'disconnected' | 'error';
  last_error: string | null;
  created_at: string;
}

interface PostPlatformRecord {
  id: string;
  social_account_id: string;
  platform: SocialPlatform;
  platform_caption: string;
  platform_title: string | null;
  publishing_status: string;
  platform_post_id: string | null;
  published_url: string | null;
  error_message: string | null;
  retry_count: number;
  published_at: string | null;
  updated_at: string;
  social_accounts?: {
    id: string;
    account_name: string;
    account_username: string | null;
    connection_status: string;
  } | null;
}

interface PostMediaRecord {
  id: string;
  media_reference: string;
  media_type: 'image' | 'video';
  mime_type: string | null;
  file_size_bytes: number | null;
}

interface SocialPostRecord {
  id: string;
  main_caption: string;
  status: string;
  scheduled_at: string | null;
  timezone: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  social_post_platforms: PostPlatformRecord[];
  social_post_media: PostMediaRecord[];
}

interface OverviewData {
  stats: {
    connectedAccounts: number;
    publishedPosts: number;
    scheduledPosts: number;
    draftPosts: number;
    failedAttempts: number;
  };
  upcomingScheduled: Array<{
    id: string;
    main_caption: string;
    scheduled_at: string;
    timezone: string;
    social_post_platforms: Array<{
      id: string;
      platform: SocialPlatform;
      social_accounts?: { account_name: string } | null;
    }>;
  }>;
  recentActivity: Array<{
    id: string;
    platform: string;
    action: string;
    status: string;
    message: string | null;
    created_at: string;
  }>;
}

interface SelectedLocalFile {
  id: string;
  file: File;
  previewUrl: string;
  type: 'image' | 'video';
  width?: number;
  height?: number;
  durationSeconds?: number;
}

const PBA_HASHTAGS = [
  '#Bitcoin',
  '#BitcoinAfrica',
  '#PanAfricanBitcoin',
  '#BTC',
  '#BitcoinEducation',
];

interface PublishOutcomeResult {
  postPlatformId: string;
  platform: string;
  accountName: string;
  status: 'published' | 'failed';
  publishedUrl: string | null;
  errorMessage: string | null;
}

export function SocialMediaDashboard({
  adminEmail,
  initialTab,
  oauthConnected,
  oauthError,
}: {
  adminEmail: string;
  initialTab?: string;
  oauthConnected?: string;
  oauthError?: string;
}) {
  const validTabs: TabId[] = [
    'overview',
    'accounts',
    'compose',
    'library',
    'scheduled',
    'published',
    'drafts',
    'failed',
  ];
  const [activeTab, setActiveTab] = useState<TabId>(
    validTabs.includes(initialTab as TabId) ? (initialTab as TabId) : 'overview',
  );

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configuredPlatforms, setConfiguredPlatforms] = useState<Record<string, boolean>>({});
  const [copiedRedirectPlatform, setCopiedRedirectPlatform] = useState<SocialPlatform | null>(null);
  const [siteOrigin, setSiteOrigin] = useState('');
  const [posts, setPosts] = useState<SocialPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(oauthError || null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(
    oauthConnected ? `Successfully connected ${oauthConnected} account.` : null,
  );

  // Composer state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [mainCaption, setMainCaption] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [customCaptions, setCustomCaptions] = useState<Record<string, string>>({});
  const [customTitles, setCustomTitles] = useState<Record<string, string>>({});
  const [customizeMode, setCustomizeMode] = useState<Record<string, boolean>>({});
  const [localFiles, setLocalFiles] = useState<SelectedLocalFile[]>([]);
  const [publicMediaUrl, setPublicMediaUrl] = useState('');
  const [publicMediaType, setPublicMediaType] = useState<'image' | 'video'>('image');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [publishResults, setPublishResults] = useState<PublishOutcomeResult[] | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [retryFiles, setRetryFiles] = useState<Record<string, File[]>>({});

  // Hashtag & Mention Library state
  const [hashtagCategories, setHashtagCategories] = useState<HashtagCategory[]>([]);
  const [savedHashtags, setSavedHashtags] = useState<SavedHashtag[]>([]);
  const [hashtagGroups, setHashtagGroups] = useState<HashtagGroup[]>([]);
  const [savedMentions, setSavedMentions] = useState<SavedMention[]>([]);
  const [mentionLists, setMentionLists] = useState<MentionList[]>([]);

  const browserTimezone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    [],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, accRes, postsRes, hashRes, menRes] = await Promise.all([
        fetch('/api/admin/social-media/overview', { cache: 'no-store' }),
        fetch('/api/admin/social-media/accounts', { cache: 'no-store' }),
        fetch('/api/admin/social-media/posts', { cache: 'no-store' }),
        fetch('/api/admin/social-media/hashtags', { cache: 'no-store' }),
        fetch('/api/admin/social-media/mentions', { cache: 'no-store' }),
      ]);

      if (ovRes.ok) setOverview(await ovRes.json());
      if (accRes.ok) {
        const accData = await accRes.json();
        setAccounts(accData.accounts || []);
        setConfiguredPlatforms(accData.configuredPlatforms || {});
      }
      if (postsRes.ok) {
        const postsData = await postsRes.json();
        setPosts(postsData.posts || []);
      }
      if (hashRes.ok) {
        const hashData = await hashRes.json();
        setHashtagCategories(hashData.categories || []);
        setSavedHashtags(hashData.hashtags || []);
        setHashtagGroups(hashData.groups || []);
      }
      if (menRes.ok) {
        const menData = await menRes.json();
        setSavedMentions(menData.mentions || []);
        setMentionLists(menData.lists || []);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  async function copyRedirectUri(platform: SocialPlatform) {
    const redirectUri = `${window.location.origin}/api/admin/social-media/oauth/${platform}/callback`;
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedRedirectPlatform(platform);
      window.setTimeout(() => setCopiedRedirectPlatform(null), 2000);
    } catch {
      setBannerError('Could not copy the callback URL. Please copy it manually.');
    }
  }

  useEffect(() => {
    setSiteOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    return () => {
      localFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, [localFiles]);

  const connectedAccounts = useMemo(
    () => accounts.filter((a) => a.connection_status === 'connected'),
    [accounts],
  );

  const selectedAccounts = useMemo(
    () => connectedAccounts.filter((a) => selectedAccountIds.includes(a.id)),
    [connectedAccounts, selectedAccountIds],
  );

  const detectedLinks = useMemo(() => {
    const matches = mainCaption.match(/https?:\/\/[^\s]+/gi) || [];
    return matches;
  }, [mainCaption]);

  const totalLocalPayloadBytes = useMemo(
    () => localFiles.reduce((sum, f) => sum + f.file.size, 0),
    [localFiles],
  );

  const validationErrors = useMemo(() => {
    if (selectedAccounts.length === 0) return [];
    const mediaList = [
      ...localFiles.map((f) => ({
        name: f.file.name,
        mimeType: f.file.type || (f.type === 'video' ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: f.file.size,
        type: f.type,
        width: f.width,
        height: f.height,
        durationSeconds: f.durationSeconds,
      })),
      ...(publicMediaUrl.trim()
        ? [
            {
              name: publicMediaUrl.trim(),
              mimeType: publicMediaType === 'video' ? 'video/mp4' : 'image/jpeg',
              sizeBytes: 1,
              type: publicMediaType,
              publicUrl: publicMediaUrl.trim(),
            },
          ]
        : []),
    ];

    const errs: string[] = [];
    for (const acc of selectedAccounts) {
      const caption = customizeMode[acc.id]
        ? customCaptions[acc.id] ?? mainCaption
        : mainCaption;
      errs.push(
        ...validatePlatformPost({
          platform: acc.platform,
          caption,
          title: customTitles[acc.id],
          media: mediaList,
          hasPublicMediaUrl: Boolean(publicMediaUrl.trim()),
        }),
      );
    }
    return errs;
  }, [
    selectedAccounts,
    localFiles,
    publicMediaUrl,
    publicMediaType,
    customizeMode,
    customCaptions,
    mainCaption,
    customTitles,
  ]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added: SelectedLocalFile[] = [];
    for (const file of files) {
      const isImage = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
        file.type.toLowerCase(),
      );
      const isVideo = file.type.toLowerCase() === 'video/mp4';
      if (!isImage && !isVideo) {
        setBannerError(
          `Unsupported file "${file.name}". Allowed formats: JPG, JPEG, PNG, WEBP, MP4.`,
        );
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      const metadata = await readMediaMetadata(previewUrl, isVideo ? 'video' : 'image');
      added.push({
        id: `${file.name}-${Date.now()}-${Math.random()}`,
        file,
        previewUrl,
        type: isVideo ? 'video' : 'image',
        ...metadata,
      });
    }

    setLocalFiles((prev) => [...prev, ...added]);
    e.target.value = '';
  }

  function appendHashtag(tag: string) {
    setMainCaption((prev) => {
      if (prev.includes(tag)) return prev;
      const sep = prev.trim().length === 0 ? '' : prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' ';
      return `${prev}${sep}${tag}`;
    });
  }

  function removeLocalFile(id: string) {
    setLocalFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  }

  function toggleAccount(accountId: string) {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId],
    );
  }

  function resetComposer() {
    setEditingPostId(null);
    setMainCaption('');
    setSelectedAccountIds([]);
    setCustomCaptions({});
    setCustomTitles({});
    setCustomizeMode({});
    localFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setLocalFiles([]);
    setPublicMediaUrl('');
    setScheduleDate('');
    setScheduleTime('');
    setShowPreview(false);
  }

  function loadPostIntoComposer(post: SocialPostRecord) {
    setEditingPostId(post.id);
    setMainCaption(post.main_caption || '');
    const ids = post.social_post_platforms.map((p) => p.social_account_id);
    setSelectedAccountIds(ids);

    const caps: Record<string, string> = {};
    const titles: Record<string, string> = {};
    const cust: Record<string, boolean> = {};
    for (const p of post.social_post_platforms) {
      if (p.platform_caption !== post.main_caption) {
        cust[p.social_account_id] = true;
        caps[p.social_account_id] = p.platform_caption;
      }
      if (p.platform_title) {
        titles[p.social_account_id] = p.platform_title;
      }
    }
    setCustomCaptions(caps);
    setCustomTitles(titles);
    setCustomizeMode(cust);

    if (post.scheduled_at) {
      const dt = new Date(post.scheduled_at);
      setScheduleDate(dt.toISOString().slice(0, 10));
      setScheduleTime(dt.toISOString().slice(11, 16));
    } else {
      setScheduleDate('');
      setScheduleTime('');
    }
    setPublishResults(null);
    setActiveTab('compose');
  }

  async function submitPost(mode: 'publish_now' | 'schedule' | 'draft') {
    setBannerError(null);
    setBannerSuccess(null);
    setPublishResults(null);

    if (mode !== 'draft' && selectedAccountIds.length === 0) {
      setBannerError('Please select at least one connected social media account.');
      return;
    }
    if (mode !== 'draft' && validationErrors.length > 0) {
      setBannerError(validationErrors[0]);
      return;
    }

    let scheduledIso: string | null = null;
    if (mode === 'schedule') {
      if (!scheduleDate || !scheduleTime) {
        setBannerError('Please select both a date and a time for scheduling.');
        return;
      }
      const parsed = new Date(`${scheduleDate}T${scheduleTime}`);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setBannerError('Scheduled date and time must be in the future.');
        return;
      }
      scheduledIso = parsed.toISOString();
    }

    setSubmittingAction(mode);
    try {
      const targets = selectedAccountIds.map((accId) => ({
        socialAccountId: accId,
        platformCaption: customizeMode[accId]
          ? customCaptions[accId] ?? mainCaption
          : mainCaption,
        platformTitle: customTitles[accId] || undefined,
      }));

      // If editing an existing draft/scheduled post and not publishing immediately
      if (editingPostId && mode !== 'publish_now') {
        const res = await fetch(`/api/admin/social-media/posts/${editingPostId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update',
            mainCaption,
            status: mode === 'schedule' ? 'scheduled' : 'draft',
            scheduledAt: scheduledIso,
            timezone: browserTimezone,
            targets,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update post.');
        setBannerSuccess(
          mode === 'schedule' ? 'Scheduled post updated.' : 'Draft updated.',
        );
        resetComposer();
        await loadAll();
        setActiveTab(mode === 'schedule' ? 'scheduled' : 'drafts');
        return;
      }

      const payload = {
        mode,
        mainCaption,
        scheduledAt: scheduledIso,
        timezone: browserTimezone,
        idempotencyKey: crypto.randomUUID(),
        draftId: editingPostId || undefined,
        targets,
        publicMediaUrls: publicMediaUrl.trim()
          ? [{ url: publicMediaUrl.trim(), type: publicMediaType }]
          : [],
      };

      let res: Response;
      if (localFiles.length > 0 && mode === 'publish_now') {
        const formData = new FormData();
        formData.append('payload', JSON.stringify(payload));
        localFiles.forEach((f) => formData.append('files', f.file));
        res = await fetch('/api/admin/social-media/posts', {
          method: 'POST',
          body: formData,
        });
      } else {
        if (localFiles.length > 0 && mode === 'schedule') {
          setBannerError(
            'Scheduled posts cannot store local media files in Supabase. Use Publish Now for local files or provide a public media URL.',
          );
          setSubmittingAction(null);
          return;
        }
        res = await fetch('/api/admin/social-media/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save or publish post.');
      }

      if (mode === 'publish_now') {
        setPublishResults(data.results || []);
        if (data.status === 'published') {
          setBannerSuccess('Post published to all selected platforms!');
          resetComposer();
        } else if (data.status === 'partially_published') {
          setBannerError(
            'Post published to some platforms, but failed on others. See per-platform results below.',
          );
        } else {
          setBannerError('Publishing failed. Check the per-platform error details below.');
        }
      } else if (mode === 'schedule') {
        setBannerSuccess('Post scheduled successfully.');
        resetComposer();
        setActiveTab('scheduled');
      } else {
        setBannerSuccess('Draft saved.');
        resetComposer();
        setActiveTab('drafts');
      }

      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmittingAction(null);
    }
  }

  async function disconnectAccount(account: SocialAccount) {
    if (!window.confirm(`Disconnect ${account.account_name} (${account.platform})?`)) return;
    setBannerError(null);
    try {
      const res = await fetch(`/api/admin/social-media/accounts?id=${account.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to disconnect account.');
      setBannerSuccess(`Disconnected ${account.account_name}.`);
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to disconnect.');
    }
  }

  async function cancelScheduledPost(postId: string) {
    if (!window.confirm('Cancel this scheduled post?')) return;
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/admin/social-media/posts/${postId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel.');
      setBannerSuccess('Scheduled post cancelled.');
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to cancel.');
    } finally {
      setBusyPostId(null);
    }
  }

  async function deleteDraftPost(postId: string) {
    if (!window.confirm('Delete this draft permanently?')) return;
    setBusyPostId(postId);
    try {
      const res = await fetch(`/api/admin/social-media/posts/${postId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete draft.');
      setBannerSuccess('Draft deleted.');
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setBusyPostId(null);
    }
  }

  async function retryFailedPost(postId: string) {
    setBusyPostId(postId);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const filesForRetry = retryFiles[postId] || [];
      let res: Response;
      if (filesForRetry.length > 0) {
        const formData = new FormData();
        filesForRetry.forEach((file) => formData.append('files', file));
        res = await fetch(`/api/admin/social-media/posts/${postId}/retry`, {
          method: 'POST',
          body: formData,
        });
      } else {
        res = await fetch(`/api/admin/social-media/posts/${postId}/retry`, {
          method: 'POST',
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Retry failed.');
      if (data.status === 'published') {
        setBannerSuccess('Retry succeeded! All failed platforms are now published.');
        setRetryFiles((prev) => {
          const next = { ...prev };
          delete next[postId];
          return next;
        });
      } else {
        setBannerError('Some platforms still failed. Check the updated error messages.');
      }
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setBusyPostId(null);
    }
  }

  const scheduledPosts = useMemo(
    () => posts.filter((p) => p.status === 'scheduled'),
    [posts],
  );
  const publishedPosts = useMemo(
    () => posts.filter((p) => ['published', 'partially_published'].includes(p.status)),
    [posts],
  );
  const draftPosts = useMemo(
    () => posts.filter((p) => p.status === 'draft'),
    [posts],
  );
  const failedPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          p.status === 'failed' ||
          p.social_post_platforms.some((t) => t.publishing_status === 'failed'),
      ),
    [posts],
  );

  const navTabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'accounts', label: 'Connected Accounts', count: connectedAccounts.length },
    { id: 'compose', label: 'Create Post' },
    { id: 'library', label: 'Hashtags & Mentions' },
    { id: 'scheduled', label: 'Scheduled Posts', count: scheduledPosts.length },
    { id: 'published', label: 'Published Posts', count: publishedPosts.length },
    { id: 'drafts', label: 'Drafts', count: draftPosts.length },
    { id: 'failed', label: 'Failed Posts', count: failedPosts.length },
  ];

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      {/* Header */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Admin
            </Link>
            <div>
              <h1 className="flex items-center gap-2 text-lg font-bold text-zinc-900 sm:text-xl">
                <Share2 className="h-5 w-5 text-[#F97602]" />
                Social Media Manager
              </h1>
              <p className="text-xs text-zinc-500">
                Pan-African Bitcoin Academy · Signed in as {adminEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                resetComposer();
                setActiveTab('compose');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97602] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#e06a00]"
            >
              <PenSquare className="h-3.5 w-3.5" />
              Create Post
            </button>
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="mx-auto max-w-7xl overflow-x-auto px-4 sm:px-6 lg:px-8">
          <nav className="flex gap-1 border-t border-zinc-100 pt-2">
            {navTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? 'border-[#F97602] text-[#F97602]'
                      : 'border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-900'
                  }`}
                >
                  {tab.label}
                  {typeof tab.count === 'number' && (
                    <span
                      className={`ml-1.5 rounded-full px-2 py-0.5 text-xs ${
                        active
                          ? 'bg-orange-50 text-[#F97602]'
                          : 'bg-zinc-100 text-zinc-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {bannerError && (
          <div className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{bannerError}</span>
            </div>
            <button type="button" onClick={() => setBannerError(null)} aria-label="Dismiss error">
              <X className="h-4 w-4 text-red-500" />
            </button>
          </div>
        )}

        {bannerSuccess && (
          <div className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{bannerSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerSuccess(null)}
              aria-label="Dismiss notice"
            >
              <X className="h-4 w-4 text-emerald-500" />
            </button>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <StatCard
                label="Connected Accounts"
                value={overview?.stats.connectedAccounts ?? connectedAccounts.length}
                accent
              />
              <StatCard label="Published Posts" value={overview?.stats.publishedPosts ?? 0} />
              <StatCard label="Scheduled Posts" value={overview?.stats.scheduledPosts ?? 0} />
              <StatCard label="Draft Posts" value={overview?.stats.draftPosts ?? 0} />
              <StatCard
                label="Failed Attempts"
                value={overview?.stats.failedAttempts ?? 0}
                danger={(overview?.stats.failedAttempts ?? 0) > 0}
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-zinc-200 bg-white p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-zinc-900">
                    Upcoming Scheduled Posts
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('scheduled')}
                    className="text-xs font-medium text-[#F97602] hover:underline"
                  >
                    View all
                  </button>
                </div>
                {!overview || overview.upcomingScheduled.length === 0 ? (
                  <p className="text-sm text-zinc-500">No upcoming scheduled posts.</p>
                ) : (
                  <ul className="divide-y divide-zinc-100">
                    {overview.upcomingScheduled.map((item) => (
                      <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                        <p className="line-clamp-2 text-sm text-zinc-800">
                          {item.main_caption || '(No caption)'}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#F97602]" />
                            {new Date(item.scheduled_at).toLocaleString()} ({item.timezone})
                          </span>
                          {item.social_post_platforms.map((p) => (
                            <PlatformBadge key={p.id} platform={p.platform} />
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-zinc-200 bg-white p-5">
                <h2 className="mb-4 text-base font-semibold text-zinc-900">
                  Recent Publishing Activity
                </h2>
                {!overview || overview.recentActivity.length === 0 ? (
                  <p className="text-sm text-zinc-500">No publishing activity recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-zinc-100">
                    {overview.recentActivity.map((log) => (
                      <li key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-800">
                            <span className="uppercase text-zinc-500">{log.platform}</span> ·{' '}
                            {log.action.replace(/_/g, ' ')}
                          </p>
                          {log.message && (
                            <p className="truncate text-xs text-zinc-500">{log.message}</p>
                          )}
                        </div>
                        <div className="shrink-0 text-right">
                          <StatusPill status={log.status} />
                          <p className="mt-1 text-[11px] text-zinc-400">
                            {new Date(log.created_at).toLocaleString()}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}

        {/* CONNECTED ACCOUNTS TAB */}
        {activeTab === 'accounts' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-zinc-200 bg-white p-5">
              <h2 className="text-base font-semibold text-zinc-900">Connect a Platform</h2>
              <p className="mt-1 text-sm text-zinc-500">
                Connect official PBA social accounts using OAuth 2.0. Access tokens are encrypted
                server-side and never exposed to the browser.
              </p>

              <div className="mt-4 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-zinc-700">
                <h3 className="font-semibold text-zinc-900">One-time setup in Vercel</h3>
                <ol className="mt-2 list-inside list-decimal space-y-1">
                  <li>Create an app in the platform’s developer portal.</li>
                  <li>
                    Add <code className="rounded bg-white px-1 py-0.5">SOCIAL_TOKEN_ENCRYPTION_KEY</code>{' '}
                    and that platform’s app credentials to Vercel → Project → Settings → Environment
                    Variables.
                  </li>
                  <li>Register the callback URL shown on that platform’s card.</li>
                  <li>Save the variables and redeploy, then return here to connect.</li>
                </ol>
                <p className="mt-2 text-xs text-zinc-600">
                  Generate the encryption key with{' '}
                  <code className="rounded bg-white px-1 py-0.5">
                    node -e &quot;console.log(require(&apos;crypto&apos;).randomBytes(32).toString(&apos;hex&apos;))&quot;
                  </code>
                  . Keep all client secrets private.
                </p>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ALL_PLATFORMS.map((platformId) => {
                  const spec = PLATFORM_SPECS[platformId];
                  const isConfigured = Boolean(configuredPlatforms[platformId]);
                  const redirectUri = `${siteOrigin}/api/admin/social-media/oauth/${platformId}/callback`;
                  return (
                    <div
                      key={platformId}
                      className="flex flex-col justify-between rounded-xl border border-zinc-200 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <PlatformBadge platform={platformId} />
                          {!isConfigured && (
                            <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              Env not set
                            </span>
                          )}
                        </div>
                        <h3 className="mt-3 text-sm font-semibold text-zinc-900">{spec.name}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                          {spec.apiLimitations}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-zinc-100">
                        <p className="text-xs font-medium text-zinc-700">OAuth callback URL</p>
                        <div className="mt-1 flex items-start gap-2">
                          <code className="min-w-0 flex-1 break-all rounded bg-zinc-50 p-2 text-[11px] text-zinc-600">
                            {redirectUri}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyRedirectUri(platformId)}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-200 px-2 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                            aria-label={`Copy ${spec.shortName} callback URL`}
                          >
                            {copiedRedirectPlatform === platformId ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedRedirectPlatform === platformId ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        {isConfigured ? (
                          <a
                            href={`/api/admin/social-media/oauth/${platformId}/start`}
                            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F97602] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#e06a00]"
                          >
                            Connect {spec.shortName}
                          </a>
                        ) : (
                          <div className="mt-3 text-xs text-zinc-500">
                            Add these Vercel variables, then redeploy:{' '}
                            {spec.requiredEnvVars.map((variable) => (
                              <code key={variable} className="ml-1 rounded bg-zinc-100 px-1 py-0.5">
                                {variable}
                              </code>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-zinc-200 bg-white p-5">
              <h2 className="mb-4 text-base font-semibold text-zinc-900">
                Connected & Saved Accounts
              </h2>
              {accounts.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  No social media accounts connected yet. Use the cards above to authenticate.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {accounts.map((acc) => {
                    const needsReconnect = acc.connection_status !== 'connected';
                    return (
                      <div
                        key={acc.id}
                        className="flex flex-col justify-between rounded-xl border border-zinc-200 p-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <PlatformBadge platform={acc.platform} />
                            <StatusPill status={acc.connection_status} />
                          </div>
                          <div className="mt-3">
                            <p className="font-semibold text-zinc-900">{acc.account_name}</p>
                            {acc.account_username && (
                              <p className="text-xs text-zinc-500">@{acc.account_username}</p>
                            )}
                            {acc.token_expires_at && (
                              <p className="mt-1 text-xs text-zinc-400">
                                Token expires: {new Date(acc.token_expires_at).toLocaleString()}
                              </p>
                            )}
                            {acc.scopes && acc.scopes.length > 0 && (
                              <p className="mt-1 text-[11px] text-zinc-400">
                                Scopes: {acc.scopes.join(', ')}
                              </p>
                            )}
                            {acc.last_error && (
                              <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-700">
                                {acc.last_error}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex items-center gap-2 border-t border-zinc-100 pt-3">
                          {needsReconnect && (
                            <a
                              href={`/api/admin/social-media/oauth/${acc.platform}/start`}
                              className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#F97602] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e06a00]"
                            >
                              Reconnect
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => disconnectAccount(acc)}
                            className="inline-flex items-center justify-center rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            Disconnect
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* CREATE POST TAB */}
        {activeTab === 'compose' && (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-6">
              {/* Account Selection */}
              <section className="rounded-xl border border-zinc-200 bg-white p-5">
                <h2 className="text-base font-semibold text-zinc-900">1. Select Destinations</h2>
                {connectedAccounts.length === 0 ? (
                  <div className="mt-3 rounded-lg border border-dashed border-zinc-300 p-4 text-sm text-zinc-600">
                    No active connected accounts.{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('accounts')}
                      className="font-semibold text-[#F97602] hover:underline"
                    >
                      Connect an account first
                    </button>
                    .
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    {connectedAccounts.map((acc) => {
                      const selected = selectedAccountIds.includes(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => toggleAccount(acc.id)}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                            selected
                              ? 'border-[#F97602] bg-orange-50 text-zinc-900 ring-1 ring-[#F97602]'
                              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          <PlatformBadge platform={acc.platform} />
                          <span className="font-medium">{acc.account_name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Main Caption & Media */}
              <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-zinc-900">2. Post Content</h2>
                    {editingPostId && (
                      <button
                        type="button"
                        onClick={resetComposer}
                        className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                  <span className="text-xs text-zinc-500">{mainCaption.length} characters</span>
                </div>

                <textarea
                  rows={5}
                  value={mainCaption}
                  onChange={(e) => setMainCaption(e.target.value)}
                  placeholder="Write your Pan-African Bitcoin Academy update, hashtags, and links..."
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#F97602] focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />

                {/* Hashtag & Link Helpers */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-zinc-500">Quick hashtags:</span>
                    {PBA_HASHTAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => appendHashtag(tag)}
                        className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-zinc-700 transition hover:border-[#F97602] hover:text-[#F97602]"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  {detectedLinks.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Link2 className="h-3.5 w-3.5" />
                      {detectedLinks.length} link(s) detected
                    </span>
                  )}
                </div>

                {/* Media Selection (Direct Upload — never stored in Supabase) */}
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-zinc-900">Media (Images or MP4 Video)</p>
                      <p className="text-xs text-zinc-500">
                        Uploaded directly to selected platforms — never stored in Supabase.
                      </p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100">
                      <Upload className="h-3.5 w-3.5" />
                      Select from Device
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,video/mp4"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {localFiles.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {localFiles.map((item) => (
                        <div
                          key={item.id}
                          className="relative overflow-hidden rounded-lg border border-zinc-200 bg-white"
                        >
                          {item.type === 'image' ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.previewUrl}
                              alt={item.file.name}
                              className="h-28 w-full object-cover"
                            />
                          ) : (
                            <video
                              src={item.previewUrl}
                              controls
                              className="h-28 w-full object-cover"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => removeLocalFile(item.id)}
                            className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black"
                            aria-label={`Remove ${item.file.name}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                          <div className="truncate px-2 py-1 text-[11px] text-zinc-600">
                            {item.file.name} ({(item.file.size / (1024 * 1024)).toFixed(2)} MB
                            {item.width && item.height ? ` · ${item.width}×${item.height}` : ''}
                            {item.durationSeconds ? ` · ${Math.round(item.durationSeconds)}s` : ''})
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {totalLocalPayloadBytes > VERCEL_SERVERLESS_PAYLOAD_LIMIT_BYTES && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                      Selected local files total{' '}
                      {(totalLocalPayloadBytes / (1024 * 1024)).toFixed(2)} MB, which exceeds
                      Vercel&apos;s 4.5 MB serverless request limit. For larger videos, use a
                      Public Media URL below or reduce video size.
                    </div>
                  )}

                  {/* Optional Public Media URL (for Instagram / Scheduled Media) */}
                  <div className="pt-2 border-t border-zinc-200">
                    <label className="block text-xs font-medium text-zinc-700">
                      Optional Public Media URL (Required for Instagram Graph API)
                    </label>
                    <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="url"
                        value={publicMediaUrl}
                        onChange={(e) => setPublicMediaUrl(e.target.value)}
                        placeholder="https://example.com/your-hosted-image-or-video.jpg"
                        className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-[#F97602] focus:outline-none"
                      />
                      <select
                        value={publicMediaType}
                        onChange={(e) =>
                          setPublicMediaType(e.target.value as 'image' | 'video')
                        }
                        className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
                      >
                        <option value="image">Image</option>
                        <option value="video">Video (MP4)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>

              {/* Platform-specific customization */}
              {selectedAccounts.length > 0 && (
                <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
                  <h2 className="text-base font-semibold text-zinc-900">
                    3. Platform Customization
                  </h2>
                  <div className="space-y-4">
                    {selectedAccounts.map((acc) => {
                      const spec = PLATFORM_SPECS[acc.platform];
                      const isCustom = Boolean(customizeMode[acc.id]);
                      const effectiveCaption = isCustom
                        ? customCaptions[acc.id] ?? mainCaption
                        : mainCaption;

                      return (
                        <div
                          key={acc.id}
                          className="rounded-lg border border-zinc-200 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <PlatformBadge platform={acc.platform} />
                              <span className="text-sm font-medium text-zinc-800">
                                {acc.account_name}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-[11px] text-zinc-500">
                                {countHashtags(effectiveCaption)}#
                                {spec.maxHashtags ? `/${spec.maxHashtags}` : ''} ·{' '}
                                {countMentions(effectiveCaption)}@
                                {spec.maxMentions ? `/${spec.maxMentions}` : ''}
                              </span>
                              <span
                                className={`text-xs ${
                                  effectiveCaption.length > spec.maxCaptionLength
                                    ? 'font-semibold text-red-600'
                                    : 'text-zinc-500'
                                }`}
                              >
                                {effectiveCaption.length} / {spec.maxCaptionLength.toLocaleString()}
                              </span>
                              {isCustom && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomizeMode((prev) => ({
                                      ...prev,
                                      [acc.id]: false,
                                    }));
                                    setCustomCaptions((prev) => {
                                      const next = { ...prev };
                                      delete next[acc.id];
                                      return next;
                                    });
                                  }}
                                  className="text-xs font-medium text-[#F97602] hover:underline"
                                >
                                  Reset to main
                                </button>
                              )}
                            </div>
                          </div>

                          {spec.supportsTitle && (
                            <div>
                              <label className="block text-xs font-medium text-zinc-700">
                                Video Title (required for {spec.shortName})
                              </label>
                              <input
                                type="text"
                                value={customTitles[acc.id] || ''}
                                onChange={(e) =>
                                  setCustomTitles((prev) => ({
                                    ...prev,
                                    [acc.id]: e.target.value,
                                  }))
                                }
                                placeholder="Enter video title..."
                                className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-[#F97602] focus:outline-none"
                              />
                            </div>
                          )}

                          <textarea
                            rows={3}
                            value={effectiveCaption}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomizeMode((prev) => ({ ...prev, [acc.id]: true }));
                              setCustomCaptions((prev) => ({
                                ...prev,
                                [acc.id]: val,
                              }));
                            }}
                            placeholder={`Customize caption, hashtags, and mentions for ${spec.shortName}...`}
                            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-[#F97602] focus:outline-none"
                          />

                          <PlatformHashtagMentionPicker
                            platform={acc.platform}
                            categories={hashtagCategories}
                            hashtags={savedHashtags}
                            groups={hashtagGroups}
                            mentions={savedMentions}
                            mentionLists={mentionLists}
                            onInsertText={(textToAppend) => {
                              setCustomizeMode((prev) => ({ ...prev, [acc.id]: true }));
                              setCustomCaptions((prev) => {
                                const base = prev[acc.id] ?? mainCaption;
                                const sep =
                                  base.trim().length === 0
                                    ? ''
                                    : base.endsWith(' ') || base.endsWith('\n')
                                      ? ''
                                      : ' ';
                                return { ...prev, [acc.id]: `${base}${sep}${textToAppend}` };
                              });
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Right column: Validation, Preview, and Publish Actions */}
            <div className="space-y-6">
              <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-zinc-900">Publish & Schedule</h2>
                  <button
                    type="button"
                    onClick={() => setShowPreview((p) => !p)}
                    className="text-xs font-medium text-[#F97602] hover:underline"
                  >
                    {showPreview ? 'Hide Preview' : 'Preview Post'}
                  </button>
                </div>

                {validationErrors.length > 0 && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 space-y-1">
                    <p className="font-semibold">Validation Issues:</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {validationErrors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {showPreview && (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      Per-Platform Preview
                    </p>
                    {selectedAccounts.length === 0 ? (
                      <p className="whitespace-pre-wrap text-sm text-zinc-900">
                        {mainCaption || '(Empty caption)'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {selectedAccounts.map((acc) => {
                          const effCaption = customizeMode[acc.id]
                            ? customCaptions[acc.id] ?? mainCaption
                            : mainCaption;
                          return (
                            <div
                              key={acc.id}
                              className="rounded-lg border border-zinc-200 bg-white p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between">
                                <PlatformBadge platform={acc.platform} />
                                <span className="text-[11px] text-zinc-400">
                                  {acc.account_name}
                                </span>
                              </div>
                              {customTitles[acc.id] && (
                                <p className="text-xs font-semibold text-zinc-900">
                                  {customTitles[acc.id]}
                                </p>
                              )}
                              <p className="whitespace-pre-wrap text-xs text-zinc-800">
                                {effCaption || '(Empty caption)'}
                              </p>
                              {localFiles.length > 0 && localFiles[0].type === 'image' && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={localFiles[0].previewUrl}
                                  alt="Preview"
                                  className="h-24 w-full rounded object-cover"
                                />
                              )}
                              {localFiles.length > 0 && localFiles[0].type === 'video' && (
                                <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                                  <Video className="h-3.5 w-3.5" />
                                  {localFiles[0].file.name}
                                </p>
                              )}
                              {publicMediaUrl.trim() && (
                                <p className="flex items-center gap-1.5 truncate text-xs text-zinc-500">
                                  <Link2 className="h-3.5 w-3.5" />
                                  {publicMediaUrl.trim()}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Schedule Date & Time */}
                <div className="rounded-lg border border-zinc-200 p-3.5 space-y-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                    <Calendar className="h-3.5 w-3.5 text-[#F97602]" />
                    Schedule for Later
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="time"
                      value={scheduleTime}
                      onChange={(e) => setScheduleTime(e.target.value)}
                      className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500">Timezone: {browserTimezone}</p>
                </div>

                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    disabled={Boolean(submittingAction) || selectedAccountIds.length === 0}
                    onClick={() => submitPost('publish_now')}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F97602] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#e06a00] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submittingAction === 'publish_now' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Publish Now
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(submittingAction) || selectedAccountIds.length === 0}
                    onClick={() => submitPost('schedule')}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#F97602] bg-white px-4 py-2 text-sm font-semibold text-[#F97602] transition hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submittingAction === 'schedule' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                    {editingPostId ? 'Update Schedule' : 'Schedule Post'}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => submitPost('draft')}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <FileText className="h-4 w-4" />
                    {editingPostId ? 'Update Draft' : 'Save as Draft'}
                  </button>
                </div>

                {publishResults && (
                  <div className="mt-4 space-y-2 border-t border-zinc-200 pt-4">
                    <p className="text-xs font-semibold text-zinc-700">
                      Per-Platform Publishing Results
                    </p>
                    {publishResults.map((res) => (
                      <div
                        key={res.postPlatformId}
                        className={`rounded-lg border p-2.5 text-xs ${
                          res.status === 'published'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-red-200 bg-red-50 text-red-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {res.accountName} ({res.platform})
                          </span>
                          <StatusPill status={res.status} />
                        </div>
                        {res.publishedUrl && (
                          <a
                            href={res.publishedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-emerald-700 underline"
                          >
                            View Post <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {res.errorMessage && <p className="mt-1">{res.errorMessage}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* HASHTAGS & MENTIONS LIBRARY TAB */}
        {activeTab === 'library' && (
          <HashtagMentionLibraryTab
            categories={hashtagCategories}
            hashtags={savedHashtags}
            groups={hashtagGroups}
            mentions={savedMentions}
            mentionLists={mentionLists}
            onReload={loadAll}
            onError={(msg) => setBannerError(msg)}
            onSuccess={(msg) => setBannerSuccess(msg)}
          />
        )}

        {/* SCHEDULED POSTS TAB */}
        {activeTab === 'scheduled' && (
          <PostListSection
            title="Scheduled Posts"
            emptyMessage="No scheduled posts."
            posts={scheduledPosts}
            busyPostId={busyPostId}
            renderActions={(post) => (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadPostIntoComposer(post)}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyPostId === post.id}
                  onClick={() => cancelScheduledPost(post.id)}
                  className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            )}
          />
        )}

        {/* PUBLISHED POSTS TAB */}
        {activeTab === 'published' && (
          <PostListSection
            title="Published Posts"
            emptyMessage="No published posts yet."
            posts={publishedPosts}
            busyPostId={busyPostId}
          />
        )}

        {/* DRAFTS TAB */}
        {activeTab === 'drafts' && (
          <PostListSection
            title="Drafts"
            emptyMessage="No saved drafts."
            posts={draftPosts}
            busyPostId={busyPostId}
            renderActions={(post) => (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadPostIntoComposer(post)}
                  className="rounded-lg bg-[#F97602] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e06a00]"
                >
                  Edit / Publish
                </button>
                <button
                  type="button"
                  disabled={busyPostId === post.id}
                  onClick={() => deleteDraftPost(post.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            )}
          />
        )}

        {/* FAILED POSTS TAB */}
        {activeTab === 'failed' && (
          <PostListSection
            title="Failed Publishing Attempts"
            emptyMessage="No failed posts."
            posts={failedPosts}
            busyPostId={busyPostId}
            renderActions={(post) => {
              const hadLocalMedia = post.social_post_media.some((m) =>
                m.media_reference.startsWith('local:'),
              );
              const attached = retryFiles[post.id] || [];
              return (
                <div className="flex flex-col items-end gap-2">
                  {hadLocalMedia && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
                      <Upload className="h-3 w-3" />
                      {attached.length > 0
                        ? `${attached.length} file(s) attached`
                        : 'Re-attach media'}
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,video/mp4"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          setRetryFiles((prev) => ({ ...prev, [post.id]: files }));
                        }}
                        className="hidden"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={busyPostId === post.id}
                    onClick={() => retryFailedPost(post.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97602] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e06a00] disabled:opacity-50"
                  >
                    {busyPostId === post.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Retry Failed Platforms
                  </button>
                </div>
              );
            }}
          />
        )}
      </main>
    </div>
  );
}

function readMediaMetadata(
  objectUrl: string,
  type: 'image' | 'video',
): Promise<{ width?: number; height?: number; durationSeconds?: number }> {
  return new Promise((resolve) => {
    if (type === 'image') {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve({});
      img.src = objectUrl;
      return;
    }

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      resolve({
        width: video.videoWidth,
        height: video.videoHeight,
        durationSeconds: Number.isFinite(video.duration) ? video.duration : undefined,
      });
    video.onerror = () => resolve({});
    video.src = objectUrl;
  });
}

function StatCard({
  label,
  value,
  accent,
  danger,
}: {
  label: string;
  value: number;
  accent?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p
        className={`mt-2 text-2xl font-bold ${
          danger ? 'text-red-600' : accent ? 'text-[#F97602]' : 'text-zinc-900'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function PostListSection({
  title,
  emptyMessage,
  posts,
  renderActions,
}: {
  title: string;
  emptyMessage: string;
  posts: SocialPostRecord[];
  busyPostId: string | null;
  renderActions?: (post: SocialPostRecord) => React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
      {posts.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <div key={post.id} className="rounded-xl border border-zinc-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={post.status} />
                    {post.scheduled_at && (
                      <span className="text-xs text-zinc-500">
                        Scheduled: {new Date(post.scheduled_at).toLocaleString()} ({post.timezone})
                      </span>
                    )}
                    <span className="text-xs text-zinc-400">
                      Updated {new Date(post.updated_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-900">
                    {post.main_caption || '(No main caption)'}
                  </p>
                </div>
                {renderActions && <div>{renderActions(post)}</div>}
              </div>

              {post.social_post_platforms.length > 0 && (
                <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {post.social_post_platforms.map((target) => (
                    <div
                      key={target.id}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <PlatformBadge platform={target.platform} />
                        <StatusPill status={target.publishing_status} />
                      </div>
                      <p className="mt-1.5 font-medium text-zinc-800">
                        {target.social_accounts?.account_name || 'Account'}
                      </p>
                      {target.published_at && (
                        <p className="mt-0.5 text-zinc-500">
                          Published {new Date(target.published_at).toLocaleString()}
                        </p>
                      )}
                      {target.published_url && (
                        <a
                          href={target.published_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-medium text-[#F97602] hover:underline"
                        >
                          View post <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {target.error_message && (
                        <p className="mt-1.5 rounded bg-red-50 p-2 text-red-700">
                          {target.error_message}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
