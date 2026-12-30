import { NextResponse } from 'next/server';
import { getSecurityHeadersList } from '@/lib/security/csp';

export function proxy() {
  const response = NextResponse.next();
  for (const header of getSecurityHeadersList()) {
    response.headers.set(header.key, header.value);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|icon\\.svg).*)'],
};
