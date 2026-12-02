export const DEFAULT_ALIRADA_SDK_URL = 'https://alirada.com/c2p-sdk.js';
export const DEFAULT_ALIRADA_P2P_WIDGET_CODE = 'GPW-ND0D-6126';
export const DEFAULT_ALIRADA_P2P_TOKEN =
  'eyJ3aWRnZXRfY29kZSI6IkdQVy1ORDBELTYxMjYiLCJvd25lcl91aWQiOiJVSUQtMSIsInRpdGxlIjoiQWxuYXMgU3RhbmQgIHBheW1lbnQgb2YgVXNlciB0byBVc2VyIGJ5IEFsaXJhZGEgUGF5IiwiZGVzY3JpcHRpb24iOiJQdWJsaWMgcGxhdGZvcm0gd2lkZ2V0OiBzaWduIGluIHdpdGggQWxpcmFkYSwgZW50ZXIgeW91ciBVSUQgYW5kIHRoZSBUYXJnZXQgVUlEIHlvdSBhcmUgcGF5aW5nLCBhbmQgY29tcGxldGUgYW55IGVuYWJsZWQgc2VydmljZS4iLCJlbmFibGVkX3NlcnZpY2VzIjpbInAycF90cmFuc2ZlciJdLCJhbGxvd2VkX3BsYXRmb3JtX3VybHMiOlsiaHR0cHM6Ly9hbG5hcy5vcmciLCJodHRwczovL3d3dy5hbG5hcy5vcmciLCJodHRwczovL2FtcmVseW9uLmdpdGh1Yi5pby9BbG5hcy1TdGFuZCJdLCJzZXJ2aWNlX3BsYXRmb3JtX21hcCI6e30sInRhcmdldF9sb2NrX21vZGUiOiJmbGV4aWJsZSIsInRyaWdnZXJfdHlwZSI6Ik5vbmUiLCJyZXF1aXJlZF9jbGllbnRfZmllbGRzIjpbeyJsYWJlbCI6IkFsbmFzIFN0YW5kIFVuaXF1ZSBUYWcgTmFtZSIsInJlcXVpcmVkIjp0cnVlLCJmaWVsZF90eXBlIjoidGV4dCIsImtleSI6ImFsbmFzX3N0YW5kX3VuaXF1ZV90YWdfbmFtZSIsInBsYWNlaG9sZGVyIjoiIn1dfQ';
export const DEFAULT_ALIRADA_P2ADMIN_WIDGET_CODE = 'GPW-E9TP-5834';
export const DEFAULT_ALIRADA_P2ADMIN_TOKEN =
  'eyJ3aWRnZXRfY29kZSI6IkdQVy1FOVRQLTU4MzQiLCJvd25lcl91aWQiOiJVSUQtMSIsInRpdGxlIjoiQWxuYXMgU3RhbmQgIFBsYXRmb3JtIEZlZSBieSBBbGlyYWRhIFBheSIsImRlc2NyaXB0aW9uIjoiUHVibGljIHBsYXRmb3JtIHdpZGdldDogc2lnbiBpbiB3aXRoIEFsaXJhZGEsIGVudGVyIHlvdXIgVUlEIGFuZCB0aGUgVGFyZ2V0IFVJRCB5b3UgYXJlIHBheWluZywgYW5kIGNvbXBsZXRlIGFueSBlbmFibGVkIHNlcnZpY2UuIiwiZW5hYmxlZF9zZXJ2aWNlcyI6WyJwMnBfdHJhbnNmZXIiXSwiYWxsb3dlZF9wbGF0Zm9ybV91cmxzIjpbImh0dHBzOi8vYWxuYXMub3JnIiwiaHR0cHM6Ly93d3cuYWxuYXMub3JnIiwiaHR0cHM6Ly9hbXJlbHlvbi5naXRodWIuaW8vQWxuYXMtU3RhbmQiXSwic2VydmljZV9wbGF0Zm9ybV9tYXAiOnt9LCJ0YXJnZXRfbG9ja19tb2RlIjoibG9ja2VkX3RvX293bmVyIiwidHJpZ2dlcl90eXBlIjoiTm9uZSIsInJlcXVpcmVkX2NsaWVudF9maWVsZHMiOlt7InJlcXVpcmVkIjp0cnVlLCJwbGFjZWhvbGRlciI6ImVtYWlsQGV4YW1wbGUuY29tIiwiZmllbGRfdHlwZSI6ImVtYWlsIiwia2V5IjoiYWNjb3VudF9lbWFpbCIsImxhYmVsIjoiQWNjb3VudCBFbWFpbCJ9LHsia2V5IjoiYWxpcmFkYV91aWQiLCJwbGFjZWhvbGRlciI6IiIsImZpZWxkX3R5cGUiOiJ0ZXh0IiwicmVxdWlyZWQiOnRydWUsImxhYmVsIjoiQWxpcmFkYSBVSUQifSx7InJlcXVpcmVkIjp0cnVlLCJrZXkiOiJhbG5hc19zdGFuZF91bmlxdWVfdGFnX25hbWUiLCJwbGFjZWhvbGRlciI6IiIsImZpZWxkX3R5cGUiOiJ0ZXh0IiwibGFiZWwiOiJBbG5hcyBTdGFuZCBVbmlxdWUgVGFnIE5hbWUifV19';
