/**
 * config/site.ts — site-wide settings: brand, links, contact details, cities and which landing sections show.
 *
 * CHANGE HERE: social links, WhatsApp number, Play Store id, live / coming-soon cities, section order.
 * Page text lives in src/content/*.ts. Numbers for the calculator live in src/config/plan.ts.
 *
 * After editing, run `npm run build` (or just keep `npm run dev` open: it rebuilds on save).
 */
import type { CitySearch } from '../types';

/** A live city = what the search needs to know + a short key. */
export interface LiveCity extends CitySearch { key: string }

/** Every landing section has an id; add a new id here when you add a new section. */
export type SectionId = 'hero' | 'compare' | 'forYou' | 'how' | 'credits' | 'calculator' | 'findGym' | 'faq' | 'partner';

export const SITE = {
  name: 'ZonoFit',
  /** Public address of the site (used for canonical links, sitemap, previews). */
  url: 'https://zonofit.com',
  language: 'en',
  themeColor: '#fbf7ee',

  contact: {
    /** WhatsApp number in international format, digits only (no +, no spaces). */
    whatsappNumber: '919694979694',
    /** How the number is shown to people. */
    whatsappDisplay: '+91 96949 79694',
    instagramHandle: 'zonofit.app',
    /** Google Play package id (the part after ?id= in the Play Store link). */
    playStoreId: 'com.zonofit.fitness',
    location: 'Udaipur, Rajasthan',
  },

  /** Pre-filled WhatsApp messages. */
  whatsappMessages: {
    general: 'Hi ZonoFit, I want to know more.',
    gymOwner: 'Hello ZonoFit, I am a gym owner and I want to partner with ZonoFit.',
  },

  /** Pages on the old/main site that this site links to (privacy etc.). */
  policyLinks: [
    { label: 'Privacy', href: 'https://zonofit.com/privacy-policy' },
    { label: 'Terms', href: 'https://zonofit.com/terms-and-conditions' },
    { label: 'Refunds', href: 'https://zonofit.com/refund-policy' },
    { label: 'Gym partners', href: 'https://zonofit.com/partner-agreement' },
    { label: 'Contact', href: 'https://zonofit.com/support' },
  ],
} as const;


/**
 * Cities where ZonoFit partner gyms are LIVE.
 * `key` must match the `city` field of the gyms in data/gyms.json.
 * `aliases` and `localities` help the Find page recognise searches like "udr" or "Hiran Magri".
 */
export const LIVE_CITIES: readonly LiveCity[] = [
  {
    key: 'udaipur',
    label: 'Udaipur',
    aliases: ['udaipur', 'udaipur city', 'lake city', 'udr', 'उदयपुर'],
    localities: [
      'hiran magri', 'sector', 'sajjangarh', 'pulla', 'bhuwana', 'ganapati nagar', 'thoker', 'ashok nagar',
      'shakti nagar', 'university road', 'pahada', 'ashirwad nagar', 'aashirwad nagar', 'madri', 'transport nagar',
      '100 feet', '120 feet', 'fatehpura', 'sukher', 'bhupalpura', 'chetak', 'surajpole', 'shobhagpura',
      'goverdhan vilas', 'gordhan vilas', 'savina', 'titardi', 'bedla', 'badgaon', 'ambamata', 'hathipole',
      'delhi gate', 'sevashram', 'panchwati', 'saheli marg', 'new bhupalpura', 'rani road', 'celebration mall',
    ],
  },
];

/**
 * Cities shown as "Coming soon" chips on the landing page. Each chip opens /find-gym?q=<City>,
 * which shows the "Coming soon" screen with the Suggest-a-gym form.
 * ⚠ Confirm this list with the team before launch: it is a public promise.
 */
export const COMING_SOON_CITIES: readonly string[] = ['Jaipur', 'Jodhpur', 'Ahmedabad', 'Delhi', 'Mumbai'];

/**
 * Landing page sections, in the order they appear. Set `show: false` to hide one, or move lines to reorder.
 * (Nav links that point at a hidden section are hidden automatically.)
 */
export const LANDING_SECTIONS: readonly { id: SectionId; show: boolean }[] = [
  { id: 'hero', show: true },
  { id: 'compare', show: true },
  { id: 'forYou', show: true },
  { id: 'how', show: true },
  { id: 'credits', show: true },
  { id: 'calculator', show: true },
  { id: 'findGym', show: true },
  { id: 'faq', show: true },
  { id: 'partner', show: true },
];

// ---------- derived links (do not edit; they are built from the values above) ----------
const enc = encodeURIComponent;
export const LINKS = {
  instagram: `https://instagram.com/${SITE.contact.instagramHandle}`,
  playStore: `https://play.google.com/store/apps/details?id=${SITE.contact.playStoreId}`,
  whatsapp: `https://wa.me/${SITE.contact.whatsappNumber}?text=${enc(SITE.whatsappMessages.general)}`,
  whatsappGymOwner: `https://wa.me/${SITE.contact.whatsappNumber}?text=${enc(SITE.whatsappMessages.gymOwner)}`,
  /** The Find page, optionally with a search term already filled in. */
  find: (city?: string) => (city ? `/find-gym?q=${enc(city)}` : '/find-gym'),
  /** The Find page opened straight into the "Suggest a gym" form. */
  suggest: '/find-gym?suggest=1',
  /** The Find page with the search box focused (used by the big search bar on the landing page). */
  findSearch: '/find-gym#search',
} as const;

/** Is a landing section switched on? */
export const sectionOn = (id: SectionId): boolean => LANDING_SECTIONS.some(s => s.id === id && s.show);
