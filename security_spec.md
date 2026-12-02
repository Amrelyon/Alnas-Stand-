# Alnas Stand Security Specification

## 1. Data Invariants
1. **Identity Integrity**: Every document created by a user (`users_public`, `users_private`, `contents`, `ads`, `comments`, `interactions`, `reports`, `content_votes`, `comment_stances`) must enforce that its owner/author/reporter UID matches `request.auth.uid` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: Email, phone, and physical address reside strictly in `/users_private/{userId}`, readable and writable only by `request.auth.uid == userId` or `isAdmin()`. Public profiles in `/users_public/{userId}` never contain PII.
3. **Privilege & Moderation Integrity**: Non-admin users cannot set or mutate `canPostContent`, `canPostAds`, `blockedUntil`, `blockReason`, `admins`, `admin_invites`, or `platform_settings`.
4. **Blocking & Participation Gates**: Users with `blockedUntil > request.time.toMillis()` cannot create contents, ads, comments, or interactions. Users with `canPostContent == false` cannot create contents. Users with `canPostAds == false` cannot create ads.
5. **Ad Decency Gate**: Every ad created in `/ads/{adId}` must have `decencyConfirmed == true`, non-empty `paymentLink`, `paymentInfo`, and `invoiceDetails`, and valid `contentId` pointing to an existing `/contents/{contentId}`.
6. **Creator-Only Evaluation & Replies**: Only the content's `creatorUid` (or `isAdmin()`) may evaluate an interaction (`evaluationText`, `evaluationScore`, `rewardText`, `outlinedByCreator`, `certificateIssued`, `certificateCode`, `certificateTitle`), and `isCreatorReply == true` is only permitted when `authorUid` matches the parent content's `creatorUid`.
7. **Deterministic Single-Vote & Single-Stance**: `/content_votes/{contentId}_{uid}` and `/comment_stances/{commentId}_{uid}` enforce 1 document per user per target and strictly match the caller's UID.
8. **Strict Key & Size Enforcement**: Every collection enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on every update action branch, and `.size()` limits on all strings and arrays.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Shadow Admin Escalation**: Creating `/admins/{uid}` or `/admin_invites/{email}` as non-admin user -> `PERMISSION_DENIED`.
2. **Email Spoof Without Verification**: Accessing admin rules with `email: "amrelyon@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **PII Cross-Read**: Reading `/users_private/{otherUid}` as an authenticated non-admin user -> `PERMISSION_DENIED`.
4. **Self-Unblock / Permission Tampering**: Updating `users_public/{uid}` with `affectedKeys: ['blockedUntil', 'canPostAds']` as the profile owner -> `PERMISSION_DENIED`.
5. **Orphaned Ad Creation**: Creating `/ads/{adId}` with a non-existent `contentId` -> `PERMISSION_DENIED`.
6. **Indecent Ad Bypass**: Creating `/ads/{adId}` with `decencyConfirmed: false` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection on Content**: Creating `/contents/{contentId}` with extra field `isFeaturedBySystem: true` -> `PERMISSION_DENIED`.
8. **Counter Inflation Attack**: Updating `/contents/{contentId}` as non-creator with `likesCount: 999999` -> `PERMISSION_DENIED`.
9. **Unauthorized Evaluation Forgery**: Updating `/interactions/{id}` as the responder (`responderUid == auth.uid`) to set `certificateIssued: true` and `rewardText: "$1000"` -> `PERMISSION_DENIED`.
10. **Fake Creator Reply**: Creating `/comments/{id}` with `isCreatorReply: true` when caller is not the content's `creatorUid` -> `PERMISSION_DENIED`.
11. **Blocked User Bypass**: Creating `/contents/{id}` when `users_public/{uid}.blockedUntil` is in the future -> `PERMISSION_DENIED`.
12. **Resource Poisoning via Oversized ID/String**: Creating `/contents/{1500_char_id}` or `title` exceeding 140 chars -> `PERMISSION_DENIED`.
