import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Trophy,
  PlusSquare,
  User,
  Shield,
  Sun,
  Moon,
  LogIn,
  LogOut,
  Wifi,
  WifiOff,
  Search,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Lock,
  Globe,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  firebaseInitError,
  handleFirestoreError,
  isBootstrappedAdminEmail,
  isFirebaseConfigured,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './firebase';
import {
  CONTENT_CATEGORIES,
  DEFAULT_ALIRADA_LISTENER_EVENT,
  DEFAULT_ALIRADA_P2ADMIN_TOKEN,
  DEFAULT_ALIRADA_P2ADMIN_WIDGET_CODE,
  DEFAULT_ALIRADA_P2P_TOKEN,
  DEFAULT_ALIRADA_P2P_WIDGET_CODE,
  DEFAULT_ALIRADA_SDK_URL,
  type AdCardItem,
  type CommentItem,
  type CommentStance,
  type ContentCategory,
  type ContentItem,
  type ContentVote,
  type InteractionRecord,
  type InteractionVote,
  type NavView,
  type PlatformSettings,
  type PublicUser,
  type ThemeMode,
} from './types';
import { generateSafeId, isAccountFrozen, sanitizeUniqueName } from './utils/media';
import { useDevicePresence } from './hooks/usePresence';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ContentCard } from './components/ContentCard';
import { PublishContentView } from './components/PublishContentView';
import { RankingsView } from './components/RankingsView';
import { UserProfileView } from './components/UserProfileView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { UserAvatar } from './components/UserAvatar';

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformAliradaUid: 'UID-1',
  sdkScriptUrl: DEFAULT_ALIRADA_SDK_URL,
  platformFeePercent: 20,
  p2pWidgetCode: DEFAULT_ALIRADA_P2P_WIDGET_CODE,
  p2pWidgetToken: DEFAULT_ALIRADA_P2P_TOKEN,
  p2AdminWidgetCode: DEFAULT_ALIRADA_P2ADMIN_WIDGET_CODE,
  p2AdminWidgetToken: DEFAULT_ALIRADA_P2ADMIN_TOKEN,
  listenerEventType: DEFAULT_ALIRADA_LISTENER_EVENT,
  platformFeeButtonLabel: 'Quick Pay Platform Fee with Alirada',
  platformFeeAmount: '20% Monthly',
  platformFeeButtonSnippet: 'window.AliradaPayWidget.open({ widgetCode: "GPW-E9TP-5834" })',
  platformFeeListenerField: DEFAULT_ALIRADA_LISTENER_EVENT,
  userDealingButtonLabel: 'Quick Pay with Alirada',
  userDealingButtonSnippet: 'window.AliradaPayWidget.open({ widgetCode: "GPW-ND0D-6126" })',
  userDealingListenerField: DEFAULT_ALIRADA_LISTENER_EVENT,
  updatedBy: 'system',
};

