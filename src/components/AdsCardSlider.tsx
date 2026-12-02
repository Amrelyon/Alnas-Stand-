import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Flag,
  ShieldCheck,
  X,
  Upload,
  Trash2,
  Calendar,
} from 'lucide-react';
import { deleteDoc, doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  GRACE_DAYS_MS,
  MONTH_MS,
  type AdCardItem,
  type PaymentTransaction,
  type PlatformSettings,
  type PublicUser,
} from '../types';
import {
  checkDecencyLocal,
  generateSafeId,
  isAccountFrozen,
  isSafeHttpUrl,
  roundCurrency,
} from '../utils/media';
import { DeviceMediaFrame } from './DeviceMediaFrame';
import { AliradaPaymentWidget } from './AliradaPaymentWidget';

interface AdsCardSliderProps {
  contentId: string;
  contentCreatorUid: string;
  contentCreatorUniqueName: string;
  contentAdSlotPrice?: number;
  contentAdSlotEndAt?: number;
  creatorProfile?: PublicUser;
  ads: AdCardItem[];
  currentUser: PublicUser | null;
  isAdmin?: boolean;
  platformSettings: PlatformSettings;
  onRequireSignIn: () => void;
  onReportAd: (ad: AdCardItem) => void;
  registerLocalFile: (resourceKey: string, file: File) => string;
  resolveDeviceFileState: (
    resourceKey: string,
    ownerUid: string
  ) => { online: boolean; previewUrl: string | null; fileName: string; mimeType: string };
  requestRemoteFile: (resourceKey: string) => void;
}

