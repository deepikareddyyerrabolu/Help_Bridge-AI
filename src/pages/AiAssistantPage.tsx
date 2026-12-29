import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authFetch } from '../lib/firebase';
import type { RecommendationMatch } from '../types';

interface ChatAssessment {
  reply: string;
  detectedLanguageCode: string;
  detectedLanguageName: string;
  identifiedNeed: string;
  categorySlug: string;
  urgency: 'low' | 'medium' | 'high' | 'critical';
  missingInformation: string[];
  followUpQuestions: string[];
  readyToSubmitRequest: boolean;
  suggestedRequestTitle: string;
  suggestedLocation: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  message: string;
  originalMessage: string;
  languageCode?: string;
  assessment?: ChatAssessment;
  createdAt?: string;
}

interface SpeechRecognitionResultItem {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<SpeechRecognitionResultItem> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export const AiAssistantPage: React.FC = () => {
  const { user, languages, categories, selectedLanguage, t } = useApp();
  const navigate = useNavigate();

  const [chatLanguage, setChatLanguage] = useState<string>('auto');
  const [sessionId] = useState<string>(() => `sess_${Date.now()}`);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [latestAssessment, setLatestAssessment] =
    useState<ChatAssessment | null>(null);
  const [recommendedOrgs, setRecommendedOrgs] = useState<RecommendationMatch[]>(
    [],
  );

