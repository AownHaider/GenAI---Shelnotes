// Category packs: benefit items (Haley benefit segmentation), default involvement
// (Zaichkowsky; drives ELM processing depth), and short market-specific shopping
// context used to ground agents (the "R" in RAG: retrieved by category x market).
import type { MarketCode } from "./markets";

export type CategoryId = "snacks" | "beverages" | "personal_care" | "household" | "other";

export interface CategoryPack {
  id: CategoryId;
  label: string;
  examples: string;
  involvement: number; // 0-1, typical purchase involvement
  benefits: { id: string; label: string }[];
  context: Partial<Record<MarketCode, string[]>>; // falls back to the market's general context
}

export const CATEGORIES: Record<CategoryId, CategoryPack> = {
  snacks: {
    id: "snacks", label: "Snacks and bars", examples: "protein bars, biscuits, chips, granola", involvement: 0.3,
    benefits: [
      { id: "taste", label: "Tastes good" },
      { id: "health", label: "Healthy / good for me" },
      { id: "protein", label: "High protein or filling" },
      { id: "low_sugar", label: "Low sugar" },
      { id: "natural", label: "Natural ingredients" },
      { id: "price", label: "Good value for money" },
      { id: "trust", label: "A brand I trust" },
      { id: "halal_safe", label: "Halal / safe / hygienic" },
      { id: "convenient", label: "Easy to carry and eat on the go" },
    ],
    context: {
      PAK: [
        "Most snack purchases happen in small kiryana stores and general stores where the shopkeeper hands products over the counter; packs are seen at a distance, often hanging in strips or stacked behind glass.",
        "Supermarkets (Imtiaz, Carrefour, Al-Fatah, Naheed) are used by urban, better-off households; imported 'protein' and 'diet' snacks sit next to local biscuits.",
        "Local biscuit and snack brands sell single-serve packs at Rs 20-100; a premium protein bar at Rs 300-600 is a considered, occasional purchase for most households.",
        "Shoppers often look for halal assurance, expiry date and whether the pack looks sealed and genuine; counterfeit or lookalike packs are a known worry.",
        "English-only claims are read easily by educated urban shoppers; Urdu text or clear icons help many others.",
      ],
      USA: [
        "Bars and snacks are bought in supermarkets, big-box stores, convenience stores and online; a typical bar aisle shows dozens of brands at once.",
        "Protein bars usually sell for $1.50-3.50 each or in boxes; store brands undercut national brands.",
        "Shoppers scan front-of-pack numbers (grams of protein, grams of sugar, calories) and badges like 'gluten free', 'non-GMO', 'keto'.",
        "Many shoppers are sceptical of 'healthy' claims and turn the pack to check the nutrition facts panel and ingredient list.",
      ],
    },
  },
  beverages: {
    id: "beverages", label: "Beverages", examples: "juices, energy drinks, soft drinks, dairy drinks, tea", involvement: 0.25,
    benefits: [
      { id: "taste", label: "Tastes good / refreshing" },
      { id: "health", label: "Healthy / good for me" },
      { id: "energy", label: "Gives energy" },
      { id: "low_sugar", label: "Low sugar" },
      { id: "natural", label: "Natural / real fruit" },
      { id: "price", label: "Good value for money" },
      { id: "trust", label: "A brand I trust" },
      { id: "halal_safe", label: "Halal / safe / hygienic" },
      { id: "social", label: "Good for sharing / occasions" },
    ],
    context: {
      PAK: [
        "Drinks are bought chilled from kiryana stores, bakeries and roadside shops; the fridge door and the brand's colour are often all a shopper sees.",
        "Local and multinational soft drinks, juices (Nestle, Shezan, Frooto) and dairy drinks compete at Rs 50-250.",
        "Heat, load-shedding and hospitality occasions (guests, Ramadan iftar) drive bulk and family-size purchases.",
      ],
      USA: [
        "Drinks are bought from coolers in convenience stores and from supermarket aisles; impulse purchase is common.",
        "Low-sugar, zero-calorie and functional (protein, caffeine, electrolytes) claims are crowded and heavily scrutinised.",
        "A single drink typically costs $1.50-4.00.",
      ],
    },
  },
  personal_care: {
    id: "personal_care", label: "Personal care", examples: "skincare, haircare, soap, deodorant", involvement: 0.55,
    benefits: [
      { id: "effective", label: "Works / visible results" },
      { id: "gentle", label: "Gentle / safe for my skin" },
      { id: "natural", label: "Natural ingredients" },
      { id: "scent", label: "Smells nice" },
      { id: "price", label: "Good value for money" },
      { id: "trust", label: "A brand I trust / recommended" },
      { id: "halal_safe", label: "Halal / no harmful chemicals" },
      { id: "premium", label: "Feels premium" },
    ],
    context: {
      PAK: [
        "Personal care is bought from cosmetics shops, pharmacies, supermarkets and increasingly online (Daraz, Instagram stores); shopkeepers often recommend products.",
        "Whitening/fairness claims are common but increasingly criticised; 'herbal' and 'dermatologist tested' claims are popular.",
        "Fake and smuggled products are a known concern, so shoppers look for sealed packs, batch numbers and local distributor stickers.",
      ],
      USA: [
        "Personal care is bought at drugstores, big-box stores and online; reviews and influencers drive discovery.",
        "'Clean', 'dermatologist recommended', 'fragrance free' and ingredient call-outs (niacinamide, hyaluronic acid) are common.",
        "Prices range widely from $5 mass-market to $40+ prestige.",
      ],
    },
  },
  household: {
    id: "household", label: "Household", examples: "detergent, cleaners, tissue", involvement: 0.3,
    benefits: [
      { id: "effective", label: "Cleans well / works" },
      { id: "price", label: "Good value / lasts long" },
      { id: "safe", label: "Safe for family" },
      { id: "scent", label: "Smells fresh" },
      { id: "trust", label: "A brand I trust" },
      { id: "eco", label: "Better for the environment" },
    ],
    context: {
      PAK: ["Household products are bought in bulk at monthly 'rashan' shopping trips to supermarkets or wholesale markets; price per wash matters a lot."],
      USA: ["Household products are bought in bulk at big-box stores and online; price per load and eco claims are compared."],
    },
  },
  other: {
    id: "other", label: "Other packaged goods", examples: "any other packaged product", involvement: 0.4,
    benefits: [
      { id: "quality", label: "Good quality" },
      { id: "price", label: "Good value for money" },
      { id: "trust", label: "A brand I trust" },
      { id: "fits_needs", label: "Fits my needs" },
      { id: "safe", label: "Safe / genuine" },
    ],
    context: { PAK: ["Most purchases happen in small neighbourhood stores; supermarkets serve urban, better-off households."],
      USA: ["Most purchases happen in supermarkets, big-box stores and online."] },
  },
};

export function isCategory(id: unknown): id is CategoryId {
  return typeof id === "string" && id in CATEGORIES;
}

// Means-end chain terminal values (Schwartz-style, simplified) offered as a
// controlled vocabulary so ladders can be aggregated.
export const VALUES = [
  { id: "health_longevity", label: "Staying healthy and strong" },
  { id: "family_care", label: "Taking care of my family" },
  { id: "security", label: "Security and peace of mind" },
  { id: "saving", label: "Not wasting money" },
  { id: "achievement", label: "Achieving my goals / performance" },
  { id: "self_image", label: "Looking and feeling good about myself" },
  { id: "enjoyment", label: "Enjoyment and pleasure" },
  { id: "tradition_faith", label: "Living by my faith and traditions" },
  { id: "belonging", label: "Fitting in / social approval" },
  { id: "self_direction", label: "Making my own informed choices" },
] as const;
