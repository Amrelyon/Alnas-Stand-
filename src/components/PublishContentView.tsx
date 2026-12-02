import React, { useEffect, useState } from 'react';
import { Upload, Youtube, Film, Smartphone, HelpCircle, CheckCircle2, MapPin, DollarSign, Award } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CONTENT_CATEGORIES,
  type ContentCategory,
  type ContentSourceType,
  type MediaKind,
  type PublicUser,
} from '../types';
import {
  generateSafeId,
  inferMediaKindFromFile,
  isAccountFrozen,
  isSafeHttpUrl,
  parseYouTubeEmbedUrl,
  roundCurrency,
} from '../utils/media';

interface PublishContentViewProps {
  currentUser: PublicUser | null;
  onRequireSignIn: () => void;
  onPublished: () => void;
  registerLocalFile: (resourceKey: string, file: File) => string;
}

export const PublishContentView: React.FC<PublishContentViewProps> = ({
  currentUser,
  onRequireSignIn,
  onPublished,
  registerLocalFile,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sourceType, setSourceType] = useState<ContentSourceType>('youtube');
  const [category, setCategory] = useState<ContentCategory>('Educational');
  const [contentCountry, setContentCountry] = useState(currentUser?.country || '');
  const [contentCity, setContentCity] = useState(currentUser?.city || '');
  const [adSlotPriceInput, setAdSlotPriceInput] = useState('');
  const [adSlotEndDate, setAdSlotEndDate] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [deviceFile, setDeviceFile] = useState<File | null>(null);

  const [includeQuiz, setIncludeQuiz] = useState(false);
  const [quizQuestion, setQuizQuestion] = useState('');
  const [quizOptionsText, setQuizOptionsText] = useState('Option A\nOption B\nOption C');
  const [quizCorrectIndex, setQuizCorrectIndex] = useState(0);

  const [includeRewardsConfig, setIncludeRewardsConfig] = useState(false);
  const [evaluationCriteria, setEvaluationCriteria] = useState('');
  const [rewardConfigText, setRewardConfigText] = useState('');
  const [certificateConfigTitle, setCertificateConfigTitle] = useState('');
  const [pointsConfigInput, setPointsConfigInput] = useState('');
  const [badgeConfig, setBadgeConfig] = useState('');
  const [cashRewardConfig, setCashRewardConfig] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (currentUser) {
      setContentCountry((prev) => prev || currentUser.country || '');
      setContentCity((prev) => prev || currentUser.city || '');
    }
  }, [currentUser]);

  if (!currentUser) {
    return (
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-8 text-center space-y-4">
        <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Sign in to Publish Media
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
          Connect cloud videos, YouTube, YouTube Shorts, or link files directly from your device on Alnas Stand.
        </p>
        <button
          type="button"
          onClick={onRequireSignIn}
          className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-sm font-semibold transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const frozen = isAccountFrozen(currentUser);
  const isRestricted =
    !currentUser.canPostContent ||
    (currentUser.blockedUntil && currentUser.blockedUntil > Date.now()) ||
    frozen;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (isRestricted) {
      setErrorMsg('Your account is currently restricted from publishing content.');
      return;
    }

    let mediaKind: MediaKind = 'video';
    if (sourceType === 'youtube' || sourceType === 'youtube_short') {
      const parsed = parseYouTubeEmbedUrl(mediaUrl);
      if (!parsed) {
        setErrorMsg('Please enter a valid YouTube or YouTube Shorts link.');
        return;
      }
    } else if (sourceType === 'cloud_video') {
      if (!isSafeHttpUrl(mediaUrl)) {
        setErrorMsg('Please enter a valid http(s) Cloud Video URL.');
        return;
      }
    } else if (sourceType === 'device_file') {
      if (!deviceFile) {
        setErrorMsg('Please select a file from your device.');
        return;
      }
      mediaKind = inferMediaKindFromFile(deviceFile);
    }

    const parsedQuizOptions = includeQuiz
      ? quizOptionsText
          .split('\n')
          .map((s) => s.trim().slice(0, 160))
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const parsedAdSlotPrice = adSlotPriceInput.trim()
      ? Math.max(0, roundCurrency(Number(adSlotPriceInput) || 0))
      : 0;
    let parsedAdSlotEndAt = 0;
    if (adSlotEndDate) {
      const ts = new Date(`${adSlotEndDate}T23:59:59`).getTime();
      if (!Number.isFinite(ts) || ts <= Date.now()) {
        setErrorMsg('Ad slot end date must be a future date.');
        return;
      }
      parsedAdSlotEndAt = ts;
    }

    setSubmitting(true);
    try {
      const contentId = generateSafeId('cnt');
      if (sourceType === 'device_file' && deviceFile) {
        registerLocalFile(`content_${contentId}`, deviceFile);
      }

      const payload = {
        id: contentId,
        creatorUid: currentUser.uid,
        creatorUniqueName: currentUser.uniqueName,
        creatorDisplayName: currentUser.displayName,
        title: title.trim().slice(0, 140),
        description: description.trim().slice(0, 2000),
        sourceType,
        category,
        country: contentCountry.trim().slice(0, 80),
        city: contentCity.trim().slice(0, 80),
        adSlotPrice: parsedAdSlotPrice,
        adSlotEndAt: parsedAdSlotEndAt,
        mediaKind,
        mediaUrl: sourceType === 'device_file' ? '' : mediaUrl.trim().slice(0, 1000),
        deviceFileName: deviceFile ? deviceFile.name.slice(0, 240) : '',
        deviceFileMime: deviceFile ? (deviceFile.type || 'application/octet-stream').slice(0, 120) : '',
        deviceFileSize: deviceFile ? deviceFile.size : 0,
        quizQuestion: includeQuiz ? quizQuestion.trim().slice(0, 300) : '',
        quizOptions: parsedQuizOptions,
        quizCorrectIndex:
          includeQuiz && parsedQuizOptions.length > 0
            ? Math.min(Math.max(quizCorrectIndex, 0), parsedQuizOptions.length - 1)
            : -1,
        evaluationCriteria: includeRewardsConfig ? evaluationCriteria.trim().slice(0, 1000) : '',
        rewardConfigText: includeRewardsConfig ? rewardConfigText.trim().slice(0, 300) : '',
        certificateConfigTitle: includeRewardsConfig
          ? certificateConfigTitle.trim().slice(0, 160)
          : '',
        pointsConfig:
          includeRewardsConfig && pointsConfigInput.trim()
            ? Math.max(0, Math.round(Number(pointsConfigInput) || 0))
            : 0,
        badgeConfig: includeRewardsConfig ? badgeConfig.trim().slice(0, 100) : '',
        cashRewardConfig: includeRewardsConfig ? cashRewardConfig.trim().slice(0, 80) : '',
        likesCount: 0,
        dislikesCount: 0,
        interactionsCount: 0,
        responsesCount: 0,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'contents', contentId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `contents/${contentId}`);
      }

      setTitle('');
      setDescription('');
      setMediaUrl('');
      setDeviceFile(null);
      setQuizQuestion('');
      setAdSlotPriceInput('');
      setAdSlotEndDate('');
      setEvaluationCriteria('');
      setRewardConfigText('');
      setCertificateConfigTitle('');
      setPointsConfigInput('');
      setBadgeConfig('');
      setCashRewardConfig('');
      setIncludeRewardsConfig(false);
      setSuccessMsg('Your content is now live on Alnas Stand.');
      onPublished();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish content.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1E22] p-6 sm:p-8 space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Connect &amp; Publish Content
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Share YouTube videos, YouTube Shorts, cloud video URLs, or link files directly from your device.
        </p>
      </div>

      {isRestricted && (
        <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-sm text-rose-700 dark:text-rose-300">
          {frozen
            ? 'Your account is frozen because your monthly platform fee is overdue past the 7-day payment window. Only platform fee payment in your Profile remains available until paid.'
            : 'Content publishing is currently disabled on your account.'}
          {!frozen && currentUser.blockReason ? ` Reason: ${currentUser.blockReason}` : ''}
        </div>
      )}

      <form onSubmit={handlePublish} className="space-y-5">
        <div className="space-y-2">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Media Source
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { id: 'youtube', label: 'YouTube Video', icon: Youtube },
              { id: 'youtube_short', label: 'YouTube Short', icon: Smartphone },
              { id: 'cloud_video', label: 'Cloud Video', icon: Film },
              { id: 'device_file', label: 'Device File', icon: Upload },
            ].map((src) => {
              const Icon = src.icon;
              const active = sourceType === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => {
                    setSourceType(src.id as ContentSourceType);
                    setDeviceFile(null);
                  }}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37]'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-[#D4AF37]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">{src.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Category
          </span>
          <div className="flex flex-wrap gap-2">
            {CONTENT_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#D4AF37] text-[#141518] border-[#D4AF37]'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-[#D4AF37]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Title</span>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            placeholder="Give your content a clear title"
            className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
          />
        </label>

        {sourceType === 'device_file' ? (
          <div className="space-y-2">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              Link File from Your Device (Videos, Images, Documents, or Any Content)
            </span>
            <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#141518] cursor-pointer hover:border-[#D4AF37] transition-colors text-center">
              <Upload className="w-6 h-6 text-[#B48612] dark:text-[#E2BE53]" />
              <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {deviceFile ? deviceFile.name : 'Choose a file from your device'}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Displays live while you are online, and automatically shows Offline in its frame when you are offline.
              </span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setDeviceFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        ) : (
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {sourceType === 'youtube'
                ? 'YouTube Video URL'
                : sourceType === 'youtube_short'
                ? 'YouTube Short URL'
                : 'Cloud Video Direct URL (MP4 / WebM)'}
            </span>
            <input
              required
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              maxLength={1000}
              placeholder={
                sourceType === 'youtube_short'
                  ? 'https://www.youtube.com/shorts/...'
                  : sourceType === 'youtube'
                  ? 'https://www.youtube.com/watch?v=...'
                  : 'https://cdn.example.com/video.mp4'
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
            />
          </label>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">Description</span>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
            placeholder="Describe your video, prompt viewers to interact, or explain reward criteria..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm"
          />
        </label>

        {/* Area Scope (Country & City) + Optional Ad Slot Price & End Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 space-y-3">
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
              Content Area Scope (Country &amp; City)
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                value={contentCountry}
                onChange={(e) => setContentCountry(e.target.value)}
                maxLength={80}
                placeholder="Country (e.g. Egypt)"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
              />
              <input
                value={contentCity}
                onChange={(e) => setContentCity(e.target.value)}
                maxLength={80}
                placeholder="City (e.g. Cairo)"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 space-y-3">
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
              Ad Card Price &amp; End Date (Optional)
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min="0"
                step="0.01"
                value={adSlotPriceInput}
                onChange={(e) => setAdSlotPriceInput(e.target.value)}
                placeholder="Ad Price ($)"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
              />
              <input
                type="date"
                value={adSlotEndDate}
                onChange={(e) => setAdSlotEndDate(e.target.value)}
                title="Ad end date specified by creator"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
              />
            </div>
          </div>
        </div>

        {/* Optional Quiz Attachment */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 space-y-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeQuiz}
              onChange={(e) => setIncludeQuiz(e.target.checked)}
              className="accent-[#D4AF37]"
            />
              <HelpCircle className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
              Attach Interactive Quiz / Poll for Viewers
            </label>

            {includeQuiz && (
              <div className="space-y-3 pt-1">
                <input
                  value={quizQuestion}
                  onChange={(e) => setQuizQuestion(e.target.value)}
                  maxLength={300}
                  placeholder="Quiz or poll question for your Interact tab"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-sm"
                />
                <textarea
                  rows={3}
                  value={quizOptionsText}
                  onChange={(e) => setQuizOptionsText(e.target.value)}
                  placeholder="One option per line (up to 6 options)"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                />
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <span>Correct Option Index (-1 for open poll, 0-based for quiz):</span>
                  <input
                    type="number"
                    min={-1}
                    max={5}
                    value={quizCorrectIndex}
                    onChange={(e) => setQuizCorrectIndex(Number(e.target.value))}
                    className="w-20 px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] font-mono-tabular"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Optional Evaluation Criteria, Rewards, Certificates, Points, Badges & Cash Rewards */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#141518] p-4 space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRewardsConfig}
                onChange={(e) => setIncludeRewardsConfig(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              <Award className="w-4 h-4 text-[#B48612] dark:text-[#E2BE53]" />
              Define Response Evaluation Criteria, Rewards, Certificates &amp; Badges (Optional)
            </label>

            {includeRewardsConfig && (
              <div className="space-y-3 pt-1">
                <textarea
                  rows={2}
                  value={evaluationCriteria}
                  onChange={(e) => setEvaluationCriteria(e.target.value)}
                  maxLength={1000}
                  placeholder="Evaluation criteria (how responses will be scored or selected)"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    value={rewardConfigText}
                    onChange={(e) => setRewardConfigText(e.target.value)}
                    maxLength={300}
                    placeholder="Reward summary (e.g. Top 3 Featured)"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                  />
                  <input
                    value={certificateConfigTitle}
                    onChange={(e) => setCertificateConfigTitle(e.target.value)}
                    maxLength={160}
                    placeholder="Default certificate title"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    value={pointsConfigInput}
                    onChange={(e) => setPointsConfigInput(e.target.value)}
                    placeholder="Points reward (e.g. 100)"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs font-mono-tabular"
                  />
                  <input
                    value={badgeConfig}
                    onChange={(e) => setBadgeConfig(e.target.value)}
                    maxLength={100}
                    placeholder="Badge title (e.g. Gold Contributor)"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs"
                  />
                  <input
                    value={cashRewardConfig}
                    onChange={(e) => setCashRewardConfig(e.target.value)}
                    maxLength={80}
                    placeholder="Cash reward (e.g. $50 Prize)"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1E22] text-xs sm:col-span-2"
                  />
                </div>
              </div>
            )}
          </div>

        {errorMsg && <p className="text-xs text-rose-500 font-medium">{errorMsg}</p>}
        {successMsg && (
          <p className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
            <CheckCircle2 className="w-4 h-4" />
            {successMsg}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || Boolean(isRestricted)}
            className="px-6 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] disabled:opacity-50 text-[#141518] text-sm font-semibold transition-colors"
          >
            {submitting ? 'Publishing...' : 'Publish Content'}
          </button>
        </div>
      </form>
    </div>
  );
};
