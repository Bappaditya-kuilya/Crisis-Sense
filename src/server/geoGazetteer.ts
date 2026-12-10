export interface KnownLocation {
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  district: string;
}

export const KNOWN_LOCATIONS: KnownLocation[] = [
  {
    name: "Durgachak Sector B School, Haldia",
    aliases: [
      "durgachak sector b",
      "durgachak",
      "sector b school",
      "durgachak primary school",
      "दुर्गाचक",
      "দুর্গাচক",
    ],
    lat: 22.0758,
    lng: 88.1419,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Haldia Railway Station",
    aliases: ["haldia station", "haldia railway", "haldia", "हल्दिया", "हलदिया", "হলদিয়া", "হলদিয়া"],
    lat: 22.0257,
    lng: 88.0583,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Uluberia Ward 7",
    aliases: ["uluberia", "uluberia ward 7", "uluberia market", "उलूबेरिया", "উলুবেড়িয়া", "উলুবেড়িয়া"],
    lat: 22.4694,
    lng: 88.1095,
    district: "Howrah, WB",
  },
  {
    name: "Contai Central Road",
    aliases: [
      "contai",
      "kanthi",
      "contai bus stand",
      "contai hospital",
      "contai ward 4",
      "कोंटाई",
      "काँथी",
      "কাঁথি",
      "কন্টাই",
    ],
    lat: 21.7781,
    lng: 87.7517,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Old Digha Sea Embankment",
    aliases: [
      "digha",
      "old digha",
      "new digha",
      "digha beach",
      "digha embankment",
      "दीघा",
      "दिघा",
      "দিঘা",
      "দীঘা",
    ],
    lat: 21.6266,
    lng: 87.5074,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Tamluk Hospital More",
    aliases: ["tamluk", "tamluk hospital", "tamluk more", "tamluk ghat", "तामलुक", "তমলুক"],
    lat: 22.2886,
    lng: 87.9245,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Mandarmani Coastal Road",
    aliases: ["mandarmani", "tajpur", "shankarpur", "मंदारमणि", "মন্দারমণি", "তাজপুর"],
    lat: 21.6669,
    lng: 87.7042,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Nandigram Block 1 Bridge",
    aliases: ["nandigram", "nandigram bridge", "reyapara", "नंदीग्राम", "নন্দীগ্রাম"],
    lat: 22.0086,
    lng: 87.9896,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Kolaghat Thermal Bridge",
    aliases: ["kolaghat", "kolaghat bridge", "mecheda", "कोलाघाट", "কোলাঘাট", "মেচেদা"],
    lat: 22.4357,
    lng: 87.8685,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Diamond Harbour Ferry Ghat",
    aliases: [
      "diamond harbour",
      "diamond harbor",
      "kakdwip",
      "namkhana",
      "डायमंड हार्बर",
      "ডায়মন্ড হারবার",
      "কাকদ্বীপ",
    ],
    lat: 22.1927,
    lng: 88.1895,
    district: "South 24 Parganas, WB",
  },
  {
    name: "Egra College Road",
    aliases: ["egra", "egra college", "ramnagar", "एगरा", "এগরা", "রামনগর"],
    lat: 21.8985,
    lng: 87.5378,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Panskura Station Road",
    aliases: ["panskura", "panskura station", "panskura bridge", "पांशकुड़ा", "পাঁশকুড়া", "পাঁশকুড়া"],
    lat: 22.3988,
    lng: 87.7418,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Khejuri River Embankment",
    aliases: ["khejuri", "khejuri ghat", "bhagwanpur", "खेजुरी", "খেজুরি"],
    lat: 21.8698,
    lng: 87.9472,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Mahishadal Rajbari Road",
    aliases: ["mahishadal", "sutahata", "geokhali", "महिषादल", "মহিষাদল", "সুতাহাটা"],
    lat: 22.1816,
    lng: 87.9912,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Salt Lake Sector V, Kolkata",
    aliases: [
      "salt lake",
      "sector v",
      "kolkata",
      "howrah station",
      "sealdah",
      "कोलकाता",
      "কলকাতা",
      "সল্টলেক",
    ],
    lat: 22.5726,
    lng: 88.3639,
    district: "Kolkata, WB",
  },
];

