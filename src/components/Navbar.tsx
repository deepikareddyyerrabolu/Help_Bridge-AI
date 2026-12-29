import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Globe, Menu } from 'lucide-react';
import { useApp } from '../context/AppContext';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Home',
  '/dashboard': 'Dashboard',
  '/admin': 'Admin Dashboard',
  '/organisation': 'Organisation Dashboard',
  '/ai-assistant': 'AI Assistant',
  '/welfare-navigator': 'AI Welfare Navigator',
  '/assessment': 'Need Assessment',
  '/organisations': 'Organisations',
  '/explore-services': 'Explore Nearby Services',
  '/nearby-help': 'Nearby Help',
  '/government-schemes': 'Government Schemes',
  '/recommendations': 'Recommendations',
  '/volunteers': 'Volunteer Connect',
  '/categories': 'Assistance Services',
  '/track-request': 'Track Requests',
  '/tracking': 'Track Requests',
  '/appointments': 'Appointments',
  '/document-checklist': 'Document Checklist',
  '/complaints': 'Complaints',
  '/insights': 'Community Insights',
  '/feedback': 'Feedback',
  '/notifications': 'Notifications',
  '/help': 'Help & FAQ',
  '/privacy': 'Privacy & Safety',
  '/about': 'About',
  '/contact': 'Contact',
  '/login': 'Sign In',
  '/register': 'Create Account',
};

interface NavbarProps {
  onOpenMobileMenu: () => void;
  mobileMenuOpen: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenMobileMenu,
  mobileMenuOpen,
}) => {
  const { user, languages, selectedLanguage, setSelectedLanguage, t } =
    useApp();
  const location = useLocation();
  const currentTitle = PAGE_TITLES[location.pathname] ?? 'HelpBridge AI';

  return (
    <header className="sticky top-0 z-20 h-16 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Open Navigation Menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-sidebar-drawer"
            onClick={onOpenMobileMenu}
            className="lg:hidden rounded-lg p-2 text-slate-700 hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link
            to="/"
            className="lg:hidden font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent">
              HelpBridge
            </span>{' '}
            AI
          </Link>

          <div className="hidden lg:block truncate text-sm font-semibold text-slate-800">
            {currentTitle}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex items-center">
            <Globe
              className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <select
              aria-label="Select Language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="h-9 max-w-[140px] sm:max-w-[175px] truncate rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
            >
              {languages.length > 0 ? (
                languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeName} ({lang.name})
                  </option>
                ))
              ) : (
                <option value="en">English</option>
              )}
            </select>
          </div>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                to="/notifications"
                aria-label="Notifications"
                className={`rounded-lg border p-2 transition-colors ${
                  location.pathname === '/notifications'
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-600'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600'
                }`}
              >
                <Bell className="h-4 w-4" />
              </Link>
              <Link
                to={
                  user.role === 'admin'
                    ? '/admin'
                    : user.role === 'organisation'
                      ? '/organisation'
                      : '/dashboard'
                }
                className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {user.fullName.split(' ')[0]}
              </Link>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/login"
                className="px-3 py-2 text-xs font-medium text-slate-700 hover:text-indigo-600 whitespace-nowrap"
              >
                {t.navLogin}
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:from-blue-700 hover:to-violet-700 whitespace-nowrap"
              >
                {t.navRegister}
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
