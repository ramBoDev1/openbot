import { randomBytes } from 'node:crypto';
import { accountName, provision, removeAccount } from '../lib/access-store.js';
import { WORKSPACES } from '../lib/fixtures.js';

const [action, username, workspace] = process.argv.slice(2);
if (action === 'remove' && accountName(username) && !workspace) {
  const removed=removeAccount(username);
  console.log(removed ? 'Removed account, sessions and runs.' : 'No matching account.');
} else if (action === 'create' && accountName(username) && WORKSPACES.some(x=>x.id===workspace)) {
  // Print exactly once on the operator's terminal; no plaintext credential is stored.
  const password=randomBytes(24).toString('base64url');
  try {
    await provision(username,workspace,password);
    console.log('Username: '+accountName(username)+'\nInitial password: '+password);
  } catch {
    console.error('Could not create account. Check database path and whether the username is already taken.');
    process.exitCode=1;
  }
} else {
  console.error('Usage: node scripts/account.js create USERNAME ops|field OR node scripts/account.js remove USERNAME');
  process.exitCode=1;
}
