import { GoogleGenAI } from '@google/genai';

const CATEGORY_SLUGS = [
  'medical-assistance',
  'food-assistance',
  'education-support',
  'employment-opportunities',
  'women-safety-support',
  'shelter-and-housing',
  'financial-assistance',
  'emergency-assistance',
] as const;

export interface ChatTurn {
  role: 'user' | 'assistant';
  message: string;
}

export interface ChatAssessmentResult {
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

export interface FollowUpAnswerInput {
  question: string;
  answer: string;
}

export interface NeedAssessmentResult {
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
    peopleCountMentioned: string;
  };
  confidence: number;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

type NonStreamingModelInteractionParams = Omit<
  Extract<
    Parameters<GoogleGenAI['interactions']['create']>[0],
    { model: string }
  >,
  'model' | 'stream'
> & { stream?: false };

async function createInteractionWithResilience(
  ai: GoogleGenAI,
  params: NonStreamingModelInteractionParams,
) {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', delayMs: 0 },
    { model: 'gemini-4-hydrogen', delayMs: 1200 },
    { model: 'gemini-3.5-flash-lite', delayMs: 400 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
    }
    try {
      return await ai.interactions.create({
        ...params,
        stream: false,
        model: attempt.model,
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.toLowerCase().includes('high demand') ||
        msg.toLowerCase().includes('unavailable');
      if (!isTransient) {
        throw err;
      }
    }
  }
  throw lastError;
}

export async function runMultilingualChat(params: {
  message: string;
  targetLanguageName: string;
  targetLanguageCode: string;
  autoDetect: boolean;
  history: ChatTurn[];
  userLocation?: string | null;
}): Promise<ChatAssessmentResult> {
  const ai = getAiClient();

  const historyContext = params.history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.message}`)
    .join('\n');

  const systemInstruction = `You are HelpBridge AI, an empathetic, multilingual social assistance coordinator.
Your mission: Understand people's social assistance needs, identify the right support category, detect missing details, ask concise helpful follow-up questions, and guide them to connect with verified NGOs and public support services.

Supported Categories (use exact slug):
- medical-assistance (Medical Assistance)
- food-assistance (Food Assistance)
- education-support (Education Support)
- employment-opportunities (Employment Opportunities)
- women-safety-support (Women Safety Support)
- shelter-and-housing (Shelter and Housing)
- financial-assistance (Financial Assistance)
- emergency-assistance (Emergency Assistance)

Language Rules:
- Supported Indian & global languages: Telugu (te), Hindi (hi), English (en), Tamil (ta), Kannada (kn), Malayalam (ml), Bengali (bn), Marathi (mr), Gujarati (gu), Punjabi (pa), Odia (or), Assamese (as), Urdu (ur), Sanskrit (sa), Kashmiri (ks), Konkani (kok), Manipuri (mni), Nepali (ne), Sindhi (sd), Dogri (doi), Bodo (brx), Santali (sat), Maithili (mai).
- ${
    params.autoDetect
      ? 'Automatically detect the language and script of the latest user message and respond naturally in THAT SAME language (using its native script, e.g., Telugu script for Telugu, Devanagari for Hindi/Marathi, etc.).'
      : `Respond naturally in ${params.targetLanguageName} (${params.targetLanguageCode}) using its native script.`
  }
- Also write "followUpQuestions" and "missingInformation" in the response language so the user can read them directly.
- Keep your "reply" warm, clear, respectful, and concise (2 to 4 sentences), ending with 1–2 practical follow-up questions if information is missing.
- Never invent fake NGO names or fake phone numbers in your reply; only reference real verified public helplines if critical emergency (e.g., 108 ambulance, 112 emergency, 7827170170 NCW women helpline).`;

  const prompt = `${
    historyContext ? `Previous conversation:\n${historyContext}\n\n` : ''
  }${
    params.userLocation ? `User known location: ${params.userLocation}\n` : ''
  }Latest user message: "${params.message}"`;

  const interaction = await createInteractionWithResilience(ai, {
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          detectedLanguageCode: { type: 'string' },
          detectedLanguageName: { type: 'string' },
          identifiedNeed: { type: 'string' },
          categorySlug: {
            type: 'string',
            enum: [...CATEGORY_SLUGS],
          },
          urgency: {
            type: 'string',
            enum: ['low', 'medium', 'high', 'critical'],
          },
          missingInformation: {
            type: 'array',
            items: { type: 'string' },
          },
          followUpQuestions: {
            type: 'array',
            items: { type: 'string' },
          },
          readyToSubmitRequest: { type: 'boolean' },
          suggestedRequestTitle: { type: 'string' },
          suggestedLocation: { type: 'string' },
        },
        required: [
          'reply',
          'detectedLanguageCode',
          'detectedLanguageName',
          'identifiedNeed',
          'categorySlug',
          'urgency',
          'missingInformation',
          'followUpQuestions',
          'readyToSubmitRequest',
          'suggestedRequestTitle',
          'suggestedLocation',
        ],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  return JSON.parse(rawText) as ChatAssessmentResult;
}

export async function runNeedAssessment(params: {
  description: string;
  preferredLanguageName: string;
  preferredLanguageCode: string;
  location?: string;
  selectedCategorySlug?: string;
  peopleCount?: number;
  urgencyLabel?: string;
  additionalInfo?: string;
  followUpAnswers?: FollowUpAnswerInput[];
}): Promise<NeedAssessmentResult> {
  const ai = getAiClient();

  const answeredContext =
    params.followUpAnswers && params.followUpAnswers.length > 0
      ? params.followUpAnswers
          .filter((qa) => qa.answer.trim().length > 0)
          .map((qa, idx) => `Q${idx + 1}: ${qa.question}\nA${idx + 1}: ${qa.answer}`)
          .join('\n\n')
      : '';

  const systemInstruction = `You are HelpBridge AI's Intelligent Need Assessment engine.
Your tasks:
1. Automatically detect the language and script of the user's "Problem description" and return "detectedLanguageCode" (ISO/BCP code such as "en", "te", "hi", "ta", "kn", "ml", "bn", "mr", etc.) and "detectedLanguageName" (e.g., "English", "Telugu", "Hindi").
2. Identify the best assistance categorySlug from: ${CATEGORY_SLUGS.join(', ')}. Consider both the description and any selected category hint.
3. Assess true urgency ("low" | "medium" | "high" | "critical") considering the user's stated urgency ("${params.urgencyLabel || 'Not specified'}"), description, and number of affected people.
4. Identify genuinely missing practical details needed for NGO/coordinator triage (never ask for Aadhaar, PAN, passport, or sensitive identity documents!).
5. Write "missingInformation" and "followUpQuestions" in the user's preferred language: ${params.preferredLanguageName} (${params.preferredLanguageCode}) using its native script (e.g., Telugu script if Telugu is preferred, English if English is preferred).
6. Keep "title", "structuredSummary", and "urgencyReason" clear and concise in English (or bilingual clarity) for caseworkers and tracking.
7. If the user has provided answers to previous follow-up questions, incorporate every answered detail into "structuredSummary", update "extractedFields" and "confidence", remove resolved items from "missingInformation", and only include remaining unanswered follow-up questions (0 to 3 questions max; return empty array [] if sufficient information has been collected).`;

  const inputPrompt = [
    `Problem description: "${params.description}"`,
    `User preferred language for questions: ${params.preferredLanguageName} (${params.preferredLanguageCode})`,
    `Location provided: "${params.location || 'Not provided'}"`,
    `User selected assistance type: "${params.selectedCategorySlug || 'Not specified'}"`,
    `Number of people requiring help: ${params.peopleCount || 1}`,
    `User stated urgency: "${params.urgencyLabel || 'Not specified'}"`,
    params.additionalInfo
      ? `Additional information provided: "${params.additionalInfo}"`
      : null,
    answeredContext
      ? `\nFollow-up questions already answered by user:\n${answeredContext}`
      : null,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithResilience(ai, {
    input: inputPrompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          detectedLanguageCode: { type: 'string' },
          detectedLanguageName: { type: 'string' },
          categorySlug: { type: 'string', enum: [...CATEGORY_SLUGS] },
          categoryName: { type: 'string' },
          title: { type: 'string' },
          structuredSummary: { type: 'string' },
          urgency: {
            type: 'string',
            enum: ['low', 'medium', 'high', 'critical'],
          },
          urgencyReason: { type: 'string' },
          missingInformation: { type: 'array', items: { type: 'string' } },
          followUpQuestions: { type: 'array', items: { type: 'string' } },
          extractedFields: {
            type: 'object',
            properties: {
              targetBeneficiary: { type: 'string' },
              primaryNeed: { type: 'string' },
              locationMentioned: { type: 'string' },
              timeframe: { type: 'string' },
              peopleCountMentioned: { type: 'string' },
            },
            required: [
              'targetBeneficiary',
              'primaryNeed',
              'locationMentioned',
              'timeframe',
              'peopleCountMentioned',
            ],
          },
          confidence: { type: 'integer' },
        },
        required: [
          'detectedLanguageCode',
          'detectedLanguageName',
          'categorySlug',
          'categoryName',
          'title',
          'structuredSummary',
          'urgency',
          'urgencyReason',
          'missingInformation',
          'followUpQuestions',
          'extractedFields',
          'confidence',
        ],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty assessment.');
  }

  return JSON.parse(rawText) as NeedAssessmentResult;
}
