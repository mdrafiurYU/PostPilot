import type { Post, Platform, PostStatus } from '@/types'
export { canCancelOrReschedule } from '@/lib/validation'

export function filterPosts(
  posts: Post[],
  platform?: Platform,
  channelId?: string,
  status?: PostStatus
): Post[] {
  return posts.filter((post) => {
    if (platform && post.channel?.platform !== platform) return false
    if (channelId && post.channel_id !== channelId) return false
    if (status && post.status !== status) return false
    return true
  })
}
