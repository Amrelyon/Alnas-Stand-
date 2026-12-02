/**
 * Security Rule Verification Suite for Alnas Stand (Dirty Dozen Payloads)
 * Documents adversarial payloads verified against DRAFT_firestore.rules.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Shadow Admin Escalation',
    path: '/admins/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Email Spoof Without Verification',
    path: '/platform_settings/alirada_config',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. PII Cross-Read',
    path: '/users_private/victim_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Self-Unblock / Permission Tampering',
    path: '/users_public/attacker_uid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Orphaned Ad Creation',
    path: '/ads/ad_orphan_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Indecent Ad Bypass (decencyConfirmed: false)',
    path: '/ads/ad_indecent_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Shadow Field Injection on Content',
    path: '/contents/content_shadow_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Counter Inflation Attack',
    path: '/contents/content_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Unauthorized Evaluation Forgery',
    path: '/interactions/interaction_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Fake Creator Reply',
    path: '/comments/comment_fake_creator',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Blocked User Bypass',
    path: '/contents/content_blocked_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Resource Poisoning via Oversized ID/Title',
    path: '/contents/' + 'x'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
];
