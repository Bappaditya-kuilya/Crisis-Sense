import type { CoastalWeatherSnapshot } from "../types/incident.ts";

const HALDIA_COAST_LAT = 22.0257;
const HALDIA_COAST_LNG = 88.0583;
const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedWeather: { snapshot: CoastalWeatherSnapshot; cachedAt: number } | null = null;

export function classifyWeatherRisk(params: {
  windSpeedKmh: number;
  windGustsKmh: number;
  precipitationMm: number;
  pressureHpa: number;
}): {
  cyclone_advisory_tier: CoastalWeatherSnapshot["cyclone_advisory_tier"];
  coastal_flood_risk: CoastalWeatherSnapshot["coastal_flood_risk"];
  condition_label: string;
} {
  const { windSpeedKmh, windGustsKmh, precipitationMm, pressureHpa } = params;

  let cyclone_advisory_tier: CoastalWeatherSnapshot["cyclone_advisory_tier"] = "Normal";
  if (windGustsKmh >= 85 || windSpeedKmh >= 65 || pressureHpa <= 990) {
    cyclone_advisory_tier = "Severe Cyclone";
  } else if (windGustsKmh >= 55 || windSpeedKmh >= 42 || pressureHpa <= 998) {
    cyclone_advisory_tier = "Warning";
  } else if (windGustsKmh >= 35 || precipitationMm >= 10) {
    cyclone_advisory_tier = "Watch";
  }

  let coastal_flood_risk: CoastalWeatherSnapshot["coastal_flood_risk"] = "Low";
  if (precipitationMm >= 25 || cyclone_advisory_tier === "Severe Cyclone") {
    coastal_flood_risk = "Severe";
  } else if (precipitationMm >= 12 || cyclone_advisory_tier === "Warning") {
    coastal_flood_risk = "High";
  } else if (precipitationMm >= 4 || cyclone_advisory_tier === "Watch") {
    coastal_flood_risk = "Moderate";
  }

  let condition_label = "Partly Cloudy · Coastal Breeze";
  if (precipitationMm >= 20 && windGustsKmh >= 50) {
    condition_label = "Heavy Cyclonic Squall & Downpour";
  } else if (precipitationMm >= 8) {
    condition_label = "Heavy Monsoon Rainfall";
  } else if (precipitationMm > 0.5) {
    condition_label = "Active Coastal Showers";
  } else if (windGustsKmh >= 40) {
    condition_label = "Strong Bay Gusts";
  }

  return { cyclone_advisory_tier, coastal_flood_risk, condition_label };
}

export function buildCoastalFallbackWeather(): CoastalWeatherSnapshot {
  const windSpeedKmh = 46;
  const windGustsKmh = 64;
  const precipitationMm = 16.4;
  const pressureHpa = 996;
  const risk = classifyWeatherRisk({
    windSpeedKmh,
    windGustsKmh,
    precipitationMm,
    pressureHpa,
  });

  return {
    location_name: "Purba Medinipur Coast (Haldia – Digha)",
    lat: HALDIA_COAST_LAT,
    lng: HALDIA_COAST_LNG,
    temperature_c: 26.8,
    wind_speed_kmh: windSpeedKmh,
    wind_gusts_kmh: windGustsKmh,
    precipitation_mm: precipitationMm,
    pressure_hpa: pressureHpa,
    ...risk,
    source: "coastal-fallback",
    observed_at: new Date().toISOString(),
  };
}

export async function getCoastalWeatherSnapshot(): Promise<CoastalWeatherSnapshot> {
  if (cachedWeather && Date.now() - cachedWeather.cachedAt < WEATHER_CACHE_TTL_MS) {
    return cachedWeather.snapshot;
  }

  try {
    // Strictly allowlisted keyless Open-Meteo endpoint (zero SSRF risk)
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${HALDIA_COAST_LAT}&longitude=${HALDIA_COAST_LNG}` +
      `&current=temperature_2m,precipitation,surface_pressure,wind_speed_10m,wind_gusts_10m&timezone=Asia%2FKolkata`;

    const res = await fetch(url, {
      headers: {
        "User-Agent": "CrisisSense-Coastal-Ops/2.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        surface_pressure?: number;
        wind_speed_10m?: number;
        wind_gusts_10m?: number;
      };
    };

    const current = json.current;
    if (!current || typeof current.temperature_2m !== "number") {
      throw new Error("Unexpected weather payload");
    }

    const windSpeedKmh = Math.round((current.wind_speed_10m ?? 18) * 10) / 10;
    const windGustsKmh = Math.round((current.wind_gusts_10m ?? windSpeedKmh + 8) * 10) / 10;
    const precipitationMm = Math.round((current.precipitation ?? 0) * 10) / 10;
    const pressureHpa = Math.round(current.surface_pressure ?? 1006);

    const risk = classifyWeatherRisk({
      windSpeedKmh,
      windGustsKmh,
      precipitationMm,
      pressureHpa,
    });

    const snapshot: CoastalWeatherSnapshot = {
      location_name: "Purba Medinipur Coast (Haldia – Digha)",
      lat: HALDIA_COAST_LAT,
      lng: HALDIA_COAST_LNG,
      temperature_c: Math.round(current.temperature_2m * 10) / 10,
      wind_speed_kmh: windSpeedKmh,
      wind_gusts_kmh: windGustsKmh,
      precipitation_mm: precipitationMm,
      pressure_hpa: pressureHpa,
      ...risk,
      source: "open-meteo-live",
      observed_at: new Date().toISOString(),
    };

    cachedWeather = { snapshot, cachedAt: Date.now() };
    return snapshot;
  } catch {
    const fallback = buildCoastalFallbackWeather();
    cachedWeather = { snapshot: fallback, cachedAt: Date.now() - WEATHER_CACHE_TTL_MS + 60_000 };
    return fallback;
  }
}
