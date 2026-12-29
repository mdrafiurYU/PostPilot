# Channel OAuth setup

Channel connection is implemented by `auth-service`. The API gateway is the
only internet-facing API service and proxies both OAuth endpoints:

- `POST /auth/:platform/connect` — **authenticated**. Returns
  `{ url }` for the provider's authorization page. The gateway supplies the
  creator id from the JWT and strips any client-supplied `x-creator-id`.
- `GET /auth/:platform/callback` — **public** (providers redirect the browser
  here).

After a successful callback, `auth-service` redirects the browser to
`${WEB_APP_URL}/auth/:platform/callback?connected=1`.

## OAuth flow

1. The web app calls `POST ${NEXT_PUBLIC_API_URL}/auth/<platform>/connect`
   with the user's JWT.
2. `auth-service` stores a 5-minute CSRF state token in Redis
   (`OAUTH_STATE_PROVIDER=redis`) and returns the provider authorization URL.
3. The provider redirects back to
   `${OAUTH_CALLBACK_BASE_URL}/auth/<platform>/callback`.
4. `auth-service` validates state, exchanges the code, resolves the publishable
   account, stores tokens in the shared PostgreSQL `channel_tokens` table, and
   creates the channel.
5. `tokenRefresh` refreshes tokens expiring within 5 minutes and marks the
   channel `token_expired` if the platform rejects the refresh.

## Redirect URIs

Register these **exact** URLs in each provider app (the host is
`OAUTH_CALLBACK_BASE_URL`, which defaults to
`https://api-gateway-<project-number>.<region>.run.app`; in production that is
`https://api-gateway-607226732692.us-central1.run.app`):

| Platform | Redirect URI |
|---|---|
| TikTok | `https://api-gateway-607226732692.us-central1.run.app/auth/tiktok/callback` |
| Instagram | `https://api-gateway-607226732692.us-central1.run.app/auth/instagram/callback` |
| Facebook | `https://api-gateway-607226732692.us-central1.run.app/auth/facebook/callback` |
| LinkedIn | `https://api-gateway-607226732692.us-central1.run.app/auth/linkedin/callback` |
| YouTube | `https://api-gateway-607226732692.us-central1.run.app/auth/youtube/callback` |

If `API_GATEWAY_URL` is set for the deploy, use that host instead and register
matching URIs with the providers.

## GitHub secrets / Cloud Run variables

`.github/workflows/gcp-deploy.yml` passes the values below to
`scripts/deploy-gcp.sh`. Client IDs become Cloud Run environment variables;
client secrets are synced to Secret Manager and mounted into `auth-service` and
`publishing-service`.

| GitHub secret | Cloud Run variable | Notes |
|---|---|---|
| `TIKTOK_CLIENT_ID` | `TIKTOK_CLIENT_ID` | TikTok client key |
| `TIKTOK_CLIENT_SECRET` | `TIKTOK_CLIENT_SECRET` | Secret Manager |
| `INSTAGRAM_CLIENT_ID` | `INSTAGRAM_CLIENT_ID` | Meta app id (Instagram) |
| `INSTAGRAM_CLIENT_SECRET` | `INSTAGRAM_CLIENT_SECRET` | Secret Manager |
| `FACEBOOK_CLIENT_ID` | `FACEBOOK_CLIENT_ID` | Meta app id (Facebook) |
| `FACEBOOK_CLIENT_SECRET` | `FACEBOOK_CLIENT_SECRET` | Secret Manager |
| `LINKEDIN_CLIENT_ID` | `LINKEDIN_CLIENT_ID` | LinkedIn client id |
| `LINKEDIN_CLIENT_SECRET` | `LINKEDIN_CLIENT_SECRET` | Secret Manager |
| `YOUTUBE_CLIENT_ID` | `YOUTUBE_CLIENT_ID` | Google OAuth web client id |
| `YOUTUBE_CLIENT_SECRET` | `YOUTUBE_CLIENT_SECRET` | Secret Manager |
| `YOUTUBE_API_KEY` | `YOUTUBE_API_KEY` | Plain env; used for metrics |

Set them with:

```bash
for name in TIKTOK_CLIENT_ID TIKTOK_CLIENT_SECRET \
  INSTAGRAM_CLIENT_ID INSTAGRAM_CLIENT_SECRET \
  FACEBOOK_CLIENT_ID FACEBOOK_CLIENT_SECRET \
  LINKEDIN_CLIENT_ID LINKEDIN_CLIENT_SECRET \
  YOUTUBE_CLIENT_ID YOUTUBE_CLIENT_SECRET YOUTUBE_API_KEY; do
  gh secret set "$name" --repo mdrafiurYU/PostPilot
done
```

