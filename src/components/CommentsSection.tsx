import React, { useMemo, useState } from 'react';
import { ThumbsUp, ThumbsDown, Reply, Send } from 'lucide-react';
import { doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { CommentItem, CommentStance, ContentItem, PublicUser } from '../types';
import { extractTagsFromText, generateSafeId, isAccountFrozen } from '../utils/media';
import { TagMentionInput } from './TagMentionInput';
import { UserAvatar } from './UserAvatar';

interface CommentsSectionProps {
  content: ContentItem;
  comments: CommentItem[];
  userStances: Map<string, CommentStance>;
  users: PublicUser[];
  currentUser: PublicUser | null;
  onRequireSignIn: () => void;
  onNavigateProfile: (uid: string) => void;
}

export const CommentsSection: React.FC<CommentsSectionProps> = ({
  content,
  comments,
  userStances,
  users,
  currentUser,
  onRequireSignIn,
  onNavigateProfile,
}) => {
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const usersByUniqueName = useMemo(() => {
    const map = new Map<string, PublicUser>();
    for (const u of users) {
      map.set(u.uniqueName.toLowerCase(), u);
    }
    return map;
  }, [users]);

  const topLevelComments = useMemo(() => {
    return comments
      .filter((c) => !c.parentCommentId)
      .sort((a, b) => b.agreesCount - a.agreesCount || a.disagreesCount - b.disagreesCount);
  }, [comments]);

  const repliesByParent = useMemo(() => {
    const map = new Map<string, CommentItem[]>();
    for (const c of comments) {
      if (c.parentCommentId) {
        const list = map.get(c.parentCommentId) || [];
        list.push(c);
        map.set(c.parentCommentId, list);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.agreesCount - a.agreesCount);
    }
    return map;
  }, [comments]);

  const topAgreedId = useMemo(() => {
    let best: CommentItem | null = null;
    for (const c of comments) {
      if (c.agreesCount > 0 && (!best || c.agreesCount > best.agreesCount)) {
        best = c;
      }
    }
    return best?.id || null;
  }, [comments]);

  const isCreator = Boolean(currentUser && currentUser.uid === content.creatorUid);
  const frozen = isAccountFrozen(currentUser);

  const handlePostComment = async (parentCommentId = '') => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    const rawText = parentCommentId ? replyText : commentText;
    if (!rawText.trim()) return;
    setErrorMsg('');

    if (frozen) {
      setErrorMsg('Your account is frozen until your overdue monthly platform fee is paid.');
      return;
    }
    if (currentUser.blockedUntil && currentUser.blockedUntil > Date.now()) {
      setErrorMsg('Your account is temporarily blocked from commenting.');
      return;
    }

    setPosting(true);
    try {
      const commentId = generateSafeId('cmt');
      const tagged = extractTagsFromText(rawText);
      const batch = writeBatch(db);
      batch.set(doc(db, 'comments', commentId), {
        id: commentId,
        contentId: content.id,
        authorUid: currentUser.uid,
        authorUniqueName: currentUser.uniqueName,
        authorDisplayName: currentUser.displayName,
        text: rawText.trim().slice(0, 1500),
        taggedUniqueNames: tagged,
        parentCommentId,
        isCreatorReply: Boolean(parentCommentId && isCreator),
        agreesCount: 0,
        disagreesCount: 0,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `comments/${commentId}`);
      }

      if (parentCommentId) {
        setReplyText('');
        setReplyingToId(null);
      } else {
        setCommentText('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setPosting(false);
    }
  };

  const handleToggleStance = async (comment: CommentItem, nextStance: 'agree' | 'disagree') => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (currentUser.blockedUntil && currentUser.blockedUntil > Date.now()) return;
    if (frozen) return;

    const stanceId = `${comment.id}_${currentUser.uid}`;
    const existing = userStances.get(comment.id);
    const batch = writeBatch(db);

    if (!existing) {
      batch.set(doc(db, 'comment_stances', stanceId), {
        commentId: comment.id,
        uid: currentUser.uid,
        stance: nextStance,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'comments', comment.id), {
        agreesCount: increment(nextStance === 'agree' ? 1 : 0),
        disagreesCount: increment(nextStance === 'disagree' ? 1 : 0),
      });
    } else if (existing.stance === nextStance) {
      batch.delete(doc(db, 'comment_stances', stanceId));
      batch.update(doc(db, 'comments', comment.id), {
        agreesCount: increment(nextStance === 'agree' ? -1 : 0),
        disagreesCount: increment(nextStance === 'disagree' ? -1 : 0),
      });
    } else {
      batch.update(doc(db, 'comment_stances', stanceId), {
        stance: nextStance,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'comments', comment.id), {
        agreesCount: increment(nextStance === 'agree' ? 1 : -1),
        disagreesCount: increment(nextStance === 'disagree' ? 1 : -1),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `comment_stances/${stanceId}`);
    }
  };

  const renderTaggedText = (text: string) => {
    const parts = text.split(/(@[a-z0-9_]{3,30})/gi);
    return parts.map((part, idx) => {
      if (part.startsWith('@')) {
        const handle = part.slice(1).toLowerCase();
        const target = usersByUniqueName.get(handle);
        if (target) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onNavigateProfile(target.uid)}
              className="font-semibold text-[#B48612] dark:text-[#E2BE53] hover:underline"
            >
              {part}
            </button>
          );
        }
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const renderCommentItem = (item: CommentItem, isReply = false) => {
    const myStance = userStances.get(item.id)?.stance;
    const isTopOpinion = topAgreedId === item.id;
    const replies = isReply ? [] : repliesByParent.get(item.id) || [];
    const authorProfile = usersByUniqueName.get(item.authorUniqueName.toLowerCase());

    return (
      <div
        key={item.id}
        className={`space-y-2.5 ${
          isReply ? 'ml-5 sm:ml-8 pl-4 border-l border-zinc-200 dark:border-zinc-700' : ''
        }`}
      >
        <div
          className={`rounded-lg border p-3.5 space-y-2 ${
            isTopOpinion
              ? 'border-[#D4AF37] bg-amber-50/30 dark:bg-[#222018]'
              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#141518]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <button
                type="button"
                onClick={() => onNavigateProfile(item.authorUid)}
                className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
              >
                <UserAvatar
                  avatarUrl={authorProfile?.avatarUrl}
                  displayName={item.authorDisplayName}
                  size="xs"
                />
                <span>
                  {item.authorDisplayName} (@{item.authorUniqueName})
                </span>
              </button>
              {item.isCreatorReply && (
                <>
                  <span aria-hidden="true" className="text-zinc-400">·</span>
                  <span className="font-semibold text-[#B48612] dark:text-[#E2BE53]">
                    Creator Reply
                  </span>
                </>
              )}
              {isTopOpinion && (
                <>
                  <span aria-hidden="true" className="text-zinc-400">·</span>
                  <span className="font-semibold text-[#B48612] dark:text-[#E2BE53]">
                    Most Agreed Opinion
                  </span>
                </>
              )}
            </div>
          </div>

          <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
            {renderTaggedText(item.text)}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleToggleStance(item, 'agree')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                myStance === 'agree'
                  ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37] font-semibold'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              Agree
              <span className="font-mono-tabular">{item.agreesCount}</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStance(item, 'disagree')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                myStance === 'disagree'
                  ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 border-zinc-800 dark:border-zinc-200 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
              }`}
            >
              <ThumbsDown className="w-3.5 h-3.5" />
              Disagree
              <span className="font-mono-tabular">{item.disagreesCount}</span>
            </button>

            {!isReply && isCreator && (
              <button
                type="button"
                onClick={() => setReplyingToId(replyingToId === item.id ? null : item.id)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53] hover:underline"
              >
                <Reply className="w-3.5 h-3.5" />
                Reply as Creator
              </button>
            )}
          </div>
        </div>

        {replyingToId === item.id && (
          <div className="ml-5 sm:ml-8 space-y-2">
            <TagMentionInput
              value={replyText}
              onChange={setReplyText}
              users={users}
              placeholder="Write creator reply... Type @ to tag a user"
              rows={2}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReplyingToId(null)}
                className="px-3 py-1.5 text-xs text-zinc-500"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={posting || frozen || !replyText.trim()}
                onClick={() => handlePostComment(item.id)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#D4AF37] text-[#141518] text-xs font-semibold disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                Post Reply
              </button>
            </div>
          </div>
        )}

        {replies.length > 0 && (
          <div className="space-y-2">{replies.map((r) => renderCommentItem(r, true))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Discussion &amp; Opinions ({comments.length})
        </h4>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Ranked by Most Agreed
        </span>
      </div>

      <div className="space-y-2">
        <TagMentionInput
          value={commentText}
          onChange={setCommentText}
          users={users}
          placeholder="Add a comment or tag someone with @uniquename..."
          rows={2}
        />
        {errorMsg && <p className="text-xs text-rose-500">{errorMsg}</p>}
        <div className="flex justify-end">
          <button
            type="button"
            disabled={posting || frozen || !commentText.trim()}
            onClick={() => handlePostComment('')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-xs font-semibold transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            Post Comment
          </button>
        </div>
      </div>

      {topLevelComments.length === 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
          No comments yet. Share the first opinion or tag a member with @uniquename.
        </p>
      ) : (
        <div className="space-y-3">{topLevelComments.map((c) => renderCommentItem(c, false))}</div>
      )}
    </div>
  );
};