  // Inline contact details for creating a trackable request directly from chat
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [requestLocation, setRequestLocation] = useState(user?.location || '');

  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (user?.phone && !contactPhone) setContactPhone(user.phone);
    if (user?.location && !requestLocation) setRequestLocation(user.location);
  }, [user, contactPhone, requestLocation]);

  useEffect(() => {
    if (latestAssessment?.suggestedLocation && !requestLocation) {
      setRequestLocation(latestAssessment.suggestedLocation);
    }
  }, [latestAssessment, requestLocation]);

  const activeLangObj = useMemo(() => {
    const code = chatLanguage === 'auto' ? selectedLanguage : chatLanguage;
    return languages.find((l) => l.code === code) ?? languages[0];
  }, [chatLanguage, selectedLanguage, languages]);

  const browserSpeechRecSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition,
    );

  const browserTtsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!user) return;
    setLoadingHistory(true);
    authFetch('/api/ai/history')
      .then((r) => (r.ok ? r.json() : { history: [] }))
      .then((data) => {
        if (Array.isArray(data.history) && data.history.length > 0) {
          const loaded: ChatMessage[] = data.history.map(
            (row: {
              id: number;
              role: 'user' | 'assistant';
              message: string;
              originalMessage: string;
              languageCode: string;
              assessmentPayload: ChatAssessment | null;
              createdAt: string;
            }) => ({
              id: String(row.id),
              role: row.role,
              message: row.message,
              originalMessage: row.originalMessage,
              languageCode: row.languageCode,
              assessment: row.assessmentPayload ?? undefined,
              createdAt: row.createdAt,
            }),
          );
          setMessages(loaded);
          const lastAssessed = [...loaded]
            .reverse()
            .find((m) => m.assessment);
          if (lastAssessed?.assessment) {
            setLatestAssessment(lastAssessed.assessment);
          }
        }
      })
      .catch(() => {
        // ignore history error
      })
      .finally(() => setLoadingHistory(false));
  }, [user]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const speakMessage = (msgId: string, text: string, langCode?: string) => {
    if (!browserTtsSupported) return;
    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langMeta = languages.find((l) => l.code === langCode) ?? activeLangObj;
    const targetBcp =
      langMeta?.bcp47 || (langCode === 'te' ? 'te-IN' : 'en-IN');
    utterance.lang = targetBcp;

    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === targetBcp.toLowerCase()) ||
      voices.find((v) =>
        v.lang.toLowerCase().startsWith((langCode || 'en').toLowerCase()),
      );
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;

    setError(null);
    setSubmitSuccess(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      message: content,
      originalMessage: content,
      languageCode: chatLanguage,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setSending(true);

    try {
      const res = await authFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          languageCode: chatLanguage,
          sessionId,
          history: messages.slice(-8).map((m) => ({
            role: m.role,
            message: m.message,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI Assistant could not respond.');
      }

      const assessment = data.assessment as ChatAssessment;
      const msgId = `a_${Date.now()}`;
      const aiMsg: ChatMessage = {
        id: msgId,
        role: 'assistant',
        message: assessment.reply,
        originalMessage: assessment.reply,
        languageCode: assessment.detectedLanguageCode,
        assessment,
      };

      setMessages((prev) => [...prev, aiMsg]);
      setLatestAssessment(assessment);
      setRecommendedOrgs(data.recommendedOrganisations ?? []);

      if (autoSpeak && browserTtsSupported) {
        speakMessage(msgId, assessment.reply, assessment.detectedLanguageCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = (forcedLangCode?: 'te' | 'en') => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      setInterimTranscript('');
      return;
    }

    if (forcedLangCode) {
      setChatLanguage(forcedLangCode);
    }

    const SpeechCtor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setError(
        'Voice input is not supported in this browser. Please type your message or use Chrome/Edge.',
      );
      return;
    }

    setError(null);
    setInterimTranscript('');
    const recognition = new SpeechCtor();
    if (forcedLangCode === 'te') {
      recognition.lang = 'te-IN';
    } else if (forcedLangCode === 'en') {
      recognition.lang = 'en-IN';
    } else {
      recognition.lang = activeLangObj?.bcp47 || 'en-IN';
    }
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const resItem = event.results[i];
        const txt = resItem[0]?.transcript ?? '';
        if (resItem.isFinal) {
          finalChunk += `${txt} `;
        } else {
          interim += txt;
        }
      }
      setInterimTranscript(interim.trim());
      if (finalChunk.trim()) {
        setInput((prev) =>
          prev ? `${prev} ${finalChunk.trim()}` : finalChunk.trim(),
        );
      }
    };
    recognition.onerror = (ev) => {
      setListening(false);
      setInterimTranscript('');
      if (ev.error !== 'no-speech') {
        setError(`Voice input notice: ${ev.error}`);
      }
    };
    recognition.onend = () => {
      setListening(false);
      setInterimTranscript('');
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const handleCreateRequestFromChat = async () => {
    if (!latestAssessment) return;
    if (!user) {
      navigate('/login?next=/ai-assistant');
      return;
    }

    const phoneClean = contactPhone.trim();
    const locClean = (requestLocation || latestAssessment.suggestedLocation || '').trim();
    if (phoneClean.replace(/\D/g, '').length < 7) {
      setError('Please enter a valid contact mobile number in the assessment panel before creating your request.');
      return;
    }
    if (locClean.length < 2) {
      setError('Please enter your City / District in the assessment panel before creating your request.');
      return;
    }

    setSubmittingRequest(true);
    setError(null);

    try {
      const userMessages = messages
        .filter((m) => m.role === 'user')
        .map((m) => m.originalMessage)
        .join('\n');

      const res = await authFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          fullName: user.fullName,
          email: user.email,
          mobileNumber: phoneClean,
          categorySlug: latestAssessment.categorySlug,
          title:
            latestAssessment.suggestedRequestTitle ||
            latestAssessment.identifiedNeed,
          description: latestAssessment.identifiedNeed,
          originalLanguage: latestAssessment.detectedLanguageCode || 'en',
          originalMessage: userMessages || latestAssessment.identifiedNeed,
          urgency: latestAssessment.urgency,
          location: locClean,
          contactPhone: phoneClean,
          missingFields: latestAssessment.missingInformation,
          structuredData: {
            source: 'ai-chatbot',
            followUpQuestions: latestAssessment.followUpQuestions,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create request.');
      setSubmitSuccess(
        `Request ${data.request.referenceCode} created (Pending) and matched with verified organisations.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to create assistance request.',
      );
    } finally {
      setSubmittingRequest(false);
    }
  };

  const categoryLabel =
    categories.find((c) => c.slug === latestAssessment?.categorySlug)?.name ||
    latestAssessment?.categorySlug;

  const isEmergencyAssessment =
    latestAssessment?.urgency === 'critical' ||
    latestAssessment?.categorySlug === 'emergency-assistance';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">
            Telugu, English &amp; Multilingual Voice AI Assistant
          </h1>
          <p className="text-sm text-slate-600">
            Speak or type in Telugu (తెలుగు), English, or any of 23 languages.
            Original messages are preserved and assessed with verified NGO matches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Telugu & English Voice Mode Buttons */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            {[
              { code: 'auto', label: 'Auto' },
              { code: 'en', label: 'English' },
              { code: 'te', label: 'తెలుగు' },
            ].map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setChatLanguage(item.code)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  chatLanguage === item.code
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Chatbot Language"
            value={chatLanguage}
            onChange={(e) => setChatLanguage(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="auto">Auto-Detect Language</option>
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>

          <Link
            to="/assessment"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Structured Form
          </Link>
        </div>
      </div>

      {/* Voice & Speech Support Indicator */}
      {activeLangObj && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-semibold text-slate-900">
              Active Voice Profile:{' '}
              {chatLanguage === 'auto'
                ? `Auto-Detect (Mic: ${activeLangObj.name})`
                : `${activeLangObj.nativeName} (${activeLangObj.name})`}
            </span>
            <span>
              Voice Input:{' '}
              {browserSpeechRecSupported && activeLangObj.voiceInputSupported
                ? 'Supported'
                : 'Text recommended in this browser/language'}
            </span>
            {browserTtsSupported && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => setAutoSpeak(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Auto-speak AI replies
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {browserSpeechRecSupported && (
              <>
                <button
                  type="button"
                  onClick={() => toggleVoiceInput('te')}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Speak తెలుగు
                </button>
                <button
                  type="button"
                  onClick={() => toggleVoiceInput('en')}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Speak English
                </button>
              </>
            )}
            {!user && (
              <Link
                to="/login?next=/ai-assistant"
                className="font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Sign in to save history →
              </Link>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
        >
          {error}
        </div>
      )}
      {submitSuccess && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
          <span className="font-medium">{submitSuccess}</span>
          <Link
            to="/tracking"
            className="font-semibold underline hover:text-emerald-950"
          >
            Track Request →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chat Column */}
        <div className="lg:col-span-7 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden h-[620px]">
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50"
          >
            {loadingHistory ? (
              <div className="flex items-center justify-center h-full text-sm text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading your conversation history...
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center px-4 space-y-4">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-50 to-violet-100 flex items-center justify-center text-indigo-600">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    How can HelpBridge AI assist you today?
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Write or speak in Telugu, English, Hindi, Tamil, or any of
                    23 languages. Try one of these examples:
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(
                        'నాకు చదువుకోవడానికి మరియు ఆహార సహాయానికి సహాయం కావాలి. హైదరాబాద్‌లో ఉన్నాను.',
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer"
                  >
                    నాకు చదువు &amp; ఆహార సహాయం కావాలి (Telugu)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(
                        'मुझे अपने परिवार के लिए राशन और मेडिकल मदद की जरूरत है।',
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer"
                  >
                    राशन और मेडिकल मदद (Hindi)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(
                        'I need urgent medical support and temporary shelter in Hyderabad.',
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer"
                  >
                    Medical &amp; Shelter Support (English)
                  </button>
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.message}</p>
                    {m.role === 'assistant' && browserTtsSupported && (
                      <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
                        <span>
                          {m.assessment?.detectedLanguageName || 'Assistant'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            speakMessage(m.id, m.message, m.languageCode)
                          }
                          className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                        >
                          {speakingId === m.id ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5" />
                              Listen
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-start">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                  Understanding need and assessing verified support options...
                </div>
              </div>
            )}
          </div>

          {listening && interimTranscript && (
            <div className="border-t border-indigo-100 bg-indigo-50/70 px-4 py-2 text-xs text-indigo-900">
              <span className="font-semibold">Hearing: </span>
              {interimTranscript}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="border-t border-slate-200 bg-white p-3 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => toggleVoiceInput()}
              title={listening ? 'Stop Voice Input' : 'Start Voice Input'}
              aria-label={listening ? 'Stop Voice Input' : 'Start Voice Input'}
              className={`h-11 w-11 shrink-0 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                listening
                  ? 'border-red-300 bg-red-50 text-red-600'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? `Listening (${activeLangObj?.nativeName || 'Voice'})... speak now`
                  : 'Type or speak in Telugu, English, or any language...'
              }
              className="h-11 flex-1 rounded-xl border border-slate-200 px-3.5 text-sm focus:border-indigo-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="h-11 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              {t.btnSend}
            </button>
          </form>
        </div>

        {/* Live AI Need Assessment & Recommendations Side Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Live Need Assessment
            </h2>

            {!latestAssessment ? (
              <p className="text-sm text-slate-500">
                Start chatting on the left. HelpBridge AI will automatically
                detect your language, classify your need, highlight missing
                details, and recommend verified organisations.
              </p>
            ) : (
              <div className="space-y-4 text-sm">
                {isEmergencyAssessment && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Emergency Guidance:</strong> If you or someone
                      with you is in immediate danger, call{' '}
                      <strong>112</strong> (National Emergency),{' '}
                      <strong>108</strong> (Medical), or{' '}
                      <strong>7827170170</strong> (Women Helpline) immediately.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                  <div>
                    <div className="text-xs text-slate-500">Category</div>
                    <div className="font-semibold text-slate-900">
                      {categoryLabel}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Urgency</div>
                    <div className="font-semibold capitalize text-indigo-700">
                      {latestAssessment.urgency}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">
                      Detected Language
                    </div>
                    <div className="font-medium text-slate-800">
                      {latestAssessment.detectedLanguageName}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Location</div>
                    <div className="font-medium text-slate-800">
                      {latestAssessment.suggestedLocation || 'Not specified yet'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1">
                    Identified Need
                  </div>
                  <p className="text-slate-700">
                    {latestAssessment.identifiedNeed}
                  </p>
                </div>

                {latestAssessment.missingInformation.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
                    <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Missing Details Helpful for Referral
                    </div>
                    <ul className="list-disc pl-4 text-xs text-amber-900 space-y-1">
                      {latestAssessment.missingInformation.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {latestAssessment.followUpQuestions.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Suggested Follow-Up Questions
                    </div>
                    <div className="space-y-1.5">
                      {latestAssessment.followUpQuestions.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setInput(q)}
                          className="w-full min-h-[40px] text-left rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {user && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Mobile Number *
                      </label>
                      <input
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        City / District *
                      </label>
                      <input
                        type="text"
                        value={requestLocation}
                        onChange={(e) => setRequestLocation(e.target.value)}
                        placeholder="e.g., Hyderabad, Telangana"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={submittingRequest}
                  onClick={() => void handleCreateRequestFromChat()}
                  className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-3 text-xs font-semibold text-white hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submittingRequest ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {user
                    ? 'Create Trackable Request from Chat'
                    : 'Sign In to Submit Request'}
                </button>
              </div>
            )}
          </div>

          {recommendedOrgs.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Verified Recommended Organisations
                </h3>
                <Link
                  to="/recommendations"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  See all →
                </Link>
              </div>
              <div className="space-y-3">
                {recommendedOrgs.map((rec) => (
                  <div
                    key={rec.organisation.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900">
                        {rec.organisation.name}
                      </div>
                      <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums shrink-0">
                        {rec.matchScore}% match
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified NGO
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rec.organisation.city}, {rec.organisation.state}
                      </span>
                      {typeof rec.organisation.averageRating === 'number' &&
                        rec.organisation.averageRating > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-mono text-amber-700">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              {rec.organisation.averageRating}
                            </span>
                          </>
                        )}
                    </div>
                    <p className="text-xs text-slate-500">{rec.reason}</p>
                    <div className="text-xs font-medium text-slate-800">
                      Contact: {rec.organisation.phone}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