function AlnasStandApp() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [navView, setNavView] = useState<NavView>('feed');
  const [selectedProfileUid, setSelectedProfileUid] = useState<string | null>(null);
  const [focusedContentId, setFocusedContentId] = useState<string | null>(null);

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [users, setUsers] = useState<PublicUser[]>([]);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [ads, setAds] = useState<AdCardItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [interactions, setInteractions] = useState<InteractionRecord[]>([]);
  const [userVotes, setUserVotes] = useState<Map<string, ContentVote>>(new Map());
  const [userStances, setUserStances] = useState<Map<string, CommentStance>>(new Map());
  const [userInteractionVotes, setUserInteractionVotes] = useState<Map<string, InteractionVote>>(new Map());
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);

  const [feedFilter, setFeedFilter] = useState<
    'all' | 'most_liked' | 'youtube' | 'youtube_short' | 'cloud_video' | 'device_file'
  >('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ContentCategory>('All');
  const [areaScope, setAreaScope] = useState<'global' | 'country' | 'city'>('global');
  const [countryFilter, setCountryFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [feedSearch, setFeedSearch] = useState('');

  // Report modal state
  const [reportTarget, setReportTarget] = useState<{
    type: 'content' | 'ad';
    contentId: string;
    adId?: string;
    title: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  const {
    isOnline,
    toggleOnline,
    registerLocalFile,
    requestRemoteFile,
    resolveDeviceFileState,
  } = useDevicePresence(fbUser?.uid || null);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Boot Firestore connection check
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Auth listener & profile provisioning
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) {
      setIsAdmin(false);
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        try {
          const email = (user.email || '').toLowerCase();
          const verified = Boolean(user.emailVerified);

          // Check Admin status
          if (verified && email && (await isBootstrappedAdminEmail(email))) {
            setIsAdmin(true);
          } else if (verified && email) {
            const [adminSnap, inviteSnap] = await Promise.all([
              getDoc(doc(db, 'admins', user.uid)),
              getDoc(doc(db, 'admin_invites', email)),
            ]);
            setIsAdmin(adminSnap.exists() || inviteSnap.exists());
          } else {
            setIsAdmin(false);
          }

          // Provision initial profile if not present
          const userPubRef = doc(db, 'users_public', user.uid);
          const userPubSnap = await getDoc(userPubRef);
          if (!userPubSnap.exists()) {
            const baseName = sanitizeUniqueName((email.split('@')[0] || user.displayName || 'member'));
            const candidate = `${baseName.slice(0, 18) || 'member'}_${user.uid.slice(0, 6).toLowerCase()}`;
            const display = (user.displayName || 'Alnas Member').slice(0, 80);

            const batch = writeBatch(db);
            batch.set(doc(db, 'unique_names', candidate), {
              uid: user.uid,
              uniqueName: candidate,
              displayName: display,
              createdAt: serverTimestamp(),
            });
            batch.set(userPubRef, {
              uid: user.uid,
              uniqueName: candidate,
              displayName: display,
              bio: '',
              avatarUrl: (user.photoURL || '').slice(0, 1000),
              country: '',
              city: '',
              publicContact: '',
              paymentLink: '',
              aliradaUid: '',
              channelInteractionsCount: 0,
              adRevenueReceivedTotal: 0,
              platformFeeOwed: 0,
              platformFeePaidTotal: 0,
              feeCycleStartAt: 0,
              feeDueAt: 0,
              feeGraceEndsAt: 0,
              canPostContent: true,
              canPostAds: true,
              blockedUntil: 0,
              blockReason: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'users_private', user.uid), {
              uid: user.uid,
              email: email.slice(0, 200),
              phone: '',
              address: '',
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          } else {
            const existingData = userPubSnap.data();
            if (typeof existingData.platformFeeOwed !== 'number') {
              await updateDoc(userPubRef, {
                adRevenueReceivedTotal: Number(existingData.adRevenueReceivedTotal || 0),
                platformFeeOwed: Number(existingData.platformFeeOwed || 0),
                platformFeePaidTotal: Number(existingData.platformFeePaidTotal || 0),
                feeCycleStartAt: Number(existingData.feeCycleStartAt || 0),
                feeDueAt: Number(existingData.feeDueAt || 0),
                feeGraceEndsAt: Number(existingData.feeGraceEndsAt || 0),
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          console.error('User setup error:', err);
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  // Subscribe to public collections
  useEffect(() => {
    if (!authReady || !isFirebaseConfigured || !db) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users_public'), where('uniqueName', '>', '')),
      (snap) => setUsers(snap.docs.map((d) => d.data() as PublicUser)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'users_public')
    );

    const unsubContents = onSnapshot(
      query(collection(db, 'contents'), where('status', '==', 'active')),
      (snap) => setContents(snap.docs.map((d) => d.data() as ContentItem)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'contents')
    );

    const unsubAds = onSnapshot(
      query(collection(db, 'ads'), where('status', '==', 'active')),
      (snap) => setAds(snap.docs.map((d) => d.data() as AdCardItem)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'ads')
    );

    const unsubComments = onSnapshot(
      query(collection(db, 'comments'), where('contentId', '>', '')),
      (snap) => setComments(snap.docs.map((d) => d.data() as CommentItem)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'comments')
    );

    const unsubInteractions = onSnapshot(
      query(collection(db, 'interactions'), where('contentId', '>', '')),
      (snap) => setInteractions(snap.docs.map((d) => d.data() as InteractionRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'interactions')
    );

    const unsubSettings = onSnapshot(
      doc(db, 'platform_settings', 'alirada_config'),
      (snap) => {
        if (snap.exists()) {
          setPlatformSettings({
            ...DEFAULT_PLATFORM_SETTINGS,
            ...(snap.data() as Partial<PlatformSettings>),
          });
        }
      },
      () => {
        // Fallback to default settings if not yet created by admin
      }
    );

    return () => {
      unsubUsers();
      unsubContents();
      unsubAds();
      unsubComments();
      unsubInteractions();
      unsubSettings();
    };
  }, [authReady]);

  // Subscribe to signed-in user's votes, comment stances, and interaction votes
  useEffect(() => {
    if (!fbUser || !isFirebaseConfigured || !db) {
      setUserVotes(new Map());
      setUserStances(new Map());
      setUserInteractionVotes(new Map());
      return;
    }

    const unsubVotes = onSnapshot(
      query(collection(db, 'content_votes'), where('uid', '==', fbUser.uid)),
      (snap) => {
        const map = new Map<string, ContentVote>();
        for (const d of snap.docs) {
          const v = d.data() as ContentVote;
          map.set(v.contentId, v);
        }
        setUserVotes(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'content_votes')
    );

    const unsubStances = onSnapshot(
      query(collection(db, 'comment_stances'), where('uid', '==', fbUser.uid)),
      (snap) => {
        const map = new Map<string, CommentStance>();
        for (const d of snap.docs) {
          const s = d.data() as CommentStance;
          map.set(s.commentId, s);
        }
        setUserStances(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'comment_stances')
    );

    const unsubInteractionVotes = onSnapshot(
      query(collection(db, 'interaction_votes'), where('uid', '==', fbUser.uid)),
      (snap) => {
        const map = new Map<string, InteractionVote>();
        for (const d of snap.docs) {
          const iv = d.data() as InteractionVote;
          map.set(iv.interactionId, iv);
        }
        setUserInteractionVotes(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'interaction_votes')
    );

    return () => {
      unsubVotes();
      unsubStances();
      unsubInteractionVotes();
    };
  }, [fbUser]);

  const currentUser = useMemo(() => {
    if (!fbUser) return null;
    return users.find((u) => u.uid === fbUser.uid) || null;
  }, [fbUser, users]);

  const isFrozen = isAccountFrozen(currentUser);

  const usersById = useMemo(() => {
    const map = new Map<string, PublicUser>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const topLikedContentId = useMemo(() => {
    let best: ContentItem | null = null;
    for (const c of contents) {
      if (c.likesCount > 0 && (!best || c.likesCount > best.likesCount)) {
        best = c;
      }
    }
    return best?.id || null;
  }, [contents]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    for (const c of contents) if (c.country?.trim()) set.add(c.country.trim());
    for (const u of users) if (u.country?.trim()) set.add(u.country.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [contents, users]);

  const availableCities = useMemo(() => {
    const set = new Set<string>();
    for (const c of contents) if (c.city?.trim()) set.add(c.city.trim());
    for (const u of users) if (u.city?.trim()) set.add(u.city.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [contents, users]);

  const visibleContents = useMemo(() => {
    let list = [...contents];
    if (focusedContentId) {
      list = list.filter((c) => c.id === focusedContentId);
    }
    if (feedFilter === 'youtube' || feedFilter === 'youtube_short' || feedFilter === 'cloud_video' || feedFilter === 'device_file') {
      list = list.filter((c) => c.sourceType === feedFilter);
    }
    if (categoryFilter !== 'All') {
      list = list.filter((c) => c.category === categoryFilter);
    }
    if (areaScope === 'country' && countryFilter.trim()) {
      const target = countryFilter.trim().toLowerCase();
      list = list.filter((c) => {
        const creator = usersById.get(c.creatorUid);
        const itemCountry = (c.country || creator?.country || '').trim().toLowerCase();
        return itemCountry.includes(target);
      });
    } else if (areaScope === 'city' && cityFilter.trim()) {
      const target = cityFilter.trim().toLowerCase();
      list = list.filter((c) => {
        const creator = usersById.get(c.creatorUid);
        const itemCity = (c.city || creator?.city || '').trim().toLowerCase();
        return itemCity.includes(target);
      });
    }
    if (feedSearch.trim()) {
      const q = feedSearch.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.creatorUniqueName.toLowerCase().includes(q) ||
          c.creatorDisplayName.toLowerCase().includes(q)
      );
    }
    if (feedFilter === 'most_liked') {
      list.sort((a, b) => b.likesCount - a.likesCount);
    } else {
      list.sort((a, b) => b.likesCount - a.likesCount);
    }
    return list;
  }, [
    contents,
    feedFilter,
    categoryFilter,
    areaScope,
    countryFilter,
    cityFilter,
    usersById,
    feedSearch,
    focusedContentId,
  ]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    }
  };

  const handleNavigateProfile = (uid: string) => {
    setSelectedProfileUid(uid);
    setNavView('profile');
  };

  const handleSelectContent = (contentId: string) => {
    setFocusedContentId(contentId);
    setNavView('feed');
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !reportTarget || !reportReason.trim()) return;
    if (isAccountFrozen(currentUser)) return;
    setReportSubmitting(true);
    try {
      const reportId = generateSafeId('rpt');
      await setDoc(doc(db, 'reports', reportId), {
        id: reportId,
        targetType: reportTarget.type,
        contentId: reportTarget.contentId,
        adId: reportTarget.adId || '',
        targetTitle: reportTarget.title.slice(0, 140),
        reporterUid: currentUser.uid,
        reporterUniqueName: currentUser.uniqueName,
        reason: reportReason.trim().slice(0, 500),
        status: 'open',
        adminNote: '',
        createdAt: serverTimestamp(),
      });
      setReportTarget(null);
      setReportReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    } finally {
      setReportSubmitting(false);
    }
  };

  const navItems: Array<{ id: NavView; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'feed', label: 'Feed', icon: Compass },
    { id: 'rankings', label: 'Rankings', icon: Trophy },
    { id: 'publish', label: 'Publish', icon: PlusSquare },
    { id: 'profile', label: 'Profile', icon: User },
    ...(isAdmin ? [{ id: 'admin' as NavView, label: 'Admin', icon: Shield }] : []),
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-[#141518] text-[#141518] dark:text-[#F4F4F5] transition-colors">
      {/* Desktop Left Sidebar (Collapsible) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#181A1E] py-6 justify-between no-print transition-all duration-200 ${
          sidebarCollapsed ? 'lg:w-20 px-3' : 'lg:w-64 px-5'
        }`}
      >
        <div className="space-y-8">
          {/* Platform Brand & Collapse Toggle */}
          <div className={`flex items-start ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
            {!sidebarCollapsed && (
              <div className="space-y-1 min-w-0">
                <h1 className="font-brand text-2xl font-bold gold-brand-text tracking-wide whitespace-nowrap">
                  Alnas Stand
                </h1>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Media Sharing Platform
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-[#D4AF37] hover:text-[#B48612] dark:hover:text-[#E2BE53] transition-colors shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = navView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={sidebarCollapsed ? item.label : undefined}
                  onClick={() => {
                    if (item.id === 'feed') setFocusedContentId(null);
                    if (item.id === 'profile' && !selectedProfileUid && currentUser) {
                      setSelectedProfileUid(currentUser.uid);
                    }
                    setNavView(item.id);
                  }}
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-2.5' : 'gap-3 px-3.5'
                  } py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#D4AF37] text-[#141518] font-semibold'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          {currentUser && (
            <button
              type="button"
              onClick={toggleOnline}
              title={`Device Files: ${isOnline ? 'Online' : 'Offline'}`}
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'justify-center px-2.5' : 'justify-between px-3.5'
              } py-2 rounded-xl border text-xs font-medium transition-colors ${
                isOnline
                  ? 'border-[#D4AF37]/60 text-[#B48612] dark:text-[#E2BE53]'
                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {!sidebarCollapsed && <span>Device Files</span>}
              </span>
              {!sidebarCollapsed && (
                <span className="font-mono-tabular">{isOnline ? 'Online' : 'Offline'}</span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={`Theme: ${theme === 'dark' ? 'Dark Gray' : 'White'}`}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2.5' : 'justify-between px-3.5'
            } py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-[#D4AF37] transition-colors`}
          >
            <span className="inline-flex items-center gap-2">
              {theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {!sidebarCollapsed && <span>Theme</span>}
            </span>
            {!sidebarCollapsed && <span>{theme === 'dark' ? 'Dark Gray' : 'White'}</span>}
          </button>

          {fbUser ? (
            <div className="space-y-2">
              {!sidebarCollapsed && (
                <div className="px-1 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <UserAvatar
                    avatarUrl={currentUser?.avatarUrl || fbUser.photoURL || ''}
                    displayName={currentUser?.displayName || fbUser.displayName || 'Member'}
                    size="xs"
                  />
                  <span className="truncate">
                    {currentUser ? `@${currentUser.uniqueName}` : fbUser.email}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={signOutUser}
                title={sidebarCollapsed ? 'Sign Out' : undefined}
                className={`w-full flex items-center justify-center gap-2 ${
                  sidebarCollapsed ? 'px-2.5' : 'px-3.5'
                } py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold hover:border-[#D4AF37] transition-colors`}
              >
                <LogOut className="w-3.5 h-3.5" />
                {!sidebarCollapsed && <span>Sign Out</span>}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              title={sidebarCollapsed ? 'Sign In' : undefined}
              className={`w-full flex items-center justify-center gap-2 ${
                sidebarCollapsed ? 'px-2.5' : 'px-4'
              } py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold transition-colors`}
            >
              <LogIn className="w-4 h-4" />
              {!sidebarCollapsed && <span>Sign In</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Compact Header (< 15% cap combined with bottom nav) */}
      <header className="lg:hidden sticky top-0 z-30 h-13 px-4 border-b border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#181A1E]/95 backdrop-blur-md flex items-center justify-between gap-4 no-print">
        <span className="font-brand text-lg font-bold gold-brand-text whitespace-nowrap shrink-0">
          Alnas Stand
        </span>

        <div className="flex items-center gap-2">
          {currentUser && (
            <button
              type="button"
              onClick={toggleOnline}
              aria-label="Toggle device link online status"
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border ${
                isOnline
                  ? 'border-[#D4AF37]/60 text-[#B48612] dark:text-[#E2BE53]'
                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
              }`}
            >
              {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label="Toggle theme"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {fbUser ? (
            <button
              type="button"
              onClick={signOutUser}
              aria-label="Sign out"
              className="min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="min-h-[40px] px-3 rounded-lg bg-[#D4AF37] text-[#141518] text-xs font-semibold whitespace-nowrap"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`${sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'} pb-24 lg:pb-12 transition-all duration-200`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {(!isFirebaseConfigured || firebaseInitError) && (
            <div className="rounded-2xl border border-[#D4AF37]/50 bg-amber-50/60 dark:bg-[#1C1E22] p-4 space-y-1">
              <p className="text-sm font-semibold text-[#B48612] dark:text-[#E2BE53]">
                Firebase Web Configuration Needed on This Host
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {firebaseInitError ||
                  'Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID, and VITE_FIREBASE_DATABASE_ID in your GitHub Repository Secrets and re-run the deployment workflow to enable Google Sign-In and live database sync.'}
              </p>
            </div>
          )}

          {authError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between">
              <span>{authError}</span>
              <button type="button" onClick={() => setAuthError('')}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {isFrozen && currentUser && (
            <div className="rounded-2xl border border-rose-500/60 bg-rose-50/90 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    Account Frozen — Monthly Platform Fee Overdue ($
                    {Number(currentUser.platformFeeOwed || 0).toFixed(2)})
                  </p>
                  <p className="text-xs text-rose-700 dark:text-rose-300">
                    Your 7-day payment window expired. All actions are disabled and only your platform fee payment remains available until paid.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedProfileUid(currentUser.uid);
                  setNavView('profile');
                }}
                className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold whitespace-nowrap self-start sm:self-center"
              >
                Pay Platform Fee
              </button>
            </div>
          )}

          {navView === 'feed' && (
            <div className="space-y-6">
              {/* Editorial Stage Header */}
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1E22] overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#B48612] dark:text-[#E2BE53]">
                      Media Sharing Platform
                    </p>
                    <h2 className="font-brand text-2xl sm:text-3xl font-bold gold-brand-text text-balance">
                      Alnas Stand
                    </h2>
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 max-w-xl leading-relaxed">
                      Connect cloud videos, YouTube, Shorts, or live device-linked files. Engage through interactive responses, sponsor slides, ranked discussions, and creator-certified awards.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setNavView('publish')}
                      className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Publish Content
                    </button>
                    <button
                      type="button"
                      onClick={() => setNavView('rankings')}
                      className="px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold hover:border-[#D4AF37] transition-colors whitespace-nowrap"
                    >
                      View Rankings
                    </button>
                  </div>
                </div>

                <div className="md:col-span-5 min-h-[180px] bg-zinc-900">
                  <img
                    src={`${import.meta.env.BASE_URL}src/assets/images/alnas_cinema_showcase_1796198710446.jpg`}
                    alt="Alnas Stand screening stage"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </section>

              {/* Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#1C1E22] border border-zinc-200 dark:border-zinc-800">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'most_liked', label: 'Most Liked' },
                    { id: 'youtube', label: 'YouTube' },
                    { id: 'youtube_short', label: 'Shorts' },
                    { id: 'cloud_video', label: 'Cloud' },
                    { id: 'device_file', label: 'Device Linked' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setFocusedContentId(null);
                        setFeedFilter(tab.id as typeof feedFilter);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        feedFilter === tab.id
                          ? 'bg-[#D4AF37] text-[#141518] font-semibold'
                          : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-64">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={feedSearch}
                    onChange={(e) => setFeedSearch(e.target.value)}
                    placeholder="Search title or @uniquename..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] text-xs"
                  />
                </div>
              </div>

              {/* Category & Area Scope Filter Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#1C1E22] border border-zinc-200 dark:border-zinc-800 w-fit">
                  {(['All', ...CONTENT_CATEGORIES] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setFocusedContentId(null);
                        setCategoryFilter(cat);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        categoryFilter === cat
                          ? 'bg-[#D4AF37] text-[#141518] font-semibold'
                          : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {cat === 'All' ? 'All Categories' : cat}
                    </button>
                  ))}
                </div>

                {/* Area Scope Filter (Global / Country / City) */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#1C1E22] border border-zinc-200 dark:border-zinc-800">
                    <Globe className="w-3.5 h-3.5 text-[#B48612] dark:text-[#E2BE53] ml-2 mr-1" />
                    {(
                      [
                        { id: 'global', label: 'Global' },
                        { id: 'country', label: 'Country' },
                        { id: 'city', label: 'City' },
                      ] as const
                    ).map((scope) => (
                      <button
                        key={scope.id}
                        type="button"
                        onClick={() => {
                          setFocusedContentId(null);
                          setAreaScope(scope.id);
                          if (scope.id === 'country' && !countryFilter && currentUser?.country) {
                            setCountryFilter(currentUser.country);
                          }
                          if (scope.id === 'city' && !cityFilter && currentUser?.city) {
                            setCityFilter(currentUser.city);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          areaScope === scope.id
                            ? 'bg-[#D4AF37] text-[#141518] font-semibold'
                            : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        {scope.label}
                      </button>
                    ))}
                  </div>

                  {areaScope === 'country' && (
                    <>
                      <input
                        list="alnas-countries-list"
                        value={countryFilter}
                        onChange={(e) => setCountryFilter(e.target.value)}
                        placeholder="Filter by country..."
                        className="w-40 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] text-xs"
                      />
                      <datalist id="alnas-countries-list">
                        {availableCountries.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </>
                  )}

                  {areaScope === 'city' && (
                    <>
                      <input
                        list="alnas-cities-list"
                        value={cityFilter}
                        onChange={(e) => setCityFilter(e.target.value)}
                        placeholder="Filter by city..."
                        className="w-40 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] text-xs"
                      />
                      <datalist id="alnas-cities-list">
                        {availableCities.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </>
                  )}
                </div>
              </div>

              {focusedContentId && (
                <div className="flex items-center justify-between px-4 py-2 rounded-lg bg-zinc-100 dark:bg-[#1C1E22] text-xs">
                  <span>Showing selected content</span>
                  <button
                    type="button"
                    onClick={() => setFocusedContentId(null)}
                    className="font-semibold text-[#B48612] dark:text-[#E2BE53] hover:underline"
                  >
                    Show All Feed
                  </button>
                </div>
              )}

              {/* Content Feed */}
              {visibleContents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1E22] p-10 text-center space-y-4">
                  <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    The Stage Awaits Your First Media Share
                  </h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                    Connect a YouTube video, Short, cloud video URL, or link a file straight from your device to begin receiving responses, ads, and ranked opinions.
                  </p>
                  <button
                    type="button"
                    onClick={() => setNavView('publish')}
                    className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold"
                  >
                    Publish Content
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {visibleContents.map((item) => (
                    <ContentCard
                      key={item.id}
                      content={item}
                      isTopLiked={topLikedContentId === item.id}
                      creatorProfile={usersById.get(item.creatorUid)}
                      ads={ads.filter((a) => a.contentId === item.id)}
                      comments={comments.filter((c) => c.contentId === item.id)}
                      interactions={interactions.filter((i) => i.contentId === item.id)}
                      userVote={userVotes.get(item.id)}
                      userStances={userStances}
                      userInteractionVotes={userInteractionVotes}
                      users={users}
                      usersById={usersById}
                      currentUser={currentUser}
                      isAdmin={isAdmin}
                      platformSettings={platformSettings}
                      onRequireSignIn={handleSignIn}
                      onNavigateProfile={handleNavigateProfile}
                      onReportTarget={(target) => {
                        if (!currentUser) {
                          handleSignIn();
                          return;
                        }
                        if (isAccountFrozen(currentUser)) return;
                        setReportTarget(target);
                      }}
                      registerLocalFile={registerLocalFile}
                      resolveDeviceFileState={resolveDeviceFileState}
                      requestRemoteFile={requestRemoteFile}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {navView === 'rankings' && (
            <RankingsView
              contents={contents}
              comments={comments}
              users={users}
              onNavigateProfile={handleNavigateProfile}
              onSelectContent={handleSelectContent}
            />
          )}

          {navView === 'publish' && (
            <PublishContentView
              currentUser={currentUser}
              onRequireSignIn={handleSignIn}
              onPublished={() => setNavView('feed')}
              registerLocalFile={registerLocalFile}
            />
          )}

          {navView === 'profile' && (
            <UserProfileView
              profileUid={selectedProfileUid}
              currentUser={currentUser}
              currentEmail={(fbUser?.email || '').toLowerCase()}
              users={users}
              contents={contents}
              interactions={interactions}
              platformSettings={platformSettings}
              onSelectProfile={(uid) => setSelectedProfileUid(uid)}
              onSelectContent={handleSelectContent}
              onRequireSignIn={handleSignIn}
            />
          )}

          {navView === 'admin' && (
            <AdminConsoleView
              currentUser={currentUser}
              currentEmail={(fbUser?.email || '').toLowerCase()}
              isAdmin={isAdmin}
              users={users}
              ads={ads}
              platformSettings={platformSettings}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#181A1E]/95 backdrop-blur-md grid grid-flow-col auto-cols-fr items-center px-1 no-print">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = navView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'feed') setFocusedContentId(null);
                if (item.id === 'profile' && !selectedProfileUid && currentUser) {
                  setSelectedProfileUid(currentUser.uid);
                }
                setNavView(item.id);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-[#B48612] dark:text-[#E2BE53] font-semibold'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Report {reportTarget.type === 'ad' ? 'Ad' : 'Content'}
              </h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              Target: {reportTarget.title}
            </p>
            <form onSubmit={handleSubmitReport} className="space-y-3">
              <textarea
                required
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                maxLength={500}
                placeholder="Describe the rule violation (nudity, violence, bad language, spam, etc.)"
                className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-4 py-2 text-xs text-zinc-500"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#141518] text-xs font-semibold"
                >
                  {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AlnasStandApp />
    </ErrorBoundary>
  );
}
