/**
 * Composio facts that hold for every toolkit, sourced from Composio's docs (Dec 2026).
 * Kept deterministic so live guides can't hallucinate them.
 *  - https://docs.composio.dev/docs/migration-guide/managed-to-own-app
 *  - https://docs.composio.dev/docs/custom-auth-configs
 */
export const COMPOSIO_MIGRATION_WARNING =
  "Tokens are bound to the OAuth client ID. If you start on Composio-managed auth and later switch to your own auth config, existing connected accounts can't be migrated: every user must reconnect, and each reconnected user's triggers must be recreated. Managed accounts keep working on the old auth config until you disable it.";

export const COMPOSIO_REDIRECT_URI_NOTE =
  "In the provider's OAuth app settings, register the exact Redirect URI shown in your Composio Auth Config form. Composio's auth-config docs give https://backend.composio.dev/api/v3/toolkits/auth/callback; older toolkit pages show https://backend.composio.dev/api/v1/auth-apps/add (still supported). Copy it from the form rather than typing it.";

export const COMPOSIO_DOCS = {
  migration: "https://docs.composio.dev/docs/migration-guide/managed-to-own-app",
  customAuth: "https://docs.composio.dev/docs/custom-auth-configs",
  managedAuthList: "https://docs.composio.dev/toolkits/managed-auth",
};