/**
 * Computes exact Levenshtein edit distance between two lowercase ASCII strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  if (Math.abs(a.length - b.length) > 1) {
    // Fast-path when we only care about distance > 1 for gazetteer matching,
    // still compute exact distance for general callers.
  }

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

// Single-word gazetteer aliases (length >= 5) eligible for edit-distance-1 typo matching.
// Short aliases (like "egra" len 4) stay exact-only to avoid false-positive collisions.
const SINGLE_WORD_FUZZY_ALIASES: Array<{ alias: string; loc: KnownLocation }> = [];
for (const loc of KNOWN_LOCATIONS) {
  for (const alias of loc.aliases) {
    if (!alias.includes(" ") && alias.length >= 5) {
      SINGLE_WORD_FUZZY_ALIASES.push({ alias: alias.toLowerCase(), loc });
    }
  }
}

const COMMON_NON_PLACE_WORDS = new Set([
  "water",
  "flood",
  "house",
  "people",
  "urgent",
  "please",
  "rescue",
  "ground",
  "floor",
  "school",
  "bridge",
  "market",
  "station",
  "hospital",
  "ambulance",
  "family",
  "families",
  "child",
  "children",
  "elderly",
  "trapped",
  "stranded",
  "bleeding",
  "injured",
  "power",
  "night",
  "storm",
  "beach",
  "village",
  "road",
  "paani",
  "chhat",
  "bacche",
  "jaldi",
  "madad",
  "bhejo",
  "nouka",
  "pathao",
]);

/**
 * Finds the first verbatim token in raw citizen text that matches a known gazetteer
 * place within Levenshtein edit distance <= 1 (for aliases >= 5 chars).
 * Unknown villages strictly return null.
 */
export function findTypoTolerantGazetteerMatch(text: string): {
  matchedToken: string;
  startIndex: number;
  location: KnownLocation;
  matchType: "exact" | "typo_ed1";
} | null {
  const tokenRegex = /[A-Za-z]{4,}/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const rawToken = match[0];
    const tokenLower = rawToken.toLowerCase();
    if (COMMON_NON_PLACE_WORDS.has(tokenLower)) continue;

    // Exact match first
    for (const entry of SINGLE_WORD_FUZZY_ALIASES) {
      if (tokenLower === entry.alias) {
        return {
          matchedToken: rawToken,
          startIndex: match.index,
          location: entry.loc,
          matchType: "exact",
        };
      }
    }

    // Edit-distance-1 typo match (only for tokens length >= 5 to prevent false positives)
    if (tokenLower.length >= 5) {
      for (const entry of SINGLE_WORD_FUZZY_ALIASES) {
        if (Math.abs(tokenLower.length - entry.alias.length) > 1) continue;
        if (levenshteinDistance(tokenLower, entry.alias) === 1) {
          return {
            matchedToken: rawToken,
            startIndex: match.index,
            location: entry.loc,
            matchType: "typo_ed1",
          };
        }
      }
    }
  }
  return null;
}

/**
 * Local Gazetteer-Only Coordinate Resolver (coordinates NEVER come from LLM output).
 * 1. Exact/substring match against KNOWN_LOCATIONS name & aliases.
 * 2. Typo-tolerant match (Levenshtein edit distance === 1) for aliases length >= 5.
 * 3. Unknown villages / unrecognized locations strictly return null (lat: null, lng: null).
 */
export function resolveKnownCoordinates(location: string | null): {
  lat: number;
  lng: number;
  canonical: string;
  match_type: "exact" | "typo_ed1";
} | null {
  if (!location) return null;
  const normalized = location.toLowerCase().trim();
  if (!normalized) return null;

  // Pass 1: exact / substring match
  for (const loc of KNOWN_LOCATIONS) {
    if (
      normalized.includes(loc.name.toLowerCase()) ||
      loc.aliases.some((alias) => normalized.includes(alias))
    ) {
      return {
        lat: loc.lat,
        lng: loc.lng,
        canonical: loc.name,
        match_type: "exact",
      };
    }
  }

  // Pass 2: typo-tolerant match (edit distance === 1 on single-word aliases >= 5 chars)
  const fuzzy = findTypoTolerantGazetteerMatch(location);
  if (fuzzy) {
    return {
      lat: fuzzy.location.lat,
      lng: fuzzy.location.lng,
      canonical: fuzzy.location.name,
      match_type: fuzzy.matchType,
    };
  }

  return null;
}
