/**
 * When the team is there and how soon a guest gets an answer: the one promise every page, mail and
 * search-engine text makes (approved by the owner on 25 Dec 2026). Pages used to say 24/7, "instant",
 * 5 minutes, 1 hour and 24 hours beside office hours with a closed Sunday.
 * __tests__/answering-time.test.tsx fails when another promise appears anywhere.
 */
type AnsweringTime = {
  /** When the team is there. */
  hours: string;
  /** Where space is small. */
  short: string;
  /** The whole sentence. */
  full: string;
};

const WORDS: Record<'en' | 'de' | 'es' | 'fr' | 'ru' | 'ar', AnsweringTime> = {
  en: {
    hours: 'Monday to Friday, 8:30 to 17:00 (Egypt time)',
    short: 'Answer within 2 working days',
    full: 'Monday to Friday, 8:30 to 17:00 (Egypt time), answer within 2 working days.',
  },
  de: {
    hours: 'Montag bis Freitag, 8:30 bis 17:00 Uhr (Ortszeit Ägypten)',
    short: 'Antwort innerhalb von 2 Arbeitstagen',
    full: 'Montag bis Freitag, 8:30 bis 17:00 Uhr (Ortszeit Ägypten), Antwort innerhalb von 2 Arbeitstagen.',
  },
  es: {
    hours: 'De lunes a viernes, de 8:30 a 17:00 (hora de Egipto)',
    short: 'Respuesta en 2 días laborables',
    full: 'De lunes a viernes, de 8:30 a 17:00 (hora de Egipto), respuesta en un plazo de 2 días laborables.',
  },
  fr: {
    hours: "Du lundi au vendredi, de 8:30 à 17:00 (heure d'Égypte)",
    short: 'Réponse sous 2 jours ouvrés',
    full: "Du lundi au vendredi, de 8:30 à 17:00 (heure d'Égypte), réponse sous 2 jours ouvrés.",
  },
  ru: {
    hours: 'С понедельника по пятницу, с 8:30 до 17:00 (время Египта)',
    short: 'Ответ в течение 2 рабочих дней',
    full: 'С понедельника по пятницу, с 8:30 до 17:00 (время Египта), ответ в течение 2 рабочих дней.',
  },
  ar: {
    hours: 'من الاثنين إلى الجمعة، من 8:30 إلى 17:00 (بتوقيت مصر)',
    short: 'الرد خلال يومي عمل',
    full: 'من الاثنين إلى الجمعة، من 8:30 إلى 17:00 (بتوقيت مصر)، والرد خلال يومي عمل.',
  },
};

export function answeringTime(locale: string): AnsweringTime {
  return WORDS[locale.split('-')[0] as keyof typeof WORDS] ?? WORDS.en;
}

/** The same hours for search engines. */
export const OFFICE_HOURS = {
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  opens: '08:30',
  closes: '17:00',
} as const;
