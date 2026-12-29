import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Globe2, HeartHandshake, Shield } from 'lucide-react';
import { ResilientImage } from '../components/ResilientImage';
import { useApp } from '../context/AppContext';

export const AboutPage: React.FC = () => {
  const { stats } = useApp();
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [location.hash]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-16">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-sm font-semibold text-indigo-600">
            About HelpBridge AI
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl text-balance">
            Understand Needs, Connect People, Create Hope.
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            HelpBridge AI bridges the gap between citizens seeking urgent social
            support and the verified organisations ready to assist them. Too
            often, language barriers, fragmented directories, and missing
            application details delay critical help.
          </p>
          <p className="text-base leading-relaxed text-slate-600">
            By combining multilingual Gemini AI triage, intelligent missing-detail
            detection, Google Maps spatial discovery, and transparent request
            tracking, every person can ask for help naturally in their native
            tongue.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/ai-assistant"
              className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700"
            >
              Try AI Assistant
            </Link>
            <Link
              to="/insights"
              className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              View Community Insights
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <ResilientImage
              src="/src/assets/images/about_community_impact_1797583003131.jpg"
              alt="Social support coordinators collaborating at a civic resource center"
              className="w-full h-auto object-cover"
              fallbackTitle="Community Coordination"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <Globe2 className="h-6 w-6 text-indigo-600" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            23-Language Inclusion
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Built for linguistic diversity across Telugu, Hindi, Tamil, Kannada,
            Malayalam, Bengali, Marathi, Gujarati, Punjabi, Urdu, and 13 more
            regional languages—preserving original user messages verbatim.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <Shield className="h-6 w-6 text-indigo-600" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Honest Verification Policy
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            HelpBridge AI strictly distinguishes administrator-verified NGOs and
            public helplines from community-submitted listings. Unverified entries
            are never mislabeled as verified.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <HeartHandshake className="h-6 w-6 text-indigo-600" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Real-World Case Continuity
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Currently tracking{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {stats?.totalRequests ?? 0}
            </span>{' '}
            assistance cases across{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {stats?.verifiedOrganisations ?? 0}
            </span>{' '}
            verified partner organisations in PostgreSQL.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <h2 className="font-display text-xl font-bold text-slate-900 mb-4">
          Privacy &amp; Ethical AI Principles
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm text-slate-600">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-1" />
            <span>
              Individual assistance requests are strictly private to the user and
              authorized administrators.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-1" />
            <span>
              Community Insights aggregate only anonymized category, urgency, and
              monthly demand trends.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-1" />
            <span>
              All AI keys and database credentials remain strictly server-side.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-1" />
            <span>
              Emergency cases automatically surface verified public helplines
              (112, 108, NCW 7827170170).
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section
          id="privacy"
          className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-7 space-y-3"
        >
          <h2 className="font-display text-lg font-bold text-slate-900">
            Privacy Policy
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            HelpBridge AI collects only the minimum contact and need details
            required to coordinate verified social assistance. Sensitive
            government identity numbers (such as Aadhaar or PAN) are never
            required.
          </p>
          <ul className="space-y-1.5 text-sm text-slate-600 list-disc pl-5">
            <li>
              Personal requests are strictly protected by role-based access and
              are visible only to you and authorized coordinators.
            </li>
            <li>
              Community Insights strip names, phone numbers, email addresses,
              and exact identifiers before aggregation.
            </li>
            <li>
              GPS location is requested only when you explicitly click a
              location action and is never tracked in the background.
            </li>
          </ul>
        </section>

        <section
          id="terms"
          className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-7 space-y-3"
        >
          <h2 className="font-display text-lg font-bold text-slate-900">
            Terms of Use
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            HelpBridge AI connects citizens with administrator-verified NGOs and
            public support services. AI assessments provide structured triage
            guidance and do not replace licensed medical, legal, or emergency
            response services.
          </p>
          <ul className="space-y-1.5 text-sm text-slate-600 list-disc pl-5">
            <li>
              For immediate life-threatening emergencies, always contact official
              public helplines (112, 108, or 7827170170).
            </li>
            <li>
              Users must submit truthful assistance details; duplicate or
              abusive submissions may be declined by coordinators.
            </li>
            <li>
              Only administrator-approved organisations appear in verified
              directories, recommendations, and referrals.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
};
