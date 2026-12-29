import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Languages,
  Loader2,
  Lock,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { RecommendationMatch } from '../types';

interface AssessmentOutput {
  detectedLanguageCode: string;
  detectedLanguageName: string;
  categorySlug: string;
  categoryName: string;
  title: string;
  structuredSummary: string;
  urgency: 'low' | 'medium' | 'high' | 'critical';
  urgencyReason: string;
  missingInformation: string[];
  followUpQuestions: string[];
  extractedFields: {
    targetBeneficiary: string;
    primaryNeed: string;
    locationMentioned: string;
    timeframe: string;
    peopleCountMentioned?: string;
  };
  confidence: number;
}

interface FollowUpEntry {
  question: string;
  answer: string;
}

const DRAFT_STORAGE_KEY = 'helpbridge_assessment_draft_v1';

const CATEGORY_OPTIONS: Array<{
  slug: string;
  en: string;
  te: string;
}> = [
  { slug: 'food-assistance', en: 'Food Assistance', te: 'ఆహార సహాయం' },
  { slug: 'medical-assistance', en: 'Medical Assistance', te: 'వైద్య సహాయం' },
  { slug: 'education-support', en: 'Education Support', te: 'విద్యా సహాయం' },
  { slug: 'employment-opportunities', en: 'Employment', te: 'ఉపాధి అవకాశాలు' },
  { slug: 'financial-assistance', en: 'Financial Assistance', te: 'ఆర్థిక సహాయం' },
  { slug: 'shelter-and-housing', en: 'Shelter / Housing', te: 'ఆశ్రయం / వసతి' },
  { slug: 'women-safety-support', en: 'Women Safety', te: 'మహిళా భద్రత' },
  { slug: 'emergency-assistance', en: 'Emergency Support', te: 'అత్యవసర సహాయం' },
];

const URGENCY_OPTIONS: Array<{
  value: 'critical' | 'high' | 'medium' | 'low';
  en: string;
  te: string;
  hintEn: string;
  hintTe: string;
}> = [
  {
    value: 'critical',
    en: 'Immediate',
    te: 'తక్షణమే',
    hintEn: 'Life / urgent crisis right now',
    hintTe: 'వెంటనే అత్యవసర సహాయం అవసరం',
  },
  {
    value: 'high',
    en: 'Within 24 Hours',
    te: '24 గంటల్లోపు',
    hintEn: 'Needs urgent help today',
    hintTe: 'ఈరోజులోగా సహాయం అవసరం',
  },
  {
    value: 'medium',
    en: 'Within One Week',
    te: 'ఒక వారంలోపు',
    hintEn: 'Important support soon',
    hintTe: 'వచ్చే కొద్ది రోజుల్లో సహాయం అవసరం',
  },
  {
    value: 'low',
    en: 'Not Urgent',
    te: 'అత్యవసరం కాదు',
    hintEn: 'General / planned support',
    hintTe: 'సాధారణ లేదా ముందస్తు సహాయం',
  },
];

