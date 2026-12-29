import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Bot,
  Building2,
  Calendar,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Compass,
  FolderKanban,
  Grid,
  HelpCircle,
  HeartHandshake,
  Home,
  Info,
  Landmark,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

interface NavItem {
  to: string;
  matchPaths?: string[];
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
}

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'ai-assistance',
    label: 'AI Assistance',
    icon: Sparkles,
    items: [
      { to: '/ai-assistant', label: 'AI Assistant', icon: Bot },
      { to: '/welfare-navigator', label: 'AI Welfare Navigator', icon: Compass },
      { to: '/assessment', label: 'Need Assessment', icon: ClipboardList },
    ],
  },
  {
    id: 'find-support',
    label: 'Find Support',
    icon: HeartHandshake,
    items: [
      { to: '/organisations', label: 'Organisations', icon: Building2 },
      { to: '/explore-services', label: 'Explore Nearby Services', icon: Compass },
      { to: '/nearby-help', label: 'Nearby Help', icon: MapPin },
      { to: '/government-schemes', label: 'Government Schemes', icon: Landmark },
      { to: '/recommendations', label: 'Recommendations', icon: Lightbulb },
      { to: '/volunteers', label: 'Volunteer Connect', icon: Users },
      { to: '/categories', label: 'Services', icon: Grid },
    ],
  },
  {
    id: 'my-requests',
    label: 'My Requests',
    icon: FolderKanban,
    items: [
      {
        to: '/track-request',
        matchPaths: ['/track-request', '/tracking'],
        label: 'Track Requests',
        icon: Activity,
      },
      { to: '/appointments', label: 'Appointments', icon: Calendar },
      { to: '/document-checklist', label: 'Document Checklist', icon: CheckSquare },
      { to: '/complaints', label: 'Complaints', icon: AlertCircle },
    ],
  },
  {
    id: 'community',
    label: 'Community',
    icon: BarChart3,
    items: [
      { to: '/insights', label: 'Community Insights', icon: BarChart3 },
      { to: '/feedback', label: 'Feedback', icon: MessageSquare },
    ],
  },
  {
    id: 'account-info',
    label: 'Account & Information',
    icon: Info,
    items: [
      { to: '/help', label: 'Help & FAQ', icon: HelpCircle },
      { to: '/privacy', label: 'Privacy & Safety', icon: ShieldCheck },
      { to: '/about', label: 'About', icon: Info },
      { to: '/contact', label: 'Contact', icon: Mail },
    ],
  },
];

function isItemActive(pathname: string, item: NavItem): boolean {
  const candidates = item.matchPaths ?? [item.to];
  return candidates.includes(pathname);
}

