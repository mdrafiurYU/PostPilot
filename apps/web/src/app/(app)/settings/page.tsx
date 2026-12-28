'use client'

import { useEffect, useState } from 'react'
import { useSession, signOut } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  usersKeys,
  getProfile,
  updateProfile,
  changePassword,
  changeEmail,
  deleteAccount,
  resendVerification,
} from '@/lib/api/users'
import {
  getPreferences,
  updatePreferences,
  type NotificationPreferences,
} from '@/lib/api/notifications'
import {
  brandVoiceKeys,
  getBrandVoice,
  updateBrandVoice,
  type BrandVoice,
} from '@/lib/api/brandVoice'
import {
  createWorkspace,
  getWorkspaces,
  inviteToWorkspace,
  workspacesKeys,
} from '@/lib/api/workspaces'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast'

function Section({ title, description, children, variant = 'default' }: {
  title: string
  description?: string
  children: React.ReactNode
  variant?: 'default' | 'danger'
}) {
  return (
    <section
      className={
        variant === 'danger'
          ? 'rounded-lg border border-red-200 bg-red-50/60 p-6 shadow-sm'
          : 'rounded-lg border border-gray-200 bg-white p-6 shadow-sm'
      }
    >
      <h2
        className={
          variant === 'danger'
            ? 'text-base font-semibold text-red-700'
            : 'text-base font-semibold text-gray-900'
        }
      >
        {title}
      </h2>
      {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export default function SettingsPage() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const { data: profile, isLoading, isError, refetch } = useQuery({
    queryKey: usersKeys.profile(creatorId ?? ''),
    queryFn: () => getProfile(creatorId!),
    enabled: !!creatorId,
  })

  // ── Profile (name + avatar) ───────────────────────────────────────────────
  const [name, setName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')

  useEffect(() => {
    if (profile) {
      setName(profile.name ?? '')
      setAvatarUrl(profile.avatar_url ?? '')
    }
  }, [profile])

  const updateProfileMutation = useMutation({
    mutationFn: () => updateProfile(creatorId!, { name, avatar_url: avatarUrl || null }),
    onSuccess: (updated) => {
      queryClient.setQueryData(usersKeys.profile(creatorId!), updated)
      toast({ title: 'Profile saved', variant: 'success' })
    },
  })

  // ── Resend verification ───────────────────────────────────────────────────
  const resendMutation = useMutation({
    mutationFn: () => resendVerification(profile!.email),
  })

  // ── Password change ──────────────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const changePasswordMutation = useMutation({
    mutationFn: () =>
      changePassword(creatorId!, {
        current_password: currentPassword,
        new_password: newPassword,
      }),
    onSuccess: () => {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      toast({ title: 'Password changed', variant: 'success' })
    },
  })

  // ── Email change ──────────────────────────────────────────────────────────
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')

  const changeEmailMutation = useMutation({
    mutationFn: () =>
      changeEmail(creatorId!, { new_email: newEmail, current_password: emailPassword }),
    onSuccess: (updated) => {
      queryClient.setQueryData(usersKeys.profile(creatorId!), updated)
      setNewEmail('')
      setEmailPassword('')
      toast({
        title: 'Email updated',
        description: 'Check your new inbox to verify it.',
        variant: 'success',
      })
    },
  })

  // ── Notification preferences ─────────────────────────────────────────────
  const { data: prefs } = useQuery({
    queryKey: ['notification-preferences', creatorId ?? ''],
    queryFn: () => getPreferences(creatorId!),
    enabled: !!creatorId,
  })

  const [prefState, setPrefState] = useState<Omit<NotificationPreferences, 'creator_id'> | null>(
    null,
  )
  useEffect(() => {
    if (prefs) {
      const { creator_id: _creator_id, ...rest } = prefs
      setPrefState(rest)
    }
  }, [prefs])

  const savePrefsMutation = useMutation({
    mutationFn: () =>
      updatePreferences({
        ...prefState!,
        creator_id: creatorId,
      }),
    onSuccess: () => toast({ title: 'Preferences saved', variant: 'success' }),
  })

  // ── Brand voice ──────────────────────────────────────────────────────────
  const { data: brandVoice, isLoading: brandVoiceLoading } = useQuery({
    queryKey: brandVoiceKeys.detail(creatorId ?? ''),
    queryFn: () => getBrandVoice(creatorId!),
    enabled: !!creatorId,
  })

  const [tone, setTone] = useState('professional')
  const [voiceDescription, setVoiceDescription] = useState('')
  const [bannedWords, setBannedWords] = useState('')
  const [emojiPolicy, setEmojiPolicy] = useState<BrandVoice['emoji_policy']>('sparingly')
  const [exampleCaptions, setExampleCaptions] = useState('')

  useEffect(() => {
    if (!brandVoice) return
    setTone(brandVoice.tone)
    setVoiceDescription(brandVoice.description ?? '')
    setBannedWords(brandVoice.banned_words.join(', '))
    setEmojiPolicy(brandVoice.emoji_policy)
    setExampleCaptions(brandVoice.example_captions.join('\n'))
  }, [brandVoice])

  const saveBrandVoiceMutation = useMutation({
    mutationFn: () =>
      updateBrandVoice(creatorId!, {
        tone,
        description: voiceDescription.trim() || null,
        banned_words: bannedWords
          .split(',')
          .map((word) => word.trim())
          .filter(Boolean),
        emoji_policy: emojiPolicy,
        example_captions: exampleCaptions
          .split('\n')
          .map((caption) => caption.trim())
          .filter(Boolean),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(brandVoiceKeys.detail(creatorId!), updated)
      toast({ title: 'Brand voice saved', variant: 'success' })
    },
  })

  // ── Workspaces ───────────────────────────────────────────────────────────
  const { data: workspaces = [], isLoading: workspacesLoading } = useQuery({
    queryKey: workspacesKeys.all,
    queryFn: getWorkspaces,
    enabled: !!creatorId,
  })

  const [workspaceName, setWorkspaceName] = useState('')
  const [inviteWorkspaceId, setInviteWorkspaceId] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('editor')
  const [inviteLink, setInviteLink] = useState<string | null>(null)

  const createWorkspaceMutation = useMutation({
    mutationFn: () => createWorkspace(workspaceName.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: workspacesKeys.all })
      setWorkspaceName('')
      toast({ title: 'Workspace created', variant: 'success' })
    },
  })

  const inviteMutation = useMutation({
    mutationFn: () => inviteToWorkspace(inviteWorkspaceId, inviteEmail.trim(), inviteRole),
    onSuccess: (invite) => {
      setInviteLink(`${window.location.origin}/invite/${invite.token}`)
      setInviteEmail('')
      toast({ title: 'Invite created', variant: 'success' })
    },
  })

  // ── Delete account ───────────────────────────────────────────────────────
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const deleteMutation = useMutation({
    mutationFn: () => deleteAccount(creatorId!, deletePassword),
    onSuccess: () => signOut({ callbackUrl: '/' }),
  })

  function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPasswordError(null)
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.')
      return
    }
    changePasswordMutation.mutate()
  }

  if (!creatorId || isLoading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 space-y-4">
        <div className="h-8 w-40 animate-pulse rounded bg-gray-200" />
        <div className="h-40 animate-pulse rounded-lg bg-gray-200" />
      </div>
    )
  }

  if (isError || !profile) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>Failed to load your profile.</span>
          <button onClick={() => refetch()} className="underline hover:no-underline">
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900">Settings</h1>

      <Section title="Profile" description="Your display name. The email is used to sign in.">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            updateProfileMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="name" className="text-sm font-medium text-gray-700">
              Name
            </label>
            <input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="avatar-url" className="text-sm font-medium text-gray-700">
              Avatar URL
            </label>
            <div className="flex items-center gap-3">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Avatar preview"
                  className="h-10 w-10 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                  {(profile.name ?? profile.email).charAt(0).toUpperCase()}
                </div>
              )}
              <input
                id="avatar-url"
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://example.com/avatar.png"
                className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-gray-700">Email</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-gray-900">{profile.email}</span>
              {profile.email_verified ? (
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                  Verified
                </span>
              ) : (
                <>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                    Not verified
                  </span>
                  <button
                    type="button"
                    onClick={() => resendMutation.mutate()}
                    disabled={resendMutation.isPending}
                    className="text-xs text-indigo-600 underline hover:no-underline disabled:opacity-50"
                  >
                    {resendMutation.isPending ? 'Sending…' : 'Resend verification email'}
                  </button>
                </>
              )}
            </div>
            {resendMutation.isSuccess && (
              <p className="text-xs text-gray-500">{resendMutation.data.message}</p>
            )}
            {resendMutation.isError && (
              <p className="text-xs text-red-600">Could not resend the verification email.</p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={updateProfileMutation.isPending}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {updateProfileMutation.isPending ? 'Saving…' : 'Save profile'}
            </button>
            {updateProfileMutation.isError && (
              <span className="text-sm text-red-600">Failed to save profile.</span>
            )}
          </div>
        </form>
      </Section>

      <Section
        title="Brand voice"
        description="Shape how AI captions and the copilot sound for your content."
      >
        {brandVoiceLoading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              saveBrandVoiceMutation.mutate()
            }}
            className="flex flex-col gap-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="voice-tone">Tone</Label>
                <Select id="voice-tone" value={tone} onChange={(e) => setTone(e.target.value)}>
                  {[
                    'professional',
                    'friendly',
                    'playful',
                    'bold',
                    'educational',
                    'inspirational',
                  ].map((option) => (
                    <option key={option} value={option}>
                      {option.charAt(0).toUpperCase() + option.slice(1)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="voice-emoji">Emoji policy</Label>
                <Select
                  id="voice-emoji"
                  value={emojiPolicy}
                  onChange={(e) => setEmojiPolicy(e.target.value as BrandVoice['emoji_policy'])}
                >
                  <option value="never">Never</option>
                  <option value="sparingly">Sparingly</option>
                  <option value="freely">Freely</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="voice-description">Voice description</Label>
              <Textarea
                id="voice-description"
                value={voiceDescription}
                onChange={(e) => setVoiceDescription(e.target.value)}
                maxLength={1000}
                className="min-h-[80px]"
                placeholder="Short, punchy sentences. Warm but direct. Avoid corporate jargon."
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="voice-banned">Banned words</Label>
              <Input
                id="voice-banned"
                value={bannedWords}
                onChange={(e) => setBannedWords(e.target.value)}
                placeholder="synergy, leverage, hack"
              />
              <p className="text-xs text-gray-500">Comma-separated.</p>
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="voice-examples">Example captions</Label>
              <Textarea
                id="voice-examples"
                value={exampleCaptions}
                onChange={(e) => setExampleCaptions(e.target.value)}
                className="min-h-[100px]"
                placeholder="One example per line"
              />
            </div>

            <div className="flex items-center gap-3">
              <Button type="submit" disabled={saveBrandVoiceMutation.isPending}>
                {saveBrandVoiceMutation.isPending ? 'Saving…' : 'Save brand voice'}
              </Button>
              {saveBrandVoiceMutation.isError && (
                <span className="text-sm text-red-600">Failed to save.</span>
              )}
            </div>
          </form>
        )}
      </Section>

      <Section
        title="Workspaces"
        description="Collaborate with your team and share posts for client approval."
      >
        {workspacesLoading ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : (
          <div className="flex flex-col gap-4">
            {workspaces.length > 0 && (
              <ul className="flex flex-col gap-2">
                {workspaces.map((workspace) => (
                  <li
                    key={workspace.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-gray-200 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">
                        {workspace.name}
                      </p>
                      <p className="text-xs capitalize text-gray-500">
                        {workspace.member_count} member{workspace.member_count === 1 ? '' : 's'} ·{' '}
                        {workspace.role}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setInviteWorkspaceId(workspace.id)
                        setInviteLink(null)
                      }}
                    >
                      Invite
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                createWorkspaceMutation.mutate()
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <Input
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="New workspace name"
                maxLength={80}
                className="flex-1"
                aria-label="New workspace name"
              />
              <Button
                type="submit"
                disabled={!workspaceName.trim() || createWorkspaceMutation.isPending}
              >
                Create workspace
              </Button>
            </form>

            {inviteWorkspaceId && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  inviteMutation.mutate()
                }}
                className="flex flex-col gap-2 rounded-md border border-indigo-100 bg-indigo-50/50 p-3"
              >
                <p className="text-sm font-medium text-gray-900">Invite to workspace</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@example.com"
                    className="flex-1"
                    aria-label="Invite email"
                  />
                  <Select
                    containerClassName="w-full sm:w-32"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    aria-label="Invite role"
                  >
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </Select>
                  <Button type="submit" disabled={!inviteEmail.trim() || inviteMutation.isPending}>
                    Send invite
                  </Button>
                </div>
                {inviteLink && (
                  <div className="flex items-center gap-2 rounded-md bg-white px-3 py-2 text-xs text-gray-600">
                    <span className="truncate">{inviteLink}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => navigator.clipboard.writeText(inviteLink)}
                    >
                      Copy
                    </Button>
                  </div>
                )}
              </form>
            )}
          </div>
        )}
      </Section>

      <Section title="Password" description="Use at least 6 characters.">
        <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="current-password" className="text-sm font-medium text-gray-700">
              Current password
            </label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="new-password" className="text-sm font-medium text-gray-700">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="confirm-password" className="text-sm font-medium text-gray-700">
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {passwordError && <p className="text-sm text-red-600" role="alert">{passwordError}</p>}
          {changePasswordMutation.isError && (
            <p className="text-sm text-red-600" role="alert">
              Could not change password. Check your current password and try again.
            </p>
          )}
          <div>
            <button
              type="submit"
              disabled={changePasswordMutation.isPending}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {changePasswordMutation.isPending ? 'Changing…' : 'Change password'}
            </button>
          </div>
        </form>
      </Section>

      <Section
        title="Email address"
        description="Changing your email requires your password, and the new address must be verified."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            changeEmailMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="new-email" className="text-sm font-medium text-gray-700">
              New email
            </label>
            <input
              id="new-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="email-password" className="text-sm font-medium text-gray-700">
              Password
            </label>
            <input
              id="email-password"
              type="password"
              autoComplete="current-password"
              required
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {changeEmailMutation.isError && (
            <p className="text-sm text-red-600" role="alert">
              Could not change email. Check your password and that the address is not already in use.
            </p>
          )}
          <div>
            <button
              type="submit"
              disabled={changeEmailMutation.isPending}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {changeEmailMutation.isPending ? 'Updating…' : 'Update email'}
            </button>
          </div>
        </form>
      </Section>

      <Section title="Notification preferences" description="Choose how PostPilot reaches you.">
        {!prefState ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : (
          <div className="flex flex-col gap-4">
            {(['in_app', 'push', 'email'] as const).map((channel) => (
              <label key={channel} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={prefState[channel]}
                  onChange={(e) =>
                    setPrefState({ ...prefState, [channel]: e.target.checked })
                  }
                />
                {channel === 'in_app' ? 'In-app' : channel === 'push' ? 'Push' : 'Email'}
              </label>
            ))}

            <div>
              <p className="mb-1 text-sm font-medium text-gray-700">Mute notification types</p>
              <div className="flex flex-wrap gap-3">
                {[
                  'asset_ready',
                  'post_published',
                  'post_failed',
                  'quality_shortfall',
                  'reauth_required',
                  'approval_responded',
                ].map((type) => (
                  <label key={type} className="flex items-center gap-1.5 text-sm capitalize text-gray-700">
                    <input
                      type="checkbox"
                      checked={prefState.muted_types.includes(type)}
                      onChange={(e) =>
                        setPrefState({
                          ...prefState,
                          muted_types: e.target.checked
                            ? [...prefState.muted_types, type]
                            : prefState.muted_types.filter((t) => t !== type),
                        })
                      }
                    />
                    {type.replace(/_/g, ' ')}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => savePrefsMutation.mutate()}
                disabled={savePrefsMutation.isPending}
                className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savePrefsMutation.isPending ? 'Saving…' : 'Save preferences'}
              </button>
              {savePrefsMutation.isError && (
                <span className="text-sm text-red-600">Failed to save preferences.</span>
              )}
            </div>
          </div>
        )}
      </Section>

      <Section
        variant="danger"
        title="Danger zone"
        description="Permanently delete your account, channels, assets and posts. This cannot be undone."
      >
        <div className="flex flex-col gap-3">
          <input
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
          />
          <input
            type="text"
            placeholder="Type DELETE to confirm"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
          />
          {deleteMutation.isError && (
            <p className="text-sm text-red-600" role="alert">
              Could not delete account. Check your password.
            </p>
          )}
          <div>
            <button
              onClick={() => deleteMutation.mutate()}
              disabled={deleteConfirm !== 'DELETE' || !deletePassword || deleteMutation.isPending}
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {deleteMutation.isPending ? 'Deleting…' : 'Delete account'}
            </button>
          </div>
        </div>
      </Section>
    </div>
  )
}
