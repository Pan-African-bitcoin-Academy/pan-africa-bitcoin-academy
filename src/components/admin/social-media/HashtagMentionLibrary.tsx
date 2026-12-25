'use client';

import { useMemo, useState } from 'react';
import {
  AtSign,
  Check,
  FolderPlus,
  Hash,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ALL_PLATFORMS, PLATFORM_SPECS, SocialPlatform } from '@/lib/social/platforms';
import { PlatformBadge } from './PlatformIcon';

export interface HashtagCategory {
  id: string;
  name: string;
  is_default: boolean;
}

export interface SavedHashtag {
  id: string;
  category_id: string | null;
  tag: string;
  platforms: string[];
}

export interface HashtagGroup {
  id: string;
  name: string;
  hashtags: string[];
  platform: SocialPlatform | null;
}

export interface SavedMention {
  id: string;
  display_name: string;
  platform: SocialPlatform;
  username: string;
  platform_account_id: string | null;
  notes: string | null;
}

export interface MentionList {
  id: string;
  name: string;
  platform: SocialPlatform;
  mention_ids: string[];
}

export function HashtagMentionLibraryTab({
  categories,
  hashtags,
  groups,
  mentions,
  mentionLists,
  onReload,
  onError,
  onSuccess,
}: {
  categories: HashtagCategory[];
  hashtags: SavedHashtag[];
  groups: HashtagGroup[];
  mentions: SavedMention[];
  mentionLists: MentionList[];
  onReload: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}) {
  // Hashtag state
  const [tagSearch, setTagSearch] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newTag, setNewTag] = useState('');
  const [newTagCategoryId, setNewTagCategoryId] = useState<string>('');
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editingTagText, setEditingTagText] = useState('');
  const [editingTagCategory, setEditingTagCategory] = useState<string>('');
  const [selectedTagsForGroup, setSelectedTagsForGroup] = useState<string[]>([]);
  const [newGroupName, setNewGroupName] = useState('');

  // Mention state
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionPlatformFilter, setMentionPlatformFilter] = useState<string>('all');
  const [mDisplayName, setMDisplayName] = useState('');
  const [mPlatform, setMPlatform] = useState<SocialPlatform>('x');
  const [mUsername, setMUsername] = useState('');
  const [mAccountId, setMAccountId] = useState('');
  const [mNotes, setMNotes] = useState('');
  const [editingMentionId, setEditingMentionId] = useState<string | null>(null);
  const [selectedMentionsForList, setSelectedMentionsForList] = useState<string[]>([]);
  const [newMentionListName, setNewMentionListName] = useState('');
  const [lookupBusyId, setLookupBusyId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const filteredHashtags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    return hashtags.filter((h) => {
      const catMatch =
        selectedCategoryFilter === 'all' || h.category_id === selectedCategoryFilter;
      const textMatch = !q || h.tag.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [hashtags, tagSearch, selectedCategoryFilter]);

  const filteredMentions = useMemo(() => {
    const q = mentionSearch.trim().toLowerCase();
    return mentions.filter((m) => {
      const platMatch =
        mentionPlatformFilter === 'all' || m.platform === mentionPlatformFilter;
      const textMatch =
        !q ||
        m.display_name.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q);
      return platMatch && textMatch;
    });
  }, [mentions, mentionSearch, mentionPlatformFilter]);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/social-media/hashtags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: 'category', name: newCategoryName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add category.');
      setNewCategoryName('');
      onSuccess('Category created.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add category.');
    } finally {
      setBusy(false);
    }
  }

  async function addHashtag(e: React.FormEvent) {
    e.preventDefault();
    if (!newTag.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/social-media/hashtags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'hashtag',
          tag: newTag,
          categoryId: newTagCategoryId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save hashtag.');
      setNewTag('');
      onSuccess('Hashtag saved.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save hashtag.');
    } finally {
      setBusy(false);
    }
  }

  async function saveEditHashtag(id: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/social-media/hashtags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          tag: editingTagText,
          categoryId: editingTagCategory || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update hashtag.');
      setEditingTagId(null);
      onSuccess('Hashtag updated.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update hashtag.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteEntity(
    endpoint: 'hashtags' | 'mentions',
    entity: 'hashtag' | 'group' | 'mention' | 'list',
    id: string,
  ) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/social-media/${endpoint}?entity=${entity}&id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete item.');
      onSuccess('Deleted.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  }

  async function saveHashtagGroup() {
    if (!newGroupName.trim() || selectedTagsForGroup.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/social-media/hashtags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'group',
          name: newGroupName,
          hashtags: selectedTagsForGroup,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save hashtag group.');
      setNewGroupName('');
      setSelectedTagsForGroup([]);
      onSuccess('Hashtag group saved.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save hashtag group.');
    } finally {
      setBusy(false);
    }
  }

  async function saveMention(e: React.FormEvent) {
    e.preventDefault();
    if (!mDisplayName.trim() || !mUsername.trim()) return;
    setBusy(true);
    try {
      const isEditing = Boolean(editingMentionId);
      const res = await fetch('/api/admin/social-media/mentions', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEditing
            ? {
                id: editingMentionId,
                displayName: mDisplayName,
                username: mUsername,
                platformAccountId: mAccountId || null,
                notes: mNotes || null,
              }
            : {
                entity: 'mention',
                displayName: mDisplayName,
                platform: mPlatform,
                username: mUsername,
                platformAccountId: mAccountId || null,
                notes: mNotes || null,
              },
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save mention.');
      setEditingMentionId(null);
      setMDisplayName('');
      setMUsername('');
      setMAccountId('');
      setMNotes('');
      onSuccess(isEditing ? 'Mention updated.' : 'Mention saved.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save mention.');
    } finally {
      setBusy(false);
    }
  }

  async function lookupMention(mentionId: string) {
    setLookupBusyId(mentionId);
    try {
      const res = await fetch('/api/admin/social-media/mentions/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mentionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lookup failed.');
      if (data.resolved) {
        onSuccess(data.message || 'Account verified.');
        await onReload();
      } else {
        onError(data.message || 'Could not resolve username via API.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookupBusyId(null);
    }
  }

  async function saveMentionList() {
    if (!newMentionListName.trim() || selectedMentionsForList.length === 0) return;
    const first = mentions.find((m) => m.id === selectedMentionsForList[0]);
    if (!first) return;
    const samePlatform = selectedMentionsForList.every(
      (id) => mentions.find((m) => m.id === id)?.platform === first.platform,
    );
    if (!samePlatform) {
      onError('A mention list must contain accounts from the same platform.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/admin/social-media/mentions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'list',
          name: newMentionListName,
          platform: first.platform,
          mentionIds: selectedMentionsForList,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save mention list.');
      setNewMentionListName('');
      setSelectedMentionsForList([]);
      onSuccess('Mention list saved.');
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save mention list.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* HASHTAG LIBRARY */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
            <Hash className="h-4 w-4 text-[#F97602]" />
            Hashtag Library
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Organize reusable hashtags by category and save groups for quick insertion.
          </p>
        </div>

        {/* Add Category */}
        <form onSubmit={addCategory} className="flex gap-2">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="New category name..."
            className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs focus:border-[#F97602] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !newCategoryName.trim()}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Add Category
          </button>
        </form>

        {/* Add Hashtag */}
        <form onSubmit={addHashtag} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="#BitcoinAfrica"
            className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs focus:border-[#F97602] focus:outline-none"
          />
          <select
            value={newTagCategoryId}
            onChange={(e) => setNewTagCategoryId(e.target.value)}
            className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy || !newTag.trim()}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#F97602] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e06a00] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        {/* Search & Filter */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="text"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder="Search hashtags..."
              className="w-full rounded-lg border border-zinc-200 pl-8 pr-3 py-1.5 text-xs focus:border-[#F97602] focus:outline-none"
            />
          </div>
          <select
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Hashtag List */}
        <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {filteredHashtags.length === 0 ? (
            <p className="p-4 text-center text-xs text-zinc-500">
              No saved hashtags match your filter.
            </p>
          ) : (
            filteredHashtags.map((item) => {
              const checked = selectedTagsForGroup.includes(item.tag);
              return (
                <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  {editingTagId === item.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="text"
                        value={editingTagText}
                        onChange={(e) => setEditingTagText(e.target.value)}
                        className="w-32 rounded border border-zinc-300 px-2 py-1 text-xs"
                      />
                      <select
                        value={editingTagCategory}
                        onChange={(e) => setEditingTagCategory(e.target.value)}
                        className="rounded border border-zinc-300 px-2 py-1 text-xs"
                      >
                        <option value="">Uncategorized</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => saveEditHashtag(item.id)}
                        className="rounded bg-[#F97602] px-2 py-1 text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTagId(null)}
                        className="text-zinc-500"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedTagsForGroup((prev) =>
                              checked ? prev.filter((t) => t !== item.tag) : [...prev, item.tag],
                            )
                          }
                          className="rounded border-zinc-300 text-[#F97602]"
                        />
                        <span className="font-medium text-zinc-900">{item.tag}</span>
                        {item.category_id && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
                            {categoryMap.get(item.category_id) || 'Category'}
                          </span>
                        )}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTagId(item.id);
                            setEditingTagText(item.tag);
                            setEditingTagCategory(item.category_id || '');
                          }}
                          className="p-1 text-zinc-400 hover:text-zinc-700"
                          title="Edit hashtag"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteEntity('hashtags', 'hashtag', item.id)}
                          className="p-1 text-zinc-400 hover:text-red-600"
                          title="Delete hashtag"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Save Selected as Group */}
        {selectedTagsForGroup.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-orange-200 bg-orange-50 p-2.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder={`Group name for ${selectedTagsForGroup.length} tag(s)...`}
              className="flex-1 rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs"
            />
            <button
              type="button"
              onClick={saveHashtagGroup}
              disabled={busy || !newGroupName.trim()}
              className="rounded bg-[#F97602] px-3 py-1 text-xs font-semibold text-white"
            >
              Save Group
            </button>
          </div>
        )}

        {/* Saved Hashtag Groups */}
        {groups.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-zinc-100">
            <p className="text-xs font-semibold text-zinc-700">Saved Hashtag Groups</p>
            <div className="space-y-1.5">
              {groups.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-800">{g.name}</span>
                    <p className="truncate text-[11px] text-zinc-500">{g.hashtags.join(' ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteEntity('hashtags', 'group', g.id)}
                    className="text-zinc-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* MENTION MANAGEMENT */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
            <AtSign className="h-4 w-4 text-[#F97602]" />
            Mention Management
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Save partner accounts and handles per platform. Account IDs are only populated when
            provided or verified via an official platform API.
          </p>
        </div>

        <form onSubmit={saveMention} className="space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={mDisplayName}
              onChange={(e) => setMDisplayName(e.target.value)}
              placeholder="Organization / Person Name"
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs"
              required
            />
            <select
              value={mPlatform}
              disabled={Boolean(editingMentionId)}
              onChange={(e) => setMPlatform(e.target.value as SocialPlatform)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs disabled:opacity-60"
            >
              {ALL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_SPECS[p].name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={mUsername}
              onChange={(e) => setMUsername(e.target.value)}
              placeholder="@username"
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs"
              required
            />
            <input
              type="text"
              value={mAccountId}
              onChange={(e) => setMAccountId(e.target.value)}
              placeholder="Optional Platform ID / URN"
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={mNotes}
              onChange={(e) => setMNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#F97602] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e06a00] disabled:opacity-50"
            >
              {editingMentionId ? 'Update Mention' : 'Save Mention'}
            </button>
            {editingMentionId && (
              <button
                type="button"
                onClick={() => {
                  setEditingMentionId(null);
                  setMDisplayName('');
                  setMUsername('');
                  setMAccountId('');
                  setMNotes('');
                }}
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-600"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        {/* Search & Platform filter */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="text"
              value={mentionSearch}
              onChange={(e) => setMentionSearch(e.target.value)}
              placeholder="Search saved mentions..."
              className="w-full rounded-lg border border-zinc-200 pl-8 pr-3 py-1.5 text-xs focus:border-[#F97602] focus:outline-none"
            />
          </div>
          <select
            value={mentionPlatformFilter}
            onChange={(e) => setMentionPlatformFilter(e.target.value)}
            className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Platforms</option>
            {ALL_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_SPECS[p].shortName}
              </option>
            ))}
          </select>
        </div>

        {/* Mention List */}
        <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {filteredMentions.length === 0 ? (
            <p className="p-4 text-center text-xs text-zinc-500">
              No saved mentions match your filter.
            </p>
          ) : (
            filteredMentions.map((m) => {
              const checked = selectedMentionsForList.includes(m.id);
              const canLookup = PLATFORM_SPECS[m.platform].supportsMentionLookup;
              return (
                <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <label className="flex min-w-0 items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedMentionsForList((prev) =>
                          checked ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                        )
                      }
                      className="rounded border-zinc-300 text-[#F97602]"
                    />
                    <PlatformBadge platform={m.platform} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-zinc-900">
                        {m.display_name} <span className="text-zinc-500">{m.username}</span>
                      </p>
                      {m.platform_account_id && (
                        <p className="truncate text-[10px] text-emerald-700">
                          ID: {m.platform_account_id}
                        </p>
                      )}
                    </div>
                  </label>
                  <div className="flex shrink-0 items-center gap-1">
                    {canLookup && (
                      <button
                        type="button"
                        disabled={lookupBusyId === m.id}
                        onClick={() => lookupMention(m.id)}
                        className="rounded border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                        title="Verify username via official X API"
                      >
                        {lookupBusyId === m.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          'Lookup ID'
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMentionId(m.id);
                        setMDisplayName(m.display_name);
                        setMPlatform(m.platform);
                        setMUsername(m.username);
                        setMAccountId(m.platform_account_id || '');
                        setMNotes(m.notes || '');
                      }}
                      className="p-1 text-zinc-400 hover:text-zinc-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteEntity('mentions', 'mention', m.id)}
                      className="p-1 text-zinc-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {selectedMentionsForList.length > 0 && (
          <div className="flex gap-2 rounded-lg border border-orange-200 bg-orange-50 p-2.5">
            <input
              type="text"
              value={newMentionListName}
              onChange={(e) => setNewMentionListName(e.target.value)}
              placeholder={`List name for ${selectedMentionsForList.length} account(s)...`}
              className="flex-1 rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs"
            />
            <button
              type="button"
              onClick={saveMentionList}
              disabled={busy || !newMentionListName.trim()}
              className="rounded bg-[#F97602] px-3 py-1 text-xs font-semibold text-white"
            >
              Save List
            </button>
          </div>
        )}

        {mentionLists.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-zinc-100">
            <p className="text-xs font-semibold text-zinc-700">Saved Mention Lists</p>
            <div className="space-y-1.5">
              {mentionLists.map((list) => (
                <div
                  key={list.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <PlatformBadge platform={list.platform} />
                    <span className="font-semibold text-zinc-800">{list.name}</span>
                    <span className="text-zinc-500">({list.mention_ids.length} accounts)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteEntity('mentions', 'list', list.id)}
                    className="text-zinc-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function PlatformHashtagMentionPicker({
  platform,
  categories,
  hashtags,
  groups,
  mentions,
  mentionLists,
  onInsertText,
}: {
  platform: SocialPlatform;
  categories: HashtagCategory[];
  hashtags: SavedHashtag[];
  groups: HashtagGroup[];
  mentions: SavedMention[];
  mentionLists: MentionList[];
  onInsertText: (textToAppend: string) => void;
}) {
  const [openPanel, setOpenPanel] = useState<'hashtags' | 'mentions' | null>(null);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const platformMentions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mentions.filter(
      (m) =>
        m.platform === platform &&
        (!q ||
          m.display_name.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q)),
    );
  }, [mentions, platform, search]);

  const platformMentionLists = useMemo(
    () => mentionLists.filter((l) => l.platform === platform),
    [mentionLists, platform],
  );

  const filteredTags = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hashtags.filter((h) => {
      const catMatch = categoryId === 'all' || h.category_id === categoryId;
      const qMatch = !q || h.tag.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [hashtags, categoryId, search]);

  const spec = PLATFORM_SPECS[platform];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSearch('');
            setOpenPanel((cur) => (cur === 'hashtags' ? null : 'hashtags'));
          }}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
            openPanel === 'hashtags'
              ? 'border-[#F97602] bg-orange-50 text-[#F97602]'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          <Hash className="h-3.5 w-3.5" />
          Insert Hashtags
        </button>
        <button
          type="button"
          onClick={() => {
            setSearch('');
            setOpenPanel((cur) => (cur === 'mentions' ? null : 'mentions'));
          }}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
            openPanel === 'mentions'
              ? 'border-[#F97602] bg-orange-50 text-[#F97602]'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          <AtSign className="h-3.5 w-3.5" />
          Insert Mentions
        </button>
      </div>

      {openPanel === 'hashtags' && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved hashtags..."
              className="flex-1 rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs"
            />
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {groups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-zinc-500">Groups:</span>
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onInsertText(g.hashtags.join(' '))}
                  className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-[#F97602] hover:bg-orange-100"
                >
                  + {g.name} ({g.hashtags.length})
                </button>
              ))}
            </div>
          )}

          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {filteredTags.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No saved hashtags found. Add hashtags in the Hashtags & Mentions tab.
              </p>
            ) : (
              filteredTags.map((h) => {
                const selected = selectedTags.includes(h.tag);
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() =>
                      setSelectedTags((prev) =>
                        selected ? prev.filter((t) => t !== h.tag) : [...prev, h.tag],
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition ${
                      selected
                        ? 'border-[#F97602] bg-[#F97602] text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                    {h.tag}
                  </button>
                );
              })
            )}
          </div>

          {selectedTags.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onInsertText(selectedTags.join(' '));
                  setSelectedTags([]);
                  setOpenPanel(null);
                }}
                className="rounded-lg bg-[#F97602] px-3 py-1 text-xs font-semibold text-white hover:bg-[#e06a00]"
              >
                Insert {selectedTags.length} Selected
              </button>
            </div>
          )}
        </div>
      )}

      {openPanel === 'mentions' && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2.5">
          <p className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
            {spec.mentionNotes}
          </p>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search saved ${spec.shortName} mentions...`}
            className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs"
          />

          {platformMentionLists.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-zinc-500">Lists:</span>
              {platformMentionLists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => {
                    const handles = list.mention_ids
                      .map((id) => mentions.find((m) => m.id === id)?.username)
                      .filter(Boolean);
                    if (handles.length > 0) onInsertText(handles.join(' '));
                  }}
                  className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-[#F97602] hover:bg-orange-100"
                >
                  + {list.name} ({list.mention_ids.length})
                </button>
              ))}
            </div>
          )}

          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {platformMentions.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No saved {spec.shortName} mentions yet. Add them in the Hashtags & Mentions tab.
              </p>
            ) : (
              platformMentions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onInsertText(m.username)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-xs text-zinc-700 hover:border-[#F97602] hover:text-[#F97602]"
                  title={m.platform_account_id ? `ID: ${m.platform_account_id}` : 'Plain text handle'}
                >
                  <span className="font-medium">{m.display_name}</span>
                  <span className="text-zinc-500">{m.username}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
