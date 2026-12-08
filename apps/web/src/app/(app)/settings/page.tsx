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

function Section({ title, description, children }: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export default function SettingsPage() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const queryClient = useQueryClient()

  const { data: profile, isLoading, isError, refetch } = useQuery({
    queryKey: usersKeys.profile(creatorId ?? ''),
    queryFn: () => getProfile(creatorId!),
    enabled: !!creatorId,
  })

  // ── Profile (name + avatar) ───────────────────────────────────────────────
  const [name, setName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [profileSaved, setProfileSaved] = useState(false)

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
      setProfileSaved(true)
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
  const [passwordSaved, setPasswordSaved] = useState(false)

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
      setPasswordSaved(true)
    },
  })

  // ── Email change ──────────────────────────────────────────────────────────
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')
  const [emailMessage, setEmailMessage] = useState<string | null>(null)

  const changeEmailMutation = useMutation({
    mutationFn: () =>
      changeEmail(creatorId!, { new_email: newEmail, current_password: emailPassword }),
    onSuccess: (updated) => {
      queryClient.setQueryData(usersKeys.profile(creatorId!), updated)
      setNewEmail('')
      setEmailPassword('')
      setEmailMessage('Email updated. Check your new inbox to verify it.')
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
    setPasswordSaved(false)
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
            setProfileSaved(false)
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
            {profileSaved && <span className="text-sm text-green-600">Saved.</span>}
            {updateProfileMutation.isError && (
              <span className="text-sm text-red-600">Failed to save profile.</span>
            )}
          </div>
        </form>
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
          {passwordSaved && (
            <p className="text-sm text-green-600">Password changed successfully.</p>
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
            setEmailMessage(null)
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
          {emailMessage && <p className="text-sm text-green-600">{emailMessage}</p>}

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
              {savePrefsMutation.isSuccess && <span className="text-sm text-green-600">Saved.</span>}
              {savePrefsMutation.isError && (
                <span className="text-sm text-red-600">Failed to save preferences.</span>
              )}
            </div>
          </div>
        )}
      </Section>

      <Section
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