const COPY = {
  en: {
    eyebrow: 'Intelligent Need Assessment',
    heading: 'User Details & AI Need Assessment',
    subheading:
      'Complete your personal and assistance details below. HelpBridge AI automatically detects your language, identifies missing details, asks follow-up questions in your preferred language, and matches verified organisations near you.',
    personalSection: '1. Personal Information',
    prefillNote: 'Prefilled from your profile — edit any field if needed.',
    fullName: 'Full Name *',
    fullNamePh: 'Enter your full name',
    mobileNumber: 'Mobile Number *',
    mobilePh: '+91 98765 43210',
    emailAddress: 'Email Address *',
    emailPh: 'you@example.com',
    city: 'City / District *',
    cityPh: 'e.g., Hyderabad or Warangal',
    state: 'State *',
    statePh: 'e.g., Telangana',
    preferredLanguage: 'Preferred Language *',
    privacyNote:
      'Privacy & Security: No Aadhaar or sensitive identity documents are required. Your details are stored securely and visible only to you and authorized HelpBridge coordinators.',
    assistanceSection: '2. Assistance Details',
    assistanceType: 'Type of Assistance Required *',
    peopleCount: 'Number of People Requiring Help *',
    problemLabel: 'Briefly Describe Your Problem *',
    problemPh:
      'Write in Telugu, English, or any language — describe what help is needed, who needs it, and current situation...',
    urgencyLabel: 'How Urgent Is Your Request? *',
    additionalInfo: 'Additional Information (Optional)',
    additionalInfoPh:
      'Any helpful context such as medical condition, landmark, preferred contact time, or family situation...',
    analyzeBtn: 'Run AI Need Assessment',
    analyzingBtn: 'Analyzing with AI...',
    submitBtn: 'Submit Assistance Request',
    submittingBtn: 'Submitting Request...',
    signInSubmitBtn: 'Sign In to Submit Request',
    previewTitle: 'AI Need Assessment & Verification',
    previewBody:
      'Fill in your problem description and click "Run AI Need Assessment" to detect language automatically, check missing details, answer follow-up questions, and view verified organisations near you.',
    assessmentTitle: 'AI Structured Assessment',
    detectedLanguage: 'Detected Language',
    confidence: 'confidence',
    requestTitleLabel: 'Request Title',
    classifiedCategory: 'Identified Category',
    urgencyAssessment: 'Urgency Level',
    aiSummaryTitle: 'AI Assessment Summary',
    urgencyRationale: 'Urgency rationale:',
    missingInfoTitle: 'Missing Information Detected',
    followUpTitle: 'Follow-Up Questions (Answer to refine assessment)',
    followUpHint:
      'Answer any relevant questions below and click "Update Assessment" to refine your case.',
    answerPlaceholder: 'Type your answer here...',
    updateAssessmentBtn: 'Update Assessment with Answers',
    updatingBtn: 'Updating Assessment...',
    matchedOrgsTitle: 'Recommended Verified Organisations',
    exploreMore: 'Explore full recommendations →',
    successTitle: 'Assistance Request Submitted Successfully!',
    successBodyPrefix: 'Your unique Request ID is',
    successPendingNotice:
      'Current Status: Pending — Your request will remain Pending until an authorized administrator reviews and assigns it.',
    redirectingText: 'Redirecting to Request Tracking...',
    goTrackingNow: 'Go to Request Tracking Now',
  },
  te: {
    eyebrow: 'తెలివైన అవసరాల అంచనా (AI Assessment)',
    heading: 'వినియోగదారు వివరాలు & AI సహాయ అంచనా',
    subheading:
      'దయచేసి మీ వ్యక్తిగత మరియు సహాయ వివరాలను నమోదు చేయండి. HelpBridge AI మీ భాషను స్వయంచాలకంగా గుర్తించి, లోపించిన వివరాలను తెలిపి, మీ ప్రాధాన్య భాషలో ప్రశ్నలు అడిగి, ధృవీకరించిన సంస్థలను సూచిస్తుంది.',
    personalSection: '1. వ్యక్తిగత సమాచారం',
    prefillNote: 'మీ ప్రొఫైల్ నుండి వివరాలు నింపబడ్డాయి — అవసరమైతే మార్చవచ్చు.',
    fullName: 'పూర్తి పేరు *',
    fullNamePh: 'మీ పూర్తి పేరును నమోదు చేయండి',
    mobileNumber: 'మొబైల్ నంబర్ *',
    mobilePh: '+91 98765 43210',
    emailAddress: 'ఇమెయిల్ చిరునామా *',
    emailPh: 'you@example.com',
    city: 'నగరం / జిల్లా *',
    cityPh: 'ఉదా., హైదరాబాద్ లేదా వరంగల్',
    state: 'రాష్ట్రం *',
    statePh: 'ఉదా., తెలంగాణ',
    preferredLanguage: 'ప్రాధాన్య భాష *',
    privacyNote:
      'గోప్యత & భద్రత: ఆధార్ లేదా ఇతర సున్నితమైన గుర్తింపు పత్రాలు అవసరం లేదు. మీ వివరాలు సురక్షితంగా ఉంటాయి మరియు మీకు, అధికారిత సమన్వయకర్తలకు మాత్రమే కనిపిస్తాయి.',
    assistanceSection: '2. సహాయ వివరాలు',
    assistanceType: 'అవసరమైన సహాయం రకం *',
    peopleCount: 'సహాయం అవసరమైన వ్యక్తుల సంఖ్య *',
    problemLabel: 'మీ సమస్యను సంక్షిప్తంగా వివరించండి *',
    problemPh:
      'తెలుగు, ఇంగ్లీష్ లేదా ఏ భాషలోనైనా వ్రాయండి — ఎవరికి, ఎలాంటి సహాయం అవసరమో వివరించండి...',
    urgencyLabel: 'మీ అభ్యర్థన ఎంత అత్యవసరం? *',
    additionalInfo: 'అదనపు సమాచారం (ఐచ్ఛికం)',
    additionalInfoPh:
      'ఆరోగ్య పరిస్థితి, సమీప గుర్తు, లేదా సంప్రదించడానికి అనుకూల సమయం వంటి అదనపు వివరాలు...',
    analyzeBtn: 'AI అవసర అంచనాను ప్రారంభించండి',
    analyzingBtn: 'AI విశ్లేషిస్తోంది...',
    submitBtn: 'సహాయ అభ్యర్థనను సమర్పించండి',
    submittingBtn: 'సమర్పించబడుతోంది...',
    signInSubmitBtn: 'సమర్పించడానికి సైన్ ఇన్ చేయండి',
    previewTitle: 'AI అవసర అంచనా & ధృవీకరించిన సంస్థలు',
    previewBody:
      'మీ సమస్యను వివరించి "AI అవసర అంచనాను ప్రారంభించండి" పై క్లిక్ చేయండి. AI మీ భాషను గుర్తించి తదుపరి ప్రశ్నలను అందిస్తుంది మరియు సమీపంలోని ధృవీకరించిన సంస్థలను చూపుతుంది.',
    assessmentTitle: 'AI విశ్లేషణ ఫలితం',
    detectedLanguage: 'గుర్తించిన భాష',
    confidence: 'ఖచ్చితత్వం',
    requestTitleLabel: 'అభ్యర్థన శీర్షిక',
    classifiedCategory: 'గుర్తించిన వర్గం',
    urgencyAssessment: 'అత్యవసర స్థాయి',
    aiSummaryTitle: 'AI సారాంశం',
    urgencyRationale: 'అత్యవసర కారణం:',
    missingInfoTitle: 'లోపించిన వివరాలు',
    followUpTitle: 'తదుపరి ప్రశ్నలు (సమాధానం ఇచ్చి అంచనాను నవీకరించండి)',
    followUpHint:
      'దిగువ ప్రశ్నలకు సమాధానాలు వ్రాసి "అంచనాను నవీకరించండి" పై క్లిక్ చేయండి.',
    answerPlaceholder: 'మీ సమాధానాన్ని ఇక్కడ వ్రాయండి...',
    updateAssessmentBtn: 'సమాధానాలతో అంచనాను నవీకరించండి',
    updatingBtn: 'నవీకరించబడుతోంది...',
    matchedOrgsTitle: 'సిఫార్సు చేసిన ధృవీకరించిన సంస్థలు',
    exploreMore: 'పూర్తి సిఫార్సులను చూడండి →',
    successTitle: 'సహాయ అభ్యర్థన విజయవంతంగా సమర్పించబడింది!',
    successBodyPrefix: 'మీ ప్రత్యేక అభ్యర్థన ID:',
    successPendingNotice:
      'ప్రస్తుత స్థితి: Pending — అధికారిత అడ్మిన్ సమీక్షించే వరకు మీ అభ్యర్థన Pending లో ఉంటుంది.',
    redirectingText: 'అభ్యర్థన ట్రాకింగ్ పేజీకి మళ్ళిస్తోంది...',
    goTrackingNow: 'ఇప్పుడే ట్రాకింగ్ పేజీకి వెళ్ళండి',
  },
};

