import React from 'react';
import { ThumbsUp, ThumbsDown, Flag, Trophy, MapPin } from 'lucide-react';
import { doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdCardItem,
  CommentItem,
  CommentStance,
  ContentItem,
  ContentVote,
  InteractionRecord,
  InteractionVote,
  PlatformSettings,
  PublicUser,
} from '../types';
import type { ResolvedDeviceFileState } from '../hooks/usePresence';
import { isAccountFrozen } from '../utils/media';
import { DeviceMediaFrame } from './DeviceMediaFrame';
import { AdsCardSlider } from './AdsCardSlider';
import { InteractAndResponsePanel } from './InteractAndResponsePanel';
import { CommentsSection } from './CommentsSection';
import { UserAvatar } from './UserAvatar';

interface ContentCardProps {
  content: ContentItem;
  isTopLiked: boolean;
  creatorProfile: PublicUser | undefined;
  ads: AdCardItem[];
  comments: CommentItem[];
  interactions: InteractionRecord[];
  userVote: ContentVote | undefined;
  userStances: Map<string, CommentStance>;
  userInteractionVotes: Map<string, InteractionVote>;
  users: PublicUser[];
  usersById: Map<string, PublicUser>;
  currentUser: PublicUser | null;
  isAdmin: boolean;
  platformSettings: PlatformSettings;
  onRequireSignIn: () => void;
  onNavigateProfile: (uid: string) => void;
  onReportTarget: (target: { type: 'content' | 'ad'; contentId: string; adId?: string; title: string }) => void;
  registerLocalFile: (resourceKey: string, file: File) => string;
  resolveDeviceFileState: (
    resourceKey: string,
    ownerUid: string
  ) => Partial<ResolvedDeviceFileState> & {
    online: boolean;
    previewUrl: string | null;
    fileName: string;
    mimeType: string;
  };
  requestRemoteFile: (resourceKey: string, force?: boolean) => void;
}

