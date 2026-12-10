export type UiLanguage = "en" | "hi" | "bn";

export interface UiDictionary {
  brand: string;
  operational: string;
  fallbackShort: string;
  navDashboard: string;
  navLiveMap: string;
  navQueue: string;
  navChat: string;
  navAnalytics: string;
  navSimulation: string;
  navSettings: string;
  heroKicker: string;
  heroTitleStart: string;
  heroTitleAccent: string;
  heroSubtitle: string;
  floodAlertTitle: string;
  floodAlertSub: string;
  allSystemsNominal: string;
  fallbackActive: string;
  systemOnline: string;
  geminiConnected: string;
  deterministicFallback: string;
  critical: string;
  high: string;
  medium: string;
  low: string;
  incidentQueue: string;
  searchPlaceholder: string;
  all: string;
  needsVerification: string;
  mergedOnly: string;
  rejected: string;
  verify: string;
  review: string;
  view: string;
  confidence: string;
  reason: string;
  unknownLocation: string;
  people: string;
  injured: string;
  mergedReports: string;
  liveMap: string;
  verifiedLocationsNotice: string;
  withheldLabel: string;
  trustPanel: string;
  viewDetails: string;
  accuracy: string;
  hallucinationRate: string;
  extractionSuccess: string;
  quickActions: string;
  simulateNight: string;
  simulateNightSub: string;
  voiceInput: string;
  voiceInputSub: string;
  exportLabel: string;
  exportSub: string;
  newReport: string;
  singleMessage: string;
  bulkPaste: string;
  submitTriage: string;
  triaging: string;
  confirmAction: string;
  editAction: string;
  rejectAction: string;
  suggestedResourcesTitle: string;
  suggestionOnlyBadge: string;
  approvePlan: string;
  planApproved: string;
  agentTraceTitle: string;
  runBenchmark: string;
  runningBenchmark: string;
  disclaimer: string;
  builtForTomorrow: string;
  intakeRateTitle: string;
  intakeRateSubtitle: string;
  allReportsSeries: string;
  criticalHighSeries: string;
  last24hTotal: string;
  peakRate: string;
  currentHour: string;
  reliefResourcesToggle: string;
  reliefHospital: string;
  reliefShelter: string;
  reliefSupply: string;
  navAdvisories: string;
  navResources: string;
  citizenSosPortal: string;
  controlRoomMode: string;
  notificationsTitle: string;
  coastalWeatherTitle: string;
  signInOperator: string;
  signOutOperator: string;
  darkModeLabel: string;
  lightModeLabel: string;
  routeNearest: string;
  clearRoute: string;
  sitRepTitle: string;
  sitRepSub: string;
  voiceListening: string;
  voiceStandby: string;
  urgencyVolumeTitle: string;
  urgencyVolumeSubtitle: string;
  chartModeArea: string;
  chartModeBar: string;
}