function parseCityState(locationText?: string | null): {
  city: string;
  state: string;
} {
  if (!locationText) return { city: '', state: '' };
  const parts = locationText
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { city: '', state: '' };
  if (parts.length === 1) return { city: parts[0], state: '' };
  return {
    city: parts.slice(0, -1).join(', '),
    state: parts[parts.length - 1],
  };
}

export const AssessmentPage: React.FC = () => {
  const { user, categories, languages, selectedLanguage } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialCategory = searchParams.get('category') || 'medical-assistance';

  // Section 1: Personal Information
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState(
    selectedLanguage || 'en',
  );

  // Track fields edited manually so async user profile load doesn't overwrite user input
  const editedFieldsRef = useRef<Set<string>>(new Set());
  const markEdited = (field: string) => {
    editedFieldsRef.current.add(field);
  };

  // Section 2: Assistance Details
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [peopleCount, setPeopleCount] = useState<number>(1);
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<
    'low' | 'medium' | 'high' | 'critical'
  >('medium');
  const [additionalInfo, setAdditionalInfo] = useState('');

  // Section 3: AI Assessment & Follow-up Q&A
  const [title, setTitle] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [updatingAssessment, setUpdatingAssessment] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [assessment, setAssessment] = useState<AssessmentOutput | null>(null);
  const [followUpAnswersMap, setFollowUpAnswersMap] = useState<
    Record<string, string>
  >({});
  const [answeredHistory, setAnsweredHistory] = useState<FollowUpEntry[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(
    null,
  );
  const [recommendations, setRecommendations] = useState<RecommendationMatch[]>(
    [],
  );
  const [error, setError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<{
    referenceCode: string;
    status: string;
  } | null>(null);

  // Restore draft after returning from /login if any
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Record<string, unknown>;
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      if (typeof draft.fullName === 'string' && draft.fullName) {
        setFullName(draft.fullName);
        markEdited('fullName');
      }
      if (typeof draft.mobileNumber === 'string' && draft.mobileNumber) {
        setMobileNumber(draft.mobileNumber);
        markEdited('mobileNumber');
      }
      if (typeof draft.email === 'string' && draft.email) {
        setEmail(draft.email);
        markEdited('email');
      }
      if (typeof draft.city === 'string' && draft.city) {
        setCity(draft.city);
        markEdited('city');
      }
      if (typeof draft.stateName === 'string' && draft.stateName) {
        setStateName(draft.stateName);
        markEdited('stateName');
      }
      if (
        typeof draft.preferredLanguage === 'string' &&
        draft.preferredLanguage
      ) {
        setPreferredLanguage(draft.preferredLanguage);
        markEdited('preferredLanguage');
      }
      if (
        typeof draft.selectedCategory === 'string' &&
        draft.selectedCategory
      ) {
        setSelectedCategory(draft.selectedCategory);
      }
      if (typeof draft.peopleCount === 'number' && draft.peopleCount >= 1) {
        setPeopleCount(draft.peopleCount);
      }
      if (typeof draft.description === 'string') {
        setDescription(draft.description);
      }
      if (
        draft.urgency === 'low' ||
        draft.urgency === 'medium' ||
        draft.urgency === 'high' ||
        draft.urgency === 'critical'
      ) {
        setUrgency(draft.urgency);
      }
      if (typeof draft.additionalInfo === 'string') {
        setAdditionalInfo(draft.additionalInfo);
      }
    } catch {
      // Ignore malformed draft
    }
  }, []);

  // Auto-prefill from logged-in user's profile whenever available
  useEffect(() => {
    if (!user) return;
    if (!editedFieldsRef.current.has('fullName') && user.fullName) {
      setFullName(user.fullName);
    }
    if (!editedFieldsRef.current.has('mobileNumber') && user.phone) {
      setMobileNumber(user.phone);
    }
    if (!editedFieldsRef.current.has('email') && user.email) {
      setEmail(user.email);
    }
    if (user.location) {
      const parsed = parseCityState(user.location);
      if (!editedFieldsRef.current.has('city') && parsed.city) {
        setCity(parsed.city);
      }
      if (!editedFieldsRef.current.has('stateName') && parsed.state) {
        setStateName(parsed.state);
      }
    }
    if (
      !editedFieldsRef.current.has('preferredLanguage') &&
      user.preferredLanguage
    ) {
      setPreferredLanguage(user.preferredLanguage);
    }
  }, [user]);

  const isTeluguUI =
    preferredLanguage === 'te' ||
    (!editedFieldsRef.current.has('preferredLanguage') &&
      selectedLanguage === 'te');
  const t = isTeluguUI ? COPY.te : COPY.en;

  const urgencyOption = useMemo(
    () =>
      URGENCY_OPTIONS.find((u) => u.value === urgency) || URGENCY_OPTIONS[2],
    [urgency],
  );

  const runAssessmentRequest = async (isFollowUpUpdate: boolean) => {
    setError(null);
    if (!description.trim() || description.trim().length < 10) {
      setError(
        isTeluguUI
          ? 'దయచేసి మీ సమస్యను కనీసం 10 అక్షరాలలో వివరించండి.'
          : 'Please describe your problem in at least 10 characters before running AI assessment.',
      );
      return;
    }

    if (isFollowUpUpdate) {
      setUpdatingAssessment(true);
    } else {
      setAnalyzing(true);
    }

    // Collect previously answered Q&As + newly typed answers
    const newlyAnswered: FollowUpEntry[] = (assessment?.followUpQuestions ?? [])
      .map((q) => ({
        question: q,
        answer: (followUpAnswersMap[q] || '').trim(),
      }))
      .filter((entry) => entry.answer.length > 0);

    const combinedAnswers = isFollowUpUpdate
      ? [...answeredHistory, ...newlyAnswered]
      : answeredHistory;

    try {
      const res = await authFetch('/api/ai/assess', {
        method: 'POST',
        body: JSON.stringify({
          description: description.trim(),
          preferredLanguageCode: preferredLanguage,
          city: city.trim(),
          state: stateName.trim(),
          location: [city.trim(), stateName.trim()].filter(Boolean).join(', '),
          categorySlug: selectedCategory,
          peopleCount,
          urgencyLabel: `${urgencyOption.en} (${urgency})`,
          additionalInfo: additionalInfo.trim(),
          followUpAnswers: combinedAnswers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed.');

      const result = data.assessment as AssessmentOutput;
      setAssessment(result);
      setDuplicateWarning(data.duplicateWarning ?? null);
      setRecommendations(data.recommendations ?? []);
      setSelectedCategory(result.categorySlug);
      setTitle(result.title);
      setUrgency(result.urgency);

      if (isFollowUpUpdate) {
        setAnsweredHistory(combinedAnswers);
        setFollowUpAnswersMap({});
      }

      if (
        !city.trim() &&
        result.extractedFields.locationMentioned &&
        !/not provided/i.test(result.extractedFields.locationMentioned)
      ) {
        const parsed = parseCityState(result.extractedFields.locationMentioned);
        if (parsed.city) setCity(parsed.city);
        if (parsed.state && !stateName.trim()) setStateName(parsed.state);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to analyze description.',
      );
    } finally {
      setAnalyzing(false);
      setUpdatingAssessment(false);
    }
  };

  const validateFormForSubmission = (): string | null => {
    if (!fullName.trim() || fullName.trim().length < 2) {
      return isTeluguUI
        ? 'దయచేసి మీ పూర్తి పేరును నమోదు చేయండి.'
        : 'Please enter your Full Name.';
    }
    const phoneDigits = mobileNumber.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      return isTeluguUI
        ? 'దయచేసి చెల్లుబాటు అయ్యే మొబైల్ నంబర్‌ను నమోదు చేయండి.'
        : 'Please enter a valid Mobile Number.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return isTeluguUI
        ? 'దయచేసి చెల్లుబాటు అయ్యే ఇమెయిల్ చిరునామాను నమోదు చేయండి.'
        : 'Please enter a valid Email Address.';
    }
    if (!city.trim()) {
      return isTeluguUI
        ? 'దయచేసి మీ నగరం / జిల్లా పేరును నమోదు చేయండి.'
        : 'Please enter your City / District.';
    }
    if (!stateName.trim()) {
      return isTeluguUI
        ? 'దయచేసి మీ రాష్ట్రం పేరును నమోదు చేయండి.'
        : 'Please enter your State.';
    }
    if (!selectedCategory) {
      return isTeluguUI
        ? 'దయచేసి అవసరమైన సహాయం రకాన్ని ఎంచుకోండి.'
        : 'Please select the Type of Assistance Required.';
    }
    if (!Number.isFinite(peopleCount) || peopleCount < 1) {
      return isTeluguUI
        ? 'సహాయం అవసరమైన వ్యక్తుల సంఖ్య కనీసం 1 ఉండాలి.'
        : 'Number of people requiring help must be at least 1.';
    }
    if (!description.trim() || description.trim().length < 10) {
      return isTeluguUI
        ? 'దయచేసి మీ సమస్యను కనీసం 10 అక్షరాలలో వివరించండి.'
        : 'Please describe your problem in at least 10 characters.';
    }
    return null;
  };

  const handleSubmitRequest = async () => {
    const validationErr = validateFormForSubmission();
    if (validationErr) {
      setError(validationErr);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!user) {
      try {
        sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({
            fullName,
            mobileNumber,
            email,
            city,
            stateName,
            preferredLanguage,
            selectedCategory,
            peopleCount,
            description,
            urgency,
            additionalInfo,
          }),
        );
      } catch {
        // Ignore storage quota issues
      }
      navigate('/login?next=/assessment');
      return;
    }

    setError(null);
    setSubmitting(true);

    const catObj = CATEGORY_OPTIONS.find((c) => c.slug === selectedCategory);
    const pendingAnswers: FollowUpEntry[] = (
      assessment?.followUpQuestions ?? []
    )
      .map((q) => ({
        question: q,
        answer: (followUpAnswersMap[q] || '').trim(),
      }))
      .filter((entry) => entry.answer.length > 0);
    const allFollowUpAnswers = [...answeredHistory, ...pendingAnswers];

    const fallbackTitle = `${catObj?.en || selectedCategory.replace(/-/g, ' ')} — ${city.trim()}`;

    try {
      const res = await authFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobileNumber: mobileNumber.trim(),
          email: email.trim(),
          city: city.trim(),
          state: stateName.trim(),
          location: `${city.trim()}, ${stateName.trim()}`,
          preferredLanguage,
          categorySlug: selectedCategory,
          peopleCount: Math.floor(peopleCount),
          title: title.trim() || assessment?.title || fallbackTitle,
          description: assessment?.structuredSummary || description.trim(),
          originalLanguage:
            assessment?.detectedLanguageCode || preferredLanguage,
          originalMessage: description.trim(),
          urgency,
          additionalInfo: additionalInfo.trim(),
          missingFields: assessment?.missingInformation ?? [],
          structuredData: {
            ...(assessment?.extractedFields ?? {}),
            detectedLanguage: assessment?.detectedLanguageName ?? null,
            followUpAnswers: allFollowUpAnswers,
          },
          aiConfidence: assessment?.confidence ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit request.');

      const refCode = data.request.referenceCode as string;
      const reqStatus = (data.request.status as string) || 'Pending';
      setSubmittedRequest({ referenceCode: refCode, status: reqStatus });

      window.setTimeout(() => {
        navigate(`/tracking?new=${encodeURIComponent(refCode)}`);
      }, 1500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit assistance request.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-semibold text-indigo-600">{t.eyebrow}</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            {t.heading}
          </h1>
          <p className="text-sm text-slate-600">{t.subheading}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            markEdited('preferredLanguage');
            setPreferredLanguage(isTeluguUI ? 'en' : 'te');
          }}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
        >
          <Languages className="h-4 w-4 text-indigo-600" />
          {isTeluguUI ? 'Switch Form to English' : 'తెలుగులో చూడండి (Telugu)'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {submittedRequest && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6 space-y-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-emerald-950">
                {t.successTitle}
              </h2>
              <p className="text-sm text-emerald-900">
                {t.successBodyPrefix}{' '}
                <strong className="font-mono text-base font-bold text-emerald-950">
                  {submittedRequest.referenceCode}
                </strong>
                .
              </p>
              <p className="text-xs font-medium text-emerald-800">
                {t.successPendingNotice}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 pl-9 text-xs text-emerald-800">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{t.redirectingText}</span>
            <Link
              to={`/tracking?new=${encodeURIComponent(submittedRequest.referenceCode)}`}
              className="font-semibold underline text-emerald-950"
            >
              {t.goTrackingNow}
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Complete User Details + Assistance Details Form */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Personal Information */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-indigo-600" />
                {t.personalSection}
              </h2>
              {user && (
                <span className="text-xs text-indigo-700 font-medium">
                  {t.prefillNote}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.fullName}
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => {
                    markEdited('fullName');
                    setFullName(e.target.value);
                  }}
                  placeholder={t.fullNamePh}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.mobileNumber}
                </label>
                <input
                  type="tel"
                  required
                  value={mobileNumber}
                  onChange={(e) => {
                    markEdited('mobileNumber');
                    setMobileNumber(e.target.value);
                  }}
                  placeholder={t.mobilePh}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.emailAddress}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    markEdited('email');
                    setEmail(e.target.value);
                  }}
                  placeholder={t.emailPh}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.preferredLanguage}
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => {
                    markEdited('preferredLanguage');
                    setPreferredLanguage(e.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName} ({l.name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.city}
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => {
                    markEdited('city');
                    setCity(e.target.value);
                  }}
                  placeholder={t.cityPh}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.state}
                </label>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => {
                    markEdited('stateName');
                    setStateName(e.target.value);
                  }}
                  placeholder={t.statePh}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-600 flex items-start gap-2">
              <Lock className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              <span>{t.privacyNote}</span>
            </div>
          </section>

          {/* 2. Assistance Details */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {t.assistanceSection}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.assistanceType}
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {isTeluguUI ? `${c.te} (${c.en})` : c.en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.peopleCount}
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={peopleCount}
                  onChange={(e) =>
                    setPeopleCount(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.problemLabel}
              </label>
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.problemPh}
                className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                {t.urgencyLabel}
              </label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {URGENCY_OPTIONS.map((opt) => {
                  const active = urgency === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setUrgency(opt.value)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`text-xs font-semibold ${
                          active ? 'text-indigo-900' : 'text-slate-900'
                        }`}
                      >
                        {isTeluguUI ? opt.te : opt.en}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {isTeluguUI ? opt.hintTe : opt.hintEn}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.additionalInfo}
              </label>
              <textarea
                rows={2}
                value={additionalInfo}
                onChange={(e) => setAdditionalInfo(e.target.value)}
                placeholder={t.additionalInfoPh}
                className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row pt-1">
              <button
                type="button"
                disabled={analyzing || updatingAssessment}
                onClick={() => void runAssessmentRequest(false)}
                className="flex-1 rounded-xl bg-slate-900 py-3 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                {analyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {analyzing ? t.analyzingBtn : t.analyzeBtn}
              </button>

              <button
                type="button"
                disabled={submitting || Boolean(submittedRequest)}
                onClick={() => void handleSubmitRequest()}
                className="flex-1 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 px-4 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {submitting
                  ? t.submittingBtn
                  : user
                    ? t.submitBtn
                    : t.signInSubmitBtn}
              </button>
            </div>
          </section>
        </div>

        {/* Right Column: AI Need Assessment, Follow-Up Questions & Matched Verified Organisations */}
        <div className="lg:col-span-5 space-y-5">
          {!assessment ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
              <Sparkles className="mx-auto h-8 w-8 text-indigo-600" />
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {t.previewTitle}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t.previewBody}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {t.assessmentTitle}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t.detectedLanguage}:{' '}
                    <span className="font-semibold text-indigo-700">
                      {assessment.detectedLanguageName} (
                      {assessment.detectedLanguageCode.toUpperCase()})
                    </span>
                  </p>
                </div>
                <span className="font-mono text-xs text-indigo-700 font-semibold tabular-nums shrink-0">
                  {assessment.confidence}% {t.confidence}
                </span>
              </div>

              {duplicateWarning && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">
                      Duplicate Request Notice:{' '}
                    </span>
                    {duplicateWarning}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.requestTitleLabel}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.classifiedCategory}
                    </label>
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.urgencyAssessment}
                    </label>
                    <select
                      value={urgency}
                      onChange={(e) =>
                        setUrgency(
                          e.target.value as
                            | 'low'
                            | 'medium'
                            | 'high'
                            | 'critical',
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      {URGENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {isTeluguUI ? opt.te : opt.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 p-4 border border-slate-100 space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-900">
                    {t.aiSummaryTitle}
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    {assessment.structuredSummary}
                  </p>
                  <p className="text-slate-500">
                    {t.urgencyRationale} {assessment.urgencyReason}
                  </p>
                </div>

                {assessment.missingInformation.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800">
                      {t.missingInfoTitle}
                    </div>
                    <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                      {assessment.missingInformation.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {assessment.followUpQuestions.length > 0 && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                    <div>
                      <div className="text-xs font-semibold text-indigo-950">
                        {t.followUpTitle}
                      </div>
                      <p className="text-[11px] text-indigo-700 mt-0.5">
                        {t.followUpHint}
                      </p>
                    </div>
                    <div className="space-y-3">
                      {assessment.followUpQuestions.map((q) => (
                        <div key={q} className="space-y-1">
                          <label className="block text-xs font-medium text-slate-800">
                            {q}
                          </label>
                          <input
                            type="text"
                            value={followUpAnswersMap[q] ?? ''}
                            onChange={(e) =>
                              setFollowUpAnswersMap((prev) => ({
                                ...prev,
                                [q]: e.target.value,
                              }))
                            }
                            placeholder={t.answerPlaceholder}
                            className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={updatingAssessment || analyzing}
                      onClick={() => void runAssessmentRequest(true)}
                      className="w-full rounded-lg border border-indigo-300 bg-white py-2 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {updatingAssessment ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {updatingAssessment
                        ? t.updatingBtn
                        : t.updateAssessmentBtn}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={submitting || Boolean(submittedRequest)}
                onClick={() => void handleSubmitRequest()}
                className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 text-sm font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {submitting
                  ? t.submittingBtn
                  : user
                    ? t.submitBtn
                    : t.signInSubmitBtn}
              </button>
            </div>
          )}

          {recommendations.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {t.matchedOrgsTitle}
              </h3>
              <div className="space-y-2.5">
                {recommendations.slice(0, 4).map((rec) => (
                  <div
                    key={rec.organisation.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                      <span>{rec.organisation.name}</span>
                      <span className="font-mono text-indigo-700 tabular-nums shrink-0">
                        {rec.matchScore}%
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      {rec.organisation.isVerified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verified
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">
                          Community Listing
                        </span>
                      )}
                      <span>·</span>
                      <span>
                        {rec.organisation.city}, {rec.organisation.state}
                      </span>
                      {rec.organisation.phone && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <Phone className="h-3 w-3" />
                            {rec.organisation.phone}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-slate-500">{rec.reason}</p>
                  </div>
                ))}
              </div>
              <Link
                to="/recommendations"
                className="inline-block text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                {t.exploreMore}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
