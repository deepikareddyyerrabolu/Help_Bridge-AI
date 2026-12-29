import React from 'react';
import { Link } from 'react-router-dom';

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent font-display font-bold">
              HelpBridge
            </span>
            <span className="font-display font-bold">AI</span>
            <span className="text-slate-300">·</span>
            <span className="text-xs font-normal text-slate-500">
              © {new Date().getFullYear()} All rights reserved.
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Emergency: <span className="font-semibold text-slate-700">112</span>{' '}
            · Medical: <span className="font-semibold text-slate-700">108</span>{' '}
            · Women Helpline:{' '}
            <span className="font-semibold text-slate-700">181</span> · NCW:{' '}
            <span className="font-semibold text-slate-700">7827170170</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600">
          <Link to="/help" className="hover:text-indigo-600 transition-colors">
            Help &amp; FAQ
          </Link>
          <Link to="/privacy" className="hover:text-indigo-600 transition-colors">
            Privacy &amp; Safety
          </Link>
          <Link to="/contact" className="hover:text-indigo-600 transition-colors">
            Contact
          </Link>
        </div>
      </div>
    </footer>
  );
};
