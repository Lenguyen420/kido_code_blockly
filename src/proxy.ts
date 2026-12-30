import { NextRequest, NextResponse } from 'next/server';
import { getUser, sessionCookie } from './services/robolab-auth-server';
export async function proxy(req:NextRequest) {
  // V6.1C: authenticated roles may use the lab; authoring controls are role-specific.
  try {
    const user=await getUser(sessionCookie(req.headers.get('cookie')));
    if(user&&['admin','student'].includes(user.role)&&!user.mustChangePassword){const r=NextResponse.next();r.headers.set('Cache-Control','private, no-store');return r;}
    return NextResponse.redirect(new URL('/robolab',req.url));
  }catch{return new NextResponse('RoboLab: dịch vụ xác thực chưa sẵn sàng.',{status:503,headers:{'Cache-Control':'no-store'}});}
}
export const config={matcher:['/robolab/index.html']};
