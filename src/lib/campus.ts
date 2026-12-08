/**
 * Campus map. Rename these to your real buildings — keys are stored in the DB,
 * so keep keys stable once seeded. x/y are rough positions in metres.
 */
export const CAMPUS = [
  { key: "library", name: "Central Library", x: 0, y: 0 },
  { key: "canteen", name: "Main Canteen", x: 180, y: 40 },
  { key: "block-a", name: "Academic Block A", x: -150, y: 120 },
  { key: "block-b", name: "Academic Block B", x: -150, y: -110 },
  { key: "labs", name: "Lab Complex", x: -320, y: 0 },
  { key: "auditorium", name: "Auditorium", x: 240, y: -160 },
  { key: "sports", name: "Sports Complex", x: 520, y: 220 },
  { key: "hostel", name: "Hostel Gate", x: 620, y: -40 },
  { key: "parking", name: "Parking Lot", x: 330, y: 330 },
  { key: "admin", name: "Admin Block", x: 60, y: 260 },
] as const;

export type LocationKey = (typeof CAMPUS)[number]["key"];

export const CUSTODY_POINTS = [
  "Security Desk, Main Gate",
  "Lost & Found Office, Admin Block",
  "Library Front Desk",
  "Still with finder",
];

export function locationName(key: string): string {
  return CAMPUS.find((l) => l.key === key)?.name ?? key;
}

/** Straight-line distance in metres between two campus locations. */
export function distance(a: string, b: string): number {
  const p = CAMPUS.find((l) => l.key === a);
  const q = CAMPUS.find((l) => l.key === b);
  if (!p || !q) return 400;
  return Math.round(Math.hypot(p.x - q.x, p.y - q.y));
}

/** Walking time at ~80 m/min. */
export function walkMinutes(a: string, b: string): number {
  return Math.max(1, Math.round(distance(a, b) / 80));
}