export const Sidebar: React.FC<SidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const { user, logout, t } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const dashboardTarget = user
    ? user.role === 'admin'
      ? '/admin'
      : user.role === 'organisation'
        ? '/organisation'
        : '/dashboard'
    : '/dashboard';

  const dashboardLabel = user
    ? user.role === 'admin'
      ? 'Admin Dashboard'
      : user.role === 'organisation'
        ? 'Organisation Dashboard'
        : 'Dashboard'
    : 'Dashboard';

  const activeGroupId = useMemo(() => {
    for (const group of NAV_GROUPS) {
      if (group.items.some((item) => isItemActive(location.pathname, item))) {
        return group.id;
      }
    }
    return null;
  }, [location.pathname]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {
        'ai-assistance': true,
        'find-support': true,
        'my-requests': false,
        community: false,
        'account-info': false,
      };
      if (activeGroupId) initial[activeGroupId] = true;
      return initial;
    },
  );

  // Auto-expand the group containing the active route & close mobile drawer on route change
  useEffect(() => {
    if (activeGroupId) {
      setExpandedGroups((prev) => ({ ...prev, [activeGroupId]: true }));
    }
    onCloseMobile();
  }, [location.pathname, location.search, activeGroupId, onCloseMobile]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen, onCloseMobile]);

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    const targetLogin = user?.role === 'admin' ? '/admin/login' : '/login';
    try {
      await logout();
    } finally {
      onCloseMobile();
      setLoggingOut(false);
      navigate(targetLogin, { replace: true });
    }
  };

  const isDashboardActive =
    location.pathname === '/dashboard' ||
    location.pathname === '/admin' ||
    location.pathname === '/organisation';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/90">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-5">
        <Link
          to="/"
          onClick={onCloseMobile}
          className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap"
        >
          <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent">
            HelpBridge
          </span>{' '}
          <span>AI</span>
        </Link>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Menu Groups */}
      <nav
        aria-label="Sidebar Navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5"
      >
        {/* Top-level Home & Dashboard */}
        <Link
          to="/"
          onClick={onCloseMobile}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
            location.pathname === '/'
              ? 'bg-gradient-to-r from-blue-50 to-violet-50 text-indigo-700 font-semibold ring-1 ring-indigo-100'
              : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Home
            className={`h-4 w-4 shrink-0 ${
              location.pathname === '/' ? 'text-indigo-600' : 'text-slate-400'
            }`}
          />
          <span>{t.navHome}</span>
        </Link>

        <Link
          to={dashboardTarget}
          onClick={onCloseMobile}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
            isDashboardActive
              ? 'bg-gradient-to-r from-blue-50 to-violet-50 text-indigo-700 font-semibold ring-1 ring-indigo-100'
              : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <LayoutDashboard
            className={`h-4 w-4 shrink-0 ${
              isDashboardActive ? 'text-indigo-600' : 'text-slate-400'
            }`}
          />
          <span className="truncate">{dashboardLabel}</span>
        </Link>

        {user?.role === 'admin' && (
          <Link
            to="/organisation"
            onClick={onCloseMobile}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
              location.pathname === '/organisation'
                ? 'bg-indigo-50 text-indigo-700 font-semibold'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Shield className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>Organisation Portal</span>
          </Link>
        )}

        <div className="my-3 border-t border-slate-100" />

        {/* Collapsible Categories */}
        {NAV_GROUPS.map((group) => {
          const GroupIcon = group.icon;
          const isExpanded = Boolean(expandedGroups[group.id]);
          const hasActiveChild = group.items.some((item) =>
            isItemActive(location.pathname, item),
          );

          return (
            <div key={group.id} className="space-y-0.5">
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => toggleGroup(group.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide transition-colors cursor-pointer ${
                  hasActiveChild
                    ? 'text-indigo-700 bg-indigo-50/60'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <GroupIcon
                    className={`h-4 w-4 shrink-0 ${
                      hasActiveChild ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{group.label}</span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                    isExpanded ? 'rotate-180 text-indigo-600' : 'text-slate-400'
                  }`}
                />
              </button>

              <div
                className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${
                  isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="ml-3 mt-1 space-y-0.5 border-l border-slate-200/80 pl-2.5 pb-1">
                    {group.items.map((item) => {
                      const ItemIcon = item.icon;
                      const active = isItemActive(location.pathname, item);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={onCloseMobile}
                          aria-current={active ? 'page' : undefined}
                          className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                            active
                              ? 'bg-gradient-to-r from-blue-50 to-violet-50 text-indigo-700 font-semibold shadow-2xs ring-1 ring-indigo-100'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          <ItemIcon
                            className={`h-4 w-4 shrink-0 ${
                              active ? 'text-indigo-600' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Account Footer Strip inside Sidebar */}
      <div className="shrink-0 border-t border-slate-100 p-3 space-y-2 bg-slate-50/60">
        {user ? (
          <>
            <div className="px-2 py-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {user.fullName}
              </div>
              <div className="text-[11px] text-slate-500 truncate capitalize">
                {user.role} account
              </div>
            </div>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.navLogout}</span>
            </button>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/login"
              onClick={onCloseMobile}
              className="flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              {t.navLogin}
            </Link>
            <Link
              to="/register"
              onClick={onCloseMobile}
              className="flex items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-3 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700"
            >
              {t.navRegister}
            </Link>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block lg:w-64 xl:w-[268px] shrink-0 sticky top-0 h-screen z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      <div
        className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-200 ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileOpen}
      >
        <div
          className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          onClick={onCloseMobile}
        />
        <aside
          id="mobile-sidebar-drawer"
          className={`relative h-full w-72 max-w-[85vw] shadow-2xl transition-transform duration-200 ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {sidebarContent}
        </aside>
      </div>
    </>
  );
};
