/**
 * Public demo accounts, shown on the sign-in pages so judges and testers can try the app without signing up.
 * The seed script (`scripts/seed.ts`) creates exactly these accounts. They hold only made-up demo data.
 */
export const DEMO_PASSWORD = "demo1234";

export const DEMO_ADMIN = { email: "admin@sharelost.test", password: DEMO_PASSWORD } as const;

/** Attendee accounts: sign in on /join/<code> with the name and password. */
export const DEMO_ATTENDEES = [
  { space: "Main Campus", code: "CAMPUS", name: "Priya", role: "lost a black steel bottle; has a strong match waiting" },
  { space: "Main Campus", code: "CAMPUS", name: "Arjun", role: "finder: reports the found bottle in the live demo" },
  { space: "HackFest 2026", code: "HACK26", name: "Karan", role: "lost a laptop charger at the event" },
] as const;
