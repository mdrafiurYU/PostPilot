import NextAuth, { type NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import jwt from 'jsonwebtoken'
import { getIdToken } from '@/lib/idToken'

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL ?? 'http://localhost:3004'

// Resolved lazily so builds without production secrets still succeed; in
// production the app refuses to sign tokens with the dev default.
function getJwtSecret(): string {
  const value = process.env.JWT_SECRET ?? process.env.NEXTAUTH_SECRET
  if (value) return value
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET (or NEXTAUTH_SECRET) must be set in production')
  }
  return 'postpilot-dev-secret'
}

interface LoginResponse {
  user: { id: string; name?: string; email: string }
}

const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET ?? process.env.JWT_SECRET,
  providers: [
    CredentialsProvider({
      name: 'Email Login',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        // Call auth-service to validate credentials. The service requires IAM
        // auth, so attach a Cloud Run ID token. X-Serverless-Authorization is
        // consumed by the platform and never reaches the container.
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        const idToken = await getIdToken(AUTH_SERVICE_URL)
        if (idToken) headers['X-Serverless-Authorization'] = `Bearer ${idToken}`

        const res = await fetch(`${AUTH_SERVICE_URL}/auth/login`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ email: credentials.email, password: credentials.password }),
        })

        if (!res.ok) {
          return null
        }

        const data = (await res.json()) as LoginResponse
        const user = data.user

        return {
          id: user.id,
          name: user.name,
          email: user.email,
        }
      },
    }),
  ],
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
      }
      return token
    },
    async session({ session, token }) {
      const apiToken = jwt.sign({ sub: token.id, creator_id: token.id }, getJwtSecret(), {
        expiresIn: '30d',
      })
      session.accessToken = apiToken
      session.creatorId = token.id as string
      return session
    },
  },
  pages: {
    signIn: '/login',
  },
}

const handler = NextAuth(authOptions)

export { handler as GET, handler as POST }
