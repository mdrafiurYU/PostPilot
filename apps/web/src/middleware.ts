import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'

export async function middleware(request: NextRequest) {
  // NextAuth stores the session in its own cookie (next-auth.session-token or
  // __Secure-next-auth.session-token). getToken() reads and verifies either.
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET ?? process.env.JWT_SECRET,
  })

  if (!token) {
    const loginUrl = new URL('/login', request.url)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/dashboard(.*)',
    '/compose(.*)',
    '/assets(.*)',
    '/calendar(.*)',
    '/analytics(.*)',
    '/channels(.*)',
    '/notifications(.*)',
    '/settings(.*)',
  ],
}
