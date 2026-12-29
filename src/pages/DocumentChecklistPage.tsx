import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckSquare,
  ClipboardCheck,
  Loader2,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { DocumentChecklistRecord, GovernmentScheme } from '../types';

const CATEGORY_CHECKLISTS: Record<
  string,
  { label: string; docs: Array<{ name: string; reason: string }> }
> = {
  'medical-assistance': {
    label: 'Medical Assistance',
    docs: [
      { name: 'Government Photo ID', reason: 'Confirms applicant identity at partner hospitals.' },
      { name: 'Hospital Prescription or Diagnosis Note', reason: 'Helps doctors and NGOs triage urgency accurately.' },
      { name: 'Ration / Rice / BPL Card (if eligible)', reason: 'Used to check eligibility for subsidised public health schemes.' },
      { name: 'Recent Medical Bills / Estimates', reason: 'Needed when requesting financial treatment support.' },
    ],
  },
  'food-assistance': {
    label: 'Food Assistance',
    docs: [
      { name: 'Basic Identity Proof', reason: 'Used by community kitchens and NGOs to record aid safely.' },
      { name: 'Ration / Rice Card (if available)', reason: 'Helps check public distribution food grain entitlement.' },
      { name: 'Family Member Count Note', reason: 'Ensures appropriate ration kit quantities are allocated.' },
    ],
  },
  'education-support': {
    label: 'Education Support',
    docs: [
      { name: 'Student ID or School/College Admission Letter', reason: 'Verifies active enrolment for scholarships or fee waivers.' },
      { name: 'Previous Academic Marksheet', reason: 'Often requested by scholarship portals to verify grade progression.' },
      { name: 'Family Income Certificate', reason: 'Required for means-tested educational scholarships.' },
      { name: 'Student or Parent Bank Account Details', reason: 'Used by official portals for direct benefit transfer.' },
    ],
  },
  'employment-opportunities': {
    label: 'Employment & Skill Training',
    docs: [
      { name: 'Government Photo ID', reason: 'Identity verification for training centres and job portals.' },
      { name: 'Educational Qualification Certificates', reason: 'Helps match training batches and job requirements.' },
      { name: 'Updated Resume / Work History Summary', reason: 'Used by employment officers to suggest relevant openings.' },
    ],
  },
  'shelter-and-housing': {
    label: 'Shelter & Housing',
    docs: [
      { name: 'Identity Proof', reason: 'Needed for temporary shelter registration and safety.' },
      { name: 'Income Certificate (for housing schemes)', reason: 'Confirms EWS / LIG category eligibility.' },
      { name: 'Proof of Current Residence or Displacement Note', reason: 'Helps prioritise urgent housing support.' },
    ],
  },
  'women-safety-support': {
    label: 'Women Safety Support',
    docs: [
      { name: 'No documents required in emergencies', reason: 'Call 112 or 181 immediately—safety always comes first.' },
      { name: 'Basic Identity Proof (when safe)', reason: 'Only needed later for formal shelter or welfare scheme applications.' },
    ],
  },
  'financial-assistance': {
    label: 'Financial Assistance',
    docs: [
      { name: 'Government Photo ID', reason: 'Identity verification for welfare grants and pensions.' },
      { name: 'Income Certificate', reason: 'Determines financial hardship or scheme eligibility.' },
      { name: 'Bank Passbook Front Page', reason: 'Used only on official portals for direct benefit transfer.' },
    ],
  },
  'emergency-assistance': {
    label: 'Emergency Assistance',
    docs: [
      { name: 'No documents required for immediate rescue', reason: 'Call 112 (Emergency) or 108 (Ambulance) immediately.' },
      { name: 'Incident Summary (when safe)', reason: 'Helps relief teams send the right resources.' },
    ],
  },
};

function explainDocument(docName: string): string {
  const d = docName.toLowerCase();
  if (d.includes('aadhaar') || d.includes('id') || d.includes('identity')) {
    return 'Usually requested to verify applicant identity and prevent duplicate claims.';
  }
  if (d.includes('income')) {
    return 'Used to verify household income limits published by the scheme department.';
  }
  if (d.includes('bank') || d.includes('passbook')) {
    return 'Needed on official portals for direct benefit transfer (DBT) payments.';
  }
  if (d.includes('ration') || d.includes('rice') || d.includes('bpl')) {
    return 'Confirms household food security / priority beneficiary classification.';
  }
  if (d.includes('caste') || d.includes('community')) {
    return 'Used for category-specific reservations or scholarship eligibility.';
  }
  if (d.includes('land') || d.includes('pattadar') || d.includes('farmer')) {
    return 'Confirms agricultural landholding or tenancy for farmer welfare schemes.';
  }
  if (d.includes('medical') || d.includes('hospital') || d.includes('maternal')) {
    return 'Required by health departments to confirm medical or maternity care eligibility.';
  }
  if (d.includes('education') || d.includes('marksheet') || d.includes('school') || d.includes('college')) {
    return 'Verifies active enrolment or educational qualification for scholarships or skills.';
  }
  return 'Listed under published guidelines—carry a copy when visiting an official centre or applying online.';
}

