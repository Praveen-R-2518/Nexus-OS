# Native publishing and creative workflows

Steps 15–19 build on the publication queue from step 14. The worker admits due work and claims jobs only for enabled adapters. Configure it with the existing social feature, the native queue switch and a per-platform switch. Hosted cutover depends on a controlled account test for each platform and the handover described in the [mailbox and delivery runbook](NATIVE-DELIVERY-ROLLOUT.md).

| Step | App behavior | Hosted verification |
|---|---|---|
| 15 Facebook | Text uses the Page feed. Media uses the Page photos endpoint and the stored Page's token. The worker records the post ID when the provider returns one for the photo. | Verify the intended Page, content task, app review and Page permissions. [Page feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/) · [Page photos](https://developers.facebook.com/docs/graph-api/reference/page/photos/) |
| 16 Instagram | The worker stages a JPEG for the bound professional account, checkpoints the container ID and polls once per eligible tick. It then records the published media ID. | Verify the Page linkage, publish permissions and provider access to a signed staging image. [Instagram content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) |
| 17 X | The adapter posts text as the connected user. It appends the media URL when the combined string fits the export's 280-character rule. | Confirm the project's plan, write access, and user-context OAuth scopes. [X Create Post](https://docs.x.com/x-api/posts/create-post) · [Connected user](https://docs.x.com/x-api/users/get-my-user) |
| 18 LinkedIn | The adapter posts publicly as the connected member. Media retains its article-link format through the versioned Posts API, and the worker records the ID returned in the response header. | Confirm OpenID Connect, member publishing access, and the configured version. [LinkedIn identity](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2) · [Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api?view=li-lms-2026-11) |
| 19 Creative | The composer calls the app's image generation, image edit, caption generation, enhancement and vision routes. Request IDs deduplicate repeated submissions, and each deliberate action can start a new generation. | Verify the deployment's configured image and caption models, storage policies, and usage limits with a controlled workspace. |

## Activate each publisher

1. Apply the migrations through `20261201041200` before deploying. Keep `NATIVE_SOCIAL_PUBLICATION_QUEUE` off through deployment and provider setup. Each platform switch also lets the OAuth callback bind that account while the old publisher still owns queued traffic.
2. Enable the appropriate `NATIVE_FACEBOOK_PUBLISHING`, `NATIVE_INSTAGRAM_PUBLISHING`, `NATIVE_X_PUBLISHING` or `NATIVE_LINKEDIN_PUBLISHING` switch in staging and reconnect the intended account. Existing token-only rows require reconnection for native publishing. For Meta, authorize the one intended eligible Page or linked professional account. The app declines ambiguous grants. LinkedIn uses a member grant and defaults to API version `202611`, configurable through `LINKEDIN_POSTS_API_VERSION`. X and LinkedIn expired tokens require reconnection with this implementation.
3. Drain WF8b and WF8d and reconcile any older publishing rows with provider evidence. Enable the native queue and the social publication Cron in staging. Keep production switches off until the controlled tests have passed. Mixed-platform jobs can wait for disabled platforms. Signed X and LinkedIn media links keep the existing time-limited behavior. Storage blocks tenant edits and deletion of media used by active or uncertain work, and protects published link media for 24 hours.
4. Verify a text and image post as applicable, a scheduled post, meaningful failures, and the provider ID. Verify the old owner shows no new executions for transferred work. The database queue records a definitive provider throttle with bounded backoff. Lost acknowledgements and expired dispatch leases enter review. Operators need positive evidence before resolving an uncertain post.
5. To roll back, pause Cron and the affected adapter switches and let dispatch leases settle. Inspect each platform job and its provider ID before restoring legacy publishing. Posts already owned by the native queue stay out of the legacy owner during reconciliation.

Instagram creates a new staging URL only when starting a container. A processing container uses its saved ID across ticks. A known expired or failed container requires an explicit retry. The worker removes the staged JPEG when the provider reports that processing is done or definitively failed. If a worker stopped before recording a container, operators can reconcile old staging objects under the reserved `native-instagram` prefix with job IDs before removing them. Preserve files for jobs that are queued, leased or under review.

## Verify locally

Use a disposable localhost PostgreSQL admin connection. The suite creates and drops a separate database, calls the real workflow migrations, and supplies fixture provider responses and image storage. The creative tests exercise the app routes with n8n configuration absent, including duplicate and deliberate generation, invalid media, two tenants, and storage failure.

```sh
NATIVE_SOCIAL_TEST_DATABASE_URL=postgresql://localhost:55441/postgres npm run test:native-social
```

Enablement and retirement of the live WF8a/WF8c creative workflows remain part of the live inventory and cutover. Confirm these routes no longer have active n8n consumers before retiring either workflow.

The checked-in WF8c export still carries an active flag, while the export inventory describes a historical deactivation. The app returns a saved image, signed preview, and generation history through its own routes. The old workflow also ran a separate prompt-enhancement call. The app uses the submitted prompt and keeps caption enhancement as a separate action. WF8a is documented in the inventory and has no matching checked-in export. Verify actual workflow state and callers during cutover.