export const AdsCardSlider: React.FC<AdsCardSliderProps> = ({
  contentId,
  contentCreatorUid,
  contentCreatorUniqueName,
  contentAdSlotPrice,
  contentAdSlotEndAt,
  creatorProfile,
  ads,
  currentUser,
  isAdmin = false,
  platformSettings,
  onRequireSignIn,
  onReportAd,
  registerLocalFile,
  resolveDeviceFileState,
  requestRemoteFile,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showAddModal, setShowAddModal] = useState(false);

  const [title, setTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | 'device_file'>('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [deviceFile, setDeviceFile] = useState<File | null>(null);
  const [paymentLink, setPaymentLink] = useState('');
  const [paymentInfo, setPaymentInfo] = useState('');
  const [invoiceDetails, setInvoiceDetails] = useState('');
  const [adPaymentAmountInput, setAdPaymentAmountInput] = useState(
    contentAdSlotPrice && contentAdSlotPrice > 0 ? String(contentAdSlotPrice) : '25'
  );
  const [adEndDate, setAdEndDate] = useState(
    contentAdSlotEndAt && contentAdSlotEndAt > Date.now()
      ? new Date(contentAdSlotEndAt).toISOString().slice(0, 10)
      : ''
  );
  const [useAlirada, setUseAlirada] = useState(true);
  const [aliradaSenderUid, setAliradaSenderUid] = useState(currentUser?.aliradaUid || '');
  const [aliradaReceiverUid, setAliradaReceiverUid] = useState(creatorProfile?.aliradaUid || '');
  const [aliradaTxId, setAliradaTxId] = useState('');
  const [aliradaListenerEvent, setAliradaListenerEvent] = useState('');
  const [decencyConfirmed, setDecencyConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const nowTs = Date.now();
  const visibleAds = ads.filter(
    (ad) => ad.status === 'active' && (!ad.expiresAt || ad.expiresAt > nowTs)
  );
  const safeIndex = visibleAds.length > 0 ? activeIndex % visibleAds.length : 0;
  const activeAd = visibleAds[safeIndex];

  const frozen = isAccountFrozen(currentUser);
  const canPostAds = Boolean(
    currentUser &&
      currentUser.canPostAds &&
      (!currentUser.blockedUntil || currentUser.blockedUntil <= nowTs) &&
      !frozen
  );

  const creatorPrice = Number(contentAdSlotPrice || 0);
  const creatorEndAt = Number(contentAdSlotEndAt || 0);
  const creatorSlotExpired = creatorEndAt > 0 && creatorEndAt <= nowTs;

  const feePercent = platformSettings.platformFeePercent ?? 20;
  const parsedAdPayment = Math.max(0, roundCurrency(Number(adPaymentAmountInput) || 0));
  const calculatedPlatformFee = roundCurrency(parsedAdPayment * (feePercent / 100));

  const handleOpenAdd = () => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setErrorMsg('');
    if (frozen) {
      setErrorMsg('Your account is frozen until you pay your overdue monthly platform fee.');
    }
    if (creatorPrice > 0) {
      setAdPaymentAmountInput(String(creatorPrice));
    }
    if (creatorEndAt > Date.now()) {
      setAdEndDate(new Date(creatorEndAt).toISOString().slice(0, 10));
    }
    setAliradaSenderUid(currentUser.aliradaUid || '');
    setAliradaReceiverUid(creatorProfile?.aliradaUid || contentCreatorUid);
    setShowAddModal(true);
  };

  const handleAliradaCaptured = (summary: string, tx?: PaymentTransaction) => {
    setAliradaListenerEvent(summary);
    if (tx?.txId) {
      setAliradaTxId(tx.txId);
    }
  };

  const handleRemoveAd = async (ad: AdCardItem) => {
    if (!currentUser || removingId) return;
    const isContentCreator = currentUser.uid === contentCreatorUid;
    const isAdvertiser = currentUser.uid === ad.advertiserUid;
    if (!isAdmin && !isContentCreator && !isAdvertiser) return;

    setRemovingId(ad.id);
    try {
      if (isAdmin) {
        await updateDoc(doc(db, 'ads', ad.id), { status: 'hidden_by_admin' });
      } else if (isContentCreator) {
        await updateDoc(doc(db, 'ads', ad.id), { status: 'removed_by_creator' });
      } else {
        await deleteDoc(doc(db, 'ads', ad.id));
      }
      setActiveIndex(0);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `ads/${ad.id}`);
    } finally {
      setRemovingId(null);
    }
  };

  const handleSubmitAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setErrorMsg('');

    if (frozen) {
      setErrorMsg('Your account is frozen due to an overdue monthly platform fee. Pay the platform fee in your Profile first.');
      return;
    }

    if (!canPostAds) {
      setErrorMsg('Your account is currently restricted from posting ads.');
      return;
    }

    if (creatorSlotExpired) {
      setErrorMsg('The creator-specified ad end date for this video has passed.');
      return;
    }

    if (creatorPrice > 0 && parsedAdPayment < creatorPrice) {
      setErrorMsg(`Minimum ad payment set by creator is $${creatorPrice.toFixed(2)}.`);
      return;
    }

    let parsedExpiresAt = 0;
    if (adEndDate) {
      const ts = new Date(`${adEndDate}T23:59:59`).getTime();
      if (!Number.isFinite(ts) || ts <= Date.now()) {
        setErrorMsg('Ad end date must be a future date.');
        return;
      }
      if (creatorEndAt > 0 && ts > creatorEndAt) {
        setErrorMsg(`Ad end date cannot exceed the creator's limit (${new Date(creatorEndAt).toLocaleDateString()}).`);
        return;
      }
      parsedExpiresAt = ts;
    } else if (creatorEndAt > 0) {
      parsedExpiresAt = creatorEndAt;
    }

    if (!decencyConfirmed) {
      setErrorMsg('You must confirm compliance with platform rules of decency (no nudity, violence, or bad language).');
      return;
    }

    if (!isSafeHttpUrl(linkUrl) || !isSafeHttpUrl(paymentLink)) {
      setErrorMsg('Please enter valid http(s) URLs for the Ad Link and Payment Link.');
      return;
    }

    const localCheck = checkDecencyLocal(`${title} ${linkUrl} ${paymentInfo} ${invoiceDetails}`);
    if (!localCheck.allowed) {
      setErrorMsg(localCheck.reason || 'Decency check failed.');
      return;
    }

    setSubmitting(true);
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      try {
        const modRes = await fetch(`${apiBase}/api/moderate-check`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, linkUrl }),
        });
        if (modRes.status === 400) {
          const modData = (await modRes.json().catch(() => ({}))) as { reason?: string };
          setErrorMsg(modData.reason || 'Ad violates decency rules.');
          setSubmitting(false);
          return;
        }
      } catch {
        // Static hosting fallback: local decency check already ran above
      }

      const adId = generateSafeId('ad');
      if (mediaType === 'device_file') {
        if (!deviceFile) {
          setErrorMsg('Please choose a file from your device for the ad media.');
          setSubmitting(false);
          return;
        }
        registerLocalFile(`ad_${adId}`, deviceFile);
      } else if (!isSafeHttpUrl(mediaUrl)) {
        setErrorMsg('Please enter a valid http(s) URL for the ad image or video.');
        setSubmitting(false);
        return;
      }

      const payload = {
        id: adId,
        contentId,
        advertiserUid: currentUser.uid,
        advertiserUniqueName: currentUser.uniqueName,
        paymentReceiverUid: contentCreatorUid,
        title: title.trim().slice(0, 120),
        linkUrl: linkUrl.trim().slice(0, 500),
        mediaType,
        mediaUrl: mediaType === 'device_file' ? '' : mediaUrl.trim().slice(0, 1000),
        deviceFileName: deviceFile ? deviceFile.name.slice(0, 240) : '',
        deviceFileMime: deviceFile ? (deviceFile.type || 'application/octet-stream').slice(0, 120) : '',
        paymentLink: paymentLink.trim().slice(0, 500),
        paymentInfo: paymentInfo.trim().slice(0, 500),
        invoiceDetails: invoiceDetails.trim().slice(0, 500),
        adPaymentAmount: parsedAdPayment,
        calculatedPlatformFee,
        aliradaTxId: useAlirada ? aliradaTxId.trim().slice(0, 128) : '',
        aliradaSenderUid: useAlirada ? aliradaSenderUid.trim().slice(0, 64) : '',
        aliradaReceiverUid: useAlirada ? aliradaReceiverUid.trim().slice(0, 64) : '',
        aliradaListenerEvent: useAlirada ? aliradaListenerEvent.trim().slice(0, 500) : '',
        expiresAt: parsedExpiresAt,
        decencyConfirmed: true,
        status: 'active',
        createdAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'ads', adId), payload);

      // Update the ad payment receiver's cumulative revenue & calculated platform fee owed
      if (parsedAdPayment > 0) {
        const receiverRef = doc(db, 'users_public', contentCreatorUid);
        let receiverData = creatorProfile;
        if (!receiverData) {
          const receiverSnap = await getDoc(receiverRef);
          if (receiverSnap.exists()) {
            receiverData = receiverSnap.data() as PublicUser;
          }
        }
        if (receiverData) {
          const prevRevenue = Number(receiverData.adRevenueReceivedTotal || 0);
          const prevFeeOwed = Number(receiverData.platformFeeOwed || 0);
          const now = Date.now();
          const existingCycleStart = Number(receiverData.feeCycleStartAt || 0);
          const existingDueAt = Number(receiverData.feeDueAt || 0);
          const existingGraceEndsAt = Number(receiverData.feeGraceEndsAt || 0);

          const nextCycleStart = existingCycleStart > 0 ? existingCycleStart : now;
          const nextDueAt = existingDueAt > 0 ? existingDueAt : now + MONTH_MS;
          const nextGraceEndsAt =
            existingGraceEndsAt > 0 ? existingGraceEndsAt : nextDueAt + GRACE_DAYS_MS;

          batch.update(receiverRef, {
            adRevenueReceivedTotal: roundCurrency(prevRevenue + parsedAdPayment),
            platformFeeOwed: roundCurrency(prevFeeOwed + calculatedPlatformFee),
            feeCycleStartAt: nextCycleStart,
            feeDueAt: nextDueAt,
            feeGraceEndsAt: nextGraceEndsAt,
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `ads/${adId}`);
      }

      setTitle('');
      setLinkUrl('');
      setMediaUrl('');
      setDeviceFile(null);
      setPaymentLink('');
      setPaymentInfo('');
      setInvoiceDetails('');
      setAdPaymentAmountInput(creatorPrice > 0 ? String(creatorPrice) : '25');
      setAliradaTxId('');
      setAliradaListenerEvent('');
      setDecencyConfirmed(false);
      setShowAddModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit ad.');
    } finally {
      setSubmitting(false);
    }
  };

  const canRemoveActiveAd = Boolean(
    activeAd &&
      currentUser &&
      (isAdmin ||
        currentUser.uid === contentCreatorUid ||
        currentUser.uid === activeAd.advertiserUid)
  );

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#181A1E] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-semibold text-zinc-800 dark:text-zinc-200">Sponsored Ads Card</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {visibleAds.length > 0 ? `Slide ${safeIndex + 1} of ${visibleAds.length}` : 'Open Slot'}
          </span>
          {creatorPrice > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#B48612] dark:text-[#E2BE53]">
                Min ${creatorPrice.toFixed(2)}
              </span>
            </>
          )}
          {creatorEndAt > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {creatorSlotExpired
                  ? 'Slot Ended'
                  : `Until ${new Date(creatorEndAt).toLocaleDateString()}`}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {visibleAds.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous ad"
                onClick={() => setActiveIndex((prev) => (prev - 1 + visibleAds.length) % visibleAds.length)}
                className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next ad"
                onClick={() => setActiveIndex((prev) => (prev + 1) % visibleAds.length)}
                className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={Boolean((currentUser && !canPostAds) || creatorSlotExpired)}
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Ad
          </button>
        </div>
      </div>

      {activeAd ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5">
            <DeviceMediaFrame
              sourceType={activeAd.mediaType === 'device_file' ? 'device_file' : 'cloud_video'}
              mediaKind={
                activeAd.mediaType === 'device_file'
                  ? activeAd.deviceFileMime.startsWith('video/')
                    ? 'video'
                    : 'image'
                  : activeAd.mediaType
              }
              mediaUrl={activeAd.mediaUrl}
              title={activeAd.title}
              resourceKey={`ad_${activeAd.id}`}
              ownerUid={activeAd.advertiserUid}
              deviceFileName={activeAd.deviceFileName}
              deviceFileMime={activeAd.deviceFileMime}
              resolveDeviceFileState={resolveDeviceFileState}
              requestRemoteFile={requestRemoteFile}
              compact
            />
          </div>

          <div className="md:col-span-7 space-y-2.5 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {activeAd.title}
              </h4>
              <div className="flex items-center gap-1 shrink-0">
                {canRemoveActiveAd && (
                  <button
                    type="button"
                    disabled={removingId === activeAd.id}
                    onClick={() => handleRemoveAd(activeAd)}
                    title="Remove ad"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-medium transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    {removingId === activeAd.id ? 'Removing...' : 'Remove Ad'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onReportAd(activeAd)}
                  title="Report ad"
                  className="text-zinc-400 hover:text-rose-500 transition-colors p-1 shrink-0"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>By @{activeAd.advertiserUniqueName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">Invoice: {activeAd.invoiceDetails}</span>
              {Number(activeAd.adPaymentAmount || 0) > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-[#B48612] dark:text-[#E2BE53]">
                    Ad Payment: ${Number(activeAd.adPaymentAmount).toFixed(2)} (Fee: $
                    {Number(activeAd.calculatedPlatformFee || 0).toFixed(2)})
                  </span>
                </>
              )}
              {Number(activeAd.expiresAt || 0) > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Calendar className="w-3 h-3" />
                    Ends: {new Date(Number(activeAd.expiresAt)).toLocaleDateString()}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {isSafeHttpUrl(activeAd.linkUrl) && (
                <a
                  href={activeAd.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Visit Sponsor Link
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-xs">
                {activeAd.paymentInfo}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-4 px-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border border-dashed border-zinc-300 dark:border-zinc-700 rounded-lg">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              No active ads attached to this video
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Add a video or image ad with P2P payment, invoice details, and decency compliance.
            </p>
          </div>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Submit Ad to Video Card
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAd} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Ad Title</span>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    placeholder="Product or service headline"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Destination Link</span>
                  <input
                    required
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    maxLength={500}
                    placeholder="https://example.com"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Ad Media Source</span>
                <div className="flex flex-wrap gap-2">
                  {(['image', 'video', 'device_file'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMediaType(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        mediaType === t
                          ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37]'
                          : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {t === 'image' ? 'Image URL' : t === 'video' ? 'Video URL' : 'Link from Device'}
                    </button>
                  ))}
                </div>

                {mediaType === 'device_file' ? (
                  <label className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 cursor-pointer hover:border-[#D4AF37]">
                    <Upload className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
                    <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                      {deviceFile ? deviceFile.name : 'Choose image or video from your device'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={(e) => setDeviceFile(e.target.files?.[0] || null)}
                    />
                  </label>
                ) : (
                  <input
                    required
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    maxLength={1000}
                    placeholder={
                      mediaType === 'image'
                        ? 'https://example.com/ad-banner.jpg'
                        : 'https://example.com/ad-spot.mp4'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Ad Payment Amount ($){creatorPrice > 0 ? ` · Min $${creatorPrice.toFixed(2)}` : ''}
                  </span>
                  <input
                    required
                    type="number"
                    min={creatorPrice > 0 ? creatorPrice : 0}
                    step="0.01"
                    value={adPaymentAmountInput}
                    onChange={(e) => setAdPaymentAmountInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    Ad End Date{creatorEndAt > 0 ? ` · Max ${new Date(creatorEndAt).toLocaleDateString()}` : ' (Optional)'}
                  </span>
                  <input
                    type="date"
                    value={adEndDate}
                    max={creatorEndAt > 0 ? new Date(creatorEndAt).toISOString().slice(0, 10) : undefined}
                    onChange={(e) => setAdEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Payment Link</span>
                  <input
                    required
                    type="url"
                    value={paymentLink}
                    onChange={(e) => setPaymentLink(e.target.value)}
                    maxLength={500}
                    placeholder="https://pay.example.com/..."
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Invoice Number / Ref</span>
                  <input
                    required
                    value={invoiceDetails}
                    onChange={(e) => setInvoiceDetails(e.target.value)}
                    maxLength={500}
                    placeholder="INV-2026-0412"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
                  />
                </label>
              </div>

              {/* Calculated Receiver Fee Box */}
              <div className="rounded-lg border border-[#D4AF37]/40 bg-amber-50/40 dark:bg-[#181A1E] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-zinc-700 dark:text-zinc-300">
                  Receiver (@{contentCreatorUniqueName}):{' '}
                  <strong className="font-mono-tabular">${parsedAdPayment.toFixed(2)}</strong>
                </span>
                <span className="font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53]">
                  Platform Fee ({feePercent}% due monthly by receiver): ${calculatedPlatformFee.toFixed(2)}
                </span>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Payment Info</span>
                <input
                  required
                  value={paymentInfo}
                  onChange={(e) => setPaymentInfo(e.target.value)}
                  maxLength={500}
                  placeholder="Payment method, account name, or receipt confirmation note"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                />
              </label>

              <div className="pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAlirada}
                    onChange={(e) => setUseAlirada(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  Pay Receiver via Alirada User-to-User Widget (P2P · GPW-ND0D-6126)
                </label>
              </div>

              {useAlirada && (
                <AliradaPaymentWidget
                  mode="user_dealing"
                  settings={platformSettings}
                  senderUid={aliradaSenderUid}
                  receiverUid={aliradaReceiverUid}
                  onSenderUidChange={setAliradaSenderUid}
                  onReceiverUidChange={setAliradaReceiverUid}
                  onListenerCaptured={handleAliradaCaptured}
                  currentUser={currentUser}
                  receiverUserId={contentCreatorUid}
                  contentId={contentId}
                  amountValue={parsedAdPayment}
                  amountLabel={`$${parsedAdPayment.toFixed(2)} to @${contentCreatorUniqueName}`}
                />
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-zinc-50 dark:bg-[#141518] border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={decencyConfirmed}
                  onChange={(e) => setDecencyConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#D4AF37]"
                />
                <span className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  <strong className="text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1 mr-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                    Decency Compliance:
                  </strong>
                  I confirm this ad contains no nudity, no violence, and no bad language, and complies with Alnas Stand platform rules.
                </span>
              </label>

              {errorMsg && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{errorMsg}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !canPostAds}
                  className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-60 text-[#141518] text-xs font-semibold transition-colors"
                >
                  {submitting ? 'Publishing Ad...' : 'Publish Ad Card'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
