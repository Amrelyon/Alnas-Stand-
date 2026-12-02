import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  HelpCircle,
  MessageSquare,
  Video,
  Star,
  CreditCard,
  MapPin,
  Globe,
  FileText,
  Award,
  CheckCircle2,
  Upload,
  Printer,
  Sparkles,
} from 'lucide-react';
import { doc, increment, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ContentItem,
  InteractionKind,
  InteractionRecord,
  PaymentMethodKind,
  PlatformSettings,
  PublicUser,
} from '../types';
import { generateSafeId, isAccountFrozen, isSafeHttpUrl } from '../utils/media';
import { DeviceMediaFrame } from './DeviceMediaFrame';
import { AliradaPaymentWidget } from './AliradaPaymentWidget';
import { CertificateModal } from './CertificateModal';

interface InteractAndResponsePanelProps {
  content: ContentItem;
  creatorProfile: PublicUser | undefined;
  interactions: InteractionRecord[];
  currentUser: PublicUser | null;
  platformSettings: PlatformSettings;
  onRequireSignIn: () => void;
  onNavigateProfile: (uid: string) => void;
  registerLocalFile: (resourceKey: string, file: File) => string;
  resolveDeviceFileState: (
    resourceKey: string,
    ownerUid: string
  ) => { online: boolean; previewUrl: string | null; fileName: string; mimeType: string };
  requestRemoteFile: (resourceKey: string) => void;
}

const INTERACTION_KINDS: Array<{ id: InteractionKind; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'quiz', label: 'Quiz', icon: HelpCircle },
  { id: 'comment', label: 'Comment', icon: MessageSquare },
  { id: 'respond_video', label: 'Respond Video', icon: Video },
  { id: 'rating', label: 'Rating', icon: Star },
  { id: 'payment', label: 'Payment', icon: CreditCard },
  { id: 'location', label: 'Location', icon: MapPin },
  { id: 'site', label: 'Site', icon: Globe },
  { id: 'document', label: 'Document', icon: FileText },
];

