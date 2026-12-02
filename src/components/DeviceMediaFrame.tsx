import React, { useEffect } from 'react';
import { FileText, Image as ImageIcon, WifiOff, Radio, ExternalLink, Film } from 'lucide-react';
import { formatFileSize, isSafeHttpUrl, parseYouTubeEmbedUrl } from '../utils/media';
import type { ContentSourceType, MediaKind } from '../types';

interface DeviceMediaFrameProps {
  sourceType: ContentSourceType;
  mediaKind: MediaKind;
  mediaUrl: string;
  title: string;
  resourceKey?: string;
  ownerUid: string;
  deviceFileName?: string;
  deviceFileMime?: string;
  deviceFileSize?: number;
  resolveDeviceFileState: (
    resourceKey: string,
    ownerUid: string
  ) => { online: boolean; previewUrl: string | null; fileName: string; mimeType: string };
  requestRemoteFile: (resourceKey: string) => void;
  compact?: boolean;
}

export const DeviceMediaFrame: React.FC<DeviceMediaFrameProps> = ({
  sourceType,
  mediaKind,
  mediaUrl,
  title,
  resourceKey,
  ownerUid,
  deviceFileName,
  deviceFileMime,
  deviceFileSize,
  resolveDeviceFileState,
  requestRemoteFile,
  compact = false,
}) => {
  const isDeviceFile = sourceType === 'device_file';
  const resolved = isDeviceFile && resourceKey ? resolveDeviceFileState(resourceKey, ownerUid) : null;

  useEffect(() => {
    if (isDeviceFile && resourceKey && resolved?.online && !resolved.previewUrl) {
      requestRemoteFile(resourceKey);
    }
  }, [isDeviceFile, resourceKey, resolved?.online, resolved?.previewUrl, requestRemoteFile]);

  if (sourceType === 'youtube' || sourceType === 'youtube_short') {
    const yt = parseYouTubeEmbedUrl(mediaUrl);
    if (!yt) {
      return (
        <div className="aspect-video w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#181A1E] flex flex-col items-center justify-center p-6 text-center gap-2">
          <Film className="w-8 h-8 text-zinc-400" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Invalid YouTube URL provided.</p>
        </div>
      );
    }

    const isShortFrame = sourceType === 'youtube_short' || yt.isShort;
    return (
      <div className={`w-full rounded-lg overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800 ${isShortFrame && !compact ? 'flex justify-center' : ''}`}>
        <div className={isShortFrame && !compact ? 'w-full max-w-[340px] aspect-[9/16]' : 'w-full aspect-video'}>
          <iframe
            src={yt.embedUrl}
            title={title}
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </div>
    );
  }

  if (sourceType === 'cloud_video') {
    if (!isSafeHttpUrl(mediaUrl)) {
      return (
        <div className="aspect-video w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#181A1E] flex flex-col items-center justify-center p-6 text-center gap-2">
          <Film className="w-8 h-8 text-zinc-400" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Cloud media URL unavailable.</p>
        </div>
      );
    }

    if (mediaKind === 'image') {
      return (
        <div className={`w-full overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#181A1E] ${compact ? 'h-44' : 'max-h-[460px]'}`}>
          <img
            src={mediaUrl}
            alt={title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      );
    }

    return (
      <div className="w-full aspect-video rounded-lg overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800">
        <video
          src={mediaUrl}
          controls
          playsInline
          preload="metadata"
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  // Device-linked file frame: displays content when user is online, and Offline frame when user is offline
  if (!resolved?.online) {
    return (
      <div
        className={`${compact ? 'py-6 px-4' : 'aspect-video px-6 py-10'} w-full rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-100/80 dark:bg-[#181A1E] flex flex-col items-center justify-center text-center gap-2.5`}
      >
        <div className="w-11 h-11 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
          <WifiOff className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Offline — Linked Device File Unavailable
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md">
            {deviceFileName ? `${deviceFileName} · ` : ''}
            {deviceFileSize ? `${formatFileSize(deviceFileSize)} · ` : ''}
            This file is linked directly from the creator&apos;s device and will display automatically when the user is online.
          </p>
        </div>
      </div>
    );
  }

  const effectiveMime = resolved.mimeType || deviceFileMime || '';
  const effectiveName = resolved.fileName || deviceFileName || title;
  const isVideo = mediaKind === 'video' || effectiveMime.startsWith('video/');
  const isImage = mediaKind === 'image' || effectiveMime.startsWith('image/');

  if (!resolved.previewUrl) {
    return (
      <div className="aspect-video w-full rounded-lg border border-[#D4AF37]/40 bg-zinc-100 dark:bg-[#181A1E] flex flex-col items-center justify-center p-6 text-center gap-2">
        <Radio className="w-6 h-6 text-[#B48612] dark:text-[#E2BE53]" />
        <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          Online · Connecting to {effectiveName}...
        </p>
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="space-y-1.5">
        <div className="w-full aspect-video rounded-lg overflow-hidden bg-black border border-[#D4AF37]/40">
          <video
            src={resolved.previewUrl}
            controls
            playsInline
            className="w-full h-full object-contain"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 text-[#B48612] dark:text-[#E2BE53] font-medium">
            <Radio className="w-3.5 h-3.5" />
            Online · Device-Linked Video
          </span>
          <span className="truncate max-w-[240px]">{effectiveName}</span>
        </div>
      </div>
    );
  }

  if (isImage) {
    return (
      <div className="space-y-1.5">
        <div className={`w-full overflow-hidden rounded-lg border border-[#D4AF37]/40 bg-zinc-100 dark:bg-[#181A1E] ${compact ? 'h-44' : 'max-h-[460px]'}`}>
          <img
            src={resolved.previewUrl}
            alt={effectiveName}
            className="w-full h-full object-contain mx-auto"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 text-[#B48612] dark:text-[#E2BE53] font-medium">
            <ImageIcon className="w-3.5 h-3.5" />
            Online · Device-Linked Image
          </span>
          <span className="truncate max-w-[240px]">{effectiveName}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full rounded-lg border border-[#D4AF37]/40 bg-zinc-50 dark:bg-[#181A1E] p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/15 flex items-center justify-center text-[#B48612] dark:text-[#E2BE53] shrink-0">
          <FileText className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">{effectiveName}</p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Online · Device-Linked Document {deviceFileSize ? `· ${formatFileSize(deviceFileSize)}` : ''}
          </p>
        </div>
      </div>
      <a
        href={resolved.previewUrl}
        download={effectiveName}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] text-xs font-semibold shrink-0 whitespace-nowrap"
      >
        Open File
        <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
};
