export function parseYouTubeEmbedUrl(url: string): { embedUrl: string; isShort: boolean } | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '');
    let videoId = '';
    let isShort = false;

    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.replace('/shorts/', '').split('/')[0] || '';
        isShort = true;
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.replace('/embed/', '').split('/')[0] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
    }

    if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return null;
    }

    return {
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      isShort,
    };
  } catch {
    return null;
  }
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function inferMediaKindFromFile(file: File): 'video' | 'image' | 'audio' | 'document' | 'other' {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  if (
    file.type.includes('pdf') ||
    file.type.includes('text') ||
    file.type.includes('document') ||
    file.type.includes('msword') ||
    file.type.includes('sheet')
  ) {
    return 'document';
  }
  return 'other';
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeUniqueName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 30);
}

export function extractTagsFromText(text: string): string[] {
  const matches = text.match(/@([a-z0-9_]{3,30})/gi) || [];
  const unique = new Set<string>();
  for (const m of matches) {
    const clean = m.slice(1).toLowerCase();
    if (clean.length >= 3) {
      unique.add(clean);
    }
    if (unique.size >= 10) break;
  }
  return Array.from(unique);
}

const DECENCY_FORBIDDEN = [
  'nude',
  'nudity',
  'porn',
  'xxx',
  'nsfw',
  'gore',
  'violence',
  'beheading',
  'fuck',
  'shit',
  'bitch',
];

export function checkDecencyLocal(text: string): { allowed: boolean; reason?: string } {
  const lower = text.toLowerCase();
  const match = DECENCY_FORBIDDEN.find((word) => lower.includes(word));
  if (match) {
    return {
      allowed: false,
      reason: 'Content violates platform rules of decency (no nudity, violence, or bad language).',
    };
  }
  return { allowed: true };
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function sanitizeTxDocId(txId: string): string {
  const clean = txId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || generateSafeId('alr_tx');
}

export function isSafeAvatarUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= 120000;
  }
  return isSafeHttpUrl(trimmed);
}

export function resizeImageToAvatarDataUrl(file: File, maxSize = 220): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select an image file (PNG, JPEG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 110000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > 118000) {
          reject(new Error('Image is still too large after compression. Please choose a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsDataURL(file);
  });
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type FeeAccountStatus = 'clear' | 'accruing' | 'due_grace' | 'frozen';

export function getFeeAccountStatus(
  user: {
    platformFeeOwed?: number;
    feeDueAt?: number;
    feeGraceEndsAt?: number;
  } | null | undefined,
  now = Date.now()
): { status: FeeAccountStatus; owed: number; daysRemaining: number } {
  if (!user) return { status: 'clear', owed: 0, daysRemaining: 0 };
  const owed = Number(user.platformFeeOwed || 0);
  if (owed <= 0) return { status: 'clear', owed: 0, daysRemaining: 0 };

  const dueAt = Number(user.feeDueAt || 0);
  const graceEndsAt = Number(user.feeGraceEndsAt || 0);

  if (graceEndsAt > 0 && now > graceEndsAt) {
    return { status: 'frozen', owed, daysRemaining: 0 };
  }
  if (dueAt > 0 && now >= dueAt) {
    const msLeft = Math.max(0, (graceEndsAt || dueAt) - now);
    const daysRemaining = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
    return { status: 'due_grace', owed, daysRemaining };
  }
  const msToGrace = Math.max(0, (graceEndsAt || dueAt || now) - now);
  const daysRemaining = Math.ceil(msToGrace / (24 * 60 * 60 * 1000));
  return { status: 'accruing', owed, daysRemaining };
}

export function isAccountFrozen(
  user: {
    platformFeeOwed?: number;
    feeDueAt?: number;
    feeGraceEndsAt?: number;
  } | null | undefined,
  now = Date.now()
): boolean {
  return getFeeAccountStatus(user, now).status === 'frozen';
}
