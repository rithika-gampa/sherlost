import type { Item } from "../../src/lib/types";

const H = 36e5;
export const hoursAgo = (h: number) => new Date(Date.now() - h * H).toISOString();

/** A minimal valid Item; override what a test cares about. */
export function item(over: Partial<Item> = {}): Item {
  return {
    id: Math.random().toString(36).slice(2),
    kind: "lost",
    status: "open",
    reporter_id: "u_test",
    title: "Black steel water bottle",
    description: "Black steel water bottle with a matte finish",
    category: "Bottles",
    color: "Black",
    brand: "Milton",
    material: "Stainless steel",
    public_features: ["Matte finish"],
    private_features: [],
    location: "library",
    occurred_at: hoursAgo(3),
    custody: null,
    image_url: null,
    sensitive: false,
    missing_info: [],
    space_id: "campus",
    created_at: hoursAgo(3),
    ...over,
  };
}
