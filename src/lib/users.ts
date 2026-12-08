import type { Profile } from "./types";

/*
 * LEGACY: the fixed demo users from before real accounts (see lib/auth/*). Kept so older imports
 * and scripts/seed.ts keep working. New code should read names from `profiles` instead.
 */

/** @deprecated Seed / legacy demo accounts. */
export const DEMO_USERS: Profile[] = [
  { id: "u_priya", name: "Priya Sharma", role: "student", department: "CSE, 3rd year" },
  { id: "u_arjun", name: "Arjun Mehta", role: "student", department: "ECE, 2nd year" },
  { id: "u_rahul", name: "Rahul Verma", role: "student", department: "MECH, 4th year" },
  { id: "u_neha", name: "Neha Kapoor", role: "student", department: "Event organiser" },
  { id: "u_admin", name: "Lost & Found Office", role: "admin", department: "Campus Admin" },
];

/** @deprecated Background users who own seeded reports. */
export const OTHER_USERS: Profile[] = [
  { id: "u_sneha", name: "Sneha Iyer", role: "student", department: "BBA, 1st year" },
  { id: "u_karan", name: "Karan Rao", role: "student", department: "CSE, 2nd year" },
  { id: "u_meera", name: "Meera Nair", role: "student", department: "Design, 3rd year" },
  { id: "u_vikram", name: "Vikram Singh", role: "student", department: "Civil, 4th year" },
];

/** @deprecated */
export const ALL_USERS = [...DEMO_USERS, ...OTHER_USERS];
/** @deprecated Only knows the seed users; look names up in `profiles` instead. */
export const userName = (id: string | null) => ALL_USERS.find((u) => u.id === id)?.name ?? "–";
