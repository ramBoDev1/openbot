import { database, provision } from '../lib/access-store.js';
const {AGENT_LAB_E2E_PASSWORD,AGENT_LAB_DB_PATH,AGENT_LAB_E2E_DIR}=process.env;
import {join} from 'node:path';
if (!AGENT_LAB_E2E_PASSWORD || !AGENT_LAB_E2E_DIR ||
    AGENT_LAB_DB_PATH !== join(AGENT_LAB_E2E_DIR,'state.sqlite')) throw Error('Temporary E2E database required');
await provision('demo-ops','ops',AGENT_LAB_E2E_PASSWORD);
await provision('demo-field','field',AGENT_LAB_E2E_PASSWORD);
const dual=await provision('demo-dual','ops',AGENT_LAB_E2E_PASSWORD);
database().prepare('INSERT INTO membership VALUES (?,?)').run(dual,'field');
await provision('demo-guard','field',AGENT_LAB_E2E_PASSWORD);
await provision('demo-layout','ops',AGENT_LAB_E2E_PASSWORD);
await provision('demo-phone','ops',AGENT_LAB_E2E_PASSWORD);
await provision('demo-desktop','ops',AGENT_LAB_E2E_PASSWORD);