export const ContentCard: React.FC<ContentCardProps> = ({
  content,
  isTopLiked,
  creatorProfile,
  ads,
  comments,
  interactions,
  userVote,
  userStances,
  userInteractionVotes,
  users,
  usersById,
  currentUser,
  isAdmin,
  platformSettings,
  onRequireSignIn,
  onNavigateProfile,
  onReportTarget,
  registerLocalFile,
  resolveDeviceFileState,
  requestRemoteFile,
}) => {
  const handleVote = async (value: 'like' | 'dislike') => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (currentUser.blockedUntil && currentUser.blockedUntil > Date.now()) return;
    if (isAccountFrozen(currentUser)) return;

    const voteId = `${content.id}_${currentUser.uid}`;
    const batch = writeBatch(db);

    if (!userVote) {
      batch.set(doc(db, 'content_votes', voteId), {
        contentId: content.id,
        uid: currentUser.uid,
        value,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'contents', content.id), {
        likesCount: increment(value === 'like' ? 1 : 0),
        dislikesCount: increment(value === 'dislike' ? 1 : 0),
        updatedAt: serverTimestamp(),
      });
    } else if (userVote.value === value) {
      batch.delete(doc(db, 'content_votes', voteId));
      batch.update(doc(db, 'contents', content.id), {
        likesCount: increment(value === 'like' ? -1 : 0),
        dislikesCount: increment(value === 'dislike' ? -1 : 0),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'content_votes', voteId), {
        value,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'contents', content.id), {
        likesCount: increment(value === 'like' ? 1 : -1),
        dislikesCount: increment(value === 'dislike' ? 1 : -1),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `content_votes/${voteId}`);
    }
  };

  return (
    <article className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <button
              type="button"
              onClick={() => onNavigateProfile(content.creatorUid)}
              className="inline-flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
            >
              <UserAvatar
                avatarUrl={creatorProfile?.avatarUrl}
                displayName={content.creatorDisplayName}
                size="xs"
              />
              <span>
                {content.creatorDisplayName} (@{content.creatorUniqueName})
              </span>
            </button>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{content.sourceType.replace('_', ' ')}</span>
            {content.category && (
              <>
                <span aria-hidden="true">·</span>
                <span>{content.category}</span>
              </>
            )}
            {(content.country || creatorProfile?.country || content.city || creatorProfile?.city) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {[
                    content.city || creatorProfile?.city,
                    content.country || creatorProfile?.country,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </>
            )}
            {isTopLiked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#B48612] dark:text-[#E2BE53]">
                  <Trophy className="w-3.5 h-3.5" />
                  Most Liked Content
                </span>
              </>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-semibold text-zinc-900 dark:text-zinc-100 break-words">
            {content.title}
          </h3>
          {content.description && (
            <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {content.description}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            onReportTarget({
              type: 'content',
              contentId: content.id,
              title: content.title,
            })
          }
          title="Report content"
          className="p-2 rounded-lg text-zinc-400 hover:text-rose-500 transition-colors shrink-0"
        >
          <Flag className="w-4 h-4" />
        </button>
      </div>

      {/* Media Frame */}
      <DeviceMediaFrame
        sourceType={content.sourceType}
        mediaKind={content.mediaKind}
        mediaUrl={content.mediaUrl}
        title={content.title}
        resourceKey={`content_${content.id}`}
        ownerUid={content.creatorUid}
        deviceFileName={content.deviceFileName}
        deviceFileMime={content.deviceFileMime}
        deviceFileSize={content.deviceFileSize}
        resolveDeviceFileState={resolveDeviceFileState}
        requestRemoteFile={requestRemoteFile}
        registerLocalFile={registerLocalFile}
      />

      {/* Changeable Like / Dislike Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleVote('like')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              userVote?.value === 'like'
                ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37]'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-[#D4AF37]'
            }`}
          >
            <ThumbsUp className="w-4 h-4" />
            Like
            <span className="font-mono-tabular">{content.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => handleVote('dislike')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              userVote?.value === 'dislike'
                ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 border-zinc-800 dark:border-zinc-200'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-zinc-400'
            }`}
          >
            <ThumbsDown className="w-4 h-4" />
            Dislike
            <span className="font-mono-tabular">{content.dislikesCount}</span>
          </button>
        </div>

        <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
          {interactions.length} interactions · {comments.length} opinions
        </div>
      </div>

      {/* Ads Card directly between Video and Interact & Response */}
      <AdsCardSlider
        contentId={content.id}
        contentCreatorUid={content.creatorUid}
        contentCreatorUniqueName={content.creatorUniqueName}
        contentAdSlotPrice={content.adSlotPrice}
        contentAdSlotEndAt={content.adSlotEndAt}
        creatorProfile={creatorProfile}
        ads={ads}
        currentUser={currentUser}
        isAdmin={isAdmin}
        platformSettings={platformSettings}
        onRequireSignIn={onRequireSignIn}
        onReportAd={(ad) =>
          onReportTarget({
            type: 'ad',
            contentId: content.id,
            adId: ad.id,
            title: ad.title,
          })
        }
        registerLocalFile={registerLocalFile}
        resolveDeviceFileState={resolveDeviceFileState}
        requestRemoteFile={requestRemoteFile}
      />

      {/* Collapsible Interact & Recorded Responses Dialog */}
      <InteractAndResponsePanel
        content={content}
        creatorProfile={creatorProfile}
        interactions={interactions}
        userVote={userVote}
        userInteractionVotes={userInteractionVotes}
        users={users}
        usersById={usersById}
        currentUser={currentUser}
        platformSettings={platformSettings}
        onVoteContent={handleVote}
        onRequireSignIn={onRequireSignIn}
        onNavigateProfile={onNavigateProfile}
        registerLocalFile={registerLocalFile}
        resolveDeviceFileState={resolveDeviceFileState}
        requestRemoteFile={requestRemoteFile}
      />

      {/* Comments, Creator Replies, Tags & Agree/Disagree */}
      <CommentsSection
        content={content}
        comments={comments}
        userStances={userStances}
        users={users}
        currentUser={currentUser}
        onRequireSignIn={onRequireSignIn}
        onNavigateProfile={onNavigateProfile}
      />
    </article>
  );
};
