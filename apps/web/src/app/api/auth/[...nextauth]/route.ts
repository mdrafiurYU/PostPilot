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

interface WorkspaceMembership {
  workspace_id: string
  name: string
  owner_id: string
  role: string
}

async function fetchWorkspaceMembership(
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMembership | null> {
  const headers: Record<string, string> = {}
  const idToken = await getIdToken(AUTH_SERVICE_URL)
  if (idToken) headers['X-Serverless-Authorization'] = `Bearer ${idToken}`

  try {
    const res = await fetch(
      `${AUTH_SERVICE_URL}/workspaces/${workspaceId}/membership?creator_id=${encodeURIComponent(userId)}`,
      { headers, signal: AbortSignal.timeout(5000) },
    )
    if (!res.ok) return null
    return (await res.json()) as WorkspaceMembership
  } catch {
    return null
  }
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
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id
      }

      // The workspace switcher calls useSession().update({ workspaceId }).
      if (trigger === 'update') {
        const update = session as { workspaceId?: string | null } | undefined
        if (update && 'workspaceId' in update) {
          delete token.workspaceId
          delete token.workspaceOwnerId
          delete token.workspaceRole
          delete token.workspaceName

          if (update.workspaceId && token.id) {
            const membership = await fetchWorkspaceMembership(
              update.workspaceId,
              token.id as string,
            )
            if (membership) {
              token.workspaceId = membership.workspace_id
              token.workspaceOwnerId = membership.owner_id
              token.workspaceRole = membership.role
              token.workspaceName = membership.name
            }
          }
        }
      }

      return token
    },
    async session({ session, token }) {
      const personalCreatorId = token.id as string
      const scopedCreatorId = (token.workspaceOwnerId as string | undefined) ?? personalCreatorId

      const apiToken = jwt.sign(
        {
          sub: personalCreatorId,
          creator_id: scopedCreatorId,
          ...(token.workspaceId
            ? { workspace_id: token.workspaceId, workspace_role: token.workspaceRole }
            : {}),
        },
        getJwtSecret(),
        { expiresIn: '30d' },
      )

      session.accessToken = apiToken
      session.creatorId = scopedCreatorId
      session.personalCreatorId = personalCreatorId
      session.workspaceId = token.workspaceId as string | undefined
      session.workspaceName = token.workspaceName as string | undefined
      session.workspaceRole = token.workspaceRole as string | undefined
      return session
    },
  },
  pages: {
    signIn: '/login',
  },
}

const handler = NextAuth(authOptions)

export { handler as GET, handler as POST }
