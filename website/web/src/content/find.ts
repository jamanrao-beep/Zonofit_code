/**
 * content/find.ts — ALL the words on the Find-a-gym page (find-gym.html), including the messages the
 * script shows while it runs (errors, "coming soon", success...).
 *
 * CHANGE HERE to reword anything on that page. The form's validation RULES (what characters are allowed)
 * live in src/client/find.ts because they must match the server rules in src/server/suggest-core.ts.
 */

export const FIND = {
  meta: {
    title: 'Find a partner gym · ZonoFit',
    description:
      'Search ZonoFit partner gyms by city or area. See address, timings and directions. Not in your city yet? Suggest a gym.',
  },

  hero: {
    title: 'Find a ZonoFit *partner gym*',
    lead: 'Search your city or area to see partner gyms near you.',
    searchLabel: 'City or area',
    placeholder: 'Udaipur, Hiran Magri, Jaipur…',
    button: 'Search',
    quickLabel: 'Popular searches',
    /** One-tap searches under the box. */
    quick: ['Udaipur', 'Hiran Magri', 'Sajjangarh Road', 'Ashok Nagar'],
  },

  results: {
    gym: 'gym',
    gyms: 'gyms',
    near: 'near',
    in: 'in',
    filtersLabel: 'Filter gyms',
    noMatch: 'No gyms match this filter.',
    noHours: 'Timings not listed',
    partnerBadge: 'ZonoFit partner',
    openMaps: 'Open in Google Maps',
    mapsLabel: (name: string) => `Open in Google Maps: ${name} (opens in a new tab)`,
    areaNote: (area: string, city: string) => `No partner gym in ${area} yet. Here are all gyms in ${city}.`,
    suggestTitle: "Don't see your gym?",
    suggestText: "Tell us. We'll try to bring it to ZonoFit.",
    suggestButton: 'Suggest a gym',
  },

  /** Filter chips above the cards. */
  filters: { all: 'All', hiranMagri: 'Hiran Magri', h24: 'Open 24 hours', sunday: 'Open on Sunday' },

  soon: {
    eyebrow: 'Coming soon',
    title: 'Coming soon to ',
    lead: (liveCity: string, city: string) =>
      `ZonoFit is live in ${liveCity} right now. Tell us your favourite gym in ${city} and we'll try to bring it here first.`,
    /** Used when the visitor is in a live city and wants to add a gym. */
    helpEyebrow: 'Help us grow',
    helpTitle: 'Know a great gym in ',
    helpTitleEnd: '?',
    helpLead: 'Tell us which gym you want on ZonoFit. We read every suggestion.',
    /** Used when the page is opened straight into the form (?suggest=1) with no city. */
    openTitle: 'Tell us which gym to add',
    openLead: 'Tell us the gym and its city. We read every suggestion and try to bring it to ZonoFit.',
    formTitle: 'Suggest a gym near you',
  },

  form: {
    gymName: 'Gym name',
    area: 'City / area',
    name: 'Your name',
    contact: 'Phone or Instagram',
    optional: '(optional)',
    contactPlaceholder: '98xxxxxxxx or @you',
    honeypotLabel: 'Website',
    consent: 'I agree that ZonoFit can save this suggestion and contact me about it (if I shared my details).',
    submit: 'Send suggestion',
    sending: 'Sending…',
    errors: {
      gymName: 'Please enter the gym name (letters and numbers only).',
      area: 'Please enter a city or area.',
      name: 'Please use letters only.',
      contact: 'Enter a 10-digit phone number or an Instagram handle.',
      consent: 'Please tick the box to continue.',
      tooMany: 'Too many tries. Please wait a few minutes.',
      invalid: 'Please check the form and try again.',
      generic: 'Something went wrong. Please try again, or message us on WhatsApp.',
    },
  },

  success: {
    /** The gym name goes between these two parts (it is highlighted in green). */
    titleBefore: "Thanks! We'll try to bring ",
    titleAfter: ' to ZonoFit.',
    text: 'Your suggestion is saved. Every request helps us choose the next gym.',
    again: 'Suggest another gym',
    seeLive: (city: string) => `See ${city} gyms`,
  },

  error: {
    title: "Couldn't load gyms",
    text: 'Please check your internet and refresh the page.',
  },
} as const;
