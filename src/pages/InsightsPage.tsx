import React from 'react';
import { CommunityInsightsPanel } from '../components/CommunityInsightsPanel';

export const InsightsPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="max-w-2xl space-y-2">
        <p className="text-sm font-semibold text-indigo-600">
          Community Insights
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Anonymized Social Assistance Analytics
        </h1>
        <p className="text-sm text-slate-600">
          Real-time trends across requested categories, monthly demand, urgency
          levels, and unmet support gaps.
        </p>
      </div>
      <CommunityInsightsPanel />
    </div>
  );
};
