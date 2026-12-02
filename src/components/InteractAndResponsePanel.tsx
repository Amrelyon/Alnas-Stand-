import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  HelpCircle,
  MessageSquare,
  Video,
  Music,
  Image as ImageIcon,
  Star,
  CreditCard,
  MapPin,
  Globe,
  FileText,
  Briefcase,
  Award,
  CheckCircle2,
  XCircle,
  Upload,
  Printer,
  Sparkles,
  Pin,
  Trophy,
  ThumbsUp,
  ThumbsDown,
  BarChart3,
  Bot,
  SlidersHorizontal,
} from 'lucide-react';
import { doc, increment, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ContentItem,
  ContentVote,
  InteractionKind,
  InteractionRecord,
  InteractionStatus,
  InteractionVote,
  PaymentMethodKind,
  PlatformSettings,
  PublicUser,
} from '../types';
import { extractTagsFromText, generateSafeId, isAccountFrozen, isSafeHttpUrl } from '../utils/media';
import { DeviceMediaFrame } from './DeviceMediaFrame';
import { AliradaPaymentWidget } from './AliradaPaymentWidget';
import { CertificateModal } from './CertificateModal';
import { TagMentionInput } from './TagMentionInput';
import { UserAvatar } from './UserAvatar';
import type { ResolvedDeviceFileState } from '../hooks/usePresence';

interface InteractAndResponsePanelProps {
  content: ContentItem;
  creatorProfile: PublicUser | undefined;
  interactions: InteractionRecord[];
  userVote: ContentVote | undefined;
  userInteractionVotes: Map<string, InteractionVote>;
  users: PublicUser[];
  usersById: Map<string, PublicUser>;
  currentUser: PublicUser | null;
  platformSettings: PlatformSettings;
  onVoteContent: (value: 'like' | 'dislike') => void;
  onRequireSignIn: () => void;
  onNavigateProfile: (uid: string) => void;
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

const INTERACTION_KINDS: Array<{
  id: InteractionKind;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'comment', label: 'Comment & Reply', icon: MessageSquare },
  { id: 'quiz', label: 'Quiz', icon: HelpCircle },
  { id: 'poll', label: 'Poll & Vote', icon: BarChart3 },
  { id: 'qa', label: 'Q & A', icon: HelpCircle },
  { id: 'respond_video', label: 'Video Response', icon: Video },
  { id: 'audio', label: 'Audio Response', icon: Music },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'document', label: 'Document', icon: FileText },
  { id: 'site', label: 'Website', icon: Globe },
  { id: 'location', label: 'Location', icon: MapPin },
  { id: 'payment', label: 'Payment / Donate', icon: CreditCard },
  { id: 'project_service', label: 'Project / Service', icon: Briefcase },
  { id: 'rating', label: 'Rating', icon: Star },
];

type ResponseFilterKey =
  | 'global'
  | 'country'
  | 'city'
  | 'highest_rated'
  | 'most_agreed'
  | 'latest'
  | 'certified'
  | 'rewarded';

const RESPONSE_FILTERS: Array<{ id: ResponseFilterKey; label: string }> = [
  { id: 'global', label: 'Global' },
  { id: 'country', label: 'Country' },
  { id: 'city', label: 'City' },
  { id: 'highest_rated', label: 'Highest Rated' },
  { id: 'most_agreed', label: 'Most Agreed' },
  { id: 'latest', label: 'Latest' },
  { id: 'certified', label: 'Certified' },
  { id: 'rewarded', label: 'Rewarded' },
];

function getTimestampMs(createdAt: unknown): number {
  if (!createdAt) return 0;
  if (typeof (createdAt as { toMillis?: () => number }).toMillis === 'function') {
    return (createdAt as { toMillis: () => number }).toMillis();
  }
  if (typeof (createdAt as { seconds?: number }).seconds === 'number') {
    return (createdAt as { seconds: number }).seconds * 1000;
  }
  const d = new Date(String(createdAt));
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function formatResponseDate(createdAt: unknown): string {
  const ms = getTimestampMs(createdAt);
  if (!ms) return 'Just now';
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Just now';
  }
}