export const DocumentChecklistPage: React.FC = () => {
  const { user } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [schemes, setSchemes] = useState<GovernmentScheme[]>([]);
  const [savedChecklists, setSavedChecklists] = useState<DocumentChecklistRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedSchemeSlug = searchParams.get('scheme');
  const selectedCategorySlug = searchParams.get('category') || 'medical-assistance';
  const mode: 'scheme' | 'category' = selectedSchemeSlug ? 'scheme' : 'category';

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/schemes').then((r) => r.json()),
      user
        ? authFetch('/api/document-checklists').then((r) => (r.ok ? r.json() : { checklists: [] }))
        : Promise.resolve({ checklists: [] }),
    ])
      .then(([schemeData, checklistData]) => {
        setSchemes(schemeData.schemes ?? []);
        setSavedChecklists(checklistData.checklists ?? []);
      })
      .finally(() => setLoading(false));
  }, [user]);

  const activeTarget = useMemo(() => {
    if (mode === 'scheme' && selectedSchemeSlug) {
      const s = schemes.find((item) => item.slug === selectedSchemeSlug);
      if (s) {
        return {
          targetType: 'scheme' as const,
          targetKey: s.slug,
          targetLabel: s.name,
          officialUrl: s.officialUrl,
          docs: s.requiredDocuments.map((name) => ({
            name,
            reason: explainDocument(name),
          })),
        };
      }
    }
    const cat = CATEGORY_CHECKLISTS[selectedCategorySlug] ?? CATEGORY_CHECKLISTS['medical-assistance'];
    return {
      targetType: 'category' as const,
      targetKey: selectedCategorySlug,
      targetLabel: cat.label,
      officialUrl: null as string | null,
      docs: cat.docs,
    };
  }, [mode, selectedSchemeSlug, selectedCategorySlug, schemes]);

  const [checkedDocs, setCheckedDocs] = useState<string[]>([]);

  useEffect(() => {
    const match = savedChecklists.find(
      (c) =>
        c.targetType === activeTarget.targetType &&
        c.targetKey === activeTarget.targetKey,
    );
    setCheckedDocs(match?.checkedDocs ?? []);
    setNotice(null);
  }, [activeTarget.targetType, activeTarget.targetKey, savedChecklists]);

  const toggleDoc = async (docName: string) => {
    const next = checkedDocs.includes(docName)
      ? checkedDocs.filter((d) => d !== docName)
      : [...checkedDocs, docName];
    setCheckedDocs(next);
    if (!user) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/document-checklists', {
        method: 'PUT',
        body: JSON.stringify({
          targetType: activeTarget.targetType,
          targetKey: activeTarget.targetKey,
          targetLabel: activeTarget.targetLabel,
          checkedDocs: next,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSavedChecklists((prev) => {
          const filtered = prev.filter(
            (c) =>
              !(
                c.targetType === activeTarget.targetType &&
                c.targetKey === activeTarget.targetKey
              ),
          );
          return [data.checklist, ...filtered];
        });
        setNotice('Checklist progress saved to your account.');
      }
    } finally {
      setSaving(false);
    }
  };

  const missingCount = activeTarget.docs.filter(
    (d) => !checkedDocs.includes(d.name),
  ).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <ClipboardCheck className="h-3.5 w-3.5" />
          Document Checklist Assistant
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Prepare Required Documents Safely
        </h1>
        <p className="text-sm text-slate-600">
          Choose an official government scheme or assistance category to see
          what documents may be required and why, then track which ones you have
          ready.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-start gap-3 text-xs text-slate-700">
        <ShieldAlert className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <p>
          <strong>Privacy Protection:</strong> File upload is intentionally
          disabled because encrypted document storage is not configured in this
          environment. Do not paste sensitive numbers (such as Aadhaar or bank
          PINs) into text boxes—use this checklist solely to prepare papers for
          official portals.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-6 md:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="checklist-category"
            className="block text-xs font-semibold text-slate-700"
          >
            Select Assistance Category
          </label>
          <select
            id="checklist-category"
            value={mode === 'category' ? selectedCategorySlug : ''}
            onChange={(e) => {
              if (e.target.value) setSearchParams({ category: e.target.value });
            }}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
          >
            <option value="">-- Choose a category --</option>
            {Object.entries(CATEGORY_CHECKLISTS).map(([slug, item]) => (
              <option key={slug} value={slug}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="checklist-scheme"
            className="block text-xs font-semibold text-slate-700"
          >
            Or Select Official Government Scheme
          </label>
          <select
            id="checklist-scheme"
            value={mode === 'scheme' && selectedSchemeSlug ? selectedSchemeSlug : ''}
            onChange={(e) => {
              if (e.target.value) setSearchParams({ scheme: e.target.value });
            }}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900"
          >
            <option value="">-- Choose a scheme --</option>
            {schemes.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading document checklist...
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                {activeTarget.targetLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {checkedDocs.length} of {activeTarget.docs.length} marked available
                {missingCount > 0 ? ` · ${missingCount} missing` : ' · All ready!'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              {saving && (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </span>
              )}
              {activeTarget.officialUrl && (
                <a
                  href={activeTarget.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
                >
                  Official Portal
                </a>
              )}
            </div>
          </div>

          {!user && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-900 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                <Link to="/login" className="font-semibold underline">
                  Sign in
                </Link>{' '}
                to save your document checklist progress across sessions.
              </span>
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <div className="space-y-3">
            {activeTarget.docs.map((doc) => {
              const checked = checkedDocs.includes(doc.name);
              return (
                <button
                  key={doc.name}
                  type="button"
                  onClick={() => void toggleDoc(doc.name)}
                  className={`w-full rounded-xl border p-4 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                    checked
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="h-5 w-5 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <div
                      className={`text-sm font-semibold ${
                        checked ? 'text-emerald-900' : 'text-slate-900'
                      }`}
                    >
                      {doc.name}
                    </div>
                    <p className="text-xs text-slate-600">{doc.reason}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
