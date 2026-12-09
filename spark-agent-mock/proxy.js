import {NextResponse} from 'next/server';
export function proxy(){
  if(process.env.OPENBOT_OFFICE_MODE==='1')return NextResponse.json({error:'Unavailable in the office workspace'},{status:404});
  return NextResponse.next();
}
export const config={matcher:['/api/run','/api/runs','/api/documents','/api/openbot/:path*']};
