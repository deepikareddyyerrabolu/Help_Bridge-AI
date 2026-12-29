export interface LanguageUiStrings {
  navHome: string;
  navAbout: string;
  navServices: string;
  navHowItWorks: string;
  navContact: string;
  navAiAssistant: string;
  navNearbyHelp: string;
  navLogin: string;
  navRegister: string;
  navDashboard: string;
  navLogout: string;
  heroTitle: string;
  heroDescription: string;
  ctaGetHelp: string;
  ctaExploreServices: string;
  btnApplyNow: string;
  btnLearnMore: string;
  btnSubmitRequest: string;
  btnSend: string;
  statusSubmitted: string;
  statusUnderReview: string;
  statusReferred: string;
  statusInProgress: string;
  statusCompleted: string;
  welcomeBack: string;
  startNewRequest: string;
  openAiAssistant: string;
}

const EN_STRINGS: LanguageUiStrings = {
  navHome: 'Home',
  navAbout: 'About',
  navServices: 'Services',
  navHowItWorks: 'How It Works',
  navContact: 'Contact',
  navAiAssistant: 'AI Assistant',
  navNearbyHelp: 'Nearby Help',
  navLogin: 'Login',
  navRegister: 'Register',
  navDashboard: 'Dashboard',
  navLogout: 'Sign Out',
  heroTitle: 'Everyone Deserves Help. We Make It Easier.',
  heroDescription:
    'An intelligent AI-powered platform that understands your needs and connects you with the right support services.',
  ctaGetHelp: 'Get Help Now',
  ctaExploreServices: 'Explore Services',
  btnApplyNow: 'Apply Now',
  btnLearnMore: 'Learn More',
  btnSubmitRequest: 'Submit Request',
  btnSend: 'Send',
  statusSubmitted: 'Submitted',
  statusUnderReview: 'Under Review',
  statusReferred: 'Referred',
  statusInProgress: 'In Progress',
  statusCompleted: 'Completed',
  welcomeBack: 'Welcome back',
  startNewRequest: 'Start New Request',
  openAiAssistant: 'Open AI Assistant',
};

