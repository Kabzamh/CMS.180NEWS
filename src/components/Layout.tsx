{connected && !(
  location.pathname === '/' || location.pathname === '/articles' || location.pathname.startsWith('/articles/') || location.pathname === '/scheduled' || location.pathname === '/media' || location.pathname === '/homepage' || location.pathname === '/ads'
) ? (
  <div className="rounded-xl border border-line bg-paper p-6">
    <h1 className="text-xl font-extrabold text-ink">This feature is not connected yet</h1>
    <p className="mt-2 text-sm text-muted">This page is unavailable in the connected newsroom. Stories, homepage sections and existing advert controls remain available according to your role.</p>
  </div>
) : <Outlet />}
