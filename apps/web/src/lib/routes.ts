/** Every internal URL is built here, so the route structure has one definition. */
export const routes = {
  home: () => '/',
  explore: () => '/explore/',
  roadmap: (subject: string) => `/learn/${subject}/`,
  phase: (subject: string, phase: string) => `/learn/${subject}/${phase}/`,
  concept: (subject: string, phase: string, concept: string) => `/learn/${subject}/${phase}/${concept}/`,
  lab: () => '/lab/',
  searchIndex: () => '/data/search-index.json',
};

export const SITE = {
  name: 'Nexora',
  tagline: 'See it run. Then run it.',
  description:
    'Nexora is an interactive engineering learning ecosystem. Every concept is an animated diagram you step through, with code you can run and exercises that check you understood.',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
};

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return hours >= 10 ? `${Math.round(hours)} h` : `${Math.round(hours * 10) / 10} h`;
}

export const phaseNumber = (phaseId: string) => phaseId.slice(0, 2);
