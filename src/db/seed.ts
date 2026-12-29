import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  assistanceCategories,
  governmentSchemes,
  organisations,
  supportedLanguages,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

const SEED_CATEGORIES = [
  {
    slug: 'medical-assistance',
    name: 'Medical Assistance',
    description:
      'Access subsidized hospital care, diagnostic tests, emergency medicines, maternal clinics, and specialist referrals.',
    iconName: 'HeartPulse',
    eligibilityNotes:
      'Open to individuals and families facing urgent medical expenses, chronic illness treatment, or lacking health insurance coverage.',
    requiredInfo: [
      'Patient age and primary medical condition',
      'Current city or district',
      'Urgency level or scheduled procedure date',
      'Preferred language for clinic coordination',
    ],
    responseSla: 'Within 2–6 hours',
    sortOrder: 1,
  },
  {
    slug: 'food-assistance',
    name: 'Food Assistance',
    description:
      'Connect with community kitchens, emergency ration kits, child nutrition programs, and daily meal distribution centers.',
    iconName: 'Utensils',
    eligibilityNotes:
      'Available immediately for households experiencing food insecurity, migrant workers, senior citizens, and single-parent families.',
    requiredInfo: [
      'Household size (adults and children)',
      'Delivery area or nearest landmark',
      'Dietary or infant nutrition requirements',
      'Contact phone number',
    ],
    responseSla: 'Within 2–4 hours',
    sortOrder: 2,
  },
  {
    slug: 'education-support',
    name: 'Education Support',
    description:
      'Find tuition scholarships, school supply kits, college fee waivers, digital learning tablets, and exam mentorship.',
    iconName: 'GraduationCap',
    eligibilityNotes:
      'Supports school and college students from low-income households, first-generation learners, and merit scholars.',
    requiredInfo: [
      'Education level (school, diploma, undergraduate, vocational)',
      'Institution name and location',
      'Specific support needed (fees, books, scholarship, device)',
      'Annual household income bracket',
    ],
    responseSla: 'Within 24–48 hours',
    sortOrder: 3,
  },
  {
    slug: 'employment-opportunities',
    name: 'Employment Opportunities',
    description:
      'Discover certified vocational training, local job placement drives, resume coaching, and micro-enterprise toolkits.',
    iconName: 'Briefcase',
    eligibilityNotes:
      'Designed for youth job seekers, displaced workers, women returning to the workforce, and skilled tradespeople.',
    requiredInfo: [
      'Highest education or trade qualification',
      'Preferred work sector or skill interest',
      'City or willingness to relocate',
      'Availability to start',
    ],
    responseSla: 'Within 24–72 hours',
    sortOrder: 4,
  },
  {
    slug: 'women-safety-support',
    name: 'Women Safety Support',
    description:
      'Confidential 24/7 crisis counseling, legal aid, safe transit shelters, and domestic violence protection services.',
    iconName: 'ShieldCheck',
    eligibilityNotes:
      'Confidential, priority assistance for any woman or girl facing harassment, domestic abuse, trafficking risk, or workplace safety threats.',
    requiredInfo: [
      'Safe contact method and preferred time to call',
      'Current location or safe landmark',
      'Immediate safety status (shelter, legal aid, or counseling)',
      'Any dependents accompanying you',
    ],
    responseSla: 'Immediate / Under 30 minutes',
    sortOrder: 5,
  },
  {
    slug: 'shelter-and-housing',
    name: 'Shelter and Housing',
    description:
      'Locate night shelters, transitional family housing, winter relief beds, and emergency rental eviction prevention.',
    iconName: 'Home',
    eligibilityNotes:
      'Prioritizes unhoused individuals, families displaced by eviction or disaster, and traveling patients seeking temporary lodging.',
    requiredInfo: [
      'Number of adults and children needing shelter',
      'Current city or transit hub',
      'Duration needed (overnight, short-term, transitional)',
      'Accessibility or medical needs',
    ],
    responseSla: 'Within 1–4 hours',
    sortOrder: 6,
  },
  {
    slug: 'financial-assistance',
    name: 'Financial Assistance',
    description:
      'Guidance on government welfare schemes, emergency micro-grants, utility relief, and interest-free livelihood loans.',
    iconName: 'Wallet',
    eligibilityNotes:
      'For families facing sudden income loss, medical debt, bereavement, or seeking direct benefit transfer scheme enrollment.',
    requiredInfo: [
      'Purpose of financial support',
      'Estimated amount or scheme category',
      'Existing ID/documentation status',
      'District and state of residence',
    ],
    responseSla: 'Within 24–48 hours',
    sortOrder: 7,
  },
  {
    slug: 'emergency-assistance',
    name: 'Emergency Assistance',
    description:
      'Rapid crisis coordination for floods, fires, medical trauma transport, missing persons, and urgent rescue referrals.',
    iconName: 'Siren',
    eligibilityNotes:
      'Active 24/7 for life-safety crises, natural disasters, acute medical emergencies, and stranded citizens.',
    requiredInfo: [
      'Exact location or landmark',
      'Nature of emergency and number of people affected',
      'Whether ambulance, police, or rescue is already contacted',
      'Live callback number',
    ],
    responseSla: 'Immediate / Under 15 minutes',
    sortOrder: 8,
  },
];

