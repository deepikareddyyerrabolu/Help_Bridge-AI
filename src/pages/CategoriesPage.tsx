import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CategoryIcon } from '../components/CategoryIcon';
import type { AssistanceCategory } from '../types';

export const CategoriesPage: React.FC = () => {
  const { categories, user, t } = useApp();
  const [selectedCat, setSelectedCat] = useState<AssistanceCategory | null>(
    null,
  );
  const navigate = useNavigate();

  const handleApply = (slug: string) => {
    const target = `/assessment?category=${slug}`;
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(target)}`);
    } else {
      navigate(target);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div className="max-w-2xl space-y-2">
        <p className="text-sm font-semibold text-indigo-600">
          Assistance Categories
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Eight Verified Support Pathways
        </h1>
        <p className="text-sm text-slate-600 sm:text-base">
          Select a service area below to review eligibility guidelines, required
          details, and apply directly through Intelligent Need Assessment.
        </p>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading assistance categories from the database...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {categories.map((cat) => (
          <div
            key={cat.slug}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-all hover:border-indigo-200 hover:shadow-sm"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-violet-100 text-indigo-600">
                  <CategoryIcon name={cat.iconName} className="h-5 w-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  {cat.responseSla}
                </span>
              </div>

              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                {cat.name}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {cat.description}
              </p>
            </div>

            <div className="mt-6 flex items-center gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedCat(cat)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {t.btnLearnMore}
              </button>
              <button
                type="button"
                onClick={() => handleApply(cat.slug)}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-2 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 transition-all whitespace-nowrap cursor-pointer"
              >
                {t.btnApplyNow}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
        </div>
      )}

      {/* Learn More Modal */}
      {selectedCat && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <CategoryIcon name={selectedCat.iconName} className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    {selectedCat.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Typical coordination time: {selectedCat.responseSla}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCat(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              {selectedCat.description}
            </p>

            <div className="space-y-2 rounded-xl bg-slate-50 p-4 border border-slate-100">
              <h4 className="text-xs font-semibold text-slate-900">
                Eligibility Overview
              </h4>
              <p className="text-sm text-slate-600">
                {selectedCat.eligibilityNotes}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Information Helpful to Prepare
              </h4>
              <ul className="space-y-1.5">
                {selectedCat.requiredInfo.map((info) => (
                  <li
                    key={info}
                    className="flex items-center gap-2 text-sm text-slate-600"
                  >
                    <CheckCircle2 className="h-4 w-4 text-indigo-600 shrink-0" />
                    <span>{info}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedCat(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleApply(selectedCat.slug)}
                className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 cursor-pointer"
              >
                Start Need Assessment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