export const InteractAndResponsePanel: React.FC<InteractAndResponsePanelProps> = ({
  content,
  creatorProfile,
  interactions,
  currentUser,
  platformSettings,
  onRequireSignIn,
  onNavigateProfile,
  registerLocalFile,
  resolveDeviceFileState,
  requestRemoteFile,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'interact' | 'responses'>('interact');
  const [kind, setKind] = useState<InteractionKind>('comment');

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

  // Creator evaluation drawer state
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [evalOutlined, setEvalOutlined] = useState(true);
  const [evalScore, setEvalScore] = useState('');
  const [evalText, setEvalText] = useState('');
  const [evalReward, setEvalReward] = useState('');
  const [evalIssueCert, setEvalIssueCert] = useState(false);
  const [evalCertTitle, setEvalCertTitle] = useState('Certificate of Excellence');
  const [evalSaving, setEvalSaving] = useState(false);

  const [printingRecord, setPrintingRecord] = useState<InteractionRecord | null>(null);

  const isCreator = Boolean(currentUser && currentUser.uid === content.creatorUid);
  const frozen = isAccountFrozen(currentUser);

  const sortedInteractions = [...interactions].sort((a, b) => {
    if (a.outlinedByCreator !== b.outlinedByCreator) {
      return a.outlinedByCreator ? -1 : 1;
    }
    return 0;
  });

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

    if ((kind === 'site' || (!useDeviceFile && (kind === 'respond_video' || kind === 'document'))) && mediaUrl && !isSafeHttpUrl(mediaUrl)) {
      setErrorMsg('Please provide a valid http(s) URL.');
      return;
    }

    setSubmitting(true);
    try {
      const interactionId = generateSafeId('int');
      if (useDeviceFile && (kind === 'respond_video' || kind === 'document')) {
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

      const effectiveSummary =
        summaryText.trim() ||
        (kind === 'quiz' && quizAnswerIndex >= 0
          ? `Answered: ${content.quizOptions[quizAnswerIndex] || `Option ${quizAnswerIndex + 1}`}`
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
        ratingValue: kind === 'rating' ? ratingValue : 0,
        quizAnswerIndex: kind === 'quiz' ? quizAnswerIndex : -1,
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
        outlinedByCreator: false,
        evaluationText: '',
        evaluationScore: '',
        rewardText: '',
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

  const openEvaluator = (rec: InteractionRecord) => {
    setEvaluatingId(rec.id);
    setEvalOutlined(rec.outlinedByCreator || true);
    setEvalScore(rec.evaluationScore || '10/10');
    setEvalText(rec.evaluationText || '');
    setEvalReward(rec.rewardText || '');
    setEvalIssueCert(rec.certificateIssued);
    setEvalCertTitle(rec.certificateTitle || `Certificate for ${content.title}`);
  };

  const handleSaveEvaluation = async (rec: InteractionRecord) => {
    if (frozen) return;
    setEvalSaving(true);
    try {
      const certCode = evalIssueCert
        ? rec.certificateCode || `ALN-${Date.now().toString(36).toUpperCase()}`
        : '';
      await updateDoc(doc(db, 'interactions', rec.id), {
        outlinedByCreator: evalOutlined,
        evaluationText: evalText.trim().slice(0, 800),
        evaluationScore: evalScore.trim().slice(0, 50),
        rewardText: evalReward.trim().slice(0, 200),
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
            Interact &amp; Recorded Responses
          </span>
          <span aria-hidden="true" className="text-zinc-400">·</span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
            {interactions.length} recorded
          </span>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53] whitespace-nowrap">
          {isOpen ? 'Collapse' : 'Open Dialog'}
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 space-y-4">
          {/* Two Tabs: Interact / Recorded Responses */}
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
              Interact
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
              Recorded Responses ({interactions.length})
            </button>
          </div>

          {activeTab === 'interact' ? (
            <form onSubmit={handleSubmitInteraction} className="space-y-4">
              {/* Kind Selector */}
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

              {/* Dynamic Fields by Interaction Kind */}
              {kind === 'quiz' && (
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
                      Write a quiz question or challenge response in the note below.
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
                        star <= ratingValue
                          ? 'text-[#D4AF37]'
                          : 'text-zinc-300 dark:text-zinc-700'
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

              {(kind === 'respond_video' || kind === 'document') && (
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
                          : kind === 'respond_video'
                          ? 'Select video from your device'
                          : 'Select document or file from your device'}
                      </span>
                      <input
                        type="file"
                        accept={kind === 'respond_video' ? 'video/*' : '*/*'}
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
                          : 'Document URL (PDF, Drive, etc.)'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  )}
                </div>
              )}

              {kind === 'site' && (
                <input
                  required
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  maxLength={1000}
                  placeholder="https://your-site-url.com"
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
                      placeholder="Amount / Invoice Ref (e.g. $20 · INV-102)"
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

              <textarea
                rows={2}
                value={summaryText}
                onChange={(e) => setSummaryText(e.target.value)}
                maxLength={1500}
                placeholder="Add details or message for your interaction response..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
              />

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
                  {submitting ? 'Recording...' : 'Submit Interaction'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {sortedInteractions.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                  No recorded responses yet. Switch to the Interact tab to submit the first response.
                </p>
              ) : (
                sortedInteractions.map((rec) => (
                  <div
                    key={rec.id}
                    className={`rounded-lg border p-3.5 space-y-2.5 ${
                      rec.outlinedByCreator
                        ? 'border-[#D4AF37] bg-amber-50/30 dark:bg-[#232118]'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#141518]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <button
                          type="button"
                          onClick={() => onNavigateProfile(rec.responderUid)}
                          className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
                        >
                          {rec.responderDisplayName} (@{rec.responderUniqueName})
                        </button>
                        <span aria-hidden="true" className="text-zinc-400">·</span>
                        <span className="capitalize text-zinc-500 dark:text-zinc-400">
                          {rec.kind.replace('_', ' ')}
                        </span>
                        {rec.outlinedByCreator && (
                          <>
                            <span aria-hidden="true" className="text-zinc-400">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[#B48612] dark:text-[#E2BE53]">
                              <Sparkles className="w-3 h-3" />
                              Outlined by Creator
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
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
                        {isCreator && (
                          <button
                            type="button"
                            onClick={() => openEvaluator(rec)}
                            className="text-xs font-semibold text-[#B48612] dark:text-[#E2BE53] hover:underline whitespace-nowrap"
                          >
                            Evaluate / Reward
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-zinc-800 dark:text-zinc-200">{rec.summaryText}</p>

                    {rec.kind === 'respond_video' && (rec.mediaUrl || rec.deviceFileName) && (
                      <DeviceMediaFrame
                        sourceType={rec.deviceFileName ? 'device_file' : rec.mediaUrl.includes('youtu') ? 'youtube' : 'cloud_video'}
                        mediaKind="video"
                        mediaUrl={rec.mediaUrl}
                        title={`Response by ${rec.responderDisplayName}`}
                        resourceKey={`int_${rec.id}`}
                        ownerUid={rec.responderUid}
                        deviceFileName={rec.deviceFileName}
                        deviceFileMime={rec.deviceFileMime}
                        resolveDeviceFileState={resolveDeviceFileState}
                        requestRemoteFile={requestRemoteFile}
                        compact
                      />
                    )}

                    {rec.kind === 'document' && rec.deviceFileName && (
                      <DeviceMediaFrame
                        sourceType="device_file"
                        mediaKind="document"
                        mediaUrl=""
                        title={rec.deviceFileName}
                        resourceKey={`int_${rec.id}`}
                        ownerUid={rec.responderUid}
                        deviceFileName={rec.deviceFileName}
                        deviceFileMime={rec.deviceFileMime}
                        resolveDeviceFileState={resolveDeviceFileState}
                        requestRemoteFile={requestRemoteFile}
                        compact
                      />
                    )}

                    {rec.mediaUrl && rec.kind !== 'respond_video' && isSafeHttpUrl(rec.mediaUrl) && (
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

                    {(rec.evaluationText || rec.evaluationScore || rec.rewardText) && (
                      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-zinc-800 dark:text-zinc-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                          <span>Creator Evaluation{rec.evaluationScore ? `: ${rec.evaluationScore}` : ''}</span>
                          {rec.rewardText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[#B48612] dark:text-[#E2BE53]">
                                <Award className="w-3.5 h-3.5" />
                                Reward: {rec.rewardText}
                              </span>
                            </>
                          )}
                        </div>
                        {rec.evaluationText && (
                          <p className="text-zinc-600 dark:text-zinc-400">{rec.evaluationText}</p>
                        )}
                      </div>
                    )}

                    {evaluatingId === rec.id && (
                      <div className="pt-3 border-t border-zinc-200 dark:border-zinc-700 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            value={evalScore}
                            onChange={(e) => setEvalScore(e.target.value)}
                            maxLength={50}
                            placeholder="Evaluation score (e.g. 98/100 or A+)"
                            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                          />
                          <input
                            value={evalReward}
                            onChange={(e) => setEvalReward(e.target.value)}
                            maxLength={200}
                            placeholder="Reward (e.g. $50 Bounty or Featured Winner)"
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
                              checked={evalOutlined}
                              onChange={(e) => setEvalOutlined(e.target.checked)}
                              className="accent-[#D4AF37]"
                            />
                            Outline / Highlight Response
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
                ))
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