const SEED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', bcp47: 'en-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', bcp47: 'ml-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', bcp47: 'gu-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', bcp47: 'or-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', bcp47: 'as-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', bcp47: 'ur-IN', voiceInputSupported: true, ttsSupported: true },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्', bcp47: 'sa-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'ks', name: 'Kashmiri', nativeName: 'कॉशुर / کٲشُر', bcp47: 'ks-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'kok', name: 'Konkani', nativeName: 'कोंकणी', bcp47: 'kok-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'mni', name: 'Manipuri', nativeName: 'মৈতৈলোন্', bcp47: 'mni-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', bcp47: 'ne-NP', voiceInputSupported: true, ttsSupported: true },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', bcp47: 'sd-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी', bcp47: 'doi-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'brx', name: 'Bodo', nativeName: 'बड़ो', bcp47: 'brx-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'sat', name: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', bcp47: 'sat-IN', voiceInputSupported: false, ttsSupported: false },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली', bcp47: 'mai-IN', voiceInputSupported: false, ttsSupported: false },
];

const SEED_ORGANISATIONS = [
  {
    name: 'Indian Red Cross Society — National Headquarters',
    categorySlug: 'medical-assistance',
    description:
      'Humanitarian medical relief, blood bank services, mobile health clinics, and disaster first-aid response across India.',
    address: '1 Red Cross Road, Sansad Marg Area',
    city: 'New Delhi',
    state: 'Delhi',
    phone: '+91-11-23716441',
    email: 'contact@indianredcross.org',
    website: 'https://indianredcross.org',
    latitude: 28.6219,
    longitude: 77.2116,
    servicesOffered: ['Blood Bank', 'Emergency Medical Relief', 'First Aid', 'Disaster Response'],
    eligibilityCriteria: 'Open to all citizens needing blood support, emergency medical care, or disaster relief.',
    languagesSupported: ['en', 'hi', 'pa', 'ur'],
    isVerified: true,
    verificationNotes: 'Verified statutory humanitarian body (Act XV of 1920).',
  },
  {
    name: 'The Akshaya Patra Foundation',
    categorySlug: 'food-assistance',
    description:
      'Large-scale centralized kitchens providing nutritious mid-day meals for school children and emergency family ration kits.',
    address: 'No. 72, 3rd Floor, 3rd Main Road, 1st & 2nd Stage, Yeshwantpur Industrial Suburb',
    city: 'Bengaluru',
    state: 'Karnataka',
    phone: '+91-80-30143400',
    email: 'infodesk@akshayapatra.org',
    website: 'https://www.akshayapatra.org',
    latitude: 13.0285,
    longitude: 77.5462,
    servicesOffered: ['School Mid-Day Meals', 'Family Ration Kits', 'Disaster Feeding'],
    eligibilityCriteria: 'Government school students and vulnerable families during regional feeding drives.',
    languagesSupported: ['en', 'kn', 'hi', 'te', 'ta'],
    isVerified: true,
    verificationNotes: 'Verified registered public charitable trust.',
  },
  {
    name: 'Pratham Education Foundation',
    categorySlug: 'education-support',
    description:
      'Foundational literacy, bridge education for out-of-school children, digital learning, and youth vocational pathways.',
    address: 'Y.B. Chavan Centre, 4th Floor, Gen. J. Bhosale Marg, Nariman Point',
    city: 'Mumbai',
    state: 'Maharashtra',
    phone: '+91-22-22819561',
    email: 'info@pratham.org',
    website: 'https://www.pratham.org',
    latitude: 18.9281,
    longitude: 72.8245,
    servicesOffered: ['Learning Support', 'Vocational Training', 'Scholarship Guidance', 'Digital Literacy'],
    eligibilityCriteria: 'Children and youth from underserved urban and rural communities.',
    languagesSupported: ['en', 'mr', 'hi', 'gu', 'te'],
    isVerified: true,
    verificationNotes: 'Verified registered non-profit educational trust.',
  },
  {
    name: 'Goonj — Civic & Shelter Relief Hub',
    categorySlug: 'shelter-and-housing',
    description:
      'Channeling urban surplus into rural and urban disaster rehabilitation, winter shelter kits, clothing, and community infrastructure.',
    address: 'J-93, Sarita Vihar',
    city: 'New Delhi',
    state: 'Delhi',
    phone: '+91-11-26972351',
    email: 'mail@goonj.org',
    website: 'https://goonj.org',
    latitude: 28.5315,
    longitude: 77.2896,
    servicesOffered: ['Family Relief Kits', 'Winter Shelter Supplies', 'Disaster Rehabilitation'],
    eligibilityCriteria: 'Disaster-affected households, migrant families, and underserved community settlements.',
    languagesSupported: ['en', 'hi', 'bn', 'mr'],
    isVerified: true,
    verificationNotes: 'Verified registered social enterprise & NGO.',
  },
  {
    name: 'HelpAge India — Elder Care Center',
    categorySlug: 'financial-assistance',
    description:
      'Mobile healthcare units, cataract surgeries, senior pension advocacy, and elder abuse helpline support.',
    address: 'C-14, Qutab Institutional Area',
    city: 'New Delhi',
    state: 'Delhi',
    phone: '1800-180-1253',
    email: 'headoffice@helpageindia.org',
    website: 'https://www.helpageindia.org',
    latitude: 28.5376,
    longitude: 77.1869,
    servicesOffered: ['Senior Citizen Helpline', 'Mobile Medical Unit', 'Pension Advocacy', 'Old Age Shelter Referral'],
    eligibilityCriteria: 'Senior citizens aged 60+ requiring medical, financial, or protective support.',
    languagesSupported: ['en', 'hi', 'te', 'ta', 'ml', 'kn'],
    isVerified: true,
    verificationNotes: 'Verified national elder-care NGO.',
  },
  {
    name: 'National Commission for Women (NCW) 24x7 Helpline',
    categorySlug: 'women-safety-support',
    description:
      '24-hour emergency response helpline connecting women facing violence or distress to police, One Stop Centres, and legal aid.',
    address: 'Plot-21, Jasola Institutional Area',
    city: 'New Delhi',
    state: 'Delhi',
    phone: '7827170170',
    email: 'complaintcell-ncw@nic.in',
    website: 'https://ncw.nic.in',
    latitude: 28.5364,
    longitude: 77.2855,
    servicesOffered: ['24x7 Crisis Helpline', 'Legal Aid Referral', 'One Stop Centre Coordination'],
    eligibilityCriteria: 'Available 24/7 to any woman in distress across India.',
    languagesSupported: ['en', 'hi', 'te', 'ta', 'bn', 'mr'],
    isVerified: true,
    verificationNotes: 'Verified statutory Government of India commission helpline.',
  },
  {
    name: 'Snehalaya — Women & Child Rehabilitation',
    categorySlug: 'women-safety-support',
    description:
      'Safe shelter, legal advocacy, healthcare, and skill rehabilitation for women, children, and survivors of exploitation.',
    address: 'MIDC, Nimblak, Ahilyanagar',
    city: 'Ahilyanagar',
    state: 'Maharashtra',
    phone: '+91-241-2778353',
    email: 'info@snehalaya.org',
    website: 'https://www.snehalaya.org',
    latitude: 19.1525,
    longitude: 74.6967,
    servicesOffered: ['Safe Shelter', 'Counseling', 'Legal Support', 'Skill Training'],
    eligibilityCriteria: 'Women and children needing emergency refuge, medical care, or rehabilitation.',
    languagesSupported: ['mr', 'hi', 'en'],
    isVerified: true,
    verificationNotes: 'Verified registered charitable trust.',
  },
  {
    name: 'NSDC Skill India Training Hub — Hyderabad',
    categorySlug: 'employment-opportunities',
    description:
      'Government-backed vocational certification, digital literacy, healthcare aide training, and employer placement support.',
    address: 'Begumpet Civic Skill Wing, S.P. Road',
    city: 'Hyderabad',
    state: 'Telangana',
    phone: '1800-123-9626',
    email: 'support@nsdcindia.org',
    website: 'https://www.skillindiadigital.gov.in',
    latitude: 17.4416,
    longitude: 78.4631,
    servicesOffered: ['Vocational Certification', 'Job Placement', 'Apprenticeships', 'Career Counseling'],
    eligibilityCriteria: 'Indian citizens aged 18–45 seeking certified job-ready skills.',
    languagesSupported: ['en', 'te', 'hi', 'ur'],
    isVerified: true,
    verificationNotes: 'Verified national skill development initiative.',
  },
  {
    name: '108 Emergency Medical & Trauma Response',
    categorySlug: 'emergency-assistance',
    description:
      'Toll-free integrated medical, police, and fire emergency dispatch service operating 24x7 across Indian states.',
    address: 'Emergency Management & Research Institute, Medchal Road',
    city: 'Hyderabad',
    state: 'Telangana',
    phone: '108',
    email: 'emergency@emri.in',
    website: 'https://www.emri.in',
    latitude: 17.5608,
    longitude: 78.4864,
    servicesOffered: ['24x7 Ambulance Dispatch', 'Trauma Stabilization', 'Disaster Rescue'],
    eligibilityCriteria: 'Universal free emergency response for all residents.',
    languagesSupported: ['te', 'hi', 'en', 'ta', 'kn', 'mr', 'gu'],
    isVerified: true,
    verificationNotes: 'Verified public-private emergency medical response system.',
  },
  {
    name: 'Neighborhood Volunteer Relief Desk (Community Submission)',
    categorySlug: 'food-assistance',
    description:
      'Local volunteer group organizing weekend dry-ration drives and neighborhood school supply collection.',
    address: 'Madhapur Main Road, Ward 104',
    city: 'Hyderabad',
    state: 'Telangana',
    phone: '+91-40-23110000',
    email: 'community@localrelief.example',
    website: null,
    latitude: 17.4483,
    longitude: 78.3915,
    servicesOffered: ['Weekend Ration Distribution', 'Community Referral'],
    eligibilityCriteria: 'Local daily-wage households.',
    languagesSupported: ['te', 'hi', 'en'],
    isVerified: false,
    verificationStatus: 'pending',
    verificationNotes: 'Pending administrator verification.',
  },
];

