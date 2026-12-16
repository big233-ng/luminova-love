export interface TriviaQuestion {
  q: string;
  options: string[];
  /** Index of the intended answer. */
  a: number;
}

/** Shared couple-trivia bank used by Trivia Showdown and Rapid-Fire. */
export const COUPLE_TRIVIA: TriviaQuestion[] = [
  { q: 'Which drink comes first thing in the morning?', options: ['Coffee', 'Tea', 'Juice', 'Water'], a: 0 },
  { q: 'What is the dream trip together?', options: ['Beach cabin', 'City food tour', 'Mountain road trip', 'Anywhere with you'], a: 3 },
  { q: 'How do they prefer to be comforted after a hard day?', options: ['Quiet cuddle', 'Talk it out', 'Food + distraction', 'Space, then check back'], a: 0 },
  { q: 'Which movie-night snack always wins?', options: ['Popcorn', 'Chocolate', 'Ice cream', 'Whatever you are having'], a: 0 },
  { q: 'When are they most awake and sweet?', options: ['Early morning', 'Midnight', 'After food', 'Right now'], a: 1 },
  { q: 'Best way to say "I missed you" without words?', options: ['A long hug', 'A meme', 'Read receipts', 'Nothing'], a: 0 },
  { q: 'Ideal date-night soundtrack?', options: ['Slow love songs', 'Our playlist', 'Silence', 'Audiobook'], a: 1 },
  { q: 'What makes a good morning text?', options: ['"Good morning, beautiful"', 'Just an emoji', 'A voice note', 'All of the above'], a: 3 },
  { q: 'Late-night cravings cure?', options: ['Ordering matching snacks', 'Sleep', 'Water', 'Calling it a night'], a: 0 },
  { q: 'The most romantic small gesture?', options: ['Remembering tiny details', 'Expensive gifts', 'Grand speeches', 'Public posts'], a: 0 },
];

export function gradeTrivia(question: TriviaQuestion, choice: number): boolean {
  return choice === question.a;
}

export function triviaQuestionAt(index: number): TriviaQuestion {
  const n = COUPLE_TRIVIA.length;
  return COUPLE_TRIVIA[((index % n) + n) % n];
}
