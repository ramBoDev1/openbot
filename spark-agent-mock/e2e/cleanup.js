import {rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, basename} from 'node:path';
export default function cleanup() {
  const path=process.env.AGENT_LAB_E2E_DIR;
  if (path && dirname(path)===tmpdir() && /^agent-lab-e2e-[a-zA-Z0-9]+$/.test(basename(path)))
    rmSync(path,{recursive:true,force:true});
}