const SEED_GOVERNMENT_SCHEMES = [
  // CENTRAL GOVERNMENT SCHEMES
  {
    slug: 'ayushman-bharat-pm-jay',
    name: 'Ayushman Bharat — Pradhan Mantri Jan Arogya Yojana (PM-JAY)',
    governmentLevel: 'central',
    department: 'Ministry of Health and Family Welfare / National Health Authority (NHA)',
    categorySlug: 'healthcare',
    description:
      'National public health assurance scheme offering cashless secondary and tertiary hospitalization care across empanelled public and private hospitals in India.',
    eligibilityCriteria:
      'Vulnerable and low-income families listed under SECC 2011 criteria, eligible NFSA/AAY ration card holders, and senior citizens aged 70 years and above (subject to official NHA verification).',
    eligibilityTags: ['bpl', 'senior-citizens', 'all-citizens'],
    benefits:
      'Cashless hospitalization coverage of up to Rs. 5 lakh per family per year at empanelled hospitals, including pre- and post-hospitalization expenses as per scheme guidelines.',
    requiredDocuments: [
      'Aadhaar Card',
      'Ration Card / NFSA Card',
      'Aadhaar-linked mobile number for OTP verification',
    ],
    applicationProcess:
      'Verify family eligibility on the official NHA Beneficiary Portal (beneficiary.nha.gov.in), complete Aadhaar e-KYC, or visit a nearby empanelled hospital / Common Service Centre (CSC).',
    applicationStatusInfo:
      'Check beneficiary eligibility and Ayushman card status online at beneficiary.nha.gov.in.',
    officialUrl: 'https://pmjay.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 1,
  },
  {
    slug: 'pm-bharatiya-janaushadhi-pariyojana',
    name: 'Pradhan Mantri Bhartiya Janaushadhi Pariyojana (PMBJP)',
    governmentLevel: 'central',
    department: 'Department of Pharmaceuticals, Ministry of Chemicals & Fertilizers',
    categorySlug: 'healthcare',
    description:
      'Nationwide initiative providing quality-assured generic medicines and surgical items at affordable prices through dedicated Jan Aushadhi Kendras.',
    eligibilityCriteria:
      'Open to all residents of India seeking affordable generic medicines. No income card required to purchase medicines.',
    eligibilityTags: ['all-citizens', 'bpl', 'senior-citizens'],
    benefits:
      'Significant cost savings on quality generic medicines and essential medical consumables compared to branded equivalents.',
    requiredDocuments: ['Doctor prescription (for prescription-only medicines)'],
    applicationProcess:
      'Locate your nearest Jan Aushadhi Kendra through the official portal or mobile app and purchase prescribed generic medicines directly.',
    applicationStatusInfo: 'No beneficiary application required; open walk-in access.',
    officialUrl: 'https://janaushadhi.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 2,
  },
  {
    slug: 'national-scholarship-portal-nsp',
    name: 'National Scholarship Portal (NSP) — Central Scholarships',
    governmentLevel: 'central',
    department: 'Ministry of Electronics & IT / Respective Central Ministries',
    categorySlug: 'education',
    description:
      'Unified single-window portal for pre-matric, post-matric, merit-cum-means, technical, and higher education scholarships offered by central ministries.',
    eligibilityCriteria:
      'Students from Class 1 through post-graduation and Ph.D. meeting scheme-specific academic merit, family income limits, and category guidelines (SC/ST/OBC/Minorities/EWS/PwD).',
    eligibilityTags: ['students', 'bpl', 'persons-with-disabilities'],
    benefits:
      'Direct Benefit Transfer (DBT) of tuition fee reimbursements, maintenance allowances, and scholarship stipends into Aadhaar-seeded student bank accounts.',
    requiredDocuments: [
      'One Time Registration (OTR) via Aadhaar / Aadhaar EID',
      'Academic mark sheets and bonafide certificate',
      'Income certificate and caste/community certificate (if applicable)',
      'Aadhaar-seeded bank account passbook',
    ],
    applicationProcess:
      'Complete One Time Registration (OTR) on scholarships.gov.in, select eligible central scholarship schemes, upload documents, and complete institutional verification.',
    applicationStatusInfo:
      'Track verification and DBT payment status via student login on scholarships.gov.in.',
    officialUrl: 'https://scholarships.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 3,
  },
  {
    slug: 'pmay-urban',
    name: 'Pradhan Mantri Awas Yojana — Urban (PMAY-U / PMAY-U 2.0)',
    governmentLevel: 'central',
    department: 'Ministry of Housing and Urban Affairs (MoHUA)',
    categorySlug: 'housing',
    description:
      'Flagship urban housing mission supporting eligible Economically Weaker Section (EWS), Low Income Group (LIG), and Middle Income Group (MIG) families to construct or acquire a pucca house.',
    eligibilityCriteria:
      'Urban families without a pucca house anywhere in India. Income slabs as per official MoHUA guidelines (EWS up to Rs. 3 lakh/year; LIG Rs. 3–6 lakh/year; MIG criteria under applicable components).',
    eligibilityTags: ['housing-ews', 'bpl', 'women'],
    benefits:
      'Central financial assistance or interest subsidy under applicable verticals (BLC, AHP, ISS, ARH). Preference is given to female sole or joint ownership.',
    requiredDocuments: [
      'Aadhaar cards of all family members',
      'Income certificate',
      'Self-declaration of not owning a pucca house',
      'Bank account details and land/property documents (if applicable)',
    ],
    applicationProcess:
      'Apply online via the official PMAY-Urban / MIS portal or through your local Urban Local Body (ULB) / Common Service Centre.',
    applicationStatusInfo:
      'Track assessment status by name, mobile, or assessment ID at pmaymis.gov.in.',
    officialUrl: 'https://pmay-urban.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 4,
  },
  {
    slug: 'pmay-gramin',
    name: 'Pradhan Mantri Awaas Yojana — Gramin (PMAY-G)',
    governmentLevel: 'central',
    department: 'Ministry of Rural Development (MoRD)',
    categorySlug: 'housing',
    description:
      'Rural housing programme aimed at providing eligible homeless households and families living in kutcha or dilapidated houses with durable all-weather homes.',
    eligibilityCriteria:
      'Rural households identified through SECC 2011 / Awaas+ survey criteria who do not own a pucca house, subject to Gram Sabha verification.',
    eligibilityTags: ['housing-ews', 'bpl'],
    benefits:
      'Installment-based financial assistance transferred directly to beneficiary bank/post office accounts for constructing a pucca house with basic amenities.',
    requiredDocuments: [
      'Aadhaar Card',
      'Bank or Post Office account details',
      'Job card / MGNREGA details (if applicable)',
      'Consent for Aadhaar verification and Gram Sabha listing',
    ],
    applicationProcess:
      'Identification occurs through official Awaas+ / SECC beneficiary lists verified by the Gram Sabha and Block Development Office. Contact your Panchayat or visit pmayg.nic.in.',
    applicationStatusInfo:
      'Beneficiary lists and installment progress can be checked on pmayg.nic.in.',
    officialUrl: 'https://pmayg.nic.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 5,
  },
  {
    slug: 'pmkvy-skill-india-digital',
    name: 'Pradhan Mantri Kaushal Vikas Yojana (PMKVY) / Skill India Digital',
    governmentLevel: 'central',
    department: 'Ministry of Skill Development and Entrepreneurship (MSDE)',
    categorySlug: 'employment',
    description:
      'Flagship skill development initiative offering short-term industry-aligned training, Recognition of Prior Learning (RPL), and nationally recognized certification.',
    eligibilityCriteria:
      'Indian youth, unemployed candidates, school/college dropouts, or workers seeking certified upskilling or reskilling as per course prerequisites.',
    eligibilityTags: ['youth', 'students', 'women', 'all-citizens'],
    benefits:
      'Free certified skill training, industry-aligned curriculum, digital certificates, and placement facilitation support where available.',
    requiredDocuments: [
      'Aadhaar Card',
      'Bank account details',
      'Relevant educational qualification certificates',
    ],
    applicationProcess:
      'Register online at skillindiadigital.gov.in, browse accredited training centres near your location, and enroll in available batches.',
    applicationStatusInfo:
      'View enrollment progress and issued certificates directly on skillindiadigital.gov.in.',
    officialUrl: 'https://www.skillindiadigital.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 6,
  },
  {
    slug: 'national-career-service-ncs',
    name: 'National Career Service (NCS)',
    governmentLevel: 'central',
    department: 'Ministry of Labour and Employment',
    categorySlug: 'employment',
    description:
      'Official national portal connecting job seekers with verified employers, career counselors, skill providers, and local employment exchanges / job fairs.',
    eligibilityCriteria:
      'Open to all Indian job seekers, fresh graduates, skilled workers, and employers across sectors.',
    eligibilityTags: ['youth', 'students', 'women', 'all-citizens'],
    benefits:
      'Free job search, employer matching, career counseling, resume tools, and job fair notifications.',
    requiredDocuments: [
      'Valid mobile number and email address',
      'ID proof / Aadhaar (for verification)',
      'Educational and work experience details',
    ],
    applicationProcess:
      'Create a Job Seeker profile on ncs.gov.in, complete skills and qualification details, and apply directly to listed vacancies or job fairs.',
    applicationStatusInfo:
      'Application and job fair registration statuses are visible inside the NCS dashboard.',
    officialUrl: 'https://www.ncs.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 7,
  },
  {
    slug: 'pmegp-self-employment',
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    governmentLevel: 'central',
    department: 'Ministry of Micro, Small & Medium Enterprises (MSME) / KVIC',
    categorySlug: 'employment',
    description:
      'Credit-linked subsidy scheme supporting individuals and micro-entrepreneurs to set up new self-employment manufacturing or service ventures.',
    eligibilityCriteria:
      'Individuals aged 18+ starting a new micro-enterprise (minimum Class 8 pass for higher-cost manufacturing/service projects as per official KVIC rules).',
    eligibilityTags: ['youth', 'women', 'all-citizens'],
    benefits:
      'Margin money subsidy on bank loans for setting up new micro-enterprises (higher subsidy percentages apply for special categories and rural areas per MSME guidelines).',
    requiredDocuments: [
      'Aadhaar Card',
      'Project report / business plan',
      'Educational qualification certificate',
      'Special category certificate (if applicable)',
    ],
    applicationProcess:
      'Submit an online application through pmegp.msme.gov.in (KVIC e-Portal), attend screening/EDP training if shortlisted, and complete bank loan sanction.',
    applicationStatusInfo:
      'Track application and subsidy status through the applicant login on pmegp.msme.gov.in.',
    officialUrl: 'https://pmegp.msme.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 8,
  },
  {
    slug: 'pmmvy-maternity-benefit',
    name: 'Pradhan Mantri Matru Vandana Yojana (PMMVY)',
    governmentLevel: 'central',
    department: 'Ministry of Women and Child Development (MWCD)',
    categorySlug: 'women-child',
    description:
      'Maternity benefit programme providing partial wage-loss compensation and promoting maternal nutrition and institutional healthcare for eligible pregnant women and lactating mothers.',
    eligibilityCriteria:
      'Eligible pregnant women and lactating mothers meeting official MWCD socio-economic and living-child criteria (excluding regular government/PSU employees receiving similar benefits).',
    eligibilityTags: ['women', 'bpl'],
    benefits:
      'Direct cash incentive transferred in installments to the beneficiary Aadhaar-seeded bank/post office account upon fulfilling antenatal and child immunization milestones.',
    requiredDocuments: [
      'Mother and Child Protection (MCP) Card',
      'Aadhaar Card of beneficiary',
      'Aadhaar-seeded bank or post office passbook',
      'Eligibility proof document as per MWCD notification',
    ],
    applicationProcess:
      'Register through your nearest Anganwadi Centre / ASHA worker or online via the official PMMVY portal (pmmvy.wcd.gov.in).',
    applicationStatusInfo:
      'Check installment and verification status at pmmvy.wcd.gov.in.',
    officialUrl: 'https://pmmvy.wcd.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 9,
  },
  {
    slug: 'mission-shakti-one-stop-centre',
    name: 'Mission Shakti — One Stop Centre (Sakhi) & Women Safety',
    governmentLevel: 'central',
    department: 'Ministry of Women and Child Development (MWCD)',
    categorySlug: 'women-child',
    description:
      'Integrated support network providing emergency response, medical aid, legal counseling, psychosocial support, police facilitation, and temporary shelter for women affected by violence.',
    eligibilityCriteria:
      'Any woman or girl facing violence, harassment, abuse, or safety distress in private or public spaces, irrespective of caste, class, or income.',
    eligibilityTags: ['women', 'all-citizens'],
    benefits:
      'Free 24x7 crisis support including emergency medical/police assistance, legal aid, counseling, and temporary safe shelter referrals.',
    requiredDocuments: [
      'No documents required to access emergency crisis support or helpline assistance',
    ],
    applicationProcess:
      'Call Women Helpline 181 / Emergency 112 or visit the nearest district One Stop Centre (Sakhi). Guidelines and details are published at missionshakti.wcd.gov.in.',
    applicationStatusInfo:
      'Immediate crisis intervention; official portal publishes scheme guidelines rather than case tracking.',
    officialUrl: 'https://missionshakti.wcd.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 10,
  },
  {
    slug: 'pm-kisan-samman-nidhi',
    name: 'Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)',
    governmentLevel: 'central',
    department: 'Ministry of Agriculture & Farmers Welfare',
    categorySlug: 'financial-social',
    description:
      'Direct income support scheme helping landholding farmer families meet agricultural input and household financial needs.',
    eligibilityCriteria:
      'Landholding farmer families (husband, wife, minor children) with cultivable land recorded in state records. Income tax payees, institutional landholders, and specified higher-income professionals/employees are excluded.',
    eligibilityTags: ['farmers', 'bpl'],
    benefits:
      'Rs. 6,000 per year transferred in three equal installments of Rs. 2,000 directly into Aadhaar-seeded bank accounts via DBT.',
    requiredDocuments: [
      'Aadhaar Card',
      'Landownership / landholding records',
      'Aadhaar-seeded active bank account',
      'Mandatory e-KYC completion',
    ],
    applicationProcess:
      'Register online at pmkisan.gov.in (New Farmer Registration) or through a Common Service Centre / local agriculture office and complete e-KYC.',
    applicationStatusInfo:
      'Check installment and e-KYC status via "Know Your Status" on pmkisan.gov.in.',
    officialUrl: 'https://pmkisan.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 11,
  },
  {
    slug: 'nsap-social-assistance-pensions',
    name: 'National Social Assistance Programme (NSAP)',
    governmentLevel: 'central',
    department: 'Ministry of Rural Development (MoRD)',
    categorySlug: 'financial-social',
    description:
      'Central social security pension framework covering BPL elderly citizens (IGNOAPS), widows (IGNWPS), and persons with severe disabilities (IGNDPS).',
    eligibilityCriteria:
      'Individuals belonging to Below Poverty Line (BPL) households who satisfy age, widowhood, or disability criteria defined under respective NSAP sub-schemes.',
    eligibilityTags: ['bpl', 'senior-citizens', 'women', 'persons-with-disabilities'],
    benefits:
      'Monthly central pension contribution delivered via bank/post office accounts, often topped up by respective state governments.',
    requiredDocuments: [
      'Aadhaar Card',
      'BPL household listing / Ration Card',
      'Age proof / Death certificate of spouse / Disability certificate (as applicable)',
      'Bank or Post Office passbook',
    ],
    applicationProcess:
      'Apply through your local Gram Panchayat, Urban Local Body, or state social welfare pension portal; scheme details are available at nsap.nic.in.',
    applicationStatusInfo:
      'State pension tracking links and beneficiary statistics are accessible via nsap.nic.in.',
    officialUrl: 'https://nsap.nic.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 12,
  },
  {
    slug: 'pm-mudra-yojana-pmmy',
    name: 'Pradhan Mantri MUDRA Yojana (PMMY)',
    governmentLevel: 'central',
    department: 'Department of Financial Services, Ministry of Finance',
    categorySlug: 'financial-social',
    description:
      'Collateral-free institutional credit programme supporting non-corporate, non-farm small and micro enterprises across trading, manufacturing, and services.',
    eligibilityCriteria:
      'Indian citizens with viable small/micro business plans in eligible non-farm income-generating activities meeting lender KYC and credit checks.',
    eligibilityTags: ['youth', 'women', 'all-citizens'],
    benefits:
      'Access to collateral-free business loans under Shishu, Kishore, Tarun (and applicable extended categories per current DFS notifications) via banks, NBFCs, and MFIs.',
    requiredDocuments: [
      'Aadhaar / PAN / Identity & Address proof',
      'Business plan and quotation of equipment (if applicable)',
      'Bank statements and business registration proof (if existing)',
    ],
    applicationProcess:
      'Apply at any participating bank/NBFC branch or through the official JanSamarth portal (jansamarth.in). Policy details are published at financialservices.gov.in.',
    applicationStatusInfo:
      'Loan status is provided by the selected lending bank or via your JanSamarth portal login.',
    officialUrl: 'https://financialservices.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 13,
  },

  // ANDHRA PRADESH GOVERNMENT SCHEMES
  {
    slug: 'ap-ntr-bharosa-pension',
    name: 'NTR Bharosa Pension Scheme (Andhra Pradesh)',
    governmentLevel: 'andhra-pradesh',
    department: 'Society for Elimination of Rural Poverty (SERP) / Panchayat Raj & Rural Development, Govt. of AP',
    categorySlug: 'financial-social',
    description:
      'Flagship Andhra Pradesh social security pension scheme delivering monthly financial support to vulnerable citizens through Village and Ward Secretariats.',
    eligibilityCriteria:
      'Permanent residents of Andhra Pradesh belonging to eligible vulnerable categories (senior citizens, widows, persons with disabilities, chronic disease patients, weavers, fishermen, single women, etc.) meeting state income/asset norms.',
    eligibilityTags: ['bpl', 'senior-citizens', 'women', 'persons-with-disabilities'],
    benefits:
      'Monthly pension: Rs. 4,000 for old-age, widows, single women, weavers, fishermen and other listed groups; Rs. 6,000 for persons with disabilities; Rs. 10,000–15,000 for fully disabled or specified chronic illness categories (as per official AP norms).',
    requiredDocuments: [
      'Aadhaar Card and AP Rice Card / Ration Card',
      'Age proof / SADAREM disability certificate / spouse death certificate (as applicable)',
      'Residence proof and bank details',
    ],
    applicationProcess:
      'Apply through your nearest Grama / Ward Sachivalayam in Andhra Pradesh with supporting verification documents.',
    applicationStatusInfo:
      'Official pension information and verification tools are published at sspensions.ap.gov.in.',
    officialUrl: 'https://sspensions.ap.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 14,
  },
  {
    slug: 'ap-dr-ntr-vaidya-seva-aarogyasri',
    name: 'Dr. NTR Vaidya Seva (Aarogyasri — Andhra Pradesh)',
    governmentLevel: 'andhra-pradesh',
    department: 'Dr. NTR Vaidya Seva Trust, Health, Medical & Family Welfare Dept., Govt. of AP',
    categorySlug: 'healthcare',
    description:
      'State-sponsored cashless healthcare protection scheme providing medical and surgical treatments across empanelled network hospitals in Andhra Pradesh and designated centers.',
    eligibilityCriteria:
      'Low-income / BPL families residing in Andhra Pradesh holding a valid White Ration Card / Rice Card or qualifying under official state trust norms.',
    eligibilityTags: ['bpl', 'senior-citizens', 'all-citizens'],
    benefits:
      'Cashless treatment coverage for listed secondary and tertiary medical/surgical procedures (up to Rs. 25 lakh per family per year as per published state scheme policy).',
    requiredDocuments: [
      'Valid AP Rice Card / White Ration Card',
      'Aadhaar Card',
      'Clinical diagnostic reports / hospital referral (for treatment pre-authorization)',
    ],
    applicationProcess:
      'Present your Rice Card and Aadhaar at any empanelled network hospital Aarogyamitra desk, or verify card details on drntrvaidyaseva.ap.gov.in.',
    applicationStatusInfo:
      'Network hospital lookup and scheme details are available at drntrvaidyaseva.ap.gov.in.',
    officialUrl: 'https://drntrvaidyaseva.ap.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 15,
  },
  {
    slug: 'ap-deepam-2-lpg-scheme',
    name: 'Deepam 2.0 Free LPG Cylinder Scheme (Andhra Pradesh)',
    governmentLevel: 'andhra-pradesh',
    department: 'Civil Supplies / Grama & Ward Sachivalayam Dept., Govt. of AP',
    categorySlug: 'women-child',
    description:
      'Household welfare initiative in Andhra Pradesh easing cooking fuel costs and promoting clean LPG use for eligible families.',
    eligibilityCriteria:
      'Eligible Andhra Pradesh households holding a valid White Ration Card / Rice Card and an active domestic LPG gas connection.',
    eligibilityTags: ['women', 'bpl'],
    benefits:
      'Subsidized provision of up to 3 free domestic LPG gas cylinders per eligible household per year under official state rules.',
    requiredDocuments: [
      'Valid AP Rice Card / White Ration Card',
      'Aadhaar Card',
      'Active domestic LPG consumer passbook / connection number',
      'e-KYC linked bank account',
    ],
    applicationProcess:
      'Ensure e-KYC with your gas agency and Rice Card mapping via your local Grama / Ward Sachivalayam or official SGSW beneficiary portal.',
    applicationStatusInfo:
      'Beneficiary eligibility and verification notices are published on bm-sgsw.ap.gov.in.',
    officialUrl: 'https://bm-sgsw.ap.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 16,
  },
  {
    slug: 'ap-thalliki-vandanam',
    name: 'Thalliki Vandanam (Andhra Pradesh)',
    governmentLevel: 'andhra-pradesh',
    department: 'Department of School Education, Government of Andhra Pradesh',
    categorySlug: 'education',
    description:
      'State educational welfare initiative supporting mothers or guardians to keep school-going children (Classes 1 to 12) enrolled and reduce dropout rates.',
    eligibilityCriteria:
      'Families in Andhra Pradesh with children enrolled in recognized schools meeting state income and attendance norms published in official government orders.',
    eligibilityTags: ['students', 'women', 'bpl'],
    benefits:
      'Annual financial assistance of Rs. 15,000 via Direct Benefit Transfer (DBT) to the eligible mother/guardian per qualifying school-going child (subject to current Government Order guidelines).',
    requiredDocuments: [
      'Aadhaar Cards of mother/guardian and child',
      'Valid AP Rice Card / Income verification',
      'School enrollment / student ID details',
      'Aadhaar-seeded bank account passbook',
    ],
    applicationProcess:
      'Verification and enrollment are processed through recognized schools and local Grama / Ward Sachivalayams using official AP Seva citizen channels.',
    applicationStatusInfo:
      'Dedicated scheme tracking URL varies by academic year; confirm current enrollment and payment status via your local Grama / Ward Sachivalayam or apseva.ap.gov.in.',
    officialUrl: 'https://apseva.ap.gov.in',
    verificationStatus: 'needs-review',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 17,
  },
  {
    slug: 'ap-annadata-sukhibhava',
    name: 'Annadata Sukhibhava (Andhra Pradesh)',
    governmentLevel: 'andhra-pradesh',
    department: 'Department of Agriculture, Government of Andhra Pradesh',
    categorySlug: 'financial-social',
    description:
      'Andhra Pradesh farmer support programme combining state assistance with Central PM-KISAN support to strengthen agricultural livelihoods.',
    eligibilityCriteria:
      'Eligible landowning farmers and qualifying tenant farmers registered in official AP land / crop records (e-Panta) meeting state exclusions and KYC norms.',
    eligibilityTags: ['farmers', 'bpl'],
    benefits:
      'Combined annual assistance of Rs. 20,000 per eligible farmer family (Rs. 14,000 state share plus Rs. 6,000 Central PM-KISAN share, subject to official installment notifications).',
    requiredDocuments: [
      'Aadhaar Card and mandatory e-KYC',
      'Landholding records / e-Panta crop registration',
      'Aadhaar-seeded bank account details',
    ],
    applicationProcess:
      'Complete farmer verification and e-Panta registration through your local Rythu Seva Kendra (RSK) or Grama Sachivalayam. Ensure PM-KISAN status is active where applicable.',
    applicationStatusInfo:
      'Verify latest state portal updates and enrollment status at your Rythu Seva Kendra or via apseva.ap.gov.in.',
    officialUrl: 'https://apseva.ap.gov.in',
    verificationStatus: 'needs-review',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 18,
  },
  {
    slug: 'ap-state-housing-corporation',
    name: 'AP State Housing Corporation — Housing for All (Andhra Pradesh)',
    governmentLevel: 'andhra-pradesh',
    department: 'Andhra Pradesh State Housing Corporation Limited (APSHCL)',
    categorySlug: 'housing',
    description:
      'State housing programmes supporting economically weaker and BPL families in Andhra Pradesh to construct permanent all-weather pucca houses in rural and urban areas.',
    eligibilityCriteria:
      'Economically weaker / BPL families in Andhra Pradesh who do not already own a pucca house and meet official APSHCL / PMAY beneficiary verification criteria.',
    eligibilityTags: ['housing-ews', 'bpl', 'women'],
    benefits:
      'Financial and technical housing construction assistance coordinated alongside PMAY components as per sanctioned state guidelines.',
    requiredDocuments: [
      'Aadhaar Card of family members',
      'Valid AP Rice Card / Ration Card',
      'House site patta / land possession proof',
      'Bank account passbook',
    ],
    applicationProcess:
      'Submit enquiries or applications through your nearest Grama / Ward Sachivalayam and view housing notices at housing.ap.gov.in.',
    applicationStatusInfo:
      'Housing scheme notifications and beneficiary details are hosted on housing.ap.gov.in.',
    officialUrl: 'https://housing.ap.gov.in',
    verificationStatus: 'verified',
    lastVerifiedDate: '2026-12-18',
    sortOrder: 19,
  },
];

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const [{ totalCats }] = await db
          .select({ totalCats: count() })
          .from(assistanceCategories);

        if (totalCats === 0) {
          await db
            .insert(assistanceCategories)
            .values(SEED_CATEGORIES)
            .onConflictDoNothing();
        }

        const [{ totalLangs }] = await db
          .select({ totalLangs: count() })
          .from(supportedLanguages);

        if (totalLangs === 0) {
          await db
            .insert(supportedLanguages)
            .values(SEED_LANGUAGES)
            .onConflictDoNothing();
        }

        const [{ totalOrgs }] = await db
          .select({ totalOrgs: count() })
          .from(organisations);

        if (totalOrgs === 0) {
          await db
            .insert(organisations)
            .values(
              SEED_ORGANISATIONS.map((org) => ({
                ...org,
                verificationStatus: org.isVerified ? 'approved' : 'pending',
              })),
            )
            .onConflictDoNothing();
        } else {
          await db
            .update(organisations)
            .set({ verificationStatus: 'approved' })
            .where(eq(organisations.isVerified, true));
        }

        const [{ totalSchemes }] = await db
          .select({ totalSchemes: count() })
          .from(governmentSchemes);

        if (totalSchemes === 0) {
          await db
            .insert(governmentSchemes)
            .values(SEED_GOVERNMENT_SCHEMES)
            .onConflictDoNothing();
        }
      } catch (error) {
        seedPromise = null;
        console.error('Database seed failed:', error);
        throw new Error('Failed to initialize reference data.', { cause: error });
      }
    })();
  }
  return seedPromise;
}
