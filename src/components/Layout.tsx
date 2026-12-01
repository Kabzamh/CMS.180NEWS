Fix CMS menu: remove stale connected-mode route gate

The connected-mode route block in Layout.tsx rendered a hard
"This feature is not connected yet" screen for every route outside
/, /articles*, /scheduled, /media, /homepage, /ads. All newsroom
features were already wired to SECURITY DEFINER RPCs (commit 3d7d033),
so the gate was stale and blocked most menu items for the signed-in
owner. Removed the gate so all menu features render and function
according to the user's role.
