/**
 * types/index.ts — the shapes of our data. If you add a field to data/gyms.json, add it here first;
 * TypeScript will then point you at every place that needs updating.
 */

/** One line of opening times, e.g. { d: 'Mon–Sat', t: '6 AM – 10 PM' } */
export interface GymHours { d: string; t: string }

/** Handy yes/no flags used by the filter chips on the Find page. */
export interface GymTags { h24: boolean; sunday: boolean; hiranMagri: boolean }

/** A partner gym exactly as stored in data/gyms.json. PUBLIC fields only (no phone, owner, prices...). */
export interface Gym {
  id: string;
  name: string;
  area: string;
  address: string;
  hours: GymHours[];
  /** Google Maps / Google profile link (https only; checked again in the browser). */
  link: string;
  /** Key of a city in SITE.liveCities, e.g. 'udaipur'. */
  city: string;
  /** Which illustration to show on the card: 1..6 → assets/img/gyms/gym-N-800.webp */
  img: number;
  imgPath?: string;
  tags: GymTags;
}

/** How the search recognises a live city and its neighbourhoods. */
export interface CitySearch { label: string; aliases: string[]; localities: string[] }

/** The whole data/gyms.json file. */
export interface GymsFile {
  _note?: string;
  updated: string;
  cities: Record<string, CitySearch>;
  gyms: Gym[];
}

/** The JSON body the browser sends to POST /api/suggest. */
export interface SuggestPayload {
  gymName: string; area: string; name: string; contact: string;
  consent: true; website: string; t: number;
}
