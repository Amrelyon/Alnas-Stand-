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

export function inferMediaKindFromFile(file: File): 'video' | 'image' | 'document' | 'other' {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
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