export const InteractAndResponsePanel: React.FC<InteractAndResponsePanelProps> = ({
  content,
  creatorProfile,
  interactions,
  userVote,
  userInteractionVotes,
  users,
  usersById,
  currentUser,
  platformSettings,
  onVoteContent,
  onRequireSignIn,
  onNavigateProfile,
  registerLocalFile,
  resolveDeviceFileState,
  requestRemoteFile,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'interact' | 'responses'>('interact');
  const [kind, setKind] = useState<InteractionKind>('comment');

  // Interact form state
  const [summaryText, setSummaryText] = useState('');
  const [ratingValue, setRatingValue] = useState(5);
  const [quizAnswerIndex, setQuizAnswerIndex] = useState(-1);
  const [mediaUrl, setMediaUrl] = useState('');
  const [useDeviceFile, setUseDeviceFile] = useState(false);
  const [deviceFile, setDeviceFile] = useState<File | null>(null);
  const [locationText, setLocationText] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKind>('link');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [aliradaSenderUid, setAliradaSenderUid] = useState(currentUser?.aliradaUid || '');
  const [aliradaReceiverUid, setAliradaReceiverUid] = useState(creatorProfile?.aliradaUid || '');
  const [aliradaListenerEvent, setAliradaListenerEvent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Creator inline criteria/rewards config editor
  const [editingConfig, setEditingConfig] = useState(false);
  const [cfgCriteria, setCfgCriteria] = useState(content.evaluationCriteria || '');
  const [cfgRewardText, setCfgRewardText] = useState(content.rewardConfigText || '');
  const [cfgCertTitle, setCfgCertTitle] = useState(content.certificateConfigTitle || '');
  const [cfgPoints, setCfgPoints] = useState(content.pointsConfig ? String(content.pointsConfig) : '');
  const [cfgBadge, setCfgBadge] = useState(content.badgeConfig || '');
  const [cfgCashReward, setCfgCashReward] = useState(content.cashRewardConfig || '');
  const [savingConfig, setSavingConfig] = useState(false);

  // Responses filter state
  const [responseFilter, setResponseFilter] = useState<ResponseFilterKey>('global');
  const [responseCountryFilter, setResponseCountryFilter] = useState('');
  const [responseCityFilter, setResponseCityFilter] = useState('');

  // Creator evaluation drawer state
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [evalStatus, setEvalStatus] = useState<InteractionStatus>('approved');
  const [evalPinned, setEvalPinned] = useState(false);
  const [evalWinner, setEvalWinner] = useState(false);
  const [evalOutlined, setEvalOutlined] = useState(true);
  const [evalScore, setEvalScore] = useState('');
  const [evalText, setEvalText] = useState('');
  const [evalReward, setEvalReward] = useState('');
  const [evalPoints, setEvalPoints] = useState('');
  const [evalBadge, setEvalBadge] = useState('');
  const [evalCashReward, setEvalCashReward] = useState('');
  const [evalIssueCert, setEvalIssueCert] = useState(false);
  const [evalCertTitle, setEvalCertTitle] = useState('Certificate of Excellence');
  const [evalSaving, setEvalSaving] = useState(false);

  // Optional AI evaluation state
  const [aiEvaluatingId, setAiEvaluatingId] = useState<string | null>(null);
  const [aiErrorMsg, setAiErrorMsg] = useState('');

  const [printingRecord, setPrintingRecord] = useState<InteractionRecord | null>(null);

  const isCreator = Boolean(currentUser && currentUser.uid === content.creatorUid);
  const frozen = isAccountFrozen(currentUser);

  const usersByUniqueName = useMemo(() => {
    const map = new Map<string, PublicUser>();
    for (const u of users) {
      map.set(u.uniqueName.toLowerCase(), u);
    }
    return map;
  }, [users]);

  const availableResponseCountries = useMemo(() => {
    const set = new Set<string>();
    for (const r of interactions) {
      const c = r.responderCountry || usersById.get(r.responderUid)?.country || '';
      if (c.trim()) set.add(c.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [interactions, usersById]);

  const availableResponseCities = useMemo(() => {
    const set = new Set<string>();
    for (const r of interactions) {
      const c = r.responderCity || usersById.get(r.responderUid)?.city || '';
      if (c.trim()) set.add(c.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [interactions, usersById]);

  const filteredResponses = useMemo(() => {
    let list = [...interactions];

    if (responseFilter === 'country' && responseCountryFilter.trim()) {
      const target = responseCountryFilter.trim().toLowerCase();
      list = list.filter((r) => {
        const c = (r.responderCountry || usersById.get(r.responderUid)?.country || '')
          .trim()
          .toLowerCase();
        return c.includes(target);
      });
    } else if (responseFilter === 'city' && responseCityFilter.trim()) {
      const target = responseCityFilter.trim().toLowerCase();
      list = list.filter((r) => {
        const c = (r.responderCity || usersById.get(r.responderUid)?.city || '')
          .trim()
          .toLowerCase();
        return c.includes(target);
      });
    } else if (responseFilter === 'certified') {
      list = list.filter((r) => r.certificateIssued);
    } else if (responseFilter === 'rewarded') {
      list = list.filter(
        (r) =>
          Boolean(r.rewardText) ||
          Boolean(r.badgeAwarded) ||
          Boolean(r.cashRewardAwarded) ||
          Number(r.pointsAwarded || 0) > 0
      );
    }

    const avgRating = (rec: InteractionRecord) => {
      const cnt = Number(rec.communityRatingCount || 0);
      if (cnt > 0) return Number(rec.communityRatingSum || 0) / cnt;
      return Number(rec.ratingValue || 0);
    };

    list.sort((a, b) => {
      if (responseFilter === 'highest_rated') {
        const diff = avgRating(b) - avgRating(a);
        if (diff !== 0) return diff;
      } else if (responseFilter === 'most_agreed') {
        const diff = Number(b.agreesCount || 0) - Number(a.agreesCount || 0);
        if (diff !== 0) return diff;
      } else if (responseFilter === 'latest') {
        const diff = getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt);
        if (diff !== 0) return diff;
      }

      if (Boolean(a.pinnedByCreator) !== Boolean(b.pinnedByCreator)) {
        return a.pinnedByCreator ? -1 : 1;
      }
      if (Boolean(a.isWinner) !== Boolean(b.isWinner)) {
        return a.isWinner ? -1 : 1;
      }
      if (a.outlinedByCreator !== b.outlinedByCreator) {
        return a.outlinedByCreator ? -1 : 1;
      }
      return getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt);
    });

    return list;
  }, [
    interactions,
    responseFilter,
    responseCountryFilter,
    responseCityFilter,
    usersById,
  ]);

  const supportsDeviceUpload =
    kind === 'respond_video' || kind === 'audio' || kind === 'image' || kind === 'document';

  const hasCreatorConfig = Boolean(
    content.evaluationCriteria ||
      content.rewardConfigText ||
      content.certificateConfigTitle ||
      Number(content.pointsConfig || 0) > 0 ||
      content.badgeConfig ||
      content.cashRewardConfig
  );

  const handleSaveCreatorConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreator || frozen) return;
    setSavingConfig(true);
    try {
      await updateDoc(doc(db, 'contents', content.id), {
        evaluationCriteria: cfgCriteria.trim().slice(0, 1000),
        rewardConfigText: cfgRewardText.trim().slice(0, 300),
        certificateConfigTitle: cfgCertTitle.trim().slice(0, 160),
        pointsConfig: cfgPoints.trim() ? Math.max(0, Math.round(Number(cfgPoints) || 0)) : 0,
        badgeConfig: cfgBadge.trim().slice(0, 100),
        cashRewardConfig: cfgCashReward.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      });
      setEditingConfig(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contents/${content.id}`);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSubmitInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setErrorMsg('');

    if (frozen) {
      setErrorMsg('Your account is frozen until your overdue monthly platform fee is paid.');
      return;
    }

    if (currentUser.blockedUntil && currentUser.blockedUntil > Date.now()) {
      setErrorMsg('Your account is temporarily blocked from submitting interactions.');
      return;
    }

    if (
      (kind === 'site' ||
        kind === 'project_service' ||
        (!useDeviceFile && supportsDeviceUpload)) &&
      mediaUrl &&
      !isSafeHttpUrl(mediaUrl)
    ) {
      setErrorMsg('Please provide a valid http(s) URL.');
      return;
    }

    setSubmitting(true);
    try {
      const interactionId = generateSafeId('int');
      if (useDeviceFile && supportsDeviceUpload) {
        if (!deviceFile) {
          setErrorMsg('Please select a file from your device.');
          setSubmitting(false);
          return;
        }
        registerLocalFile(`int_${interactionId}`, deviceFile);
      }

      const quizCorrect =
        kind === 'quiz' &&
        content.quizQuestion &&
        content.quizCorrectIndex >= 0 &&
        quizAnswerIndex === content.quizCorrectIndex;

      const taggedUniqueNames = extractTagsFromText(summaryText);

      const effectiveSummary =
        summaryText.trim() ||
        ((kind === 'quiz' || kind === 'poll') && quizAnswerIndex >= 0
          ? `Voted: ${content.quizOptions[quizAnswerIndex] || `Option ${quizAnswerIndex + 1}`}`
          : kind === 'rating'
          ? `Rated ${ratingValue}/5`
          : kind === 'location'
          ? `Shared location: ${locationText}`
          : kind === 'payment'
          ? `Payment (${paymentMethod}): ${paymentAmount || 'Submitted'}`
          : `Submitted ${kind.replace('_', ' ')}`);

      const batch = writeBatch(db);
      const recordData = {
        id: interactionId,
        contentId: content.id,
        contentTitle: content.title.slice(0, 140),
        creatorUid: content.creatorUid,
        responderUid: currentUser.uid,
        responderUniqueName: currentUser.uniqueName,
        responderDisplayName: currentUser.displayName,
        kind,
        summaryText: effectiveSummary.slice(0, 1500),
        taggedUniqueNames,
        responderCountry: (currentUser.country || '').slice(0, 80),
        responderCity: (currentUser.city || '').slice(0, 80),
        ratingValue: kind === 'rating' ? ratingValue : 0,
        quizAnswerIndex: kind === 'quiz' || kind === 'poll' ? quizAnswerIndex : -1,
        quizIsCorrect: Boolean(quizCorrect),
        mediaUrl: useDeviceFile ? '' : mediaUrl.trim().slice(0, 1000),
        deviceFileName: useDeviceFile && deviceFile ? deviceFile.name.slice(0, 240) : '',
        deviceFileMime:
          useDeviceFile && deviceFile ? (deviceFile.type || 'application/octet-stream').slice(0, 120) : '',
        locationText: kind === 'location' ? locationText.trim().slice(0, 200) : '',
        paymentMethod: kind === 'payment' ? paymentMethod : 'none',
        paymentAmount: kind === 'payment' ? paymentAmount.trim().slice(0, 50) : '',
        aliradaSenderUid:
          kind === 'payment' && paymentMethod !== 'none' && paymentMethod !== 'link'
            ? aliradaSenderUid.trim().slice(0, 64)
            : '',
        aliradaReceiverUid:
          kind === 'payment' && paymentMethod !== 'none' && paymentMethod !== 'link'
            ? aliradaReceiverUid.trim().slice(0, 64)
            : '',
        aliradaListenerEvent:
          kind === 'payment' && paymentMethod !== 'none' && paymentMethod !== 'link'
            ? aliradaListenerEvent.trim().slice(0, 500)
            : '',
        status: 'pending' as InteractionStatus,
        pinnedByCreator: false,
        isWinner: false,
        outlinedByCreator: false,
        evaluationText: '',
        evaluationScore: '',
        rewardText: '',
        pointsAwarded: 0,
        badgeAwarded: '',
        cashRewardAwarded: '',
        communityRatingSum: 0,
        communityRatingCount: 0,
        agreesCount: 0,
        disagreesCount: 0,
        aiEvaluationText: '',
        aiEvaluationScore: '',
        certificateIssued: false,
        certificateCode: '',
        certificateTitle: '',
        createdAt: serverTimestamp(),
      };

      batch.set(doc(db, 'interactions', interactionId), recordData);
      batch.update(doc(db, 'contents', content.id), {
        interactionsCount: increment(1),
        responsesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users_public', content.creatorUid), {
        channelInteractionsCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `interactions/${interactionId}`);
      }

      setSummaryText('');
      setMediaUrl('');
      setDeviceFile(null);
      setLocationText('');
      setPaymentAmount('');
      setAliradaListenerEvent('');
      setActiveTab('responses');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit interaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCommunityVote = async (
    rec: InteractionRecord,
    updates: { rating?: number; stance?: 'agree' | 'disagree' }
  ) => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (frozen) return;
    if (currentUser.blockedUntil && currentUser.blockedUntil > Date.now()) return;

    const voteId = `${rec.id}_${currentUser.uid}`;
    const existing = userInteractionVotes.get(rec.id);

    const prevRating = existing?.rating || 0;
    const prevStance = existing?.stance || '';

    let nextRating = prevRating;
    let ratingSumDelta = 0;
    let ratingCountDelta = 0;

    if (typeof updates.rating === 'number') {
      if (prevRating === updates.rating) {
        nextRating = 0;
        ratingSumDelta = -prevRating;
        ratingCountDelta = -1;
      } else {
        nextRating = updates.rating;
        ratingSumDelta = updates.rating - prevRating;
        ratingCountDelta = prevRating === 0 ? 1 : 0;
      }
    }

    let nextStance: '' | 'agree' | 'disagree' = prevStance;
    let agreeDelta = 0;
    let disagreeDelta = 0;

    if (updates.stance) {
      if (prevStance === updates.stance) {
        nextStance = '';
        if (updates.stance === 'agree') agreeDelta = -1;
        else disagreeDelta = -1;
      } else {
        nextStance = updates.stance;
        if (prevStance === 'agree') agreeDelta -= 1;
        if (prevStance === 'disagree') disagreeDelta -= 1;
        if (updates.stance === 'agree') agreeDelta += 1;
        else disagreeDelta += 1;
      }
    }

    const batch = writeBatch(db);
    if (nextRating === 0 && nextStance === '') {
      if (existing) {
        batch.delete(doc(db, 'interaction_votes', voteId));
      }
    } else if (!existing) {
      batch.set(doc(db, 'interaction_votes', voteId), {
        interactionId: rec.id,
        uid: currentUser.uid,
        rating: nextRating,
        stance: nextStance,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'interaction_votes', voteId), {
        rating: nextRating,
        stance: nextStance,
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'interactions', rec.id), {
      communityRatingSum: Math.max(0, Number(rec.communityRatingSum || 0) + ratingSumDelta),
      communityRatingCount: Math.max(0, Number(rec.communityRatingCount || 0) + ratingCountDelta),
      agreesCount: Math.max(0, Number(rec.agreesCount || 0) + agreeDelta),
      disagreesCount: Math.max(0, Number(rec.disagreesCount || 0) + disagreeDelta),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `interaction_votes/${voteId}`);
    }
  };

  const handleQuickCreatorAction = async (
    rec: InteractionRecord,
    patch: Partial<InteractionRecord>
  ) => {
    if (!isCreator || frozen) return;
    try {
      await updateDoc(doc(db, 'interactions', rec.id), {
        ...patch,
        evaluatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `interactions/${rec.id}`);
    }
  };

  const handleRunAiEvaluation = async (rec: InteractionRecord) => {
    if (!isCreator || frozen) return;
    setAiErrorMsg('');
    setAiEvaluatingId(rec.id);
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const res = await fetch(`${apiBase}/api/evaluate-response`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentTitle: content.title,
          evaluationCriteria: content.evaluationCriteria || '',
          responseKind: rec.kind,
          summaryText: rec.summaryText,
          locationText: rec.locationText,
          mediaUrl: rec.mediaUrl,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        score?: string;
        feedback?: string;
        error?: string;
      };
      if (!res.ok) {
        setAiErrorMsg(data.error || `AI evaluation failed (${res.status}).`);
        return;
      }
      await updateDoc(doc(db, 'interactions', rec.id), {
        aiEvaluationScore: String(data.score || '').slice(0, 50),
        aiEvaluationText: String(data.feedback || '').slice(0, 1000),
        evaluatedAt: serverTimestamp(),
      });
    } catch (err) {
      setAiErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI evaluation endpoint.');
    } finally {
      setAiEvaluatingId(null);
    }
  };

  const openEvaluator = (rec: InteractionRecord) => {
    setEvaluatingId(rec.id);
    setEvalStatus(rec.status || 'approved');
    setEvalPinned(Boolean(rec.pinnedByCreator));
    setEvalWinner(Boolean(rec.isWinner));
    setEvalOutlined(rec.outlinedByCreator || true);
    setEvalScore(rec.evaluationScore || '10/10');
    setEvalText(rec.evaluationText || '');
    setEvalReward(rec.rewardText || content.rewardConfigText || '');
    setEvalPoints(
      rec.pointsAwarded ? String(rec.pointsAwarded) : content.pointsConfig ? String(content.pointsConfig) : ''
    );
    setEvalBadge(rec.badgeAwarded || content.badgeConfig || '');
    setEvalCashReward(rec.cashRewardAwarded || content.cashRewardConfig || '');
    setEvalIssueCert(rec.certificateIssued);
    setEvalCertTitle(
      rec.certificateTitle || content.certificateConfigTitle || `Certificate for ${content.title}`
    );
  };

  const handleSaveEvaluation = async (rec: InteractionRecord) => {
    if (frozen) return;
    setEvalSaving(true);
    try {
      const certCode = evalIssueCert
        ? rec.certificateCode || `ALN-${Date.now().toString(36).toUpperCase()}`
        : '';
      await updateDoc(doc(db, 'interactions', rec.id), {
        status: evalStatus,
        pinnedByCreator: evalPinned,
        isWinner: evalWinner,
        outlinedByCreator: evalOutlined,
        evaluationText: evalText.trim().slice(0, 800),
        evaluationScore: evalScore.trim().slice(0, 50),
        rewardText: evalReward.trim().slice(0, 200),
        pointsAwarded: evalPoints.trim() ? Math.max(0, Math.round(Number(evalPoints) || 0)) : 0,
        badgeAwarded: evalBadge.trim().slice(0, 100),
        cashRewardAwarded: evalCashReward.trim().slice(0, 80),
        certificateIssued: evalIssueCert,
        certificateCode: certCode,
        certificateTitle: evalIssueCert ? evalCertTitle.trim().slice(0, 160) : '',
        evaluatedAt: serverTimestamp(),
      });
      setEvaluatingId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `interactions/${rec.id}`);
    } finally {
      setEvalSaving(false);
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

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] overflow-hidden">
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-[#22252A] transition-colors"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            The Interact &amp; Response Panel
          </span>
          <span aria-hidden="true" className="text-zinc-400">
            ·
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
            {interactions.length} responses
          </span>
          {hasCreatorConfig && (
            <>
              <span aria-hidden="true" className="text-zinc-400">
                ·
              </span>
              <span className="text-xs font-medium text-[#B48612] dark:text-[#E2BE53]">
                Rewards &amp; Certificates Enabled
              </span>
            </>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53] whitespace-nowrap">
          {isOpen ? 'Collapse' : 'Open Panel'}
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 space-y-4">
          {/* Top Bar: Two Tabs + Quick Like/Dislike inside panel */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#141518] w-fit">
              <button
                type="button"
                onClick={() => setActiveTab('interact')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'interact'
                    ? 'bg-[#D4AF37] text-[#141518]'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                Tab 1: Interact
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('responses')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'responses'
                    ? 'bg-[#D4AF37] text-[#141518]'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                Tab 2: Responses ({interactions.length})
              </button>
            </div>

            {/* Quick Like / Dislike inside Panel */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onVoteContent('like')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  userVote?.value === 'like'
                    ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37]'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                Like <span className="font-mono-tabular">{content.likesCount}</span>
              </button>
              <button
                type="button"
                onClick={() => onVoteContent('dislike')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  userVote?.value === 'dislike'
                    ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 border-zinc-800 dark:border-zinc-200'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
                Dislike <span className="font-mono-tabular">{content.dislikesCount}</span>
              </button>
            </div>
          </div>

          {activeTab === 'interact' ? (
            <div className="space-y-4">
              {/* Creator Optional Criteria, Rewards, Certificates, Points, Badges, Cash Rewards */}
              {(hasCreatorConfig || isCreator) && (
                <div className="rounded-xl border border-[#D4AF37]/40 bg-amber-50/30 dark:bg-[#181A1E] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#B48612] dark:text-[#E2BE53] inline-flex items-center gap-1.5">
                      <Award className="w-4 h-4" />
                      Creator Evaluation Criteria &amp; Rewards
                    </span>
                    {isCreator && (
                      <button
                        type="button"
                        onClick={() => setEditingConfig((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B48612] dark:text-[#E2BE53] hover:underline"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        {editingConfig ? 'Close Setup' : 'Configure Criteria & Rewards'}
                      </button>
                    )}
                  </div>

                  {hasCreatorConfig && !editingConfig && (
                    <div className="space-y-2 text-xs text-zinc-700 dark:text-zinc-300">
                      {content.evaluationCriteria && (
                        <p>
                          <strong className="text-zinc-900 dark:text-zinc-100">Criteria: </strong>
                          {content.evaluationCriteria}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {content.rewardConfigText && (
                          <span className="px-2.5 py-1 rounded-md border border-[#D4AF37]/40 bg-white dark:bg-[#141518] font-medium">
                            Reward: {content.rewardConfigText}
                          </span>
                        )}
                        {content.certificateConfigTitle && (
                          <span className="px-2.5 py-1 rounded-md border border-[#D4AF37]/40 bg-white dark:bg-[#141518] font-medium">
                            Certificate: {content.certificateConfigTitle}
                          </span>
                        )}
                        {Number(content.pointsConfig || 0) > 0 && (
                          <span className="px-2.5 py-1 rounded-md border border-[#D4AF37]/40 bg-white dark:bg-[#141518] font-mono-tabular font-medium">
                            +{content.pointsConfig} Points
                          </span>
                        )}
                        {content.badgeConfig && (
                          <span className="px-2.5 py-1 rounded-md border border-[#D4AF37]/40 bg-white dark:bg-[#141518] font-medium">
                            Badge: {content.badgeConfig}
                          </span>
                        )}
                        {content.cashRewardConfig && (
                          <span className="px-2.5 py-1 rounded-md border border-[#D4AF37]/40 bg-white dark:bg-[#141518] font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53]">
                            Cash: {content.cashRewardConfig}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {editingConfig && isCreator && (
                    <form onSubmit={handleSaveCreatorConfig} className="space-y-2.5 pt-1">
                      <textarea
                        rows={2}
                        value={cfgCriteria}
                        onChange={(e) => setCfgCriteria(e.target.value)}
                        maxLength={1000}
                        placeholder="Evaluation Criteria (how responses are judged)"
                        className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          value={cfgRewardText}
                          onChange={(e) => setCfgRewardText(e.target.value)}
                          maxLength={300}
                          placeholder="Rewards (e.g. Featured)"
                          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                        />
                        <input
                          value={cfgCertTitle}
                          onChange={(e) => setCfgCertTitle(e.target.value)}
                          maxLength={160}
                          placeholder="Certificate Title"
                          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          value={cfgPoints}
                          onChange={(e) => setCfgPoints(e.target.value)}
                          placeholder="Points (e.g. 100)"
                          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs font-mono-tabular"
                        />
                        <input
                          value={cfgBadge}
                          onChange={(e) => setCfgBadge(e.target.value)}
                          maxLength={100}
                          placeholder="Badge (e.g. Top Solver)"
                          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                        />
                        <input
                          value={cfgCashReward}
                          onChange={(e) => setCfgCashReward(e.target.value)}
                          maxLength={80}
                          placeholder="Cash Reward (e.g. $50)"
                          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                        />
                        <button
                          type="submit"
                          disabled={savingConfig}
                          className="px-4 py-1.5 rounded-lg bg-[#D4AF37] text-[#141518] text-xs font-semibold"
                        >
                          {savingConfig ? 'Saving...' : 'Save Setup'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmitInteraction} className="space-y-4">
                {/* Interaction Type Selector */}
                <div className="flex flex-wrap gap-1.5">
                  {INTERACTION_KINDS.map((item) => {
                    const Icon = item.icon;
                    const active = kind === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setKind(item.id);
                          setUseDeviceFile(false);
                          setDeviceFile(null);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37] font-semibold'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]/60'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {/* Quiz / Poll / Vote */}
                {(kind === 'quiz' || kind === 'poll') && (
                  <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-[#141518] border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                    {content.quizQuestion ? (
                      <>
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {content.quizQuestion}
                        </p>
                        <div className="space-y-1.5">
                          {content.quizOptions.map((opt, idx) => (
                            <label
                              key={idx}
                              className="flex items-center gap-2.5 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 cursor-pointer hover:border-[#D4AF37]"
                            >
                              <input
                                type="radio"
                                name={`quiz_${content.id}`}
                                checked={quizAnswerIndex === idx}
                                onChange={() => setQuizAnswerIndex(idx)}
                                className="accent-[#D4AF37]"
                              />
                              <span className="text-xs text-zinc-800 dark:text-zinc-200">{opt}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Write your {kind === 'poll' ? 'poll vote' : 'quiz answer'} or question response below.
                      </p>
                    )}
                  </div>
                )}

                {kind === 'rating' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Rating:</span>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRatingValue(star)}
                        className={`p-1.5 rounded-lg transition-colors ${
                          star <= ratingValue ? 'text-[#D4AF37]' : 'text-zinc-300 dark:text-zinc-700'
                        }`}
                      >
                        <Star className="w-5 h-5 fill-current" />
                      </button>
                    ))}
                    <span className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
                      {ratingValue} / 5
                    </span>
                  </div>
                )}

                {supportsDeviceUpload && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setUseDeviceFile(false)}
                        className={`px-3 py-1 rounded-md text-xs font-medium border ${
                          !useDeviceFile
                            ? 'border-[#D4AF37] text-[#B48612] dark:text-[#E2BE53]'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                        }`}
                      >
                        Link URL
                      </button>
                      <button
                        type="button"
                        onClick={() => setUseDeviceFile(true)}
                        className={`px-3 py-1 rounded-md text-xs font-medium border ${
                          useDeviceFile
                            ? 'border-[#D4AF37] text-[#B48612] dark:text-[#E2BE53]'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                        }`}
                      >
                        Link File from Device (Live Online/Offline)
                      </button>
                    </div>

                    {useDeviceFile ? (
                      <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 cursor-pointer hover:border-[#D4AF37]">
                        <Upload className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
                        <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                          {deviceFile
                            ? deviceFile.name
                            : `Select ${kind.replace('respond_', '')} file from your device`}
                        </span>
                        <input
                          type="file"
                          accept={
                            kind === 'respond_video'
                              ? 'video/*'
                              : kind === 'audio'
                              ? 'audio/*'
                              : kind === 'image'
                              ? 'image/*'
                              : '*/*'
                          }
                          className="hidden"
                          onChange={(e) => setDeviceFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    ) : (
                      <input
                        type="url"
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        maxLength={1000}
                        placeholder={
                          kind === 'respond_video'
                            ? 'YouTube or Cloud Video URL'
                            : kind === 'audio'
                            ? 'Audio URL (MP3 / WAV / Cloud Audio)'
                            : kind === 'image'
                            ? 'Image URL (https://...)'
                            : 'Document URL (PDF, Drive, etc.)'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                      />
                    )}
                  </div>
                )}

                {(kind === 'site' || kind === 'project_service') && (
                  <input
                    required={kind === 'site'}
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    maxLength={1000}
                    placeholder={
                      kind === 'project_service'
                        ? 'Portfolio / Project / Service URL (optional https://...)'
                        : 'https://your-site-url.com'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                  />
                )}

                {kind === 'location' && (
                  <input
                    required
                    value={locationText}
                    onChange={(e) => setLocationText(e.target.value)}
                    maxLength={200}
                    placeholder="City, Country or Address / Coordinates"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                  />
                )}

                {kind === 'payment' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'link', label: 'Payment Link' },
                        { id: 'alirada_dealing', label: 'Alirada User Dealing SDK' },
                        { id: 'alirada_platform', label: 'Alirada Platform Fee SDK' },
                      ].map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => {
                            setPaymentMethod(pm.id as PaymentMethodKind);
                            setAliradaSenderUid(currentUser?.aliradaUid || '');
                            setAliradaReceiverUid(
                              pm.id === 'alirada_platform'
                                ? platformSettings.platformAliradaUid || ''
                                : creatorProfile?.aliradaUid || ''
                            );
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                            paymentMethod === pm.id
                              ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37]'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {pm.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                        maxLength={50}
                        placeholder="Donation / Payment Amount & Ref (e.g. $20)"
                        className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
                      />
                      {paymentMethod === 'link' && (
                        <input
                          type="url"
                          value={mediaUrl}
                          onChange={(e) => setMediaUrl(e.target.value)}
                          maxLength={1000}
                          placeholder={creatorProfile?.paymentLink || 'https://payment-link.com/...'}
                          className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                        />
                      )}
                    </div>

                    {(paymentMethod === 'alirada_dealing' || paymentMethod === 'alirada_platform') && (
                      <AliradaPaymentWidget
                        mode={paymentMethod === 'alirada_platform' ? 'platform_fee' : 'user_dealing'}
                        settings={platformSettings}
                        senderUid={aliradaSenderUid}
                        receiverUid={aliradaReceiverUid}
                        onSenderUidChange={setAliradaSenderUid}
                        onReceiverUidChange={setAliradaReceiverUid}
                        onListenerCaptured={setAliradaListenerEvent}
                        currentUser={currentUser}
                        receiverUserId={content.creatorUid}
                        contentId={content.id}
                        amountValue={Number(paymentAmount.replace(/[^0-9.]/g, '')) || 0}
                        amountLabel={paymentAmount}
                      />
                    )}
                  </div>
                )}

                {/* Mention Users (@Tag) Enabled Text Input */}
                <div className="space-y-1">
                  <TagMentionInput
                    value={summaryText}
                    onChange={setSummaryText}
                    users={users}
                    rows={2}
                    placeholder={
                      kind === 'qa'
                        ? 'Ask a question or write your detailed answer... Type @ to mention users'
                        : kind === 'project_service'
                        ? 'Describe your project or service proposal... Type @ to mention users'
                        : 'Write your response or comment... Type @ to search & mention users'
                    }
                  />
                </div>

                {errorMsg && <p className="text-xs text-rose-500">{errorMsg}</p>}
                {frozen && (
                  <p className="text-xs text-rose-500">
                    Account frozen until overdue monthly platform fee is paid in your Profile.
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting || frozen}
                    className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-60 text-[#141518] text-xs font-semibold transition-colors"
                  >
                    {submitting ? 'Submitting...' : 'Submit Response'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Tab 2: Recorded Responses */
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#141518] border border-zinc-200 dark:border-zinc-800 w-fit">
                  {RESPONSE_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setResponseFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        responseFilter === f.id
                          ? 'bg-[#D4AF37] text-[#141518] font-semibold'
                          : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {responseFilter === 'country' && (
                  <div className="flex items-center gap-2">
                    <input
                      list={`resp-countries-${content.id}`}
                      value={responseCountryFilter}
                      onChange={(e) => setResponseCountryFilter(e.target.value)}
                      placeholder="Filter responses by country..."
                      className="w-56 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                    />
                    <datalist id={`resp-countries-${content.id}`}>
                      {availableResponseCountries.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                )}

                {responseFilter === 'city' && (
                  <div className="flex items-center gap-2">
                    <input
                      list={`resp-cities-${content.id}`}
                      value={responseCityFilter}
                      onChange={(e) => setResponseCityFilter(e.target.value)}
                      placeholder="Filter responses by city..."
                      className="w-56 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#141518] text-xs"
                    />
                    <datalist id={`resp-cities-${content.id}`}>
                      {availableResponseCities.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>

              {aiErrorMsg && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                  {aiErrorMsg}
                </div>
              )}

              {filteredResponses.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                  No matching responses yet.
                </p>
              ) : (
                filteredResponses.map((rec) => {
                  const responder = usersById.get(rec.responderUid);
                  const respCountry = rec.responderCountry || responder?.country || '';
                  const respCity = rec.responderCity || responder?.city || '';
                  const respStatus = rec.status || 'pending';
                  const myVote = userInteractionVotes.get(rec.id);
                  const commCount = Number(rec.communityRatingCount || 0);
                  const commAvg =
                    commCount > 0 ? Number(rec.communityRatingSum || 0) / commCount : 0;

                  const hasRewards =
                    Boolean(rec.rewardText) ||
                    Number(rec.pointsAwarded || 0) > 0 ||
                    Boolean(rec.badgeAwarded) ||
                    Boolean(rec.cashRewardAwarded);

                  return (
                    <div
                      key={rec.id}
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        rec.isWinner || rec.pinnedByCreator || rec.outlinedByCreator
                          ? 'border-[#D4AF37] bg-amber-50/30 dark:bg-[#232118]'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#141518]'
                      }`}
                    >
                      {/* Top Meta Row */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <button
                            type="button"
                            onClick={() => onNavigateProfile(rec.responderUid)}
                            className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
                          >
                            <UserAvatar
                              avatarUrl={responder?.avatarUrl}
                              displayName={rec.responderDisplayName}
                              size="xs"
                            />
                            <span>
                              {rec.responderDisplayName} (@{rec.responderUniqueName})
                            </span>
                          </button>

                          {(respCity || respCountry) && (
                            <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                              <MapPin className="w-3 h-3" />
                              {[respCity, respCountry].filter(Boolean).join(', ')}
                            </span>
                          )}

                          <span aria-hidden="true" className="text-zinc-400">
                            ·
                          </span>
                          <span className="capitalize font-medium text-zinc-600 dark:text-zinc-300">
                            {rec.kind.replace('_', ' ')}
                          </span>

                          <span aria-hidden="true" className="text-zinc-400">
                            ·
                          </span>
                          <span className="text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                            {formatResponseDate(rec.createdAt)}
                          </span>

                          {/* Status Badge */}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize border ${
                              respStatus === 'approved'
                                ? 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400'
                                : respStatus === 'rejected'
                                ? 'border-rose-500/50 text-rose-600 dark:text-rose-400'
                                : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
                            {respStatus}
                          </span>

                          {rec.pinnedByCreator && (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B48612] dark:text-[#E2BE53]">
                              <Pin className="w-3 h-3" />
                              Pinned
                            </span>
                          )}

                          {rec.isWinner && (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B48612] dark:text-[#E2BE53]">
                              <Trophy className="w-3 h-3" />
                              Winner
                            </span>
                          )}

                          {rec.outlinedByCreator && !rec.isWinner && !rec.pinnedByCreator && (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B48612] dark:text-[#E2BE53]">
                              <Sparkles className="w-3 h-3" />
                              Outlined
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {rec.certificateIssued && (
                            <button
                              type="button"
                              onClick={() => setPrintingRecord(rec)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4AF37] text-[#141518] text-[11px] font-semibold whitespace-nowrap"
                            >
                              <Printer className="w-3 h-3" />
                              Certificate
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Main Response Body */}
                      <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                        {renderTaggedText(rec.summaryText)}
                      </p>

                      {/* Media Attachments */}
                      {(rec.kind === 'respond_video' ||
                        rec.kind === 'audio' ||
                        rec.kind === 'image' ||
                        rec.kind === 'document') &&
                        (rec.mediaUrl || rec.deviceFileName) && (
                          <DeviceMediaFrame
                            sourceType={
                              rec.deviceFileName
                                ? 'device_file'
                                : rec.mediaUrl.includes('youtu')
                                ? 'youtube'
                                : 'cloud_video'
                            }
                            mediaKind={
                              rec.kind === 'respond_video'
                                ? 'video'
                                : rec.kind === 'audio'
                                ? 'audio'
                                : rec.kind === 'image'
                                ? 'image'
                                : 'document'
                            }
                            mediaUrl={rec.mediaUrl}
                            title={rec.deviceFileName || `Response by ${rec.responderDisplayName}`}
                            resourceKey={`int_${rec.id}`}
                            ownerUid={rec.responderUid}
                            deviceFileName={rec.deviceFileName}
                            deviceFileMime={rec.deviceFileMime}
                            resolveDeviceFileState={resolveDeviceFileState}
                            requestRemoteFile={requestRemoteFile}
                            registerLocalFile={registerLocalFile}
                            compact
                          />
                        )}

                      {rec.mediaUrl &&
                        !['respond_video', 'audio', 'image'].includes(rec.kind) &&
                        isSafeHttpUrl(rec.mediaUrl) && (
                          <a
                            href={rec.mediaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block text-xs text-[#B48612] dark:text-[#E2BE53] hover:underline break-all"
                          >
                            {rec.mediaUrl}
                          </a>
                        )}

                      {rec.locationText && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Location: {rec.locationText}
                        </p>
                      )}

                      {rec.aliradaListenerEvent && (
                        <p className="text-[11px] font-mono-tabular text-emerald-700 dark:text-emerald-400">
                          Alirada Listener: {rec.aliradaListenerEvent}
                        </p>
                      )}

                      {/* Rewards Earned Badges */}
                      {hasRewards && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Award className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                          {Number(rec.pointsAwarded || 0) > 0 && (
                            <span className="px-2 py-0.5 rounded-md border border-[#D4AF37]/50 font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53]">
                              +{rec.pointsAwarded} Points
                            </span>
                          )}
                          {rec.badgeAwarded && (
                            <span className="px-2 py-0.5 rounded-md border border-[#D4AF37]/50 font-semibold text-zinc-800 dark:text-zinc-200">
                              Badge: {rec.badgeAwarded}
                            </span>
                          )}
                          {rec.cashRewardAwarded && (
                            <span className="px-2 py-0.5 rounded-md border border-emerald-500/50 font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                              Cash: {rec.cashRewardAwarded}
                            </span>
                          )}
                          {rec.rewardText && (
                            <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                              {rec.rewardText}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Creator Evaluation Summary */}
                      {(rec.evaluationText || rec.evaluationScore) && (
                        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                            <span>
                              Creator Evaluation{rec.evaluationScore ? `: ${rec.evaluationScore}` : ''}
                            </span>
                          </div>
                          {rec.evaluationText && (
                            <p className="text-zinc-600 dark:text-zinc-400">{rec.evaluationText}</p>
                          )}
                        </div>
                      )}

                      {/* AI Evaluation (Optional) */}
                      {(rec.aiEvaluationText || rec.aiEvaluationScore) && (
                        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
                            <Bot className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                            <span>
                              AI Evaluation{rec.aiEvaluationScore ? `: ${rec.aiEvaluationScore}` : ''}
                            </span>
                          </div>
                          {rec.aiEvaluationText && (
                            <p className="text-zinc-600 dark:text-zinc-400">{rec.aiEvaluationText}</p>
                          )}
                        </div>
                      )}

                      {/* Community Rating + Agree / Disagree Bar */}
                      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="inline-flex items-center gap-1">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mr-1">
                              Community Rating:
                            </span>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => handleCommunityVote(rec, { rating: star })}
                                title={`Rate ${star}/5`}
                                className={`p-0.5 transition-colors ${
                                  (myVote?.rating || 0) >= star
                                    ? 'text-[#D4AF37]'
                                    : 'text-zinc-300 dark:text-zinc-700 hover:text-[#D4AF37]/70'
                                }`}
                              >
                                <Star className="w-3.5 h-3.5 fill-current" />
                              </button>
                            ))}
                            <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 ml-1">
                              {commCount > 0 ? `${commAvg.toFixed(1)}/5 (${commCount})` : 'Unrated'}
                            </span>
                          </div>

                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCommunityVote(rec, { stance: 'agree' })}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                                myVote?.stance === 'agree'
                                  ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37] font-semibold'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]'
                              }`}
                            >
                              <ThumbsUp className="w-3 h-3" />
                              Agree
                              <span className="font-mono-tabular">{rec.agreesCount || 0}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCommunityVote(rec, { stance: 'disagree' })}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                                myVote?.stance === 'disagree'
                                  ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 border-zinc-800 dark:border-zinc-200 font-semibold'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                              }`}
                            >
                              <ThumbsDown className="w-3 h-3" />
                              Disagree
                              <span className="font-mono-tabular">{rec.disagreesCount || 0}</span>
                            </button>
                          </div>
                        </div>

                        {/* Creator Management Actions */}
                        {isCreator && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickCreatorAction(rec, {
                                  status: respStatus === 'approved' ? 'pending' : 'approved',
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border ${
                                respStatus === 'approved'
                                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-emerald-500'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickCreatorAction(rec, {
                                  status: respStatus === 'rejected' ? 'pending' : 'rejected',
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border ${
                                respStatus === 'rejected'
                                  ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-rose-500'
                              }`}
                            >
                              <XCircle className="w-3 h-3" />
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickCreatorAction(rec, {
                                  pinnedByCreator: !rec.pinnedByCreator,
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border ${
                                rec.pinnedByCreator
                                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#B48612] dark:text-[#E2BE53]'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]'
                              }`}
                            >
                              <Pin className="w-3 h-3" />
                              {rec.pinnedByCreator ? 'Unpin' : 'Pin'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickCreatorAction(rec, { isWinner: !rec.isWinner })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border ${
                                rec.isWinner
                                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#B48612] dark:text-[#E2BE53]'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]'
                              }`}
                            >
                              <Trophy className="w-3 h-3" />
                              Winner
                            </button>
                            <button
                              type="button"
                              disabled={aiEvaluatingId === rec.id}
                              onClick={() => handleRunAiEvaluation(rec)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37]"
                            >
                              <Bot className="w-3 h-3" />
                              {aiEvaluatingId === rec.id ? 'Evaluating...' : 'AI Eval'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEvaluator(rec)}
                              className="px-2.5 py-1 rounded-md bg-[#D4AF37] text-[#141518] text-[11px] font-semibold"
                            >
                              Evaluate / Reward
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Creator Evaluation & Reward Drawer */}
                      {evaluatingId === rec.id && (
                        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-700 space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <select
                              value={evalStatus}
                              onChange={(e) => setEvalStatus(e.target.value as InteractionStatus)}
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                            >
                              <option value="pending">Status: Pending</option>
                              <option value="approved">Status: Approved</option>
                              <option value="rejected">Status: Rejected</option>
                            </select>
                            <input
                              value={evalScore}
                              onChange={(e) => setEvalScore(e.target.value)}
                              maxLength={50}
                              placeholder="Evaluation Score (e.g. 98/100)"
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              value={evalPoints}
                              onChange={(e) => setEvalPoints(e.target.value)}
                              placeholder="Points (e.g. 100)"
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
                            />
                            <input
                              value={evalBadge}
                              onChange={(e) => setEvalBadge(e.target.value)}
                              maxLength={100}
                              placeholder="Badge (e.g. Gold Contributor)"
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                            />
                            <input
                              value={evalCashReward}
                              onChange={(e) => setEvalCashReward(e.target.value)}
                              maxLength={80}
                              placeholder="Cash Reward (e.g. $50 Prize)"
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                            />
                            <input
                              value={evalReward}
                              onChange={(e) => setEvalReward(e.target.value)}
                              maxLength={200}
                              placeholder="Reward Note (e.g. Featured)"
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={evalText}
                            onChange={(e) => setEvalText(e.target.value)}
                            maxLength={800}
                            placeholder="Creator evaluation feedback..."
                            className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                          />
                          <div className="flex flex-wrap items-center gap-4 text-xs">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={evalPinned}
                                onChange={(e) => setEvalPinned(e.target.checked)}
                                className="accent-[#D4AF37]"
                              />
                              Pin Response
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={evalWinner}
                                onChange={(e) => setEvalWinner(e.target.checked)}
                                className="accent-[#D4AF37]"
                              />
                              Highlight Winner
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={evalOutlined}
                                onChange={(e) => setEvalOutlined(e.target.checked)}
                                className="accent-[#D4AF37]"
                              />
                              Outline Response
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={evalIssueCert}
                                onChange={(e) => setEvalIssueCert(e.target.checked)}
                                className="accent-[#D4AF37]"
                              />
                              Issue Printable Certificate
                            </label>
                          </div>
                          {evalIssueCert && (
                            <input
                              value={evalCertTitle}
                              onChange={(e) => setEvalCertTitle(e.target.value)}
                              maxLength={160}
                              placeholder="Certificate Title"
                              className="w-full px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                            />
                          )}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEvaluatingId(null)}
                              className="px-3 py-1.5 text-xs text-zinc-500"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={evalSaving}
                              onClick={() => handleSaveEvaluation(rec)}
                              className="px-4 py-1.5 rounded-lg bg-[#D4AF37] text-[#141518] text-xs font-semibold"
                            >
                              {evalSaving ? 'Saving...' : 'Save Evaluation'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {printingRecord && (
        <CertificateModal
          record={printingRecord}
          creatorDisplayName={content.creatorDisplayName}
          onClose={() => setPrintingRecord(null)}
        />
      )}
    </div>
  );
};
