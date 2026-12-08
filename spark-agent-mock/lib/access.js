import { WORKSPACES } from './fixtures.js';
import { memberships, sessionAccount } from './access-store.js';
import { HttpError, tokenFrom } from './http.js';

export function requireSession(request) {
  const account=sessionAccount(tokenFrom(request));
  if (!account) throw new HttpError('กรุณาเข้าสู่ระบบ',401);
  const assigned=memberships(account.id);
  return {account, workspaces:WORKSPACES.filter(x=>assigned.includes(x.id))};
}

export function requireWorkspace(session, id) {
  const workspace=session.workspaces.find(x=>x.id===id);
  if (!workspace) throw new HttpError('ไม่มีสิทธิ์เข้าถึงพื้นที่นี้',403);
  return workspace;
}

export function publicSession({account,workspaces}) {
  return {username:account.username,workspaces:workspaces.map(({id,name,badge,asset})=>({id,name,badge,asset}))};
}