const TRANSLATIONS: Record<string, Partial<LanguageUiStrings>> = {
  en: EN_STRINGS,
  te: {
    navHome: 'హోమ్',
    navAbout: 'మా గురించి',
    navServices: 'సేవలు',
    navHowItWorks: 'ఎలా పనిచేస్తుంది',
    navContact: 'సంప్రదించండి',
    navAiAssistant: 'AI సహాయకుడు',
    navNearbyHelp: 'సమీప సహాయం',
    navLogin: 'లాగిన్',
    navRegister: 'నమోదు',
    navDashboard: 'డాష్‌బోర్డ్',
    navLogout: 'లాగౌట్',
    heroTitle: 'ప్రతి ఒక్కరికీ సహాయం అందాలి. మేము దానిని సులభతరం చేస్తాము.',
    heroDescription:
      'మీ అవసరాలను అర్థం చేసుకుని సరైన సహాయక సేవలు మరియు ధృవీకరించబడిన NGOలతో మిమ్మల్ని అనుసంధానించే తెలివైన AI వేదిక.',
    ctaGetHelp: 'ఇప్పుడే సహాయం పొందండి',
    ctaExploreServices: 'సేవలను చూడండి',
    btnApplyNow: 'ఇప్పుడే దరఖాస్తు చేయండి',
    btnLearnMore: 'మరింత తెలుసుకోండి',
    btnSubmitRequest: 'అభ్యర్థన సమర్పించండి',
    btnSend: 'పంపండి',
    statusSubmitted: 'సమర్పించబడింది',
    statusUnderReview: 'సమీక్షలో ఉంది',
    statusReferred: 'సిఫార్సు చేయబడింది',
    statusInProgress: 'పురోగతిలో ఉంది',
    statusCompleted: 'పూర్తయింది',
    welcomeBack: 'తిరిగి స్వాగతం',
    startNewRequest: 'కొత్త అభ్యర్థన ప్రారంభించండి',
    openAiAssistant: 'AI సహాయకుడిని తెరవండి',
  },
  hi: {
    navHome: 'होम',
    navAbout: 'हमारे बारे में',
    navServices: 'सेवाएं',
    navHowItWorks: 'यह कैसे काम करता है',
    navContact: 'संपर्क करें',
    navAiAssistant: 'AI सहायक',
    navNearbyHelp: 'नज़दीकी मदद',
    navLogin: 'लॉगिन',
    navRegister: 'पंजीकरण',
    navDashboard: 'डैशबोर्ड',
    navLogout: 'लॉग आउट',
    heroTitle: 'हर किसी को मदद मिलनी चाहिए। हम इसे आसान बनाते हैं।',
    heroDescription:
      'एक बुद्धिमान AI प्लेटफॉर्म जो आपकी ज़रूरतों को समझता है और आपको सही सहायता सेवाओं व सत्यापित संगठनों से जोड़ता है।',
    ctaGetHelp: 'अभी मदद पाएं',
    ctaExploreServices: 'सेवाएं देखें',
    btnApplyNow: 'अभी आवेदन करें',
    btnLearnMore: 'अधिक जानें',
    btnSubmitRequest: 'अनुरोध सबमिट करें',
    btnSend: 'भेजें',
    statusSubmitted: 'सबमिट किया गया',
    statusUnderReview: 'समीक्षाधीन',
    statusReferred: 'संदर्भित',
    statusInProgress: 'प्रगति पर',
    statusCompleted: 'पूर्ण',
    welcomeBack: 'वापसी पर स्वागत है',
    startNewRequest: 'नया अनुरोध शुरू करें',
    openAiAssistant: 'AI सहायक खोलें',
  },
  ta: {
    navHome: 'முகப்பு',
    navAbout: 'எங்களைப் பற்றி',
    navServices: 'சேவைகள்',
    navHowItWorks: 'எப்படி செயல்படுகிறது',
    navContact: 'தொடர்பு',
    navAiAssistant: 'AI உதவியாளர்',
    navNearbyHelp: 'அருகிலுள்ள உதவி',
    navLogin: 'உள்நுழைக',
    navRegister: 'பதிவு',
    navDashboard: 'டாஷ்போர்டு',
    navLogout: 'வெளியேறு',
    heroTitle: 'அனைவருக்கும் உதவி கிடைக்க வேண்டும். நாங்கள் அதை எளிதாக்குகிறோம்.',
    heroDescription:
      'உங்கள் தேவைகளைப் புரிந்துகொண்டு சரியான உதவி சேவைகளுடன் உங்களை இணைக்கும் நுண்ணறிவு AI தளம்.',
    ctaGetHelp: 'இப்போதே உதவி பெறுங்கள்',
    ctaExploreServices: 'சேவைகளைப் பாருங்கள்',
    btnApplyNow: 'விண்ணப்பிக்கவும்',
    btnLearnMore: 'மேலும் அறிக',
    btnSubmitRequest: 'கோரிக்கையை சமர்ப்பிக்கவும்',
    btnSend: 'அனுப்பு',
    welcomeBack: 'மீண்டும் வருக',
    startNewRequest: 'புதிய கோரிக்கை தொடங்கவும்',
  },
  kn: {
    navHome: 'ಮುಖಪುಟ',
    navAbout: 'ನಮ್ಮ ಬಗ್ಗೆ',
    navServices: 'ಸೇವೆಗಳು',
    navHowItWorks: 'ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ',
    navContact: 'ಸಂಪರ್ಕಿಸಿ',
    navAiAssistant: 'AI ಸಹಾಯಕ',
    navNearbyHelp: 'ಹತ್ತಿರದ ಸಹಾಯ',
    navLogin: 'ಲಾಗಿನ್',
    navRegister: 'ನೋಂದಣಿ',
    navDashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    heroTitle: 'ಪ್ರತಿಯೊಬ್ಬರಿಗೂ ಸಹಾಯ ಸಿಗಬೇಕು. ನಾವು ಅದನ್ನು ಸುಲಭಗೊಳಿಸುತ್ತೇವೆ.',
    heroDescription:
      'ನಿಮ್ಮ ಅಗತ್ಯಗಳನ್ನು ಅರ್ಥಮಾಡಿಕೊಂಡು ಸರಿಯಾದ ಬೆಂಬಲ ಸೇವೆಗಳೊಂದಿಗೆ ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸುವ ಬುದ್ಧಿವಂತ AI ವೇದಿಕೆ.',
    ctaGetHelp: 'ಈಗಲೇ ಸಹಾಯ ಪಡೆಯಿರಿ',
    ctaExploreServices: 'ಸೇವೆಗಳನ್ನು ನೋಡಿ',
    btnApplyNow: 'ಈಗಲೇ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ',
    btnLearnMore: 'ಹೆಚ್ಚು ತಿಳಿಯಿರಿ',
    welcomeBack: 'ಮತ್ತೆ ಸ್ವಾಗತ',
  },
  ml: {
    navHome: 'ഹോം',
    navAbout: 'ഞങ്ങളെക്കുറിച്ച്',
    navServices: 'സേവനങ്ങൾ',
    navContact: 'ബന്ധപ്പെടുക',
    navAiAssistant: 'AI സഹായി',
    navNearbyHelp: 'സമീപ സഹായം',
    navLogin: 'ലോഗിൻ',
    navRegister: 'രജിസ്റ്റർ',
    navDashboard: 'ഡാഷ്ബോർഡ്',
    heroTitle: 'എല്ലാവർക്കും സഹായം ലഭിക്കണം. ഞങ്ങൾ അത് എളുപ്പമാക്കുന്നു.',
    heroDescription:
      'നിങ്ങളുടെ ആവശ്യങ്ങൾ മനസ്സിലാക്കി ശരിയായ സഹായ സേവനങ്ങളുമായി നിങ്ങളെ ബന്ധിപ്പിക്കുന്ന AI പ്ലാറ്റ്‌ഫോം.',
    ctaGetHelp: 'ഇപ്പോൾ സഹായം നേടുക',
    ctaExploreServices: 'സേവനങ്ങൾ കാണുക',
    btnApplyNow: 'ഇപ്പോൾ അപേക്ഷിക്കുക',
    btnLearnMore: 'കൂടുതലറിയുക',
  },
  bn: {
    navHome: 'হোম',
    navAbout: 'আমাদের সম্পর্কে',
    navServices: 'সেবাসমূহ',
    navContact: 'যোগাযোগ',
    navAiAssistant: 'AI সহায়ক',
    navNearbyHelp: 'কাছের সহায়তা',
    navLogin: 'লগইন',
    navRegister: 'নিবন্ধন',
    navDashboard: 'ড্যাশবোর্ড',
    heroTitle: 'সবারই সাহায্য প্রাপ্য। আমরা এটি সহজ করি।',
    heroDescription:
      'একটি বুদ্ধিমান AI প্ল্যাটফর্ম যা আপনার প্রয়োজন বোঝে এবং সঠিক সহায়তা পরিষেবার সাথে যুক্ত করে।',
    ctaGetHelp: 'এখনই সাহায্য নিন',
    ctaExploreServices: 'সেবাসমূহ দেখুন',
    btnApplyNow: 'এখনই আবেদন করুন',
    btnLearnMore: 'আরও জানুন',
  },
  mr: {
    navHome: 'मुख्यपृष्ठ',
    navAbout: 'आमच्याबद्दल',
    navServices: 'सेवा',
    navContact: 'संपर्क',
    navAiAssistant: 'AI सहाय्यक',
    navNearbyHelp: 'जवळची मदत',
    navLogin: 'लॉगिन',
    navRegister: 'नोंदणी',
    navDashboard: 'डॅशबोर्ड',
    heroTitle: 'प्रत्येकाला मदतीचा अधिकार आहे. आम्ही ती सोपी करतो.',
    heroDescription:
      'तुमच्या गरजा समजून घेऊन योग्य मदत सेवांशी जोडणारे बुद्धिमान AI व्यासपीठ.',
    ctaGetHelp: 'आत्ताच मदत मिळवा',
    ctaExploreServices: 'सेवा पहा',
    btnApplyNow: 'आत्ता अर्ज करा',
    btnLearnMore: 'अधिक जाणून घ्या',
  },
  gu: {
    navHome: 'હોમ',
    navAbout: 'અમારા વિશે',
    navServices: 'સેવાઓ',
    navContact: 'સંપર્ક',
    navAiAssistant: 'AI સહાયક',
    navNearbyHelp: 'નજીકની મદદ',
    navLogin: 'લોગિન',
    navRegister: 'નોંધણી',
    navDashboard: 'ડેશબોર્ડ',
    heroTitle: 'દરેકને મદદ મળવી જોઈએ. અમે તેને સરળ બનાવીએ છીએ.',
    ctaGetHelp: 'હવે મદદ મેળવો',
    ctaExploreServices: 'સેવાઓ જુઓ',
  },
  pa: {
    navHome: 'ਮੁੱਖ ਪੰਨਾ',
    navAbout: 'ਸਾਡੇ ਬਾਰੇ',
    navServices: 'ਸੇਵਾਵਾਂ',
    navContact: 'ਸੰਪਰਕ',
    navAiAssistant: 'AI ਸਹਾਇਕ',
    navLogin: 'ਲੌਗਇਨ',
    navRegister: 'ਰਜਿਸਟਰ',
    heroTitle: 'ਹਰ ਕੋਈ ਮਦਦ ਦਾ ਹੱਕਦਾਰ ਹੈ। ਅਸੀਂ ਇਸਨੂੰ ਆਸਾਨ ਬਣਾਉਂਦੇ ਹਾਂ।',
    ctaGetHelp: 'ਹੁਣੇ ਮਦਦ ਲਓ',
    ctaExploreServices: 'ਸੇਵਾਵਾਂ ਦੇਖੋ',
  },
  or: {
    navHome: 'ମୂଳପୃଷ୍ଠା',
    navServices: 'ସେବା',
    navContact: 'ଯୋଗାଯୋଗ',
    navAiAssistant: 'AI ସହାୟକ',
    heroTitle: 'ପ୍ରତ୍ୟେକଙ୍କ ପାଇଁ ସହାୟତା। ଆମେ ଏହାକୁ ସହଜ କରୁ।',
    ctaGetHelp: 'ଏବେ ସହାୟତା ପାଆନ୍ତୁ',
  },
  as: {
    navHome: 'গৃহপৃষ্ঠা',
    navServices: 'সেৱাসমূহ',
    navAiAssistant: 'AI সহায়ক',
    heroTitle: 'প্ৰতিজনৰে সহায় পোৱা উচিত। আমি ইয়াক সহজ কৰি তোলোঁ।',
    ctaGetHelp: 'এতিয়াই সহায় লওক',
  },
  ur: {
    navHome: 'ہوم',
    navAbout: 'ہمارے بارے میں',
    navServices: 'خدمات',
    navContact: 'رابطہ کریں',
    navAiAssistant: 'AI معاون',
    navNearbyHelp: 'قریبی مدد',
    navLogin: 'لاگ ان',
    navRegister: 'رجسٹر',
    heroTitle: 'ہر کوئی مدد کا مستحق ہے۔ ہم اسے آسان بناتے ہیں۔',
    ctaGetHelp: 'ابھی مدد حاصل کریں',
    ctaExploreServices: 'خدمات دیکھیں',
  },
  sa: {
    navHome: 'मुख्यपृष्ठम्',
    navServices: 'सेवाः',
    navAiAssistant: 'AI सहायकः',
    heroTitle: 'सर्वेभ्यः साहाय्यम् अर्हति। वयं तत् सुकरं कुर्मः।',
    ctaGetHelp: 'अधुना साहाय्यं प्राप्नुत',
  },
  ks: {
    navHome: 'ہوم',
    navServices: 'خدمات',
    navAiAssistant: 'AI مددگار',
    ctaGetHelp: 'ہُن مدد حاصل کٔرِو',
  },
  kok: {
    navHome: 'मुखेल पान',
    navServices: 'सेवा',
    navAiAssistant: 'AI मदतनीस',
    ctaGetHelp: 'आतांच मदत मेळयात',
  },
  mni: {
    navHome: 'হোম',
    navServices: 'সার্ভিসশিং',
    navAiAssistant: 'AI মতেং পাংবা',
    ctaGetHelp: 'হৌজিক মতেং লৌউ',
  },
  ne: {
    navHome: 'गृहपृष्ठ',
    navAbout: 'हाम्रो बारेमा',
    navServices: 'सेवाहरू',
    navContact: 'सम्पर्क',
    navAiAssistant: 'AI सहायक',
    navLogin: 'लगइन',
    navRegister: 'दर्ता',
    heroTitle: 'सबैले सहयोग पाउनुपर्छ। हामी यसलाई सजिलो बनाउँछौं।',
    ctaGetHelp: 'अहिले सहयोग पाउनुहोस्',
    ctaExploreServices: 'सेवाहरू हेर्नुहोस्',
  },
  sd: {
    navHome: 'گھر',
    navServices: 'خدمتون',
    navAiAssistant: 'AI مددگار',
    ctaGetHelp: 'ھاڻي مدد حاصل ڪريو',
  },
  doi: {
    navHome: 'घर',
    navServices: 'सेवाएं',
    navAiAssistant: 'AI सहायक',
    ctaGetHelp: 'हूनें मदद पाओ',
  },
  brx: {
    navHome: 'गिबि बिलाइ',
    navServices: 'सिबिथायफोर',
    navAiAssistant: 'AI मददगिरि',
    ctaGetHelp: 'दा मदद ला',
  },
  sat: {
    navHome: 'ᱚᱲᱟᱜ',
    navServices: 'ᱥᱮᱵᱟ',
    navAiAssistant: 'AI ᱜᱚᱲᱚ',
    ctaGetHelp: 'ᱱᱤᱛᱚᱜ ᱜᱚᱲᱚ ᱧᱟᱢ ᱢᱮ',
  },
  mai: {
    navHome: 'मुख्य पृष्ठ',
    navServices: 'सेवासभ',
    navAiAssistant: 'AI सहायक',
    ctaGetHelp: 'अखनहि मदद पाउ',
  },
};

export function getUiStrings(langCode: string): LanguageUiStrings {
  const partial = TRANSLATIONS[langCode] ?? {};
  return { ...EN_STRINGS, ...partial };
}
