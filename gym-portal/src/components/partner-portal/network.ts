export type PartnerGym = {
  id?: string;
  name: string;
  area: string;
  city?: string;
  image?: string | null;
  facilities: string[];
  equipment: string[];
  real: boolean;
};

const GOOGLE_PHOTO_SIZE_RE = /(https?:\/\/[^/\s]*(?:googleusercontent\.com|ggpht\.com)\/[^\s?#=]+)=[whs]\d+[^\s/?#]*$/i;

export function hdGymImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/")) return trimmed;
  if (trimmed.startsWith("/uploads/")) return `https://api.zonofit.com${trimmed}`;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  const match = trimmed.match(GOOGLE_PHOTO_SIZE_RE);
  return match ? `${match[1]}=w1200` : trimmed;
}

export function pickGymImage(gym: {
  exteriorImageUrl?: unknown;
  imageUrls?: unknown;
  interiorImageUrls?: unknown;
  logoUrl?: unknown;
}): string | null {
  const candidates: unknown[] = [
    gym.exteriorImageUrl,
    ...(Array.isArray(gym.imageUrls) ? gym.imageUrls : []),
    ...(Array.isArray(gym.interiorImageUrls) ? gym.interiorImageUrls : []),
    gym.logoUrl,
  ];
  for (const item of candidates) {
    const clean = hdGymImageUrl(item);
    if (clean) return clean;
  }
  return null;
}

// Initial SSR/offline list of real Udaipur partner gyms (never shows "Sample Gym" placeholders).
export const PARTNER_GYMS: PartnerGym[] = [
  {
    name: "Dolphin Health Club",
    area: "Thoker Chouraha, Ganapati Nagar",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Locker Room"],
    equipment: ["CrossFit"],
    real: true,
  },
  {
    name: "Prime Fitness Studio",
    area: "Hiran Magri, Sector 3",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Locker Room"],
    equipment: ["AC"],
    real: true,
  },
  {
    name: "The Gym Zone (University Road)",
    area: "University Road, Ganapati Nagar",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Shower"],
    equipment: ["CrossFit"],
    real: true,
  },
  {
    name: "Pro Fitness Studio",
    area: "Udaipur",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Personal Trainer"],
    equipment: ["Free Parking"],
    real: true,
  },
  {
    name: "108 Being Fit Fitness",
    area: "Hiran Magri, Sector 4",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Yoga"],
    equipment: ["Free Parking"],
    real: true,
  },
  {
    name: "Fireup Wolverinez Gym & Fitness",
    area: "Hiran Magri, Sector 5",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "CrossFit"],
    equipment: ["Personal Trainer"],
    real: true,
  },
  {
    name: "Mrinaal Fitness Empire",
    area: "Hiran Magri, Sector 11 & 13",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Steam Room"],
    equipment: ["CrossFit"],
    real: true,
  },
  {
    name: "Veer Fitness Gym",
    area: "Hiran Magri, Sector 3",
    city: "Udaipur",
    image: null,
    facilities: ["Strength Training", "Cardio", "Yoga"],
    equipment: ["Free Parking"],
    real: true,
  },
];

export const SHOW_SAMPLE_GYMS = false;
