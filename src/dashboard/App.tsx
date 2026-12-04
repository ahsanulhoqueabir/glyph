import { useEffect, useState } from 'react';
import { useLiveQuery, useTheme, useToast } from '@/shared/hooks';
import { api } from '@/shared/messaging/client';
import { cx, Icon, Logo } from '@/shared/ui/components';
import type { IconName } from '@/shared/ui/icon-paths';
import { Toast } from '@/shared/ui/Toast';
import { GLYPH_VERSION } from '@/shared/constants';
import { LibraryPage } from './pages/Library';
import { BackupPage } from './pages/Backup';
import { ConflictsPage } from './pages/Conflicts';
import { SettingsPage } from './pages/Settings';

export type Route = { page: 'library'; conversationId?: string } | { page: 'backup' } | { page: 'conflicts' } | { page: 'settings' };

export function parseHash(hash: string): Route {
  const [, page, ...rest] = hash.replace(/^#/, '').split('/');
  if (page === 'backup') return { page: 'backup' };
  if (page === 'conflicts') return { page: 'conflicts' };
  if (page === 'settings') return { page: 'settings' };
  if (page === 'conversation' && rest.length) return { page: 'library', conversationId: decodeURIComponent(rest.join('/')) };
  return { page: 'library' };
}

export function navigate(hash: string): void { location.hash = hash; }

export function App() {
  useTheme();
  const toast = useToast();
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const stats = useLiveQuery(() => api('stats.get'));

  const nav: { id: Route['page']; label: string; icon: IconName; hash: string; badge?: number }[] = [
    { id: 'library', label: 'Library', icon: 'layers', hash: '#/' },
    { id: 'conflicts', label: 'Conflicts', icon: 'merge', hash: '#/conflicts', badge: stats.data?.openConflicts },
    { id: 'backup', label: 'Backup', icon: 'download', hash: '#/backup' },
    { id: 'settings', label: 'Settings', icon: 'settings', hash: '#/settings' },
  ];

  return (
    <div className="min-h-screen flex bg-bg">
      <aside className="w-[220px] shrink-0 border-r border-line bg-surface flex flex-col sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center"><Logo size={20} /></div>
        <nav className="px-3 py-2 flex flex-col gap-0.5">
          {nav.map((n) => (
            <a key={n.id} href={n.hash} className={cx('flex items-center gap-2.5 h-8.5 px-2.5 rounded-lg text-[13px] transition-colors',
              route.page === n.id ? 'bg-hover text-fg font-medium' : 'text-muted hover:text-fg hover:bg-hover')}>
              <Icon name={n.icon} size={15} />
              <span className="flex-1">{n.label}</span>
              {!!n.badge && <span className="min-w-5 h-5 px-1 rounded-md bg-accent text-white text-[11px] font-semibold grid place-items-center">{n.badge}</span>}
            </a>
          ))}
        </nav>
        {stats.data && (
          <div className="mt-auto px-5 py-4 border-t border-line text-[11.5px] text-faint leading-relaxed">
            <div className="tabular-nums">{stats.data.conversations} conversations</div>
            <div className="tabular-nums">{stats.data.highlights} highlights · {stats.data.notes} notes · {stats.data.bookmarks} bookmarks</div>
            <div className="mt-2">v{GLYPH_VERSION} · stored on this device</div>
          </div>
        )}
      </aside>
      <main className="flex-1 min-w-0">
        {route.page === 'library' && <LibraryPage conversationId={route.conversationId} notify={toast.show} />}
        {route.page === 'backup' && <BackupPage notify={toast.show} />}
        {route.page === 'conflicts' && <ConflictsPage notify={toast.show} />}
        {route.page === 'settings' && <SettingsPage notify={toast.show} />}
      </main>
      <Toast message={toast.message} />
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 px-10 pt-10 pb-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="text-[13px] text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