Then re-run the deploy workflow (or run `scripts/deploy-gcp.sh` with the same
variables exported). Until credentials exist for a platform,
`POST /auth/<platform>/connect` returns `503` with a clear message rather than
redirecting to the provider with an empty client id.

Optional: set `META_GRAPH_API_VERSION` (default `v23.0`) if Meta retires the
configured Graph API version.

## Provider setup

### TikTok

- Create a TikTok developer app with **Login Kit** (and Content Posting API
  access for publishing).
- Client key → `TIKTOK_CLIENT_ID`, client secret → `TIKTOK_CLIENT_SECRET`.
- Add the TikTok redirect URI above.
- Requested scopes: `user.info.basic`, `video.list`, `video.upload`. TikTok
  requires app review for video scopes before non-sandbox users can grant them.
- `auth-service` uses the v2 endpoints (`/v2/auth/authorize/`,
  `/v2/oauth/token/`, `/v2/oauth/revoke/`) and sends `client_key` instead of
  `client_id`.

### Instagram (Meta)

- Use a Meta app with **Facebook Login** and **Instagram Graph API**.
- You need an Instagram **professional** (Business/Creator) account linked to a
  Facebook Page you manage.
- Add the Instagram redirect URI above under Facebook Login → Settings.
- Requested scopes: `instagram_basic`, `instagram_content_publish`,
  `pages_show_list`, `pages_read_engagement`, `business_management`.
- Connect resolves the Instagram Business account linked to a Page and stores
  that Page's access token (plus the long-lived user token as `refresh_token`).
- App Review / advanced access is required for users outside the app's
  testers/developers.

### Facebook (Meta)

- Use a Meta app with **Facebook Login** and a Facebook Page you manage.
- Add the Facebook redirect URI above under Facebook Login → Settings.
- Requested scopes: `pages_show_list`, `pages_read_engagement`,
  `pages_manage_posts`, `publish_video`.
- Connect stores the Page id and Page access token (the long-lived user token is
  kept as `refresh_token` to re-resolve the Page token on refresh).

### LinkedIn

- Create a LinkedIn app and request **Sign In with LinkedIn using OpenID
  Connect** and **Share on LinkedIn**.
- Add the LinkedIn redirect URI above under Auth → OAuth 2.0 settings.
- Requested scopes: `openid`, `profile`, `w_member_social`.
- Connect uses `https://api.linkedin.com/v2/userinfo` and stores `sub` as the
  person id, which publishing uses as `urn:li:person:<id>`.

### YouTube (Google)

- In Google Cloud Console create an **OAuth 2.0 Client ID** (Web application)
  and enable **YouTube Data API v3**.
- Add the YouTube redirect URI above under Authorized redirect URIs.
- Requested scopes:
  `https://www.googleapis.com/auth/youtube.upload` and
  `https://www.googleapis.com/auth/youtube.readonly`.
- Authorization requests `access_type=offline` and `prompt=consent` so Google
  issues a refresh token. While the OAuth consent screen is in **Testing**,
  refresh tokens for external test users expire after 7 days; publish/verify
  the app for long-lived tokens.
- Add test users while the consent screen is unverified.
- `YOUTUBE_API_KEY` is required for `publishing-service` to fetch metrics.

## Token storage, refresh, and troubleshooting

- Tokens are stored only in PostgreSQL `channel_tokens` (keyed by
  `channel.token_vault_key`). Do **not** set `VAULT_PROVIDER=gcp` in production:
  `publishing-service` and `analytics-engine` read tokens only from
  `channel_tokens`.
- Meta (Facebook/Instagram) access tokens stored on the channel are Page
  tokens. The long-lived user token is stored as `refresh_token`; refresh
  re-lists `/me/accounts` and selects the Page/Instagram account matching
  `channel.platform_user_id`.
- `Google`/`TikTok`/`LinkedIn` refresh uses the standard `refresh_token` grant.
- `503 OAuth is not configured yet` → the platform's client id/secret were not
  passed to the deploy.
- `redirect_uri` mismatch from the provider → the registered URI does not match
  `OAUTH_CALLBACK_BASE_URL` and the platform path.
- `Invalid state parameter (CSRF check failed)` → `OAUTH_STATE_PROVIDER=redis`
  is missing or the callback landed on an instance that cannot reach Redis.
- `No Facebook Page found` / `No Instagram Business account linked` → the
  signed-in account has no manageable Page (or no linked professional Instagram
  account).
