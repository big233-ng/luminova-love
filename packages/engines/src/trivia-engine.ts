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
  { q: 'What makes a perfect rainy-day date?', options: ['Blanket fort + movie', 'Long walk outside', 'Beach picnic', 'Silence'], a: 0 },
  { q: 'Which tiny detail is most likely to be remembered?', options: ['Favorite snack', 'Shoe size', 'Zodiac sign', 'Car model'], a: 0 },
  { q: 'Best way to start a morning together?', options: ['Coffee in bed', 'Alarm at 5am', 'Checking emails', 'A rushed goodbye'], a: 0 },
  { q: 'What is the classic love language of a shared playlist?', options: ['Quality time', 'Gifts', 'Words', 'Acts of service'], a: 0 },
  { q: 'Which gift is hardest to beat?', options: ['A thoughtful handmade card', 'A random gadget', 'Cash in an envelope', 'Nothing'], a: 0 },
  { q: 'What makes a great apology?', options: ['Listening + changing behavior', 'Saying sorry fast', 'Buying flowers only', 'Ignoring it'], a: 0 },
  { q: 'What is the most underrated date location?', options: ['Grocery store run', 'Fancy restaurant', 'Airport lounge', 'Hotel lobby'], a: 0 },
  { q: 'How do you make long distance feel closer?', options: ['Little daily rituals', 'Only texting on holidays', 'Never calling', 'Pretending it is not hard'], a: 0 },
  { q: 'Which season screams cozy couple?', options: ['Autumn', 'Monsoon floods', 'Heatwave', 'Tax season'], a: 0 },
  { q: 'What is the best thing to do after a disagreement?', options: ['Talk it through calmly', 'Give silent treatment', 'Bring up old fights', 'Post about it'], a: 0 },
  { q: 'What makes a dinner date unforgettable?', options: ['Great conversation', 'The bill', 'The parking', 'A loud TV'], a: 0 },
  { q: 'What is the sweetest goodnight message?', options: ['Dream of us', 'Ok', 'Bye', 'See ya'], a: 0 },
  { q: 'Which habit strengthens a relationship most?', options: ['Showing up consistently', 'Winning every argument', 'Keeping score', 'Testing boundaries'], a: 0 },
  { q: 'Best way to celebrate an anniversary?', options: ['Revisit a shared memory', 'Ignore it', 'Only post online', 'Argue about dinner'], a: 0 },
  { q: 'What is a green flag in a partner?', options: ['They listen and remember', 'They never apologize', 'They hide their phone', 'They are always late'], a: 0 },
  { q: 'Which snack is essential for movie night?', options: ['Popcorn', 'Onions', 'Dry cereal only', 'Nothing'], a: 0 },
  { q: 'What makes a surprise genuinely sweet?', options: ['It shows they know you', 'It costs the most', 'It is public', 'It is last minute'], a: 0 },
  { q: 'What is the best way to say thank you?', options: ['Specifically name what helped', 'Say nothing', 'Just nod', 'Change the subject'], a: 0 },
  { q: 'Which trip would be most romantic?', options: ['Sunset by the sea', 'Crowded bus depot', 'Office retreat', 'DMV queue'], a: 0 },
  { q: 'What is the most attractive quality?', options: ['Kindness', 'Arrogance', 'Sarcasm only', 'Indifference'], a: 0 },
  { q: 'What is a great first-dance song vibe?', options: ['Slow and heartfelt', 'Alarm clock tone', 'Hold music', 'Static'], a: 0 },
  { q: 'What builds trust fastest?', options: ['Keeping small promises', 'Grand speeches', 'Borrowing money', 'Secrets'], a: 0 },
  { q: 'What makes a house feel like home?', options: ['The people in it', 'The paint color', 'The Wi-Fi speed', 'The mailbox'], a: 0 },
  { q: 'Best cure for a bad day?', options: ['A warm hug and a chat', 'Ignoring it forever', 'Skipping meals', 'Blaming others'], a: 0 },
  { q: 'Which compliment feels most sincere?', options: ['One about your character', 'One about your car', 'One about the weather', 'None'], a: 0 },
  { q: 'What makes a shared playlist special?', options: ['Songs that tell your story', 'Only chart hits', 'Silence between tracks', 'Random podcasts'], a: 0 },
  { q: 'What is a healthy way to spend time apart?', options: ['Enjoy your own hobbies', 'Check in constantly', 'Guilt-trip each other', 'Disappear'], a: 0 },
  { q: 'How do you keep a long call fun?', options: ['Cook or play a game together', 'Stare in silence', 'Only talk logistics', 'Hang up early'], a: 0 },
  { q: 'What makes a partner feel appreciated?', options: ['Noticing effort out loud', 'Only gifts', 'Rare compliments', 'Keeping score'], a: 0 },
  { q: 'What is the coziest shared activity?', options: ['Reading side by side', 'Extreme skydiving', 'Debating taxes', 'Running errands separately'], a: 0 },
  { q: 'Which small ritual keeps love strong?', options: ['A daily check-in', 'Annual only', 'Never texting first', 'Silent resentment'], a: 0 },
  { q: 'What is the best way to handle jealousy?', options: ['Talk openly and reassure', 'Snoop through phones', 'Bottle it up', 'Start a fight'], a: 0 },
  { q: 'What makes a photo worth keeping?', options: ['The memory behind it', 'The filter', 'The likes', 'The camera price'], a: 0 },
  { q: 'What is a perfect at-home date?', options: ['Cooking a new recipe together', 'Separate rooms', 'Deep cleaning', 'Paying bills'], a: 0 },
  { q: 'What does emotional safety look like?', options: ['Sharing without fear of judgment', 'Never disagreeing', 'Hiding feelings', 'Constant testing'], a: 0 },
  { q: 'Best way to surprise a partner?', options: ['Listen for hints they drop', 'Copy what others do', 'Give something random', 'Ask what they want and forget'], a: 0 },
  { q: 'What makes a relationship feel playful?', options: ['Inside jokes and silly games', 'Strict rules', 'Serious talks only', 'No laughing'], a: 0 },
  { q: 'What is a sweet way to end the day?', options: ['A voice note saying goodnight', 'A one-word text', 'Forgetting to reply', 'A wrong number'], a: 0 },
];

export function gradeTrivia(question: TriviaQuestion, choice: number): boolean {
  return choice === question.a;
}

export function triviaQuestionAt(index: number): TriviaQuestion {
  const n = COUPLE_TRIVIA.length;
  return COUPLE_TRIVIA[((index % n) + n) % n];
}
