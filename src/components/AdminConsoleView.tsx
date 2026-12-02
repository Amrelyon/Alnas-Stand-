import React, { useEffect, useState } from 'react';
import {
  Shield,
  UserPlus,
  Ban,
  CheckCircle2,
  Flag,
  CreditCard,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminInvite,
  ModerationReport,
  PlatformSettings,
  PublicUser,
} from '../types';

interface AdminConsoleViewProps {
  currentUser: PublicUser | null;
  currentEmail: string;
  isAdmin: boolean;
  users: PublicUser[];
  platformSettings: PlatformSettings;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  currentUser,
  currentEmail,
  isAdmin,
  users,
  platformSettings,
}) => {
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminMsg, setAdminMsg] = useState('');

  // Block period modal state
  const [blockingUid, setBlockingUid] = useState<string | null>(null);
  const [blockHours, setBlockHours] = useState<number>(24);
  const [blockReason, setBlockReason] = useState('');

  // Alirada JS SDK Payment Config state
  const [platformAliradaUid, setPlatformAliradaUid] = useState(
    platformSettings.platformAliradaUid
  );
  const [sdkScriptUrl, setSdkScriptUrl] = useState(platformSettings.sdkScriptUrl);
  const [platformFeeButtonLabel, setPlatformFeeButtonLabel] = useState(
    platformSettings.platformFeeButtonLabel
  );
  const [platformFeeAmount, setPlatformFeeAmount] = useState(
    platformSettings.platformFeeAmount
  );
  const [platformFeeButtonSnippet, setPlatformFeeButtonSnippet] = useState(
    platformSettings.platformFeeButtonSnippet
  );
  const [platformFeeListenerField, setPlatformFeeListenerField] = useState(
    platformSettings.platformFeeListenerField
  );
  const [userDealingButtonLabel, setUserDealingButtonLabel] = useState(
    platformSettings.userDealingButtonLabel
  );
  const [userDealingButtonSnippet, setUserDealingButtonSnippet] = useState(
    platformSettings.userDealingButtonSnippet
  );
  const [userDealingListenerField, setUserDealingListenerField] = useState(
    platformSettings.userDealingListenerField
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  useEffect(() => {
    setPlatformAliradaUid(platformSettings.platformAliradaUid);
    setSdkScriptUrl(platformSettings.sdkScriptUrl);
    setPlatformFeeButtonLabel(platformSettings.platformFeeButtonLabel);
    setPlatformFeeAmount(platformSettings.platformFeeAmount);
    setPlatformFeeButtonSnippet(platformSettings.platformFeeButtonSnippet);
    setPlatformFeeListenerField(platformSettings.platformFeeListenerField);
    setUserDealingButtonLabel(platformSettings.userDealingButtonLabel);
    setUserDealingButtonSnippet(platformSettings.userDealingButtonSnippet);
    setUserDealingListenerField(platformSettings.userDealingListenerField);
  }, [platformSettings]);

  useEffect(() => {
    if (!isAdmin) return;
    const unsubInvites = onSnapshot(
      collection(db, 'admin_invites'),
      (snap) => {
        setAdminInvites(snap.docs.map((d) => d.data() as AdminInvite));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'admin_invites')
    );

    const unsubReports = onSnapshot(
      collection(db, 'reports'),
      (snap) => {
        setReports(snap.docs.map((d) => d.data() as ModerationReport));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reports')
    );

    return () => {
      unsubInvites();
      unsubReports();
    };
  }, [isAdmin]);

  if (!isAdmin || !currentUser) {
    return (
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-8 text-center">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Administrator privileges are required to view this console.
        </p>
      </div>
    );
  }

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = newAdminEmail.trim().toLowerCase();
    if (!email) return;
    setAdminMsg('');
    try {
      await setDoc(doc(db, 'admin_invites', email), {
        email,
        addedByUid: currentUser.uid,
        addedByEmail: currentEmail,
        createdAt: serverTimestamp(),
      });
      setNewAdminEmail('');
      setAdminMsg(`Added ${email} as an Admin.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `admin_invites/${email}`);
    }
  };

  const handleRemoveAdmin = async (email: string) => {
    try {
      await deleteDoc(doc(db, 'admin_invites', email));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admin_invites/${email}`);
    }
  };

  const handleTogglePermission = async (
    u: PublicUser,
    field: 'canPostContent' | 'canPostAds'
  ) => {
    try {
      await updateDoc(doc(db, 'users_public', u.uid), {
        [field]: !u[field],
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users_public/${u.uid}`);
    }
  };

  const handleBlockUser = async (uid: string) => {
    const until = Date.now() + Math.max(1, blockHours) * 3600 * 1000;
    try {
      await updateDoc(doc(db, 'users_public', uid), {
        blockedUntil: until,
        blockReason: blockReason.trim().slice(0, 300) || `Blocked for ${blockHours} hours`,
        updatedAt: serverTimestamp(),
      });
      setBlockingUid(null);
      setBlockReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users_public/${uid}`);
    }
  };

  const handleUnblockUser = async (uid: string) => {
    try {
      await updateDoc(doc(db, 'users_public', uid), {
        blockedUntil: 0,
        blockReason: '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users_public/${uid}`);
    }
  };

  const handleResolveReport = async (
    report: ModerationReport,
    action: 'hide' | 'dismiss'
  ) => {
    const batch = writeBatch(db);
    if (action === 'hide') {
      if (report.targetType === 'content') {
        batch.update(doc(db, 'contents', report.contentId), {
          status: 'hidden_by_admin',
          updatedAt: serverTimestamp(),
        });
      } else if (report.targetType === 'ad' && report.adId) {
        batch.update(doc(db, 'ads', report.adId), {
          status: 'hidden_by_admin',
        });
      }
    }

    batch.update(doc(db, 'reports', report.id), {
      status: action === 'hide' ? 'resolved_hidden' : 'dismissed',
      adminNote: action === 'hide' ? 'Hidden by admin review' : 'Dismissed by admin',
      resolvedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${report.id}`);
    }
  };

  const handleSaveAliradaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg('');
    try {
      await setDoc(doc(db, 'platform_settings', 'alirada_config'), {
        platformAliradaUid: platformAliradaUid.trim().slice(0, 64),
        sdkScriptUrl: sdkScriptUrl.trim().slice(0, 500),
        platformFeeButtonLabel: platformFeeButtonLabel.trim().slice(0, 100),
        platformFeeAmount: platformFeeAmount.trim().slice(0, 40),
        platformFeeButtonSnippet: platformFeeButtonSnippet.trim().slice(0, 4000),
        platformFeeListenerField: platformFeeListenerField.trim().slice(0, 120),
        userDealingButtonLabel: userDealingButtonLabel.trim().slice(0, 100),
        userDealingButtonSnippet: userDealingButtonSnippet.trim().slice(0, 4000),
        userDealingListenerField: userDealingListenerField.trim().slice(0, 120),
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid,
      });
      setSettingsSavedMsg('Alirada JS SDK Payment buttons & listener fields saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platform_settings/alirada_config');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="font-brand text-2xl font-bold gold-brand-text flex items-center gap-2">
          <Shield className="w-6 h-6" />
          Admin Console
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Manage administrators, user participation &amp; block periods, reports, and Alirada JS SDK Payment buttons.
        </p>
      </div>

      {/* 1. Alirada Embeddable JS SDK Payment Configuration (2 Separate Buttons + Listener Fields) */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-[#B48612] dark:text-[#E2BE53]" />
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Alirada Embeddable JS SDK Payment &amp; Listener Configuration
          </h3>
        </div>

        <form onSubmit={handleSaveAliradaConfig} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                Platform Alirada Receiver UID
              </span>
              <input
                value={platformAliradaUid}
                onChange={(e) => setPlatformAliradaUid(e.target.value)}
                maxLength={64}
                placeholder="ALR-PLATFORM-0001"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm font-mono-tabular"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                Alirada JS SDK Script URL
              </span>
              <input
                type="url"
                value={sdkScriptUrl}
                onChange={(e) => setSdkScriptUrl(e.target.value)}
                maxLength={500}
                placeholder="https://cdn.alirada.example/sdk.js"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Button 1: Platform Fee */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 space-y-3">
              <h4 className="text-xs font-semibold text-[#B48612] dark:text-[#E2BE53]">
                Button 1 · Platform Fee JS SDK Payment
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={platformFeeButtonLabel}
                  onChange={(e) => setPlatformFeeButtonLabel(e.target.value)}
                  maxLength={100}
                  placeholder="Button Label"
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                />
                <input
                  value={platformFeeAmount}
                  onChange={(e) => setPlatformFeeAmount(e.target.value)}
                  maxLength={40}
                  placeholder="Fee Amount (e.g. $10)"
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
                />
              </div>
              <input
                value={platformFeeListenerField}
                onChange={(e) => setPlatformFeeListenerField(e.target.value)}
                maxLength={120}
                placeholder="Listener Field Name (e.g. alirada_platform_fee_tx)"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
              />
              <textarea
                rows={3}
                value={platformFeeButtonSnippet}
                onChange={(e) => setPlatformFeeButtonSnippet(e.target.value)}
                maxLength={4000}
                placeholder="Embeddable Alirada JS SDK Button config / snippet for Platform Fee"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
              />
            </div>

            {/* Button 2: User-to-User Dealing */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 space-y-3">
              <h4 className="text-xs font-semibold text-[#B48612] dark:text-[#E2BE53]">
                Button 2 · User-to-User Dealing JS SDK Payment
              </h4>
              <input
                value={userDealingButtonLabel}
                onChange={(e) => setUserDealingButtonLabel(e.target.value)}
                maxLength={100}
                placeholder="Button Label"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
              />
              <input
                value={userDealingListenerField}
                onChange={(e) => setUserDealingListenerField(e.target.value)}
                maxLength={120}
                placeholder="Listener Field Name (e.g. alirada_user_dealing_tx)"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
              />
              <textarea
                rows={3}
                value={userDealingButtonSnippet}
                onChange={(e) => setUserDealingButtonSnippet(e.target.value)}
                maxLength={4000}
                placeholder="Embeddable Alirada JS SDK Button config / snippet for User Dealing"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {settingsSavedMsg ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                {settingsSavedMsg}
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold"
            >
              {savingSettings ? 'Saving...' : 'Save Alirada Payment Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* 2. Add Admin by Email */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4">
        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
          Administrators
        </h3>

        <form onSubmit={handleAddAdmin} className="flex flex-col sm:flex-row gap-2.5">
          <input
            required
            type="email"
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            placeholder="Enter email address to grant Admin access"
            className="flex-1 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
          />
          <button
            type="submit"
            className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold whitespace-nowrap"
          >
            Add Admin
          </button>
        </form>
        {adminMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{adminMsg}</p>}

        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {adminInvites.map((inv) => (
            <div key={inv.email} className="py-2.5 flex items-center justify-between text-xs">
              <span>
                <strong>{inv.email}</strong> · Added by {inv.addedByEmail}
              </span>
              <button
                type="button"
                onClick={() => handleRemoveAdmin(inv.email)}
                className="text-zinc-400 hover:text-rose-500 p-1"
                title="Revoke admin invite"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. User Participation & Period Blocking */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4">
        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <Ban className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
          Users Participation &amp; Block Controls ({users.length})
        </h3>

        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {users.map((u) => {
            const isBlocked = u.blockedUntil > Date.now();
            return (
              <div key={u.uid} className="py-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {u.displayName}{' '}
                      <span className="font-mono-tabular text-xs text-[#B48612] dark:text-[#E2BE53]">
                        @{u.uniqueName}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {isBlocked
                        ? `Blocked until ${new Date(u.blockedUntil).toLocaleString()}${u.blockReason ? ` · ${u.blockReason}` : ''}`
                        : 'Active member'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleTogglePermission(u, 'canPostContent')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                        u.canPostContent
                          ? 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400'
                          : 'border-rose-500/50 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      Content: {u.canPostContent ? 'Allowed' : 'Disabled'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTogglePermission(u, 'canPostAds')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                        u.canPostAds
                          ? 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400'
                          : 'border-rose-500/50 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      Ads: {u.canPostAds ? 'Allowed' : 'Disabled'}
                    </button>

                    {isBlocked ? (
                      <button
                        type="button"
                        onClick={() => handleUnblockUser(u.uid)}
                        className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#141518] text-xs font-semibold"
                      >
                        Unblock Now
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setBlockingUid(blockingUid === u.uid ? null : u.uid)}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/50 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                      >
                        Block Period
                      </button>
                    )}
                  </div>
                </div>

                {blockingUid === u.uid && (
                  <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-lg bg-zinc-50 dark:bg-[#141518]">
                    <select
                      value={blockHours}
                      onChange={(e) => setBlockHours(Number(e.target.value))}
                      className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                    >
                      <option value={1}>1 Hour</option>
                      <option value={24}>24 Hours</option>
                      <option value={168}>7 Days</option>
                      <option value={720}>30 Days</option>
                    </select>
                    <input
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="Reason for temporary block"
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleBlockUser(u.uid)}
                      className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                    >
                      Confirm Block
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Reports Queue */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4">
        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <Flag className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
          Content &amp; Ads Reports ({reports.length})
        </h3>
        {reports.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            No reports submitted yet.
          </p>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {reports.map((r) => (
              <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    [{r.targetType.toUpperCase()}] {r.targetTitle}
                  </p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">
                    Reason: {r.reason} · Reported by @{r.reporterUniqueName}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-zinc-500">
                    Status: {r.status}
                  </p>
                </div>

                {r.status === 'open' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResolveReport(r, 'hide')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                    >
                      Hide {r.targetType === 'ad' ? 'Ad' : 'Content'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveReport(r, 'dismiss')}
                      className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
