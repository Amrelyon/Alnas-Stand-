export type ThemeMode = 'dark' | 'light';

export type NavView = 'feed' | 'rankings' | 'publish' | 'profile' | 'admin';

export interface PublicUser {
  uid: string;
  uniqueName: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  country: string;
  city: string;
  publicContact: string;
  paymentLink: string;
  aliradaUid: string;
  channelInteractionsCount: number;
  canPostContent: boolean;
  canPostAds: boolean;
  blockedUntil: number;
  blockReason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrivateUser {
  uid: string;
  email: string;
  phone: string;
  address: string;
  updatedAt?: unknown;
}

export interface AdminInvite {
  email: string;
  addedByUid: string;
  addedByEmail: string;
  createdAt?: unknown;
}

export interface PlatformSettings {
  platformAliradaUid: string;
  sdkScriptUrl: string;
  platformFeeButtonLabel: string;
  platformFeeAmount: string;
  platformFeeButtonSnippet: string;
  platformFeeListenerField: string;
  userDealingButtonLabel: string;
  userDealingButtonSnippet: string;
  userDealingListenerField: string;
  updatedAt?: unknown;
  updatedBy: string;
}

export type ContentSourceType = 'youtube' | 'youtube_short' | 'cloud_video' | 'device_file';
export type MediaKind = 'video' | 'image' | 'document' | 'other';

export type ContentCategory =
  | 'Educational'
  | 'Governance'
  | 'Entertainment'
  | 'Business'
  | 'Social';

export const CONTENT_CATEGORIES: ContentCategory[] = [
  'Educational',
  'Governance',
  'Entertainment',
  'Business',
  'Social',
];

export interface ContentItem {
  id: string;
  creatorUid: string;
  creatorUniqueName: string;
  creatorDisplayName: string;
  title: string;
  description: string;
  sourceType: ContentSourceType;
  category: ContentCategory;
  mediaKind: MediaKind;
  mediaUrl: string;
  deviceFileName: string;
  deviceFileMime: string;
  deviceFileSize: number;
  quizQuestion: string;
  quizOptions: string[];
  quizCorrectIndex: number;
  likesCount: number;
  dislikesCount: number;
  interactionsCount: number;
  responsesCount: number;
  status: 'active' | 'hidden_by_admin';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContentVote {
  contentId: string;
  uid: string;
  value: 'like' | 'dislike';
}

export interface AdCardItem {
  id: string;
  contentId: string;
  advertiserUid: string;
  advertiserUniqueName: string;
  title: string;
  linkUrl: string;
  mediaType: 'image' | 'video' | 'device_file';
  mediaUrl: string;
  deviceFileName: string;
  deviceFileMime: string;
  paymentLink: string;
  paymentInfo: string;
  invoiceDetails: string;
  aliradaSenderUid: string;
  aliradaReceiverUid: string;
  aliradaListenerEvent: string;
  decencyConfirmed: boolean;
  status: 'active' | 'hidden_by_admin';
  createdAt?: unknown;
}

export interface CommentItem {
  id: string;
  contentId: string;
  authorUid: string;
  authorUniqueName: string;
  authorDisplayName: string;
  text: string;
  taggedUniqueNames: string[];
  parentCommentId: string;
  isCreatorReply: boolean;
  agreesCount: number;
  disagreesCount: number;
  createdAt?: unknown;
}

export interface CommentStance {
  commentId: string;
  uid: string;
  stance: 'agree' | 'disagree';
}

export type InteractionKind =
  | 'quiz'
  | 'comment'
  | 'respond_video'
  | 'rating'
  | 'payment'
  | 'location'
  | 'site'
  | 'document';

export type PaymentMethodKind = 'none' | 'link' | 'alirada_dealing' | 'alirada_platform';

export interface InteractionRecord {
  id: string;
  contentId: string;
  contentTitle: string;
  creatorUid: string;
  responderUid: string;
  responderUniqueName: string;
  responderDisplayName: string;
  kind: InteractionKind;
  summaryText: string;
  ratingValue: number;
  quizAnswerIndex: number;
  quizIsCorrect: boolean;
  mediaUrl: string;
  deviceFileName: string;
  deviceFileMime: string;
  locationText: string;
  paymentMethod: PaymentMethodKind;
  paymentAmount: string;
  aliradaSenderUid: string;
  aliradaReceiverUid: string;
  aliradaListenerEvent: string;
  outlinedByCreator: boolean;
  evaluationText: string;
  evaluationScore: string;
  rewardText: string;
  certificateIssued: boolean;
  certificateCode: string;
  certificateTitle: string;
  createdAt?: unknown;
  evaluatedAt?: unknown;
}

export interface ModerationReport {
  id: string;
  targetType: 'content' | 'ad';
  contentId: string;
  adId: string;
  targetTitle: string;
  reporterUid: string;
  reporterUniqueName: string;
  reason: string;
  status: 'open' | 'resolved_hidden' | 'dismissed';
  adminNote: string;
  createdAt?: unknown;
  resolvedAt?: unknown;
}

export interface OnlineResourceInfo {
  resourceKey: string;
  uid: string;
  fileName: string;
  mimeType: string;
}
