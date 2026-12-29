import React from 'react';
import { Link } from 'react-router-dom';
import { HelpCircle, Lock, PhoneCall, ShieldCheck } from 'lucide-react';

const FAQS = [
  {
    q: 'How do I submit an assistance request in Telugu or English?',
    a: 'Sign in and open the AI Assistant or Need Assessment page. Type or speak your request naturally—our assistant detects your language, asks helpful follow-up questions, and lets you review the summary before submitting.',
  },
  {
    q: 'How do I track my assistance request?',
    a: 'Visit Track Requests (/track-request) to view all your submitted requests, progress timelines, referral assignments, and timestamped status history.',
  },
  {
    q: 'Does HelpBridge AI guarantee government scheme approval?',
    a: 'No. Government Schemes and the AI Smart Welfare Navigator provide preliminary guidance strictly from published official sources (.gov.in / .nic.in). Final eligibility and approval are decided solely by the respective government department.',
  },
  {
    q: 'Are all listed organisations verified?',
    a: 'Public listings, recommendations, and appointment booking only show administrator-verified and approved organisations. Pending or rejected entries are hidden from citizens.',
  },
  {
    q: 'Is my mobile OTP sent via paid SMS?',
    a: 'Real SMS OTP delivery is only enabled when a live SMS provider is configured. When unconfigured, HelpBridge AI clearly marks mobile verification as a demo mode instead of claiming an SMS was delivered.',
  },
  {
    q: 'Can I upload sensitive identity documents here?',
    a: 'Document file upload is intentionally disabled until encrypted cloud object storage is configured. Use the Document Checklist Assistant to safely track which papers you need ready for official portals.',
  },
];

export const HelpFaqPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          <HelpCircle className="h-3.5 w-3.5" />
          Help &amp; FAQ
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Frequently Asked Questions
        </h1>
        <p className="text-sm text-slate-600">
          Guidance on using HelpBridge AI safely in English and Telugu.
        </p>
      </div>

      <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 flex items-start gap-3 text-sm text-rose-950">
        <PhoneCall className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
        <div>
          <strong>Emergency Helplines (India):</strong> Emergency Response:{' '}
          <strong>112</strong> · Ambulance: <strong>108</strong> · Women
          Helpline: <strong>181</strong> / NCW: <strong>7827170170</strong> ·
          Child Helpline: <strong>1098</strong>. Always call emergency services
          first during immediate danger.
        </div>
      </div>

      <div className="space-y-3">
        {FAQS.map((item) => (
          <div
            key={item.q}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              {item.q}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 text-sm font-semibold">
        <Link to="/contact" className="text-indigo-600 hover:underline">
          Contact Support
        </Link>
        <Link to="/complaints" className="text-indigo-600 hover:underline">
          Submit a Complaint
        </Link>
        <Link to="/privacy" className="text-slate-700 hover:underline">
          Privacy &amp; Safety
        </Link>
      </div>
    </div>
  );
};

export const PrivacySafetyPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <Lock className="h-3.5 w-3.5" />
          Privacy &amp; Safety
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          How HelpBridge AI Protects Your Information
        </h1>
        <p className="text-sm text-slate-600">
          We collect only the information required to match you with verified
          support and official public welfare resources.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          {
            title: 'Role-Based Access Protection',
            body: 'Citizens can only read and update their own assistance requests, appointments, checklists, saved schemes, and complaints. Organisation representatives only see referrals assigned to their own organisation.',
          },
          {
            title: 'No Public Personal Details',
            body: 'Volunteer profiles, complainant identities, and private contact details are never exposed publicly. Community Insights uses anonymized aggregates only.',
          },
          {
            title: 'Verified Sources & Organisations Only',
            body: 'Recommendations and booking exclude pending or rejected organisations. Government scheme links point exclusively to official .gov.in and .nic.in domains.',
          },
          {
            title: 'Location Permission & Data Minimization',
            body: 'Browser GPS is only requested when you click a location button. You can always enter your city, district, or state manually instead.',
          },
        ].map((card) => (
          <div
            key={card.title}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              {card.title}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{card.body}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700 space-y-2">
        <p>
          <strong>Safe Communication Tip:</strong> Never share bank passwords,
          OTPs, UPI PINs, or full government ID numbers in chat messages or
          complaint notes. Always enter official application details directly on
          verified government websites.
        </p>
        <p>
          Questions or concerns?{' '}
          <Link to="/contact" className="font-semibold text-indigo-600 underline">
            Reach out to our team
          </Link>
          .
        </p>
      </div>
    </div>
  );
};
