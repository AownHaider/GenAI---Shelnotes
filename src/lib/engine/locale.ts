// Per-market wording and scaling used when talking to agents and to people.
// Kept separate from the data packs: packs are built from survey data, this
// file holds the hand-written pieces (place names, how education is phrased,
// general shopping context and a price scale for "is this expensive").
//
// price_ref is a rough everyday-to-premium price for a single packaged grocery
// item in local currency. It is only a scale for the mock answers and for how
// much a price raises the stakes of a decision (ELM); it is never shown as a
// fact about the market.

export interface MarketLocale {
  name: string;             // "Pakistan"
  in_country: string;       // ", Pakistan" appended to a place
  currency: string;
  price_ref: number;
  region_label: string;     // what a region is called in the shopper form
  edu_first_person: { lower: string; middle: string; higher: string };
  edu_short: { lower: string; middle: string; higher: string };
  context: string[];        // general shopping context, any category
}

export const LOCALE: Record<string, MarketLocale> = {
  PAK: {
    name: "Pakistan", in_country: ", Pakistan", currency: "PKR", price_ref: 500, region_label: "Province",
    edu_first_person: { lower: "I studied up to primary or middle school, or not at all", middle: "I studied up to matric or intermediate", higher: "I have a university degree" },
    edu_short: { lower: "Up to middle school", middle: "Matric or intermediate", higher: "University degree" },
    context: [
      "Most everyday purchases happen in small neighbourhood kiryana stores where the shopkeeper hands products over the counter; supermarkets serve urban, better-off households.",
      "Shoppers check halal assurance, expiry date and whether the pack looks sealed and genuine.",
      "English claims are read easily by educated urban shoppers; Urdu text or clear icons help many others.",
    ],
  },
  USA: {
    name: "United States", in_country: ", United States", currency: "USD", price_ref: 5, region_label: "Region or state",
    edu_first_person: { lower: "I did not finish high school", middle: "I finished high school and maybe some college", higher: "I have a college degree" },
    edu_short: { lower: "Did not finish high school", middle: "High school or some college", higher: "College degree" },
    context: [
      "Groceries are bought in supermarkets, big-box stores, convenience stores and online; a typical aisle shows dozens of brands at once.",
      "Store brands compete with national brands on price; shoppers compare unit prices and look at the nutrition panel.",
    ],
  },
  IND: {
    name: "India", in_country: ", India", currency: "INR", price_ref: 250, region_label: "State",
    edu_first_person: { lower: "I studied up to primary or middle school, or not at all", middle: "I finished secondary school (class 10 or 12)", higher: "I have a college degree" },
    edu_short: { lower: "Up to middle school", middle: "Class 10 or 12", higher: "College degree" },
    context: [
      "Most everyday purchases happen in small neighbourhood kirana stores; supermarkets and app-based quick delivery are used mainly by urban, better-off households.",
      "Packaged food carries a green (vegetarian) or brown (non-vegetarian) mark that many shoppers look for first.",
      "Small single-use packs at low price points are common; English claims are read by educated urban shoppers, while Hindi or the local language and clear icons reach many others.",
    ],
  },
  BGD: {
    name: "Bangladesh", in_country: ", Bangladesh", currency: "BDT", price_ref: 300, region_label: "Division",
    edu_first_person: { lower: "I studied up to primary school, or not at all", middle: "I finished secondary school (SSC or HSC)", higher: "I have a university degree" },
    edu_short: { lower: "Up to primary school", middle: "SSC or HSC", higher: "University degree" },
    context: [
      "Most purchases happen in small grocery shops and market stalls where products are handed over the counter; supermarket chains serve urban, better-off households, mainly in Dhaka and Chittagong.",
      "Shoppers check the expiry date, halal assurance and whether the pack looks genuine and sealed.",
      "Bangla text and clear icons are read by far more people than English claims.",
    ],
  },
  IDN: {
    name: "Indonesia", in_country: ", Indonesia", currency: "IDR", price_ref: 50000, region_label: "Island group",
    edu_first_person: { lower: "I studied up to primary or junior high school, or not at all", middle: "I finished senior high school", higher: "I have a university degree" },
    edu_short: { lower: "Up to junior high", middle: "Senior high school", higher: "University degree" },
    context: [
      "Everyday purchases happen in small warung shops and in minimarket chains found on almost every street; hypermarkets and online shops are used by better-off urban households.",
      "A clear halal logo is expected on food and personal care products.",
      "Bahasa Indonesia text is read by almost everyone; English claims signal an imported or premium product.",
    ],
  },
  EGY: {
    name: "Egypt", in_country: ", Egypt", currency: "EGP", price_ref: 150, region_label: "Region",
    edu_first_person: { lower: "I studied up to primary or preparatory school, or not at all", middle: "I finished secondary school or a technical diploma", higher: "I have a university degree" },
    edu_short: { lower: "Up to preparatory school", middle: "Secondary or technical diploma", higher: "University degree" },
    context: [
      "Most purchases happen in small neighbourhood groceries and kiosks; hypermarkets and supermarket chains serve urban, better-off households.",
      "Prices have risen quickly in recent years, so many shoppers compare prices closely and watch pack sizes.",
      "Arabic text is read by almost everyone; English claims signal an imported or premium product.",
    ],
  },
  TUR: {
    name: "Turkey", in_country: ", Turkey", currency: "TRY", price_ref: 150, region_label: "Region",
    edu_first_person: { lower: "I studied up to primary school, or not at all", middle: "I finished high school", higher: "I have a university degree" },
    edu_short: { lower: "Up to primary school", middle: "High school", higher: "University degree" },
    context: [
      "Hard-discount grocery chains are where most households do their everyday shopping, alongside small corner shops and larger supermarkets.",
      "High inflation means many shoppers compare prices closely and notice smaller pack sizes.",
      "Turkish text is expected on the pack; English claims signal an imported or premium product.",
    ],
  },
  MYS: {
    name: "Malaysia", in_country: ", Malaysia", currency: "MYR", price_ref: 15, region_label: "Region",
    edu_first_person: { lower: "I studied up to primary or lower secondary school, or not at all", middle: "I finished secondary school (SPM or STPM)", higher: "I have a diploma or university degree" },
    edu_short: { lower: "Up to lower secondary", middle: "SPM or STPM", higher: "Diploma or degree" },
    context: [
      "Shoppers use hypermarkets, supermarkets, convenience chains and small sundry shops; online grocery is common in cities.",
      "A recognised halal logo matters to Muslim shoppers, who are the majority.",
      "Packs often carry Malay and English text, and sometimes Chinese.",
    ],
  },
  GBR: {
    name: "United Kingdom", in_country: ", United Kingdom", currency: "GBP", price_ref: 4, region_label: "Nation or region",
    edu_first_person: { lower: "I left school without A levels or an equivalent", middle: "I have A levels or a vocational qualification", higher: "I have a university degree" },
    edu_short: { lower: "No A levels", middle: "A levels or vocational", higher: "University degree" },
    context: [
      "Most groceries are bought in large supermarkets and discount chains, with convenience stores and online delivery for top-up shops.",
      "Supermarket own-label ranges compete hard with brands on price; many packs carry traffic-light nutrition labels on the front.",
    ],
  },
};

export function locale(code: string): MarketLocale {
  return LOCALE[code] ?? { ...LOCALE.USA, name: code, in_country: "", currency: "", context: [] };
}

/**
 * The shelf prices a study accepts: from a hundredth of price_ref to 200 times it
 * (Pakistan PKR 5 to 100,000; United States USD 0.05 to 1,000). Wide enough for any
 * single packaged grocery or personal care item, narrow enough that a typo such as
 * an extra row of zeros is caught instead of reaching the consumers.
 */
export function priceBounds(code: string): { min: number; max: number } {
  const ref = locale(code).price_ref;
  return { min: ref / 100, max: ref * 200 };
}
