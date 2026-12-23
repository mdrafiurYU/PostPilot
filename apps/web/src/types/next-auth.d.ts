import 'next-auth'
import 'next-auth/jwt'

declare module 'next-auth' {
  interface Session {
    accessToken?: string
    /** Creator id in the active workspace scope (or the user's own). */
    creatorId?: string
    /** The signed-in user's own creator id, regardless of workspace. */
    personalCreatorId?: string
    workspaceId?: string
    workspaceName?: string
    workspaceRole?: string
  }
  interface User {
    // We could also add id here if desired
    id?: string
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    creator_id?: string
    sub?: string
    id?: string
    workspaceId?: string
    workspaceOwnerId?: string
    workspaceRole?: string
    workspaceName?: string
  }
}
