import React, { useMemo } from 'react';
import { Trophy, ThumbsUp, MessageSquareText, Radio } from 'lucide-react';
import type { CommentItem, ContentItem, PublicUser } from '../types';
import { UserAvatar } from './UserAvatar';

interface RankingsViewProps {
  contents: ContentItem[];
  comments: CommentItem[];
  users: PublicUser[];
  onNavigateProfile: (uid: string) => void;
  onSelectContent: (contentId: string) => void;
}

export const RankingsView: React.FC<RankingsViewProps> = ({
  contents,
  comments,
  users,
  onNavigateProfile,
  onSelectContent,
}) => {
  const topLikedContents = useMemo(() => {
    return [...contents]
      .sort((a, b) => b.likesCount - a.likesCount || a.dislikesCount - b.dislikesCount)
      .slice(0, 10);
  }, [contents]);

  const topAgreedOpinions = useMemo(() => {
    return [...comments]
      .sort((a, b) => b.agreesCount - a.agreesCount || a.disagreesCount - b.disagreesCount)
      .slice(0, 10);
  }, [comments]);

  const topInteractiveChannels = useMemo(() => {
    return [...users]
      .sort((a, b) => b.channelInteractionsCount - a.channelInteractionsCount)
      .slice(0, 10);
  }, [users]);

  const topContent = topLikedContents[0];
  const topOpinion = topAgreedOpinions[0];
  const topChannel = topInteractiveChannels[0];

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="font-brand text-2xl font-bold gold-brand-text">Platform Rankings</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Live leaderboards for Most Liked Content, Most Agreed Opinions, and Most Interactive Channels.
        </p>
      </div>

      {/* Three #1 Leaders */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#D4AF37]/60 bg-white dark:bg-[#1C1E22] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53]">
            <Trophy className="w-4 h-4" />
            Most Liked Content
          </div>
          {topContent ? (
            <>
              <button
                type="button"
                onClick={() => onSelectContent(topContent.id)}
                className="text-left text-base font-semibold text-zinc-900 dark:text-zinc-100 hover:underline line-clamp-2"
              >
                {topContent.title}
              </button>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                {topContent.likesCount} likes · @{topContent.creatorUniqueName}
              </p>
            </>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">No content ranked yet.</p>
          )}
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/60 bg-white dark:bg-[#1C1E22] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53]">
            <MessageSquareText className="w-4 h-4" />
            Most Agreed Opinion
          </div>
          {topOpinion ? (
            <>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2">
                &ldquo;{topOpinion.text}&rdquo;
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                {topOpinion.agreesCount} agrees · @{topOpinion.authorUniqueName}
              </p>
            </>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">No opinions ranked yet.</p>
          )}
        </div>

        <div className="rounded-2xl border border-[#D4AF37]/60 bg-white dark:bg-[#1C1E22] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53]">
            <Radio className="w-4 h-4" />
            Most Interactive Channel
          </div>
          {topChannel ? (
            <>
              <button
                type="button"
                onClick={() => onNavigateProfile(topChannel.uid)}
                className="text-left inline-flex items-center gap-2.5 text-base font-semibold text-zinc-900 dark:text-zinc-100 hover:underline"
              >
                <UserAvatar
                  avatarUrl={topChannel.avatarUrl}
                  displayName={topChannel.displayName}
                  size="sm"
                />
                <span>
                  {topChannel.displayName} (@{topChannel.uniqueName})
                </span>
              </button>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                {topChannel.channelInteractionsCount} total interactions &amp; responses
              </p>
            </>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">No channels ranked yet.</p>
          )}
        </div>
      </div>

      {/* Detailed Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <ThumbsUp className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
            Top Liked Content
          </h3>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {topLikedContents.map((c, idx) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectContent(c.id)}
                  className="text-left min-w-0 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
                >
                  <p className="text-xs font-semibold truncate">
                    {idx + 1}. {c.title}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    @{c.creatorUniqueName}
                    {c.category ? ` · ${c.category}` : ''}
                  </p>
                </button>
                <span className="text-xs font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53] shrink-0">
                  {c.likesCount}
                </span>
              </div>
            ))}
            {topLikedContents.length === 0 && (
              <p className="text-xs text-zinc-500 py-4">No content published yet.</p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
            Top Agreed Opinions
          </h3>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {topAgreedOpinions.map((op, idx) => (
              <div key={op.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-zinc-900 dark:text-zinc-100 line-clamp-2">
                    {idx + 1}. {op.text}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateProfile(op.authorUid)}
                    className="text-[11px] text-zinc-500 dark:text-zinc-400 hover:underline"
                  >
                    @{op.authorUniqueName} {op.isCreatorReply ? '· Creator Reply' : ''}
                  </button>
                </div>
                <span className="text-xs font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53] shrink-0">
                  {op.agreesCount}
                </span>
              </div>
            ))}
            {topAgreedOpinions.length === 0 && (
              <p className="text-xs text-zinc-500 py-4">No opinions posted yet.</p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
            Most Interactive Channels
          </h3>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {topInteractiveChannels.map((u, idx) => (
              <div key={u.uid} className="py-2.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateProfile(u.uid)}
                  className="text-left min-w-0 flex items-center gap-2.5 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
                >
                  <UserAvatar
                    avatarUrl={u.avatarUrl}
                    displayName={u.displayName}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">
                      {idx + 1}. {u.displayName}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      @{u.uniqueName} {u.country ? `· ${u.country}` : ''}
                    </p>
                  </div>
                </button>
                <span className="text-xs font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53] shrink-0">
                  {u.channelInteractionsCount}
                </span>
              </div>
            ))}
            {topInteractiveChannels.length === 0 && (
              <p className="text-xs text-zinc-500 py-4">No channels registered yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
