#!/usr/bin/env node
/**
 * Grants (or revokes) the platform-owner custom claim.  Run ONCE per Firebase project.
 *
 *   1. Download a service-account key: Firebase console -> Project settings -> Service accounts
 *      -> "Generate new private key" (keep it OUT of git).
 *   2. In CMD:
 *        set GOOGLE_APPLICATION_CREDENTIALS=D:\keys\serviceAccount.json
 *        node scripts/set-owner-claim.mjs yabdo3057@gmail.com
 *      To remove:  node scripts/set-owner-claim.mjs yabdo3057@gmail.com --revoke
 *   3. Sign out and sign in again (or wait for the token to refresh).
 */
import { readFileSync } from 'fs';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const email = process.argv[2];
const revoke = process.argv.includes('--revoke');
if (!email) {
  console.error('Usage: node scripts/set-owner-claim.mjs <email> [--revoke]');
  process.exit(1);
}

const cfg = JSON.parse(
  readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')
);
initializeApp({ projectId: cfg.projectId });
const auth = getAuth();

const user = await auth.getUserByEmail(email);
if (!user.emailVerified && !revoke) {
  console.error(`Refusing: ${email} is not a verified email. Verify it first.`);
  process.exit(1);
}
const claims = { ...(user.customClaims || {}) };
if (revoke) delete claims.owner;
else claims.owner = true;
await auth.setCustomUserClaims(user.uid, claims);
console.log(`${revoke ? 'Revoked' : 'Granted'} owner claim for ${email} (uid ${user.uid}).`);
console.log('Now sign out and back in so the new token carries the claim.');
