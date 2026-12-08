export type Kind = "lost" | "found";
export type ItemStatus = "open" | "matched" | "claimed" | "recovered" | "closed";
export type MatchState = "strong" | "possible" | "weak" | "rejected";

export const CATEGORIES = [
  "Electronics",
  "Bottles",
  "Bags",
  "Accessories",
  "ID & Cards",
  "Wallets",
  "Keys",
  "Books & Stationery",
  "Clothing",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categories that get restricted handling (blurred photo, admin-only details). */
export const SENSITIVE_CATEGORIES: string[] = ["ID & Cards", "Wallets", "Electronics", "Keys"];

export interface Item {
  id: string;
  kind: Kind;
  status: ItemStatus;
  reporter_id: string | null;
  title: string;
  description: string | null;
  category: string;
  color: string | null;
  brand: string | null;
  material: string | null;
  public_features: string[];
  private_features: string[];
  location: string;
  occurred_at: string;
  custody: string | null;
  image_url: string | null;
  sensitive: boolean;
  missing_info: string[];
  space_id: string;
  created_at: string;
}

/** A campus (permanent) or an event inside it (temporary, joined by QR code). */
export interface Space {
  id: string;
  name: string;
  kind: "campus" | "event";
  parent_id: string | null;
  venue: string | null;
  custody: string | null;
  starts_at: string | null;
  ends_at: string | null;
  join_code: string | null;
  created_by: string | null;
  created_at: string;
}

export const CAMPUS_SPACE = "campus";

/** What the Intake Agent produces from a photo and/or description. */
export interface ItemProfile {
  title: string;
  category: string;
  color: string | null;
  brand: string | null;
  material: string | null;
  public_features: string[];
  private_features: string[];
  description: string;
  missing_info: string[];
}

export interface Evidence {
  supporting: string[];
  conflicting: string[];
  missing: string[];
}

export interface ScoreBreakdown {
  category: number;
  color: number;
  brand: number;
  description: number;
  features: number;
  time: number;
  location: number;
  visual: number | null;
  penalty: number;
}

export interface Match {
  id: string;
  lost_id: string;
  found_id: string;
  score: number;
  breakdown: ScoreBreakdown;
  state: MatchState;
  evidence: Evidence;
  status: "pending" | "verifying" | "approved" | "rejected" | "recovered";
  created_at: string;
}

export interface Question {
  id: string;
  question: string;
  /** Hidden fact the answer is checked against. Never sent to the claimant. */
  expected: string;
}

export interface QuestionResult {
  id: string;
  verdict: "match" | "partial" | "mismatch";
  note: string;
}

export interface Evaluation {
  results: QuestionResult[];
  recommendation: "approve" | "review" | "reject";
  summary: string;
}

export type ClaimStatus =
  | "awaiting_location" // step 1: where did you lose it?
  | "awaiting_answers" //  step 2: hidden-detail questions
  | "finder_review" //     step 3: finder sees the answers, accepts or declines
  | "connected" //         step 4: both agreed, chat open
  | "returned" //          step 5: handed over
  | "rejected"
  // legacy admin-approval flow
  | "review" | "escalated" | "approved" | "recovered";

/** Step 1 of verification. `unsure` = "I don't know where I lost it" (see verification.ts for the fallback). */
export interface LocationAnswer {
  places: string[]; // campus location keys, up to 3
  unsure: boolean;
  last_seen_at?: string; // ISO; asked instead when unsure
}

export interface Claim {
  id: string;
  found_id: string;
  match_id: string | null;
  claimant_id: string;
  questions: Question[];
  answers: { id: string; answer: string }[];
  evaluation: Evaluation | null;
  status: ClaimStatus;
  collection_instructions: string | null;
  handover: { received_by: string; id_checked: boolean; notes?: string; at: string } | null;
  location_answer: LocationAnswer | null;
  location_ok: boolean | null;
  finder_decision: "accepted" | "declined" | null;
  connected_at: string | null;
  returned_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  claim_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

/**
 * An account. Attendees (role "student") belong to exactly one space and sign in with name + password;
 * admins (role "admin") have no space and sign in with email + password. password_hash never leaves the server.
 */
export interface Profile {
  id: string;
  name: string;
  role: "student" | "admin";
  department: string | null;
  space_id?: string | null;
  email?: string | null;
}

export interface AgentEvent {
  id: string;
  agent: "intake" | "matching" | "verification" | "system" | "admin";
  item_id: string | null;
  match_id: string | null;
  claim_id: string | null;
  message: string;
  data: unknown;
  created_at: string;
}

/** Strip hidden details before sending an item to a non-admin browser. */
export function publicView(item: Item): Item {
  return { ...item, private_features: [] };
}