export const TRANSLATIONS: Record<UiLanguage, UiDictionary> = {
  en: {
    brand: "CrisisSense",
    operational: "Operational",
    fallbackShort: "Fallback Mode",
    navDashboard: "Dashboard",
    navLiveMap: "Live Map",
    navQueue: "Incident Queue",
    navChat: "AI Command Chat",
    navAnalytics: "Analytics",
    navSimulation: "Simulation",
    navSettings: "Settings",
    heroKicker: "Live · Disaster Response Command",
    heroTitleStart: "From chaos to ",
    heroTitleAccent: "clarity.",
    heroSubtitle: "AI-powered triage for faster, smarter disaster response.",
    floodAlertTitle: "Flood Alert",
    floodAlertSub: "Live Updates",
    allSystemsNominal: "All Systems Nominal",
    fallbackActive: "Fallback Triage Active",
    systemOnline: "System Online",
    geminiConnected: "Gemini Connected",
    deterministicFallback: "Deterministic Fallback",
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Low",
    incidentQueue: "Incident Queue",
    searchPlaceholder: "Search incidents...",
    all: "All",
    needsVerification: "Needs Verification",
    mergedOnly: "Merged",
    rejected: "Rejected",
    verify: "Verify",
    review: "Review",
    view: "View",
    confidence: "Confidence",
    reason: "Reason",
    unknownLocation: "Unknown (Not Stated)",
    people: "people",
    injured: "injured",
    mergedReports: "merged reports",
    liveMap: "Live Map",
    verifiedLocationsNotice: "Verified locations plotted",
    withheldLabel: "withheld (unlocated)",
    trustPanel: "Trust Panel",
    viewDetails: "View Details",
    accuracy: "Accuracy",
    hallucinationRate: "Hallucination Rate",
    extractionSuccess: "Extraction Success",
    quickActions: "Quick Actions",
    simulateNight: "Simulate Night",
    simulateNightSub: "Replay a disaster scenario",
    voiceInput: "Voice Input",
    voiceInputSub: "Speak a report",
    exportLabel: "Export",
    exportSub: "Download report",
    newReport: "New Report",
    singleMessage: "Single / Voice",
    bulkPaste: "Bulk Paste",
    submitTriage: "Run Triage Pipeline",
    triaging: "Analyzing...",
    confirmAction: "Confirm",
    editAction: "Edit Details",
    rejectAction: "Reject",
    suggestedResourcesTitle: "Suggested Resources",
    suggestionOnlyBadge: "Suggested Only — Human Approval Required (No Auto-Dispatch)",
    approvePlan: "Approve Plan",
    planApproved: "Plan Approved",
    agentTraceTitle: "5-Agent Pipeline Trace",
    runBenchmark: "Run 25-Case Benchmark",
    runningBenchmark: "Running Benchmark...",
    disclaimer:
      "This is a decision-support prototype, not a real emergency service. All AI rankings and resource plans require human operator verification and never auto-dispatch.",
    builtForTomorrow: "Built for a safer tomorrow",
    intakeRateTitle: "Incoming Distress Report Rate (24h)",
    intakeRateSubtitle:
      "Hourly citizen alerts triaged across SMS, WhatsApp, voice, and social feeds.",
    allReportsSeries: "All Reports",
    criticalHighSeries: "Critical & High",
    last24hTotal: "24h Total",
    peakRate: "Peak",
    currentHour: "This Hour",
    reliefResourcesToggle: "Emergency Relief Resources",
    reliefHospital: "Hospital",
    reliefShelter: "Flood Shelter",
    reliefSupply: "Supply Station",
    navAdvisories: "Advisories",
    navResources: "Shelters & Units",
    citizenSosPortal: "Citizen SOS",
    controlRoomMode: "Control Room",
    notificationsTitle: "Live Alert Center",
    coastalWeatherTitle: "Coastal Weather & Flood Risk",
    signInOperator: "Operator Sign-In",
    signOutOperator: "Sign Out",
    darkModeLabel: "Dark Shift",
    lightModeLabel: "Day Shift",
    routeNearest: "Route Nearest",
    clearRoute: "Clear Route",
    sitRepTitle: "Command SitRep Brief",
    sitRepSub: "NDMA/NDRF district situation brief (suggestion-only)",
    voiceListening: "Live Voice Capture",
    voiceStandby: "Microphone Standby",
    urgencyVolumeTitle: "24h Distress Intake Volume by Urgency",
    urgencyVolumeSubtitle:
      "Hourly severity composition across Critical (P0), High (P1), Medium (P2), and Low (P3).",
    chartModeArea: "Stacked Area",
    chartModeBar: "Hourly Bars",
  },
  hi: {
    brand: "CrisisSense",
    operational: "सक्रिय",
    fallbackShort: "फ़ॉलबैक मोड",
    navDashboard: "डैशबोर्ड",
    navLiveMap: "लाइव मानचित्र",
    navQueue: "घटना कतार",
    navChat: "एआई कमांड चैट",
    navAnalytics: "विश्लेषण",
    navSimulation: "सिमुलेशन",
    navSettings: "सेटिंग्स",
    heroKicker: "लाइव · आपदा प्रतिक्रिया कमांड",
    heroTitleStart: "अव्यवस्था से ",
    heroTitleAccent: "स्पष्टता।",
    heroSubtitle: "तेज़ और सटीक आपदा प्रतिक्रिया के लिए एआई-संचालित ट्रायेज।",
    floodAlertTitle: "बाढ़ चेतावनी",
    floodAlertSub: "लाइव अपडेट",
    allSystemsNominal: "सभी सिस्टम सामान्य",
    fallbackActive: "फ़ॉलबैक ट्रायेज सक्रिय",
    systemOnline: "सिस्टम ऑनलाइन",
    geminiConnected: "जेमिनी जुड़ा हुआ है",
    deterministicFallback: "नियमित फ़ॉलबैक इंजन",
    critical: "अति गंभीर",
    high: "उच्च",
    medium: "मध्यम",
    low: "कम",
    incidentQueue: "घटना कतार",
    searchPlaceholder: "घटनाएँ खोजें...",
    all: "सभी",
    needsVerification: "सत्यापन आवश्यक",
    mergedOnly: "संयुक्त",
    rejected: "अस्वीकृत",
    verify: "सत्यापित करें",
    review: "समीक्षा",
    view: "देखें",
    confidence: "विश्वास स्तर",
    reason: "कारण",
    unknownLocation: "अज्ञात (उल्लिखित नहीं)",
    people: "लोग",
    injured: "घायल",
    mergedReports: "संयुक्त रिपोर्ट",
    liveMap: "लाइव मानचित्र",
    verifiedLocationsNotice: "सत्यापित स्थान प्रदर्शित",
    withheldLabel: "रोके गए (स्थान अज्ञात)",
    trustPanel: "विश्वास पैनल",
    viewDetails: "विवरण देखें",
    accuracy: "सटीकता",
    hallucinationRate: "भ्रम दर",
    extractionSuccess: "निष्कर्षण सफलता",
    quickActions: "त्वरित कार्य",
    simulateNight: "रात्रि सिमुलेशन",
    simulateNightSub: "आपदा परिदृश्य चलाएँ",
    voiceInput: "वॉइस इनपुट",
    voiceInputSub: "रिपोर्ट बोलें",
    exportLabel: "निर्यात",
    exportSub: "रिपोर्ट डाउनलोड करें",
    newReport: "नई रिपोर्ट",
    singleMessage: "एकल / वॉइस",
    bulkPaste: "बल्क पेस्ट",
    submitTriage: "ट्रायेज चलाएँ",
    triaging: "विश्लेषण जारी...",
    confirmAction: "पुष्टि करें",
    editAction: "संपादित करें",
    rejectAction: "अस्वीकार करें",
    suggestedResourcesTitle: "सुझाए गए संसाधन",
    suggestionOnlyBadge: "केवल सुझाव — मानव अनुमोदन आवश्यक (कोई ऑटो-डिस्पैच नहीं)",
    approvePlan: "योजना स्वीकृत करें",
    planApproved: "योजना स्वीकृत",
    agentTraceTitle: "5-एजेंट पाइपलाइन ट्रेस",
    runBenchmark: "25-केस बेंचमार्क चलाएँ",
    runningBenchmark: "बेंचमार्क चल रहा है...",
    disclaimer:
      "यह केवल निर्णय-सहायता प्रोटोटाइप है, वास्तविक आपातकालीन सेवा नहीं। सभी एआई सुझावों के लिए मानव सत्यापन आवश्यक है और कोई ऑटो-डिस्पैच नहीं होता।",
    builtForTomorrow: "सुरक्षित कल के लिए निर्मित",
    intakeRateTitle: "आने वाली संकट रिपोर्ट दर (24 घंटे)",
    intakeRateSubtitle: "पिछले 24 घंटों में प्रति घंटे प्राप्त नागरिक संकट संदेशों की दर।",
    allReportsSeries: "सभी रिपोर्ट",
    criticalHighSeries: "गंभीर और उच्च",
    last24hTotal: "24 घंटे कुल",
    peakRate: "चरम",
    currentHour: "वर्तमान घंटा",
    reliefResourcesToggle: "आपातकालीन राहत संसाधन",
    reliefHospital: "अस्पताल",
    reliefShelter: "बाढ़ आश्रय",
    reliefSupply: "आपूर्ति केंद्र",
    navAdvisories: "सार्वजनिक चेतावनी",
    navResources: "आश्रय और टीमें",
    citizenSosPortal: "नागरिक SOS",
    controlRoomMode: "कंट्रोल रूम",
    notificationsTitle: "लाइव अलर्ट केंद्र",
    coastalWeatherTitle: "तटीय मौसम और बाढ़ जोखिम",
    signInOperator: "ऑपरेटर साइन-इन",
    signOutOperator: "साइन आउट",
    darkModeLabel: "डार्क शिफ्ट",
    lightModeLabel: "डे शिफ्ट",
    routeNearest: "निकटतम राहत मार्ग",
    clearRoute: "मार्ग हटाएँ",
    sitRepTitle: "कमांड सिटरेप ब्रीफ़",
    sitRepSub: "एनडीएमए/एनडीआरएफ जिला स्थिति रिपोर्ट (केवल सुझाव)",
    voiceListening: "लाइव आवाज़ रिकॉर्डिंग",
    voiceStandby: "माइक्रोफ़ोन तैयार",
    urgencyVolumeTitle: "24 घंटे की संकट रिपोर्ट (गंभीरता के अनुसार)",
    urgencyVolumeSubtitle: "अति गंभीर (P0), उच्च (P1), मध्यम (P2) और कम (P3) स्तर का प्रति घंटा वितरण।",
    chartModeArea: "स्टैक्ड एरिया",
    chartModeBar: "प्रति घंटा बार",
  },
  bn: {
    brand: "CrisisSense",
    operational: "সচল",
    fallbackShort: "ফলব্যাক মোড",
    navDashboard: "ড্যাশবোর্ড",
    navLiveMap: "লাইভ মানচিত্র",
    navQueue: "ঘটনা তালিকা",
    navChat: "এআই কমান্ড চ্যাট",
    navAnalytics: "বিশ্লেষণ",
    navSimulation: "সিমুলেশন",
    navSettings: "সেটিংস",
    heroKicker: "লাইভ · দুর্যোগ প্রতিক্রিয়া কমান্ড",
    heroTitleStart: "বিশৃঙ্খলা থেকে ",
    heroTitleAccent: "স্পষ্টতা।",
    heroSubtitle: "দ্রুত ও কার্যকর দুর্যোগ মোকাবিলায় এআই-চালিত ট্রায়াজ।",
    floodAlertTitle: "বন্যা সতর্কতা",
    floodAlertSub: "লাইভ আপডেট",
    allSystemsNominal: "সব সিস্টেম স্বাভাবিক",
    fallbackActive: "ফলব্যাক ইঞ্জিন সচল",
    systemOnline: "সিস্টেম অনলাইন",
    geminiConnected: "জেমিনি সংযুক্ত",
    deterministicFallback: "নিয়ম-ভিত্তিক ফলব্যাক",
    critical: "অতি জরুরি",
    high: "উচ্চ",
    medium: "মাঝারি",
    low: "কম",
    incidentQueue: "ঘটনা তালিকা",
    searchPlaceholder: "ঘটনা অনুসন্ধান করুন...",
    all: "সব",
    needsVerification: "যাচাই প্রয়োজন",
    mergedOnly: "একত্রিত",
    rejected: "বাতিল",
    verify: "যাচাই করুন",
    review: "পর্যালোচনা",
    view: "দেখুন",
    confidence: "আত্মবিশ্বাস",
    reason: "কারণ",
    unknownLocation: "অজানা (উল্লেখ নেই)",
    people: "জন",
    injured: "আহত",
    mergedReports: "একত্রিত রিপোর্ট",
    liveMap: "লাইভ মানচিত্র",
    verifiedLocationsNotice: "যাচাইকৃত অবস্থান প্রদর্শিত",
    withheldLabel: "স্থগিত (অবস্থান অজানা)",
    trustPanel: "ট্রাস্ট প্যানেল",
    viewDetails: "বিস্তারিত দেখুন",
    accuracy: "সঠিকতা",
    hallucinationRate: "ভ্রান্তি হার",
    extractionSuccess: "তথ্য নিষ্কাশন",
    quickActions: "দ্রুত পদক্ষেপ",
    simulateNight: "রাতের সিমুলেশন",
    simulateNightSub: "দুর্যোগ পরিস্থিতি চালান",
    voiceInput: "ভয়েস ইনপুট",
    voiceInputSub: "রিপোর্ট বলুন",
    exportLabel: "এক্সপোর্ট",
    exportSub: "রিপোর্ট ডাউনলোড",
    newReport: "নতুন রিপোর্ট",
    singleMessage: "একক / ভয়েস",
    bulkPaste: "বাল্ক পেস্ট",
    submitTriage: "ট্রায়াজ চালান",
    triaging: "বিশ্লেষণ চলছে...",
    confirmAction: "নিশ্চিত করুন",
    editAction: "সম্পাদনা",
    rejectAction: "বাতিল করুন",
    suggestedResourcesTitle: "প্রস্তাবিত সম্পদ",
    suggestionOnlyBadge: "শুধুমাত্র প্রস্তাব — মানব অনুমোদন বাধ্যতামূলক (অটো-ডিসপ্যাচ নেই)",
    approvePlan: "পরিকল্পনা অনুমোদন",
    planApproved: "পরিকল্পনা অনুমোদিত",
    agentTraceTitle: "৫-এজেন্ট পাইপলাইন ট্রেস",
    runBenchmark: "২৫-কেস বেঞ্চমার্ক চালান",
    runningBenchmark: "বেঞ্চমার্ক চলছে...",
    disclaimer:
      "এটি শুধুমাত্র সিদ্ধান্ত-সহায়ক প্রোটোটাইপ, প্রকৃত জরুরি পরিষেবা নয়। সমস্ত এআই র‍্যাঙ্কিং এবং প্রস্তাবের জন্য মানব যাচাই আবশ্যক এবং কোনো অটো-ডিসপ্যাচ হয় না।",
    builtForTomorrow: "নিরাপদ আগামীকালের জন্য নির্মিত",
    intakeRateTitle: "জরুরি রিপোর্ট আসার হার (২৪ ঘণ্টা)",
    intakeRateSubtitle: "গত ২৪ ঘণ্টায় প্রতি ঘণ্টায় প্রাপ্ত নাগরিক জরুরি বার্তার হার।",
    allReportsSeries: "সব রিপোর্ট",
    criticalHighSeries: "অতি জরুরি ও উচ্চ",
    last24hTotal: "২৪ ঘণ্টায় মোট",
    peakRate: "সর্বোচ্চ",
    currentHour: "এই ঘণ্টায়",
    reliefResourcesToggle: "জরুরি ত্রাণ সম্পদ",
    reliefHospital: "হাসপাতাল",
    reliefShelter: "বন্যা আশ্রয়কেন্দ্র",
    reliefSupply: "সরবরাহ কেন্দ্র",
    navAdvisories: "জনসতর্কতা",
    navResources: "আশ্রয় ও দল",
    citizenSosPortal: "সিটিজেন SOS",
    controlRoomMode: "কন্ট্রোল রুম",
    notificationsTitle: "লাইভ অ্যালার্ট কেন্দ্র",
    coastalWeatherTitle: "উপকূলীয় আবহাওয়া ও বন্যা ঝুঁকি",
    signInOperator: "অপারেটর সাইন-ইন",
    signOutOperator: "সাইন আউট",
    darkModeLabel: "ডার্ক শিফট",
    lightModeLabel: "ডে শিফট",
    routeNearest: "নিকটতম ত্রাণ পথ",
    clearRoute: "পথ মুছুন",
    sitRepTitle: "কমান্ড সিটরেপ ব্রিফ",
    sitRepSub: "এনডিএমএ/এনডিআরএফ জেলা পরিস্থিতি রিপোর্ট (শুধুমাত্র প্রস্তাব)",
    voiceListening: "লাইভ ভয়েস রেকর্ডিং",
    voiceStandby: "মাইক্রোফোন প্রস্তুত",
    urgencyVolumeTitle: "২৪ ঘণ্টার জরুরি রিপোর্টের মাত্রা অনুযায়ী বিশ্লেষণ",
    urgencyVolumeSubtitle:
      "অতি জরুরি (P0), উচ্চ (P1), মাঝারি (P2) এবং কম (P3) স্তরের ঘণ্টাভিত্তিক চিত্র।",
    chartModeArea: "স্ট্যাকড এরিয়া",
    chartModeBar: "ঘণ্টাভিত্তিক বার",
  },
};
