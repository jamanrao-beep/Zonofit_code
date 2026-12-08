/**
 * content/shared.ts — text used on every page (navigation, footer, buttons, page titles).
 *
 * CHANGE HERE to reword the header/footer. Links (WhatsApp, Instagram, Play Store) come from config/site.ts.
 *
 * Tiny "rich text" rules used in all content files (see templates/html.ts → rich()):
 *   \n        → line break
 *   *word*    → <em>word</em>   (green highlight in headings)
 *   **word**  → <b>word</b>
 * Everything else is escaped, so you can't break the page by typing < or & here.
 */
export const SHARED = {
  skipLink: 'Skip to content',

  /** Header links. `section` hides the link when that landing section is switched off. */
  navLinks: [
    { label: 'How it works', anchor: 'how', section: 'how' },
    { label: 'Credits', anchor: 'credits', section: 'credits' },
    { label: 'Calculator', anchor: 'calc', section: 'calculator' },
  ],
  navFind: 'Find a gym',

  buttons: {
    whatsapp: 'WhatsApp',
    chatWhatsapp: 'Chat on WhatsApp',
    playSmall: 'Get it on',
    playName: 'Google Play',
    playLabel: 'Get it on Google Play (opens in a new tab)',
  },

  footer: {
    tagline: 'Gym fees,\n*never wasted.*',
    findLink: 'Find a gym',
    instagramLabel: 'ZonoFit on Instagram',
    whatsappLabel: 'Chat with ZonoFit on WhatsApp',
  },

  notFound: {
    title: 'Page not found · ZonoFit',
    description: 'This page does not exist.',
    heading: "Lost? *Let's get moving.*",
    lead: "This page doesn't exist. Try one of these instead.",
    home: 'Go home',
    find: 'Find a gym',
  },
} as const;