export const DEFAULT_ALIRADA_LISTENER_EVENT = 'ALIRADA_WIDGET_TRIGGER';

export const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
export const GRACE_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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
  adRevenueReceivedTotal?: number;
  platformFeeOwed?: number;
  platformFeePaidTotal?: number;
  feeCycleStartAt?: number;
  feeDueAt?: number;
  feeGraceEndsAt?: number;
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
  platformFeePercent?: number;
  p2pWidgetCode?: string;
  p2pWidgetToken?: string;
  p2AdminWidgetCode?: string;
  p2AdminWidgetToken?: string;
  listenerEventType?: string;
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
export type MediaKind = 'video' | 'image' | 'audio' | 'document' | 'other';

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
  country?: string;
  city?: string;
  adSlotPrice?: number;
  adSlotEndAt?: number;
  mediaKind: MediaKind;
  mediaUrl: string;
  deviceFileName: string;
  deviceFileMime: string;
  deviceFileSize: number;
  quizQuestion: string;
  quizOptions: string[];
  quizCorrectIndex: number;
  evaluationCriteria?: string;
  rewardConfigText?: string;
  certificateConfigTitle?: string;
  pointsConfig?: number;
  badgeConfig?: string;
  cashRewardConfig?: string;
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
  paymentReceiverUid?: string;
  title: string;
  linkUrl: string;
  mediaType: 'image' | 'video' | 'device_file';
  mediaUrl: string;
  deviceFileName: string;
  deviceFileMime: string;
  paymentLink: string;
  paymentInfo: string;
  invoiceDetails: string;
  adPaymentAmount?: number;
  calculatedPlatformFee?: number;
  aliradaTxId?: string;
  aliradaSenderUid: string;
  aliradaReceiverUid: string;
  aliradaListenerEvent: string;
  expiresAt?: number;
  decencyConfirmed: boolean;
  status: 'active' | 'hidden_by_admin' | 'removed_by_creator';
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
  | 'poll'
  | 'qa'
  | 'comment'
  | 'respond_video'
  | 'audio'
  | 'image'
  | 'document'
  | 'site'
  | 'location'
  | 'payment'
  | 'project_service'
  | 'rating';

export type InteractionStatus = 'pending' | 'approved' | 'rejected';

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
  taggedUniqueNames?: string[];
  responderCountry?: string;
  responderCity?: string;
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
  status?: InteractionStatus;
  pinnedByCreator?: boolean;
  isWinner?: boolean;
  outlinedByCreator: boolean;
  evaluationText: string;
  evaluationScore: string;
  rewardText: string;
  pointsAwarded?: number;
  badgeAwarded?: string;
  cashRewardAwarded?: string;
  communityRatingSum?: number;
  communityRatingCount?: number;
  agreesCount?: number;
  disagreesCount?: number;
  aiEvaluationText?: string;
  aiEvaluationScore?: string;
  certificateIssued: boolean;
  certificateCode: string;
  certificateTitle: string;
  createdAt?: unknown;
  evaluatedAt?: unknown;
}

export interface InteractionVote {
  interactionId: string;
  uid: string;
  rating: number;
  stance: '' | 'agree' | 'disagree';
}

export interface PresenceRecord {
  uid: string;
  online: boolean;
  resourceKeys: string[];
  updatedAtMs: number;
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

export interface AliradaTriggerPayload {
  tx_id: string;
  service_type?: string;
  client_uid?: string;
  target_uid?: string;
  points?: number;
  trigger_mode?: string;
  redirect_url?: string;
  client_info?: Record<string, unknown>;
}

export interface PaymentTransaction {
  txId: string;
  mode: 'p2p' | 'p2admin';
  serviceType: string;
  clientUid: string;
  targetUid: string;
  payerUserId: string;
  receiverUserId: string;
  payerUniqueName: string;
  amount: number;
  points: number;
  widgetCode: string;
  contentId: string;
  adId: string;
  clientInfoNote: string;
  createdAt?: unknown;
}

export interface OnlineResourceInfo {
  resourceKey: string;
  uid: string;
  fileName: string;
  mimeType: string;
}
