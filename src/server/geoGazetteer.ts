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
    aliases: ["durgachak sector b", "durgachak", "sector b school", "durgachak primary school"],
    lat: 22.0758,
    lng: 88.1419,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Haldia Railway Station",
    aliases: ["haldia station", "haldia railway", "haldia"],
    lat: 22.0257,
    lng: 88.0583,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Uluberia Ward 7",
    aliases: ["uluberia", "uluberia ward 7", "uluberia market"],
    lat: 22.4694,
    lng: 88.1095,
    district: "Howrah, WB",
  },
  {
    name: "Contai Central Road",
    aliases: ["contai", "kanthi", "contai bus stand", "contai hospital", "contai ward 4"],
    lat: 21.7781,
    lng: 87.7517,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Old Digha Sea Embankment",
    aliases: ["digha", "old digha", "new digha", "digha beach", "digha embankment"],
    lat: 21.6266,
    lng: 87.5074,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Tamluk Hospital More",
    aliases: ["tamluk", "tamluk hospital", "tamluk more", "tamluk ghat"],
    lat: 22.2886,
    lng: 87.9245,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Mandarmani Coastal Road",
    aliases: ["mandarmani", "tajpur", "shankarpur"],
    lat: 21.6669,
    lng: 87.7042,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Nandigram Block 1 Bridge",
    aliases: ["nandigram", "nandigram bridge", "reyapara"],
    lat: 22.0086,
    lng: 87.9896,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Kolaghat Thermal Bridge",
    aliases: ["kolaghat", "kolaghat bridge", "mecheda"],
    lat: 22.4357,
    lng: 87.8685,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Diamond Harbour Ferry Ghat",
    aliases: ["diamond harbour", "diamond harbor", "kakdwip", "namkhana"],
    lat: 22.1927,
    lng: 88.1895,
    district: "South 24 Parganas, WB",
  },
  {
    name: "Egra College Road",
    aliases: ["egra", "egra college", "ramnagar"],
    lat: 21.8985,
    lng: 87.5378,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Panskura Station Road",
    aliases: ["panskura", "panskura station", "panskura bridge"],
    lat: 22.3988,
    lng: 87.7418,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Khejuri River Embankment",
    aliases: ["khejuri", "khejuri ghat", "bhagwanpur"],
    lat: 21.8698,
    lng: 87.9472,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Mahishadal Rajbari Road",
    aliases: ["mahishadal", "sutahata", "geokhali"],
    lat: 22.1816,
    lng: 87.9912,
    district: "Purba Medinipur, WB",
  },
  {
    name: "Salt Lake Sector V, Kolkata",
    aliases: ["salt lake", "sector v", "kolkata", "howrah station", "sealdah"],
    lat: 22.5726,
    lng: 88.3639,
    district: "Kolkata, WB",
  },
];

export function resolveKnownCoordinates(location: string | null): {
  lat: number;
  lng: number;
  canonical: string;
} | null {
  if (!location) return null;
  const normalized = location.toLowerCase().trim();
  if (!normalized) return null;

  for (const loc of KNOWN_LOCATIONS) {
    if (
      normalized.includes(loc.name.toLowerCase()) ||
      loc.aliases.some((alias) => normalized.includes(alias))
    ) {
      return {
        lat: loc.lat,
        lng: loc.lng,
        canonical: loc.name,
      };
    }
  }
  return null;
}
