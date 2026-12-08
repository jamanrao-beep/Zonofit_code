/**
 * content/landing.ts — ALL the words on the home page (index.html), section by section.
 *
 * CHANGE HERE to edit headlines, paragraphs, FAQ answers, chip labels...
 * Numbers (₹3,000, 10 visits, 15 visits...) are NOT typed here: they come from config/plan.ts, so
 * they always match the calculator. Cities and links come from config/site.ts.
 *
 * Rich text: \n = line break, *word* = green <em>, **word** = <b>. See content/shared.ts.
 */
import { PLAN, PER_DAY, formatINR, wastedAt, creditsAt } from '../config/plan';

const [stageA, stageB] = PLAN.stages;
const startDays = PLAN.daysInMonth - PLAN.missedExample;

export const LANDING = {
  meta: {
    title: 'ZonoFit · Gym fees, never wasted',
    description:
      "Pay your gym's normal monthly price through ZonoFit. Days you skip become credits for sports, wellness, products and gyms in other cities. Now in Udaipur.",
  },

  hero: {
    tag: 'Now in Udaipur',
    titleLine1: 'Gym fees,',
    titleLine2: 'never wasted.',
    sub: "Pay your gym's monthly price. **Days you skip become credits.**",
    imageAlt: 'Illustration of eight friends working out: lifting, running, cricket, badminton, yoga and carrying gym bags',
  },

  compare: {
    eyebrow: 'Same money. Different ending.',
    title: `Missed ${PLAN.missedExample} days?\nNo problem.`,
    rowPaid: 'You paid',
    rowMissed: 'Days missed',
    bad: { who: 'Normal gym', caption: 'wasted. Gone forever.' },
    good: { who: 'ZonoFit', caption: 'saved as credits. Use them later.' },
    paid: formatINR(PLAN.examplePrice),
    missed: String(PLAN.missedExample),
    /** What the big number says before the count-up script runs. */
    amount: formatINR(PLAN.missedExample * PER_DAY),
  },

  forYou: {
    eyebrow: 'Who can join',
    title: "ZonoFit is for you\nif you're…",
    /** `avatar` = file in assets/img (without extension). */
    chips: [
      { avatar: 'av-new', label: 'New to the gym' },
      { avatar: 'av-gym', label: 'At a non-partner gym' },
      { avatar: 'av-back', label: 'Coming back after a break' },
      { avatar: 'av-app', label: 'Using another fitness app' },
    ],
  },

  how: {
    eyebrow: 'How it works',
    title: 'Three simple steps.',
    steps: [
      { title: 'Pick your gym', text: 'Pay its normal monthly price through ZonoFit. Nothing extra.' },
      { title: 'Build the habit', text: 'A few visits are fixed each month, so you keep going.' },
      { title: 'Skip? Get credits', text: "Days you don't use become credits. Not lost." },
    ],
    calendarTitle: `Your ${PLAN.daysInMonth}-day month`,
    stageGroupLabel: 'Choose plan stage',
    visitsUnit: 'visits',
    fixedVisits: 'fixed visits',
    skipLegend: 'Skip these → credits',
  },

  credits: {
    eyebrow: 'Your credits',
    title: 'Where can I use\nmy credits?',
    /** `image` = file in assets/img. Gyms in OTHER cities is a real feature: keep it. */
    tiles: [
      { cls: 't1', title: 'Sports', text: 'Turf, football, badminton', image: 'sports-600', w: 600, h: 498 },
      { cls: 't2', title: 'Wellness', text: 'Yoga, rest, recovery', image: 'wellness-600', w: 600, h: 453 },
      { cls: 't3', title: 'Products', text: 'Supplements and gear', image: 'products-320', w: 320, h: 676 },
      { cls: 't4', title: 'Gyms in other cities', text: 'When you travel', image: 'travel-380', w: 380, h: 628 },
    ],
    note: 'Credits are not for other gyms in your own city.',
  },

  calculator: {
    eyebrow: 'Check it yourself',
    title: 'How much did you lose last month?',
    question: 'How many days did you go last month?',
    ofDays: `of ${PLAN.daysInMonth} days`,
    legendWent: 'Went',
    legendFixed: 'Fixed visits',
    legendCredits: 'Become credits',
    normalGym: 'Normal gym',
    zonofit: 'ZonoFit',
    wasted: 'wasted',
    backAsCredits: 'back as credits',
    fine: `Example: ${formatINR(PLAN.examplePrice)} a month (${formatINR(PER_DAY)} a day). Fixed visits for your plan stage count as used.`,
    /** Where the slider starts, and the numbers shown before the script runs. */
    startDays,
    startWasted: formatINR(wastedAt(startDays)),
    startCredits: formatINR(creditsAt(startDays, stageA.visits)),
  },

  /**
   * The "Find a ZonoFit partner gym" section.
   * It sends people to /find-gym three ways: the search bar, the Coming-soon city chips and "Suggest it".
   * The "Live in … · N partner gyms" line is built in templates/landing.ts from data/gyms.json (not typed here).
   */
  findGym: {
    eyebrow: 'Partner gyms',
    title: 'Find a ZonoFit\npartner gym.',
    lead: "Search your city or area to see partner gyms near you. Not listed? Suggest it and we'll try to bring it.",
    liveLabel: 'Live in',
    liveCount: (n: number) => `${n} partner ${n === 1 ? 'gym' : 'gyms'}`,
    searchHint: 'Search your city or area',
    searchGo: 'Search',
    searchLabel: 'Find a ZonoFit partner gym. Search your city or area.',
    steps: [
      { title: 'Search', text: 'Type your city or area.' },
      { title: 'See partner gyms', text: 'Name, address, timings and a map link.' },
      { title: 'Not there? Suggest it', text: "Tell us the gym and we'll try to bring it." },
    ],
    suggestLabel: 'Suggest a gym',
    comingSoonLabel: 'Coming soon',
    comingSoonChip: (city: string) => `${city}, coming soon. Suggest a gym there`,
    yourCity: 'Your city?',
    yourCityLabel: 'Your city not listed? Suggest a gym',
    imageAlt: 'Illustration of friends with gym bags walking past Indian city skylines',
  },

  faq: {
    eyebrow: 'Questions',
    title: 'Simple answers.',
    items: [
      { q: 'How much do I pay?', a: 'The same monthly price your gym already charges. You just pay it through ZonoFit.', open: true },
      { q: 'What if I miss days?', a: "No money is wasted. The days you don't use become credits." },
      {
        q: 'What are the fixed visits?',
        a: `To help you build a habit: ${stageA.visits} visits a month for ${stageA.label.toLowerCase()}, then ${stageB.visits} visits a month for ${stageB.label.toLowerCase()}.`,
      },
      {
        q: 'Where can I use credits?',
        a: 'Sports, wellness, fitness products, and gyms in other cities when you travel. Not at other gyms in your own city.',
      },
      { q: 'My gym is not on ZonoFit. Can I still join?', a: "Yes. Message us on WhatsApp with your gym's name and we'll help you." },
    ],
  },

  partner: {
    title: 'Own a gym?',
    text: 'Get more members. Partner with ZonoFit.',
    button: 'Partner with us →',
  },
} as const;
