import type Database from "better-sqlite3";
import type { RescueUnitStatus, RescueUnitType } from "../../types/incident.ts";
import { EMERGENCY_RELIEF_RESOURCES, deriveResourceStatus } from "../../utils/reliefResources.ts";

export function seedAdvisoriesIfEmpty(db: Database.Database): void {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM public_advisories").get() as { cnt: number };
  if (row.cnt > 0) return;

  const now = Date.now();
  const insert = db.prepare(`
    INSERT INTO public_advisories (
      id, target_block, severity, title_en, title_hi, title_bn,
      body_en, body_hi, body_bn, active, published_by, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    insert.run(
      "adv-digha-coastal-01",
      "Digha & Mandarmani",
      "Red Evacuation",
      "Coastal Surge Evacuation Advisory — Low-Lying Embankment Zones",
      "तटीय उफान निकासी चेतावनी — निचले तटबंध क्षेत्र",
      "উপকূলীয় জলোচ্ছ্বাস সতর্কতা — নিচু বাঁধ এলাকা খালি করুন",
      "Residents within 500m of Old Digha and Mandarmani sea embankments should move to elevated RCC Cyclone Shelters immediately. Avoid downed power poles and flooded approaches.",
      "ओल्ड दीघा और मंदारमनी समुद्री तटबंध के 500 मीटर के भीतर के निवासी तुरंत ऊंचे आरसीसी चक्रवात आश्रयों में जाएं। गिरे हुए बिजली के खंभों से दूर रहें।",
      "ওল্ড দিঘা ও মন্দারমণি বাঁধের ৫০০ মিটারের মধ্যে থাকা বাসিন্দারা অবিলম্বে উঁচু আরসিসি ঘূর্ণিঝড় আশ্রয়কেন্দ্রে চলে যান। ছেঁড়া বিদ্যুতের তার থেকে দূরে থাকুন।",
      1,
      "Purba Medinipur District EOC",
      new Date(now - 18 * 60 * 1000).toISOString(),
    );
    insert.run(
      "adv-haldia-tamluk-02",
      "Haldia & Tamluk",
      "Orange Warning",
      "Urban Waterlogging & Feeder Isolation Alert",
      "शहरी जलभराव और बिजली फीडर कटौती अलर्ट",
      "শহরাঞ্চলে জলজমা ও বিদ্যুৎ সংযোগ বিচ্ছিন্ন সতর্কতা",
      "Heavy waterlogging reported near Tamluk Hospital More and Haldia Sector B. Keep drinking water stored, stay clear of submerged transformers, and report emergencies via 112 or Citizen SOS.",
      "तामलुक हॉस्पिटल मोड़ और हल्दिया सेक्टर B में भारी जलभराव है। पीने का पानी सुरक्षित रखें, डूबे ट्रांसफार्मर से दूर रहें और 112 या सिटिज़न SOS पर सूचना दें।",
      "তমলুক হাসপাতাল মোড় ও হলদিয়া সেক্টর বি-তে প্রবল জল জমেছে। পানীয় জল মজুত রাখুন, জলে ডোবা ট্রান্সফর্মার এড়িয়ে চলুন এবং ১১২ বা সিটিজেন SOS-এ জানান।",
      1,
      "Purba Medinipur District EOC",
      new Date(now - 9 * 60 * 1000).toISOString(),
    );
  });
  tx();
}

export function seedReliefResourcesIfEmpty(db: Database.Database): void {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM relief_resources").get() as { cnt: number };
  if (row.cnt > 0) return;

  const initialCapacities: Record<string, { total: number; occupied: number }> = {
    "res-hosp-tamluk": { total: 420, occupied: 295 },
    "res-hosp-haldia": { total: 250, occupied: 184 },
    "res-hosp-contai": { total: 300, occupied: 178 },
    "res-hosp-uluberia": { total: 500, occupied: 390 },
    "res-shelter-digha": { total: 650, occupied: 540 },
    "res-shelter-nandigram": { total: 480, occupied: 290 },
    "res-shelter-mandarmani": { total: 400, occupied: 335 },
    "res-shelter-diamond": { total: 520, occupied: 260 },
    "res-supply-kolaghat": { total: 100, occupied: 38 },
    "res-supply-panskura": { total: 100, occupied: 42 },
    "res-supply-mahishadal": { total: 100, occupied: 20 },
  };

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO relief_resources (
      id, name, type, district, lat, lng, capacity_label, supplies_summary,
      total_capacity, occupied_count, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const r of EMERGENCY_RELIEF_RESOURCES) {
      const cap = initialCapacities[r.id] ?? { total: 200, occupied: 80 };
      const derived = deriveResourceStatus(cap.occupied, cap.total, r.status);
      insert.run(
        r.id,
        r.name,
        r.type,
        r.district,
        r.lat,
        r.lng,
        r.capacityLabel,
        r.suppliesSummary,
        cap.total,
        cap.occupied,
        derived,
        now,
      );
    }
  });
  tx();
}

export function seedRescueUnitsIfEmpty(db: Database.Database): void {
  const row = db.prepare("SELECT COUNT(*) as cnt FROM rescue_units").get() as { cnt: number };
  if (row.cnt > 0) return;

  const now = new Date().toISOString();
  const seeds: Array<{
    id: string;
    callsign: string;
    unit_type: RescueUnitType;
    home_base: string;
    crew_size: number;
    status: RescueUnitStatus;
    assigned_incident_id: string | null;
    assigned_location: string | null;
  }> = [
    {
      id: "unit-ndrf-01",
      callsign: "NDRF-Boat-Alpha",
      unit_type: "NDRF Boat",
      home_base: "Kolaghat Boat Depot",
      crew_size: 4,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
    {
      id: "unit-ndrf-02",
      callsign: "NDRF-Boat-Bravo",
      unit_type: "NDRF Boat",
      home_base: "Haldia Port Staging",
      crew_size: 4,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
    {
      id: "unit-ndrf-03",
      callsign: "NDRF-Boat-Charlie",
      unit_type: "NDRF Boat",
      home_base: "Contai Flood Base",
      crew_size: 3,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
    {
      id: "unit-amb-108a",
      callsign: "108-Trauma-Haldia",
      unit_type: "Medical Ambulance",
      home_base: "Haldia SD Hospital",
      crew_size: 3,
      status: "Assigned (Approved)",
      assigned_incident_id: "inc-haldia-02",
      assigned_location: "Haldia, WB",
    },
    {
      id: "unit-amb-108b",
      callsign: "108-Pediatric-Uluberia",
      unit_type: "Medical Ambulance",
      home_base: "Uluberia Medical College",
      crew_size: 3,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
    {
      id: "unit-wbsedcl-01",
      callsign: "WBSEDCL-Grid-Rapid-1",
      unit_type: "Power Isolation",
      home_base: "Tamluk Substation",
      crew_size: 4,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
    {
      id: "unit-sdrf-eng-01",
      callsign: "SDRF-Clearance-2",
      unit_type: "SDRF Engineering",
      home_base: "Kolaghat Highway Camp",
      crew_size: 6,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
    {
      id: "unit-relief-01",
      callsign: "Relief-Water-Truck-4",
      unit_type: "Relief Supply Truck",
      home_base: "Panskura Relief Hub",
      crew_size: 2,
      status: "Standby",
      assigned_incident_id: null,
      assigned_location: null,
    },
  ];

  const insert = db.prepare(`
    INSERT INTO rescue_units (
      id, callsign, unit_type, home_base, crew_size, status,
      assigned_incident_id, assigned_location, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    for (const u of seeds) {
      insert.run(
        u.id,
        u.callsign,
        u.unit_type,
        u.home_base,
        u.crew_size,
        u.status,
        u.assigned_incident_id,
        u.assigned_location,
        now,
      );
    }
  });
  tx();
}
