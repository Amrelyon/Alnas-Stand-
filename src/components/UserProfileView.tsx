import React, { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Phone,
  CreditCard,
  Award,
  Printer,
  Search,
  CheckCircle2,
  Video,
  Save,
  Upload,
  AlertTriangle,
  Clock,
  Lock,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ContentItem,
  InteractionRecord,
  PaymentTransaction,
  PlatformSettings,
  PrivateUser,
  PublicUser,
} from '../types';
import {
  getFeeAccountStatus,
  isAccountFrozen,
  isSafeAvatarUrl,
  isSafeHttpUrl,
  resizeImageToAvatarDataUrl,
  roundCurrency,
  sanitizeUniqueName,
} from '../utils/media';
import { CertificateModal } from './CertificateModal';
import { UserAvatar } from './UserAvatar';
import { AliradaPaymentWidget } from './AliradaPaymentWidget';

interface UserProfileViewProps {
  profileUid: string | null;
  currentUser: PublicUser | null;
  currentEmail: string;
  users: PublicUser[];
  contents: ContentItem[];
  interactions: InteractionRecord[];
  platformSettings: PlatformSettings;
  onSelectProfile: (uid: string) => void;
  onSelectContent: (contentId: string) => void;
  onRequireSignIn: () => void;
}

export const UserProfileView: React.FC<UserProfileViewProps> = ({
  profileUid,
  currentUser,
  currentEmail,
  users,
  contents,
  interactions,
  platformSettings,
  onSelectProfile,
  onSelectContent,
  onRequireSignIn,
}) => {
  const targetUser = useMemo(() => {
    if (profileUid) {
      return users.find((u) => u.uid === profileUid) || null;
    }
    return currentUser;
  }, [profileUid, users, currentUser]);

  const isOwnProfile = Boolean(currentUser && targetUser && currentUser.uid === targetUser.uid);
  const frozen = isAccountFrozen(currentUser);

  const [searchQuery, setSearchQuery] = useState('');
  const [editing, setEditing] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [uniqueName, setUniqueName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [publicContact, setPublicContact] = useState('');
  const [paymentLink, setPaymentLink] = useState('');
  const [aliradaUid, setAliradaUid] = useState('');

  const [privatePhone, setPrivatePhone] = useState('');
  const [privateAddress, setPrivateAddress] = useState('');
  const [privateEmail, setPrivateEmail] = useState('');

  const [saving, setSaving] = useState(false);
  const [avatarProcessing, setAvatarProcessing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [printingCert, setPrintingCert] = useState<InteractionRecord | null>(null);

  // Fee Settlement State
  const [feeSenderUid, setFeeSenderUid] = useState('');
  const [feeSettledMsg, setFeeSettledMsg] = useState('');
  const [feeErrorMsg, setFeeErrorMsg] = useState('');

  useEffect(() => {
    if (!targetUser) return;
    setDisplayName(targetUser.displayName);
    setUniqueName(targetUser.uniqueName);
    setAvatarUrl(targetUser.avatarUrl || '');
    setBio(targetUser.bio);
    setCountry(targetUser.country);
    setCity(targetUser.city);
    setPublicContact(targetUser.publicContact);
    setPaymentLink(targetUser.paymentLink);
    setAliradaUid(targetUser.aliradaUid);
    setFeeSenderUid(targetUser.aliradaUid || '');

    if (isOwnProfile) {
      getDoc(doc(db, 'users_private', targetUser.uid))
        .then((snap) => {
          if (snap.exists()) {
            const p = snap.data() as PrivateUser;
            setPrivateEmail(p.email || '');
            setPrivatePhone(p.phone || '');
            setPrivateAddress(p.address || '');
          }
        })
        .catch(() => {
          // Handled safely
        });
    }
  }, [targetUser, isOwnProfile]);

  const matchingUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    if (!q) return users.slice(0, 8);
    return users
      .filter(
        (u) =>
          u.uniqueName.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [searchQuery, users]);

  const userContents = useMemo(() => {
    if (!targetUser) return [];
    return contents.filter((c) => c.creatorUid === targetUser.uid);
  }, [contents, targetUser]);

  const userInteractions = useMemo(() => {
    if (!targetUser) return [];
    return interactions.filter((i) => i.responderUid === targetUser.uid);
  }, [interactions, targetUser]);

  const userCertificates = useMemo(() => {
    return userInteractions.filter((i) => i.certificateIssued);
  }, [userInteractions]);

  const feeStatus = useMemo(() => getFeeAccountStatus(targetUser), [targetUser]);
  const feePercent = platformSettings.platformFeePercent ?? 20;

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveError('');
    setAvatarProcessing(true);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setAvatarProcessing(false);
    }
  };

  const handleSettlePlatformFee = async (tx: PaymentTransaction) => {
    if (!currentUser || !isOwnProfile) return;
    setFeeErrorMsg('');
    setFeeSettledMsg('');
    const currentOwed = Number(currentUser.platformFeeOwed || 0);
    const currentPaid = Number(currentUser.platformFeePaidTotal || 0);
    const nextPaid = roundCurrency(currentPaid + currentOwed);

    try {
      await updateDoc(doc(db, 'users_public', currentUser.uid), {
        platformFeeOwed: 0,
        platformFeePaidTotal: nextPaid,
        feeCycleStartAt: 0,
        feeDueAt: 0,
        feeGraceEndsAt: 0,
        updatedAt: serverTimestamp(),
      });
      setFeeSettledMsg(
        `Platform fee of $${currentOwed.toFixed(2)} confirmed (TX: ${tx.txId}). Your account is active and clear.`
      );
    } catch (err) {
      setFeeErrorMsg(err instanceof Error ? err.message : 'Unable to settle platform fee.');
      handleFirestoreError(err, OperationType.UPDATE, `users_public/${currentUser.uid}`);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isOwnProfile) return;
    setSaveError('');
    setSaveSuccess('');

    if (frozen) {
      setSaveError('Account is frozen until your overdue monthly platform fee is paid.');
      return;
    }

    const cleanUnique = sanitizeUniqueName(uniqueName);
    if (cleanUnique.length < 3) {
      setSaveError('Unique name must be at least 3 lowercase letters, numbers, or underscores.');
      return;
    }

    if (paymentLink && !isSafeHttpUrl(paymentLink)) {
      setSaveError('Payment link must be a valid http(s) URL.');
      return;
    }

    if (avatarUrl.trim() && !isSafeAvatarUrl(avatarUrl.trim())) {
      setSaveError('Profile image must be a valid http(s) URL or uploaded photo.');
      return;
    }

    setSaving(true);
    try {
      if (cleanUnique !== currentUser.uniqueName) {
        const existingSnap = await getDoc(doc(db, 'unique_names', cleanUnique));
        if (existingSnap.exists() && existingSnap.data().uid !== currentUser.uid) {
          setSaveError(`@${cleanUnique} is already taken. Please choose another unique name.`);
          setSaving(false);
          return;
        }
      }

      const batch = writeBatch(db);

      if (cleanUnique !== currentUser.uniqueName) {
        batch.set(doc(db, 'unique_names', cleanUnique), {
          uid: currentUser.uid,
          uniqueName: cleanUnique,
          displayName: displayName.trim().slice(0, 80),
          createdAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'users_public', currentUser.uid), {
        uniqueName: cleanUnique,
        displayName: displayName.trim().slice(0, 80),
        avatarUrl: avatarUrl.trim().slice(0, 120000),
        bio: bio.trim().slice(0, 500),
        country: country.trim().slice(0, 80),
        city: city.trim().slice(0, 80),
        publicContact: publicContact.trim().slice(0, 200),
        paymentLink: paymentLink.trim().slice(0, 500),
        aliradaUid: aliradaUid.trim().slice(0, 64),
        updatedAt: serverTimestamp(),
      });

      batch.set(
        doc(db, 'users_private', currentUser.uid),
        {
          uid: currentUser.uid,
          email: privateEmail.trim().slice(0, 200),
          phone: privatePhone.trim().slice(0, 50),
          address: privateAddress.trim().slice(0, 250),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      try {
        await batch.commit();
        if (cleanUnique !== currentUser.uniqueName) {
          await deleteDoc(doc(db, 'unique_names', currentUser.uniqueName)).catch(() => {});
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users_public/${currentUser.uid}`);
      }

      setEditing(false);
      setSaveSuccess('Profile updated.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Letter-by-Letter Unique Name Search Bar */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search members by @uniqueName letters or display name..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {matchingUsers.map((u) => (
            <button
              key={u.uid}
              type="button"
              onClick={() => onSelectProfile(u.uid)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                targetUser?.uid === u.uid
                  ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37] font-semibold'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-[#D4AF37]'
              }`}
            >
              <UserAvatar avatarUrl={u.avatarUrl} displayName={u.displayName} size="xs" />
              <span>
                @{u.uniqueName} · {u.displayName}
              </span>
            </button>
          ))}
        </div>
      </div>

      {!targetUser ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-8 text-center space-y-4">
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            Member Profile
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Sign in to create your profile, upload your photo, claim your unique @tag name, and collect printable response certificates.
          </p>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-sm font-semibold"
          >
            Sign in with Google
          </button>
        </div>
      ) : (
        <>
          {/* Own Account Monthly Platform Fee & Freeze Status Card */}
          {isOwnProfile && (
            <section
              className={`rounded-2xl border p-6 space-y-4 ${
                feeStatus.status === 'frozen'
                  ? 'border-rose-500 bg-rose-50/50 dark:bg-rose-950/20'
                  : feeStatus.status === 'due_grace'
                  ? 'border-amber-500 bg-amber-50/40 dark:bg-[#232016]'
                  : 'border-[#D4AF37]/50 bg-white dark:bg-[#1C1E22]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    {feeStatus.status === 'frozen' ? (
                      <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    ) : feeStatus.status === 'due_grace' ? (
                      <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <CreditCard className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
                    )}
                    Monthly Platform Fee Balance ({feePercent}% of Ad Payments Received)
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">
                    {feeStatus.status === 'frozen'
                      ? 'Your account is frozen because the 7-day monthly payment window has expired. Only this platform fee payment remains active until paid.'
                      : feeStatus.status === 'due_grace'
                      ? `Monthly platform fee is due now — ${feeStatus.daysRemaining} day(s) remaining before account freeze.`
                      : feeStatus.owed > 0
                      ? 'Accumulated platform fees are billed monthly with a 7-day payment window.'
                      : 'No unpaid platform fees. Your account is in good standing.'}
                  </p>
                </div>

                <span
                  className={`text-xs font-mono-tabular font-semibold px-3 py-1 rounded-lg border ${
                    feeStatus.status === 'frozen'
                      ? 'border-rose-500/60 text-rose-700 dark:text-rose-300'
                      : feeStatus.owed > 0
                      ? 'border-[#D4AF37] text-[#B48612] dark:text-[#E2BE53]'
                      : 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {feeStatus.status === 'frozen'
                    ? 'FROZEN · PAY FEE'
                    : feeStatus.status === 'due_grace'
                    ? `DUE (${feeStatus.daysRemaining}d LEFT)`
                    : feeStatus.owed > 0
                    ? 'MONTHLY ACCRUAL'
                    : 'CLEAR'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-[#141518] p-3">
                  <p className="text-zinc-500 dark:text-zinc-400">Ad Revenue Received</p>
                  <p className="text-base font-mono-tabular font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    ${Number(targetUser.adRevenueReceivedTotal || 0).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-[#141518] p-3">
                  <p className="text-zinc-500 dark:text-zinc-400">Platform Fee Owed ({feePercent}%)</p>
                  <p className="text-base font-mono-tabular font-bold text-[#B48612] dark:text-[#E2BE53] mt-0.5">
                    ${feeStatus.owed.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-[#141518] p-3">
                  <p className="text-zinc-500 dark:text-zinc-400">Fees Paid Total</p>
                  <p className="text-base font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    ${Number(targetUser.platformFeePaidTotal || 0).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-[#141518] p-3">
                  <p className="text-zinc-500 dark:text-zinc-400">7-Day Grace Deadline</p>
                  <p className="text-xs font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                    {targetUser.feeGraceEndsAt && targetUser.feeGraceEndsAt > 0
                      ? new Date(targetUser.feeGraceEndsAt).toLocaleDateString()
                      : '—'}
                  </p>
                </div>
              </div>

              {feeStatus.owed > 0 && (
                <div className="space-y-2 pt-1">
                  <AliradaPaymentWidget
                    mode="platform_fee"
                    settings={platformSettings}
                    senderUid={feeSenderUid}
                    receiverUid="UID-1"
                    onSenderUidChange={setFeeSenderUid}
                    onReceiverUidChange={() => {}}
                    onListenerCaptured={() => {}}
                    onPaymentCompleted={handleSettlePlatformFee}
                    currentUser={currentUser}
                    currentEmail={currentEmail}
                    receiverUserId="PLATFORM"
                    amountValue={feeStatus.owed}
                    amountLabel={`$${feeStatus.owed.toFixed(2)} Monthly Platform Fee`}
                  />
                </div>
              )}

              {feeSettledMsg && (
                <p className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  {feeSettledMsg}
                </p>
              )}
              {feeErrorMsg && (
                <p className="inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">
                  <AlertTriangle className="w-4 h-4" />
                  {feeErrorMsg}
                </p>
              )}
            </section>
          )}

          {/* Profile Card */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <UserAvatar
                  avatarUrl={targetUser.avatarUrl}
                  displayName={targetUser.displayName}
                  size="lg"
                />

                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                      {targetUser.displayName}
                    </h2>
                    <span className="text-sm font-mono-tabular font-semibold text-[#B48612] dark:text-[#E2BE53]">
                      @{targetUser.uniqueName}
                    </span>
                  </div>
                  {targetUser.bio && (
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 max-w-2xl">
                      {targetUser.bio}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400 pt-1">
                    {(targetUser.city || targetUser.country) && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                        {[targetUser.city, targetUser.country].filter(Boolean).join(', ')}
                      </span>
                    )}
                    {targetUser.publicContact && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                        {targetUser.publicContact}
                      </span>
                    )}
                    {targetUser.aliradaUid && (
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <CreditCard className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53]" />
                        Alirada UID: {targetUser.aliradaUid}
                      </span>
                    )}
                  </div>

                  {targetUser.paymentLink && isSafeHttpUrl(targetUser.paymentLink) && (
                    <div className="pt-1">
                      <a
                        href={targetUser.paymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B48612] dark:text-[#E2BE53] hover:underline"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Payment Link
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {isOwnProfile && (
                <button
                  type="button"
                  disabled={frozen}
                  onClick={() => setEditing((prev) => !prev)}
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-xs font-semibold transition-colors whitespace-nowrap self-start"
                >
                  {frozen
                    ? 'Frozen Until Fee Paid'
                    : editing
                    ? 'Close Editor'
                    : 'Edit Profile & Photo'}
                </button>
              )}
            </div>

            {saveSuccess && (
              <p className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                {saveSuccess}
              </p>
            )}

            {editing && isOwnProfile && !frozen && (
              <form
                onSubmit={handleSaveProfile}
                className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-4"
              >
                {/* Profile Image Upload & URL */}
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <UserAvatar avatarUrl={avatarUrl} displayName={displayName || 'U'} size="lg" />
                  <div className="flex-1 w-full space-y-2">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200 block">
                      Profile Image
                    </span>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={avatarUrl.startsWith('data:image/') ? '' : avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        maxLength={1000}
                        placeholder="Paste image URL (https://...) or upload from device"
                        className="flex-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        {avatarProcessing ? 'Resizing...' : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={handleAvatarFileSelected}
                        />
                      </label>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setAvatarUrl('')}
                          className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 hover:text-rose-500"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Display Name
                    </span>
                    <input
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Unique Tag Name (@{sanitizeUniqueName(uniqueName) || 'name'})
                    </span>
                    <input
                      required
                      value={uniqueName}
                      onChange={(e) => setUniqueName(sanitizeUniqueName(e.target.value))}
                      maxLength={30}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Country
                    </span>
                    <input
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      maxLength={80}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      City
                    </span>
                    <input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      maxLength={80}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Public Contact Info
                    </span>
                    <input
                      value={publicContact}
                      onChange={(e) => setPublicContact(e.target.value)}
                      maxLength={200}
                      placeholder="Handle, website, or public business contact"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Alirada UID Number
                    </span>
                    <input
                      value={aliradaUid}
                      onChange={(e) => setAliradaUid(e.target.value)}
                      maxLength={64}
                      placeholder="Your Alirada UID"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
                    />
                  </label>

                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Payment Link
                    </span>
                    <input
                      type="url"
                      value={paymentLink}
                      onChange={(e) => setPaymentLink(e.target.value)}
                      maxLength={500}
                      placeholder="https://pay.example.com/your-handle"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Bio
                    </span>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      maxLength={500}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Private Phone (Only Visible to You &amp; Admin)
                    </span>
                    <input
                      value={privatePhone}
                      onChange={(e) => setPrivatePhone(e.target.value)}
                      maxLength={50}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Private Address (Only Visible to You &amp; Admin)
                    </span>
                    <input
                      value={privateAddress}
                      onChange={(e) => setPrivateAddress(e.target.value)}
                      maxLength={250}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
                    />
                  </label>
                </div>

                {saveError && <p className="text-xs text-rose-500">{saveError}</p>}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving || avatarProcessing}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Printable Response Certificates */}
          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
              Printable Response Certificates ({userCertificates.length})
            </h3>
            {userCertificates.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No certificates earned yet. Participate in creator interactions to receive evaluated rewards and printable certificates.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {userCertificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="rounded-xl border border-[#D4AF37]/50 bg-zinc-50 dark:bg-[#141518] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {cert.certificateTitle || 'Certificate of Excellence'}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {cert.contentTitle} · {cert.evaluationScore || 'Evaluated'}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#B48612] dark:text-[#E2BE53]">
                        ID: {cert.certificateCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintingCert(cert)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Interactions & Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-3">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Video className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
                Published Content ({userContents.length})
              </h3>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {userContents.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectContent(c.id)}
                    className="w-full py-3 text-left flex items-center justify-between gap-3 hover:text-[#B48612] dark:hover:text-[#E2BE53]"
                  >
                    <span className="text-sm font-medium truncate">{c.title}</span>
                    <span className="text-xs font-mono-tabular text-zinc-500 shrink-0">
                      {c.likesCount} likes
                    </span>
                  </button>
                ))}
                {userContents.length === 0 && (
                  <p className="text-xs text-zinc-500 py-3">No content published yet.</p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-3">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Interactions &amp; Responses ({userInteractions.length})
              </h3>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {userInteractions.map((rec) => (
                  <div key={rec.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectContent(rec.contentId)}
                        className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline truncate"
                      >
                        {rec.contentTitle}
                      </button>
                      <span className="capitalize text-zinc-500 shrink-0">
                        {rec.kind.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">
                      {rec.summaryText}
                    </p>
                    {rec.rewardText && (
                      <p className="text-[11px] text-[#B48612] dark:text-[#E2BE53] font-medium">
                        Reward: {rec.rewardText}
                      </p>
                    )}
                  </div>
                ))}
                {userInteractions.length === 0 && (
                  <p className="text-xs text-zinc-500 py-3">No recorded responses yet.</p>
                )}
              </div>
            </section>
          </div>
        </>
      )}

      {printingCert && (
        <CertificateModal
          record={printingCert}
          creatorDisplayName={
            users.find((u) => u.uid === printingCert.creatorUid)?.displayName || 'Creator'
          }
          onClose={() => setPrintingCert(null)}
        />
      )}
    </div>
  );
};
