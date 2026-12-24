'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { GameState, InteractionAction } from '@luminova/types';
import {
  PICTIONARY_PROMPTS,
  QUESTION_LADDER_EXTRA,
  TRUTH_DARE_EXTRA,
  KNOW_ME_EXTRA,
  WOULD_YOU_RATHER_EXTRA,
  DATE_ROULETTE_EXTRA,
  CARD_IDEAS_EXTRA,
  TYPING_PHRASES_EXTRA,
  GEO_ROUNDS_EXTRA,
  STORY_STARTERS,
} from '@/lib/game-prompts';
import { serverNow } from '@/lib/server-time';
import { scrollToElement } from '@/lib/scroll';
import {
  COUPLE_TRIVIA,
  applyChessMove,
  chessNotation,
  chessStatus,
  has2048Moves,
  initialChessBoard,
  legalChessMoves,
  minefield,
  neighborMineCount,
  playSfx,
  revealRegion,
  slide2048,
  spawn2048Tile,
  type ChessBoard,
  type SlideDirection,
} from '@luminova/engines';

type GameAction = 'tap' | 'reset' | 'patch' | 'open';
type GameDef = { id: string; emoji: string; name: string; mood: 'cozy' | 'flirty' | 'deep' | 'playful'; hint: string };

const CATALOG: GameDef[] = [
  { id: 'question-ladder', emoji: '🪜', name: '3-Tier Question Ladder', mood: 'deep', hint: 'Guess their answer first — mind-reader bet.' },
  { id: 'truth-dare', emoji: '🔥', name: 'Truth or Dare', mood: 'flirty', hint: 'Sweet, spicy, wild — with a veto token.' },
  { id: 'know-me', emoji: '💘', name: 'How Well Do You Know Me?', mood: 'deep', hint: 'Secret answers, real reveals.' },
  { id: 'story-madlibs', emoji: '🌙', name: 'Bedtime Story Mad-Libs', mood: 'cozy', hint: 'Build a story together and hide secret words.' },
  { id: 'compliment-duel', emoji: '💌', name: '60-Second Compliment Duel', mood: 'flirty', hint: 'Rapid-fire love. No pauses, no repeats.' },
  { id: 'vibe-guess', emoji: '🎵', name: 'Emoji & Song Roulette', mood: 'flirty', hint: 'Send a vibe, let them decode it.' },
  { id: 'would-you-rather', emoji: '🤍', name: 'Would You Rather (Us)', mood: 'playful', hint: 'Silly, sweet, and a little spicy choices.' },
  { id: 'twenty-questions', emoji: '🔮', name: '20 Questions', mood: 'playful', hint: 'Think of something. They get 20 yes/no guesses.' },
  { id: 'two-truths-wish', emoji: '✨', name: 'Two Truths, One Lie, One Wish', mood: 'deep', hint: 'Spot the lie — find the wish.' },
  { id: 'memory-capsule', emoji: '🫙', name: 'Memory Time-Capsule', mood: 'cozy', hint: 'A memory now, a sequel for when you meet.' },
  { id: 'gratitude-jar', emoji: '🍯', name: 'Gratitude Jar', mood: 'cozy', hint: 'Drop little thank-yous your partner can open.' },
  { id: 'date-roulette', emoji: '🎡', name: 'Date Roulette', mood: 'playful', hint: 'Spin a mini date idea for your next call.' },
  { id: 'love-dice', emoji: '🎲', name: 'Love Dice', mood: 'flirty', hint: 'Roll an action + a vibe + a time limit.' },
  { id: 'dream-board', emoji: '☁️', name: 'Dream Board', mood: 'deep', hint: 'Plan the next time you see each other.' },
  { id: 'pictionary', emoji: '🎨', name: 'Draw & Guess', mood: 'playful', hint: 'Get a prompt, draw it on the Draw tab, they guess.' },
  { id: 'geo-guess', emoji: '🗺️', name: 'Where Are We?', mood: 'playful', hint: 'GeoGuessr-style: read the clues and pick the place.' },
  { id: 'blind-portrait', emoji: '🖍️', name: 'Blind Portrait', mood: 'cozy', hint: 'Draw each other without looking down. 60 seconds.' },
  { id: 'pillow-fort', emoji: '🛖', name: 'Virtual Pillow Fort', mood: 'cozy', hint: 'Tonight’s shared-home checklist before you settle in.' },
  { id: 'escape-clues', emoji: '🔐', name: 'Co-op Escape: Clue Room', mood: 'playful', hint: 'One sees the clues, the other enters the code.' },
  { id: 'trivia-showdown', emoji: '🏆', name: 'Trivia Showdown', mood: 'playful', hint: 'Couple trivia — loser owes the next snack or coffee.' },
  { id: 'try-not-laugh', emoji: '💦', name: 'Try Not to Laugh', mood: 'playful', hint: 'Queue clips, sip water, first to crack owes a truth.' },
  { id: 'word-chain', emoji: '🔗', name: 'Word Chain', mood: 'playful', hint: 'Each word starts with the last letter of the previous.' },
  { id: 'staring-contest', emoji: '🫣', name: '45s Staring Contest', mood: 'flirty', hint: 'First to look away or laugh owes two dares.' },
  { id: 'memory-match', emoji: '🃏', name: 'Memory Match', mood: 'playful', hint: 'Flip matching emoji pairs — most pairs wins.' },
  { id: 'tic-tac-toe', emoji: '⭕', name: 'Tic-Tac-Toe Duel', mood: 'playful', hint: 'Classic X and O, loser owes a compliment.' },
  { id: 'connect-four', emoji: '🔴', name: 'Connect Four', mood: 'playful', hint: 'Drop discs, get four in a row first.' },
  { id: 'love-fleet', emoji: '🚢', name: 'Love Fleet', mood: 'flirty', hint: 'Battleship for two: sink their fleet, guard your heart.' },
  { id: 'typing-race', emoji: '⌨️', name: 'Typing Race', mood: 'playful', hint: 'Type the love note fastest — first finished wins.' },
  { id: 'rapid-fire', emoji: '⏱️', name: 'Rapid-Fire Quiz Race', mood: 'deep', hint: 'Same question, fastest correct answer scores.' },
  { id: 'custom-create', emoji: '🛠️', name: 'Create-A-Game Studio', mood: 'deep', hint: 'Invent your own game, write the rules, play it together.' },
  { id: 'reversi', emoji: '⚫', name: 'Reversi Duel', mood: 'playful', hint: 'Flip discs, outflank your love, most discs wins.' },
  { id: 'wordle-duo', emoji: '🟩', name: 'Wordle Duo', mood: 'deep', hint: 'Take turns guessing the secret word together.' },
  { id: 'hangman', emoji: '🌿', name: 'Hangman Garden', mood: 'cozy', hint: 'One hides a word, the other grows or wilts the garden.' },
  { id: 'stickman-duel', emoji: '🥊', name: 'Stickman Duel', mood: 'playful', hint: 'Turn-based stickman battle: punch, kick, block or heal.' },
  { id: 'love-coupons', emoji: '🎟️', name: 'Love Coupons', mood: 'cozy', hint: 'Create sweet coupons for your partner to redeem.' },
  { id: 'chess-duel', emoji: '♟️', name: 'Chess Duel', mood: 'deep', hint: 'Full chess for two — checkmate your love.' },
  { id: 'duo-2048', emoji: '🔢', name: '2048 Duo', mood: 'playful', hint: 'Co-op sliding tiles — reach 2048 together.' },
  { id: 'minesweeper', emoji: '💣', name: 'Minesweeper Duo', mood: 'playful', hint: 'Reveal safe cells together; hit a mine and it booms.' },
  { id: 'glow-sync', emoji: '✨', name: 'Glow Sync', mood: 'cozy', hint: 'Tap together to fill the shared glow.' },
  { id: 'heart-link', emoji: '💞', name: 'Heart Link', mood: 'cozy', hint: 'Send hearts and watch the love meter bloom.' },
  { id: 'tap-race', emoji: '⚡', name: 'Tiny Tap Race', mood: 'playful', hint: 'A harmless little race — first to twenty wins.' },
  { id: 'checkers', emoji: '⛀', name: 'Checkers Duel', mood: 'playful', hint: 'Jump, crown kings and take every piece — classic draughts for two.' },
  { id: 'dots-boxes', emoji: '🔷', name: 'Dots & Boxes', mood: 'playful', hint: 'Draw lines to close boxes — complete one and you go again.' },
  { id: 'mancala', emoji: '🪨', name: 'Mancala Harvest', mood: 'deep', hint: 'Sow stones around the board; land in your store for a free turn.' },
];
const MOODS: { id: GameDef['mood'] | 'all'; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'cozy', label: 'Cozy' }, { id: 'flirty', label: 'Flirty' }, { id: 'deep', label: 'Deep' }, { id: 'playful', label: 'Playful' },
];
const QUESTION_LADDER_BASE = {
  light: [
    'What is your go-to comfort meal when you have had a long day?',
    'What song can you never skip when it comes on?',
    'What is the funniest thing that happened to you this week?',
    'If we could teleport anywhere for dinner tonight, where are we going?',
    'What is a tiny habit of mine that you secretly find cute?',
    'What movie or show could you rewatch 10 times without getting bored?',
    'What made you laugh out loud this week?',
    'What snack should we always have on a call?',
    'What app do you open first when you wake up?',
    'What is your perfect lazy Sunday?',
    'What is one small thing you are looking forward to?',
    'What is your favorite way to wind down at night?',
    'What is the best thing you ate recently?',
    'Which of my outfits do you think about the most?',
    'What is a weird talent you have?',
    'What emoji do you use way too much?',
    'What is your dream pet, and what would we name it?',
    'If our love story were a movie title, what would it be?',
    'What is your favorite thing about the city you live in?',
    'What is the most useless fact you know?',
    'Coffee, tea, or something else? How do you actually like it?',
    'What is the best gift you have ever received?',
    'What is one thing you want to learn this year?',
    'Which season feels the most like us?',
    'What is your ideal midnight snack run?',
    'What is a phrase you say all the time without noticing?',
    'What is one app you could never delete?',
    'If you had a free afternoon and no plans, what would you do?',
    'What is the nicest thing a stranger has done for you?',
    'What is your go-to karaoke song?',
  ],
  personal: [
    'What was your exact first impression of me?',
    'When did you first realize you really liked me?',
    'What is one thing I do that instantly makes you feel cared for?',
    'What is a goal you want to achieve in the next year that we have not talked about much?',
    'What does your ideal lazy Sunday morning look like when we are finally together?',
    'What is one memory of us that always makes you smile when you think about it?',
    'What is something you wish I knew without you having to say it?',
    'What moment made you realize I was different?',
    'What is one thing we do that feels like home?',
    'What is a compliment you have been holding back?',
    'What do you brag about when you talk about us?',
    'What is one thing you want me to ask you more often?',
    'What is a small ritual from your childhood you want us to keep?',
    'What do you think I understand about you better than anyone else?',
    'When do you feel the most like yourself around me?',
    'What is one thing you are nervous to tell me, even though it is small?',
    'Which of our conversations changed how you saw me?',
    'What is something you want us to be known for as a couple?',
    'What is one way you feel we have grown since we met?',
    'What is a part of your day you wish you could share with me in person?',
    'What is the first thing you would do if we had a whole weekend together?',
    'What is one tiny promise you want to make me right now?',
    'What is something you have forgiven me for that I never noticed?',
    'What is a thing I do that makes you feel safe?',
    'What is a song that now reminds you of me, and why?',
    'What is one thing you want to get better at as a partner?',
    'What was the moment you knew you could be yourself with me?',
    'What is something about your family you think I should know better?',
    'What is one thing we disagree on that you secretly find funny?',
    'What is a silly dream you would actually love to chase with me?',
  ],
  deep: [
    'What is one fear you have about relationships that you rarely share?',
    'How do you best like to be comforted when you are stressed or overwhelmed?',
    'What is something you are proud of yourself for overcoming?',
    'Where do you picture the two of us five years from now?',
    'Is there anything you have been wanting to ask me lately?',
    'What is a dream you have quietly given up on, and why?',
    'What do you need most from me when you are anxious?',
    'What is one apology you have never heard?',
    'What does commitment look like to you on a hard day?',
    'What is a fear about the future you want us to face together?',
    'What is something you want me to understand about your childhood?',
    'When have you felt the most alone, and what helped?',
    'What is a belief about love you have changed your mind about?',
    'What is one way you would like us to handle arguments better?',
    'What is something you want to be remembered for?',
    'What is the hardest thing about loving someone from far away for you?',
    'What is a version of your future self you are working toward?',
    'What is one thing you need more space for in your life?',
    'What is a conversation we keep avoiding that might bring us closer?',
    'What makes you feel truly respected by a partner?',
    'What is something you are scared to want out loud?',
    'What is one way I could support your dreams better?',
    'What is a lesson from your past you do not want us to repeat?',
    'What does being chosen by someone mean to you?',
    'What is one thing about getting older that excites you?',
    'What is a boundary you are learning to keep?',
    'What do you think we are really good at as a team?',
    'What is something you pray or hope for quietly?',
    'When do you feel most proud of me?',
    'What is one thing you would tell your younger self about love?',
  ],
} as const;
const QUESTION_LADDER = {
  light: [...QUESTION_LADDER_BASE.light, ...QUESTION_LADDER_EXTRA.light],
  personal: [...QUESTION_LADDER_BASE.personal, ...QUESTION_LADDER_EXTRA.personal],
  deep: [...QUESTION_LADDER_BASE.deep, ...QUESTION_LADDER_EXTRA.deep],
} as const;
const TRUTH_DARE_BASE = {
  sweet: {
    truths: [
      'What is your favorite photo of us (or of me) on your phone right now?',
      'What is the best compliment I have ever given you?',
      'What small thing I do makes your day better?',
      'What is the cutest thing I have ever said half-asleep?',
      'What is your favorite memory from the first week we talked?',
      'What is one thing about me that made you smile today?',
      'What nickname do you secretly want to call me?',
      'What song would play when I walk into a room?',
      'What is the sweetest thing I have done without realizing?',
      'What is a tiny detail about me you never want to forget?',
      'Which photo of mine is your favorite, and why?',
      'What would you write in a 3-word love note to me?',
      'What is one thing we did that still gives you butterflies?',
      'What is your favorite time of day to talk to me?',
      'What is something you tell your friends about me?',
      'What is the best food memory we share?',
      'What is one thing about us that feels like a fairytale?',
      'What is your favorite way I say your name?',
      'What is a small future moment you daydream about?',
      'What is something you want to thank me for today?',
    ],
    dares: [
      'Send a 15-second voice note describing what you would do if I were sitting next to you.',
      'Show the last photo in your camera roll — no deleting.',
      'Give me your best 30-second hyping-up speech.',
      'Send a selfie with the biggest smile you can manage right now.',
      'Type a heart with every word of your next message.',
      'Do your best impression of me ordering food.',
      'Write a two-line poem about our day and send it.',
      'Take a photo of something near you that reminds you of us.',
      'Whisper “I like you” in the most dramatic voice you can.',
      'Send me a voice note of the first song that comes to mind when you think of me.',
      'Draw a tiny heart on your hand and show me.',
      'Give me three compliments in three different accents.',
      'Describe me using only five emojis.',
      'Send the last emoji you used and explain why it is basically us.',
      'Make up a cute nickname for us on the spot and use it in a sentence.',
      'Point your camera at your favorite thing in the room and tell me why.',
      'Sing one line of our song as sweetly as you can.',
      'Send a voice note pretending to leave me a cute voicemail.',
      'Write a tiny bucket-list item for us on your notes app and show me.',
      'Give me a 10-second hug through the screen — describe it while you do.',
    ],
  },
  spicy: {
    truths: [
      'What is the first physical feature of mine that caught your eye?',
      'What outfit of mine is your absolute favorite?',
      'When was the last time you daydreamed about me during the day?',
      'What is one thing I do that you find unfairly attractive?',
      'What is a date idea you have been too shy to suggest?',
      'What was the moment you wanted to kiss me the most?',
      'What is your favorite way to flirt with me?',
      'What is something I wear that makes you look twice?',
      'What is a romantic movie scene you want us to recreate?',
      'What is the most attractive thing about my personality?',
      'What is a pet name you would love to use more often?',
      'What is the cheesiest thought you have had about me?',
      'Where would your dream romantic getaway with me be?',
      'What is one thing you want me to whisper to you?',
      'What is your favorite kind of kiss?',
      'What is a moment you felt truly wanted by me?',
      'What is one flirty emoji that always gets your attention?',
      'What is something about me that makes you shy in a good way?',
      'What is a slow song you want to dance with me to?',
      'What is a small gesture that makes you melt instantly?',
    ],
    dares: [
      'Do a 15-second slow-motion wink and smirk without laughing.',
      'Whisper your favorite thing about me close to the mic.',
      'Deliver the cheesiest pickup line you know with a straight face.',
      'Send a voice note saying my name in your most dramatic voice.',
      'Text me three emojis that describe how you feel right now — no explaining.',
      'Hold a flirtatious stare at the camera for 20 seconds.',
      'Describe our dream date in a movie-trailer voice.',
      'Send a voice note saying “hey gorgeous” like it is a song lyric.',
      'Use one of my shirts or hoodies in a photo and look proud of it.',
      'Tell me your favorite memory of us in a slow, dramatic whisper.',
      'Give a 10-second toast to our future together.',
      'Pick a song lyric that describes me and send it without context.',
      'Send a selfie with your best smoulder.',
      'Flirt with me using only plant names for 20 seconds.',
      'Write a one-line romance novel about us.',
      'Compliment my smile, then my eyes, then my laugh — in that order.',
      'Send a voice note of you saying “come here” (as smoothly as possible).',
      'Propose a secret handshake for us and describe it.',
      'Rate my flirting skills out of 10 and tell me how to level up.',
      'Send a blurry artsy photo and caption it like a romantic film poster.',
    ],
  },
  bold: {
    truths: [
      'What is one thing on your romantic bucket list that you want us to try together?',
      'What is your biggest turn-on that has nothing to do with physical touch?',
      'What is one thing you want more of when we are together?',
      'What is a fantasy date you would never admit to anyone but me?',
      'What is the boldest thing you have wanted to say to me but held back?',
      'What makes you feel most wanted by me?',
      'What is a risk you would take for us if you knew it would work out?',
      'What is one way you want me to take charge more often?',
      'What is something you want to try that scares you a little?',
      'What is the most romantic thing you have ever imagined saying to me?',
      'What is a secret wish you have for our next anniversary?',
      'What is one thing you would change about how we say goodnight?',
      'What is a dream you have never told anyone because it feels too big?',
      'What is the boldest promise you would make me right now?',
      'What is one thing you want us to be braver about together?',
      'What is something you wish I would be more spontaneous about?',
      'What is a question you are afraid to hear the answer to?',
      'What is the most honest thing you can say about how you feel right now?',
      'What is a way you want to surprise me this month?',
      'What is something you want us to fight for together?',
    ],
    dares: [
      'Let your partner pick a flirty caption for your next post (delete after 1 hour).',
      'Recreate a cute pose from a photo on camera right now.',
      'Hold eye contact on video for 45 seconds — first to laugh owes two dares.',
      'Send the most dramatic goodnight voice note you can.',
      'Describe our dream night together in exactly three sentences.',
      'Let your partner choose your next ringtone from a voice note you record now.',
      'Send your partner a bold prediction for the next time you meet.',
      'Give a 20-second motivational speech about why you are a great catch.',
      'Tell your partner one thing you want to do together this year that you have never done.',
      'Send a photo of your most confident face and own it.',
      'Write a two-sentence secret confession and hit send without editing.',
      'Let your partner pick your profile song for the next 24 hours.',
      'Say the most honest compliment you have been holding back.',
      'Send a voice note describing your ideal date in five words or fewer.',
      'Do a runway walk on camera and blow me a kiss.',
      'Let your partner ask you one unexpected question, and answer honestly.',
      'Tell me one thing you forgive me for without me asking.',
      'Send a message as if it were the last text you could ever send me.',
      'Share a dream you have never said out loud.',
      'Give your partner one bold dare to do within the next hour.',
    ],
  },
} as const;
const TRUTH_DARE = {
  sweet: {
    truths: [...TRUTH_DARE_BASE.sweet.truths, ...TRUTH_DARE_EXTRA.sweet.truths],
    dares: [...TRUTH_DARE_BASE.sweet.dares, ...TRUTH_DARE_EXTRA.sweet.dares],
  },
  spicy: {
    truths: [...TRUTH_DARE_BASE.spicy.truths, ...TRUTH_DARE_EXTRA.spicy.truths],
    dares: [...TRUTH_DARE_BASE.spicy.dares, ...TRUTH_DARE_EXTRA.spicy.dares],
  },
  bold: {
    truths: [...TRUTH_DARE_BASE.bold.truths, ...TRUTH_DARE_EXTRA.bold.truths],
    dares: [...TRUTH_DARE_BASE.bold.dares, ...TRUTH_DARE_EXTRA.bold.dares],
  },
} as const;
const KNOW_ME_BASE = [
  'My exact coffee/tea or favorite drink order:',
  'My biggest pet peeve:',
  'My dream vacation destination:',
  'The food I would refuse to eat even for $100:',
  'My favorite time of day:',
  'One talent or skill I wish I had:',
  'My go-to karaoke song:',
  'The way I usually fall asleep (position/routine):',
  'My favorite scent on a person:',
  'What I am most likely doing if I do not text back for 2 hours:',
  'The gift I would secretly love to receive:',
  'My most-used emoji and why:',
  'The childhood memory I tell best:',
  'What instantly ruins my mood:',
  'My comfort show or movie:',
  'The compliment I never get tired of hearing:',
  'My least favorite chore:',
  'What I always order at a restaurant:',
  'The app I spend the most time on:',
  'My dream job as a kid:',
  'What I would spend a surprise $1,000 on:',
  'My favorite thing to do on a rainy day:',
  'The nickname my family uses for me:',
  'My most controversial food opinion:',
  'How I actually like my eggs or breakfast:',
  'The song that always puts me in a good mood:',
  'My favorite season and why:',
  'What I do when I am nervous:',
  'My go-to outlet when I am stressed:',
  'The type of date I would plan for us:',
  'My weirdest fear:',
  'The movie that always makes me cry:',
  'What I think my best quality is:',
  'The first thing I notice about a person:',
  'My dream home would look like:',
  'The animal I relate to most:',
  'What time I usually get hungry at night:',
  'The color I wear most:',
  'My favorite board or card game:',
  'What I would grab first in a fire (after people and pets):',
  'The emoji that describes my personality:',
  'My favorite thing about mornings:',
  'The snack I never share:',
  'How many alarms I set before waking up:',
  'My dream car or ride:',
  'The place I feel the calmest:',
  'My favorite holiday tradition:',
  'What I would name a star after us:',
  'The thing I am most proud of this year:',
  'My favorite way to be cheered up:',
];
const KNOW_ME = [...KNOW_ME_BASE, ...KNOW_ME_EXTRA] as const;
const WOULD_YOU_RATHER_BASE = [
  ['A surprise visit tomorrow','A planned dream vacation next month'],
  ['Cook together on call','Watch a movie together in silence'],
  ['A long handwritten letter','A sweet voice note every morning'],
  ['Slow dance in the kitchen','Stargaze on a rooftop'],
  ['Matching hoodies','Matching phone wallpapers'],
  ['A cozy rainy day in','A spontaneous city adventure'],
  ['Re-read our old messages','Make a new memory right now'],
  ['One long hug','A thousand little kisses'],
  ['A home-cooked dinner date','A fancy restaurant we dressed up for'],
  ['Wake up early to see the sunrise together','Stay up all night talking'],
  ['A pet we raise together','A tiny balcony garden'],
  ['A playlist made for me','A poem written for me'],
  ['A road trip with no plan','A weekend cabin with no signal'],
  ['Dance in the rain','Sing badly in the car'],
  ['Breakfast in bed','Midnight snacks together'],
  ['A slow burn romance','A love-at-first-sight story'],
  ['Hold hands in public','Steal a kiss in the rain'],
  ['A picnic by the sea','A movie night fort at home'],
  ['Matching tattoos','Matching promise rings'],
  ['A love letter every month','A surprise date every month'],
  ['A trip to see the northern lights','A trip to a tropical island'],
  ['Coffee together every morning','Tea together every night'],
  ['Be big spoon','Be little spoon'],
  ['A loud fun wedding','A tiny elopement just us'],
  ['Adopt a dog','Adopt a cat'],
  ['A house by the beach','A cabin in the mountains'],
  ['Sing karaoke in front of strangers','Dance in front of our friends'],
  ['A whole day without phones','A whole day in bed watching shows'],
  ['Always know what I am thinking','Always know what I am feeling'],
  ['Recreate our first date','Plan our best date ever'],
  ['A jar of date ideas','A jar of reasons I love you'],
  ['A cozy bookstore date','A late-night dessert run'],
  ['A matching set of mugs','A matching set of keychains'],
  ['An early morning walk','A midnight drive'],
  ['Movie premieres together','Concert tickets together'],
  ['A shared journal','A shared photo album'],
  ['A secret language','A secret handshake'],
];
const WOULD_YOU_RATHER = [...WOULD_YOU_RATHER_BASE, ...WOULD_YOU_RATHER_EXTRA] as const;
const DATE_ROULETTE_BASE = ['Same-song slow dance on call','Order the same dessert and rate it','Build a shared playlist of 5 songs','Draw each other in 60 seconds','Plan our next real-life date minute by minute','Watch the same sunset/moon (send a pic)','Write a 4-line poem about us','Show-and-tell: one object that reminds you of us'];
const DATE_ROULETTE = [...DATE_ROULETTE_BASE, ...DATE_ROULETTE_EXTRA];
const LOVE_DICE_ACTIONS = ['compliment','confess','dare','memory','plan','flirt'];
const LOVE_DICE_VIBES = ['sweet','silly','bold','soft','dramatic','secret'];
const LOVE_DICE_TIMES = ['10 seconds','20 seconds','30 seconds','1 minute'];
const STORY_STARTER = "It was 2:00 AM when we finally landed at our secret cabin by the water, bags still packed by the door...";
const SECRET_WORDS_A = ['velvet','starlight','cinnamon'];
const SECRET_WORDS_B = ['compass','midnight','honey'];
const PICTIONARY = PICTIONARY_PROMPTS;
const GEO_ROUNDS_BASE = [
  { clue: 'Night markets, neon signs in Chinese characters, a harbour full of ferries, and typhoon season in summer.', options: ['Hong Kong', 'Taipei', 'Singapore', 'Osaka'], answer: 0, fact: 'Hong Kong — Victoria Harbour ferries and a very rainy season.' },
  { clue: 'Cherry blossoms, vending machines on every corner, and a famous scramble crossing.', options: ['Seoul', 'Tokyo', 'Busan', 'Kyoto'], answer: 1, fact: 'Tokyo — Shibuya Scramble and spring sakura.' },
  { clue: 'K-dramas filmed here, kimchi with almost every meal, and palaces between skyscrapers.', options: ['Bangkok', 'Hanoi', 'Seoul', 'Manila'], answer: 2, fact: 'Seoul — palaces, K-drama sets and kimchi.' },
  { clue: 'A river through the city, trams, tulips in spring and cycling everywhere.', options: ['Copenhagen', 'Amsterdam', 'Vienna', 'Prague'], answer: 1, fact: 'Amsterdam — canals, bikes and tulips.' },
  { clue: 'The Seine, Haussmann rooftops, and the world’s most famous tower sparkling at night.', options: ['Rome', 'Paris', 'Madrid', 'Brussels'], answer: 1, fact: 'Paris — the Seine and the Eiffel Tower.' },
];
const GEO_ROUNDS = [...GEO_ROUNDS_BASE, ...GEO_ROUNDS_EXTRA];
const TRIVIA = COUPLE_TRIVIA;
const PILLOW_ITEMS = ['Under the blankets together', 'Lights dimmed', 'Headphones on', 'Same movie or song queued', 'Snacks/drinks ready', 'Phones on Do Not Disturb', 'One shared-home idea agreed'];
const ESCAPE_SYMBOLS = ['♡', '☾', '✿', '★', '☁', '✦'];
function pick<T>(arr: readonly T[], n: number) { return arr[((n % arr.length) + arr.length) % arr.length]; }

/** Deterministic first player so both partners see the same colors/board. */
function firstPlayer(myId: string, partnerId: string | null | undefined): string {
  return partnerId && partnerId < myId ? partnerId : myId;
}

/** Deterministic shuffle so both partners draw the same next prompt. */
function shuffleSeeded<T>(arr: readonly T[], seed: number): T[] {
  const copy = [...arr];
  let s = (seed || 1) >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Stable 32-bit FNV-1a hash used to store compact deck tokens. */
function hashPrompt(value: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `#${h.toString(16).padStart(8, '0')}`;
}

function isToken(value: string): boolean {
  return /^#[0-9a-f]{8}$/.test(value);
}

/**
 * Draw the next prompt the couple has not seen yet.
 *
 * `seen` is persisted in game state, so it stores compact fixed-length hash
 * tokens (and transparently migrates legacy full-text entries). The current
 * prompt (from `state.prompt`) is always reported as seen so re-renders never
 * shuffle the card away, and a deck only resets after every card has been
 * played. When exhausted it starts a fresh cycle without repeating the card
 * that is on screen.
 */
function drawUnseen(
  pool: readonly string[],
  seenRaw: unknown,
  seed: number,
  current = '',
): { text: string; seen: string[]; reset: boolean; remaining: number } {
  const clean = Array.from(new Set(pool.filter((p) => typeof p === 'string' && p.trim())));
  if (clean.length === 0) return { text: '', seen: [], reset: false, remaining: 0 };
  const tokenByText = new Map(clean.map((text) => [text, hashPrompt(text)] as const));
  const validTokens = new Set(tokenByText.values());
  const seenSet = new Set<string>();
  if (Array.isArray(seenRaw)) {
    for (const entry of seenRaw) {
      if (typeof entry !== 'string') continue;
      if (validTokens.has(entry)) {
        seenSet.add(entry);
      } else if (tokenByText.has(entry)) {
        // Legacy state stored full prompt text: migrate it to a compact token.
        seenSet.add(tokenByText.get(entry)!);
      } else if (!isToken(entry)) {
        const migrated = tokenByText.get(entry);
        if (migrated) seenSet.add(migrated);
      }
    }
  }
  const currentText = clean.includes(current) ? current : '';
  if (currentText) seenSet.add(tokenByText.get(currentText)!);
  let available = clean.filter((p) => !seenSet.has(tokenByText.get(p)!));
  let reset = false;
  if (available.length === 0) {
    reset = true;
    available = clean.filter((p) => p !== currentText);
    if (available.length === 0) available = clean;
  }
  const text = currentText || shuffleSeeded(available, seed + Math.imul(seenSet.size + 1, 7919))[0];
  const nextSeenSet = reset ? new Set<string>() : new Set(seenSet);
  nextSeenSet.add(tokenByText.get(text)!);
  // Defensive cap: never let seen exceed the current deck size.
  const seen = Array.from(nextSeenSet).slice(-clean.length);
  return { text, seen, reset, remaining: Math.max(0, clean.length - seen.length) };
}

function mixPool(base: readonly string[], custom: unknown): string[] {
  const extra = Array.isArray(custom)
    ? custom.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim())
    : [];
  return [...extra, ...base];
}

function cleanList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim())
    : [];
}

const ADAPTIVE_TIP =
  'Adaptive flow: the next prompt is chosen from what you have not seen yet, and the tier climbs as you answer more rounds together.';

function PromptDeckControls({
  label,
  items,
  onRemove,
}: {
  label: string;
  items: string[];
  onRemove: (text: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-black/15 p-2.5">
      <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">{label} · {items.length}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <span key={item} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-pink-300/25 bg-pink-400/10 px-2.5 py-1 text-[11px] text-pink-50">
            <span className="truncate">{item}</span>
            <button type="button" onClick={() => onRemove(item)} aria-label="Remove prompt" className="shrink-0 text-pink-200/60 hover:text-white">×</button>
          </span>
        ))}
      </div>
    </div>
  );
}

function AddPromptRow({
  placeholder,
  onAdd,
  buttonLabel = 'Add',
}: {
  placeholder: string;
  onAdd: (text: string) => void;
  buttonLabel?: string;
}) {
  const [value, setValue] = useState('');
  const submit = () => {
    const text = value.trim();
    if (!text) return;
    onAdd(text);
    setValue('');
  };
  return (
    <div className="flex gap-2">
      <input
        className="input min-w-0 flex-1 py-2 text-sm"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={180}
      />
      <SmallBtn tone="primary" onClick={submit}>{buttonLabel}</SmallBtn>
    </div>
  );
}

export function GamesPanel({ game, myId, partnerId, selected, onSelect, onAction, onGameAction }: { game: GameState | null; myId: string; partnerId: string | null; selected: string; onSelect: (id: string) => void; onAction: (action: InteractionAction) => void; onGameAction: (game: string, action: GameAction, patch?: Record<string, unknown>) => void; }) {
  const [mood, setMood] = useState<GameDef['mood'] | 'all'>('all');
  const [text, setText] = useState('');
  const [guess, setGuess] = useState('');
  const [pending, setPending] = useState<{ game: string; patch: Record<string, unknown>; seq: number } | null>(null);
  const [burst, setBurst] = useState<{ id: number; emoji: string } | null>(null);
  const patchSeq = useRef(0);
  const def = CATALOG.find((g) => g.id === selected) ?? CATALOG[0];
  const serverState = (game?.game === selected ? (game.state as Record<string, unknown>) : {}) ?? {};
  // Drop the optimistic overlay as soon as the server (or another game) answers.
  useEffect(() => {
    setPending(null);
  }, [game?.updatedAt, selected]);
  // Optimistic overlay: buttons respond instantly while the room round trip
  // finishes in the background (the server broadcast then replaces it).
  const state = pending && pending.game === selected
    ? { ...serverState, ...pending.patch }
    : serverState;
  const mine = (state[myId] as Record<string, unknown> | undefined) ?? {};
  const theirs = partnerId ? ((state[partnerId] as Record<string, unknown> | undefined) ?? {}) : {};
  const scores = (state.scores as Record<string, number> | undefined) ?? {};
  const myScore = scores[myId] ?? 0;
  const theirScore = partnerId ? (scores[partnerId] ?? 0) : 0;
  const visible = useMemo(() => CATALOG.filter((g) => mood === 'all' || g.mood === mood), [mood]);
  function celebrate(emoji: string) {
    setBurst({ id: serverNow(), emoji });
    window.setTimeout(() => setBurst(null), 1100);
    void playSfx('sparkle-ting').catch(() => undefined);
  }
  function patch(p: Record<string, unknown>) {
    const seq = ++patchSeq.current;
    setPending((prev) => ({
      game: selected,
      patch: { ...(prev && prev.game === selected ? prev.patch : {}), ...p },
      seq,
    }));
    // Never let an unanswered overlay stick around.
    window.setTimeout(() => {
      setPending((prev) => (prev && prev.seq === seq ? null : prev));
    }, 6000);
    onGameAction(selected, 'patch', p);
  }
  function reset() { onGameAction(selected, 'reset'); setText(''); setGuess(''); }
  function bump(me: number, them = 0) {
    const next = { ...scores, [myId]: (scores[myId] ?? 0) + me };
    if (partnerId) next[partnerId] = (scores[partnerId] ?? 0) + them;
    patch({ scores: next });
    if (me + them > 0) celebrate(me > them ? '🏆' : '💞');
  }
  const card = 'relative overflow-hidden rounded-3xl border border-white/[0.12] bg-gradient-to-br from-white/[0.08] via-white/[0.03] to-transparent p-3 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] sm:p-5';
  const moodMeta: Record<GameDef['mood'], { tint: string; emoji: string }> = {
    cozy: { tint: '#ff9db0', emoji: '🕯️' },
    flirty: { tint: '#ff2d55', emoji: '💋' },
    deep: { tint: '#1e40af', emoji: '🌙' },
    playful: { tint: '#3b82f6', emoji: '🎲' },
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <span className="h-px w-6 bg-gradient-to-r from-[#ff2d55] to-transparent" aria-hidden="true" />
            couple games
          </p>
          <h2 className="mt-2 font-heading text-2xl font-bold sm:text-3xl">
            Play, flirt, <span className="gradient-text">remember.</span>
          </h2>
          <p className="mt-1 max-w-xl text-sm text-white/55">
            Real long-distance games - prompts, dares, turns, and little memories you make together. No repeats:
            every round is a fresh card, and the decks adapt to how you two play.
          </p>
        </div>
        <button className="btn-ghost text-xs" onClick={reset}>↺ Reset round</button>
      </div>

      <div className="scroll-thin flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Game moods">
        {MOODS.map((m) => {
          const count = m.id === 'all' ? CATALOG.length : CATALOG.filter((g) => g.mood === m.id).length;
          const activeMood = mood === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMood(m.id)}
              role="tab"
              aria-selected={activeMood}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                activeMood
                  ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] text-white shadow-lg shadow-[#ff2d55]/25'
                  : 'border border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              {m.id !== 'all' && <span className="mr-1" aria-hidden="true">{moodMeta[m.id].emoji}</span>}
              {m.label}
              <span className={`ml-1.5 ${activeMood ? 'text-white/80' : 'text-white/35'}`}>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((g) => {
          const tint = moodMeta[g.mood].tint;
          const active = selected === g.id;
          return (
            <motion.button
              key={g.id}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              aria-pressed={active}
              onClick={() => {
                onSelect(g.id);
                // Fetch this game's saved state even if the partner is elsewhere.
                onGameAction(g.id, 'open');
                onAction('TAP');
                setText('');
                setGuess('');
                scrollToElement(document.getElementById('game-play-area'), { block: 'start', offset: 96 });
              }}
              className={`group relative overflow-hidden rounded-2xl border p-3 text-left transition ${
                active
                  ? 'border-[#1d7aff]/60 bg-[#1d7aff]/10 shadow-[0_18px_40px_-24px_rgba(29, 122, 255,0.8)]'
                  : 'border-white/10 bg-white/[0.04] hover:border-white/20 hover:bg-white/[0.07]'
              }`}
            >
              <span
                className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full opacity-20 blur-2xl transition group-hover:opacity-40"
                style={{ background: tint }}
                aria-hidden="true"
              />
              <div className="relative flex items-center gap-2.5">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 text-lg"
                  style={{ background: `linear-gradient(140deg, ${tint}55, transparent)` }}
                  aria-hidden="true"
                >
                  {g.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">{g.name}</span>
                  <span className="mt-0.5 block text-[10px] uppercase tracking-[0.18em] text-white/35">{g.mood}</span>
                </span>
              </div>
              <p className="relative mt-2 line-clamp-2 text-[11px] leading-relaxed text-white/50">{g.hint}</p>
            </motion.button>
          );
        })}
      </div>

      <div id="game-play-area" className={`scroll-mt-28 ${card}`}>
        <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#1d7aff]/15 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#ff2d55]/35 to-[#1d7aff]/20 text-lg shadow-lg shadow-[#ff2d55]/20" aria-hidden="true">
              {def.emoji}
            </span>
            <div className="min-w-0">
              <p className="truncate font-heading text-base font-semibold sm:text-lg">{def.name}</p>
              <p className="truncate text-[11px] text-white/45 sm:text-xs">{def.hint}</p>
            </div>
          </div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-white/70">
            you <span className="font-semibold text-white">{myScore}</span> · them <span className="font-semibold text-white">{theirScore}</span>
          </span>
        </div>
        <div className="divider-glow relative my-3" aria-hidden="true" />
        <div className="relative space-y-4">
          {selected === 'question-ladder' && <QuestionLadder state={state} myId={myId} text={text} guess={guess} setText={setText} setGuess={setGuess} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'truth-dare' && <TruthDare state={state} myId={myId} partnerId={partnerId} patch={patch} onAction={onAction} />}
          {selected === 'know-me' && <KnowMe state={state} myId={myId} partnerId={partnerId} text={text} guess={guess} setText={setText} setGuess={setGuess} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'story-madlibs' && <StoryGame state={state} myId={myId} partnerId={partnerId} text={text} setText={setText} patch={patch} onAction={onAction} />}
          {selected === 'compliment-duel' && <ComplimentDuel state={state} myId={myId} partnerId={partnerId} text={text} setText={setText} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'vibe-guess' && <VibeGuess state={state} myId={myId} mine={mine} theirs={theirs} text={text} guess={guess} setText={setText} setGuess={setGuess} patch={patch} bump={bump} />}
          {selected === 'would-you-rather' && <WouldYouRather state={state} myId={myId} partnerId={partnerId} patch={patch} onAction={onAction} />}
          {selected === 'twenty-questions' && <TwentyQuestions state={state} myId={myId} text={text} setText={setText} patch={patch} />}
          {selected === 'two-truths-wish' && <TwoTruthsWish state={state} myId={myId} mine={mine} theirs={theirs} text={text} setText={setText} patch={patch} />}
          {selected === 'memory-capsule' && <MemoryCapsule state={state} myId={myId} text={text} setText={setText} patch={patch} onAction={onAction} />}
          {selected === 'gratitude-jar' && <GratitudeJar state={state} myId={myId} text={text} setText={setText} patch={patch} onAction={onAction} />}
          {selected === 'date-roulette' && <DateRoulette state={state} patch={patch} onAction={onAction} />}
          {selected === 'love-dice' && <LoveDice state={state} patch={patch} onAction={onAction} />}
          {selected === 'dream-board' && <DreamBoard state={state} myId={myId} text={text} setText={setText} patch={patch} onAction={onAction} />}
          {selected === 'pictionary' && <Pictionary state={state} patch={patch} onAction={onAction} />}
          {selected === 'geo-guess' && <GeoGuess state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'blind-portrait' && <BlindPortrait state={state} patch={patch} onAction={onAction} />}
          {selected === 'pillow-fort' && <PillowFort state={state} myId={myId} patch={patch} onAction={onAction} />}
          {selected === 'escape-clues' && <EscapeClues state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'trivia-showdown' && <TriviaShowdown state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'try-not-laugh' && <TryNotLaugh state={state} myId={myId} text={text} setText={setText} patch={patch} onAction={onAction} />}
          {selected === 'word-chain' && <WordChain state={state} myId={myId} text={text} setText={setText} patch={patch} onAction={onAction} />}
          {selected === 'staring-contest' && <StaringContest state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'memory-match' && <MemoryMatch state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'tic-tac-toe' && <TicTacToe state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'connect-four' && <ConnectFour state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'love-fleet' && <LoveFleet state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'typing-race' && <TypingRace state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'rapid-fire' && <RapidFire state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'custom-create' && <CustomCreate state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'reversi' && <Reversi state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'wordle-duo' && <WordleDuo state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'hangman' && <Hangman state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'stickman-duel' && <StickmanDuel state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'love-coupons' && <LoveCoupons state={state} myId={myId} patch={patch} onAction={onAction} />}
          {selected === 'chess-duel' && <ChessDuel state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'duo-2048' && <Duo2048 state={state} myId={myId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'minesweeper' && <MinesweeperDuo state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'checkers' && <CheckersDuel state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'dots-boxes' && <DotsBoxes state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {selected === 'mancala' && <Mancala state={state} myId={myId} partnerId={partnerId} patch={patch} bump={bump} onAction={onAction} />}
          {(selected === 'glow-sync' || selected === 'heart-link' || selected === 'tap-race') && <TapGame selected={selected} state={state} myId={myId} partnerId={partnerId} onGameAction={onGameAction} onAction={onAction} />}
        </div>
      </div>

      <AnimatePresence>
        {burst && (
          <motion.div
            key={burst.id}
            className="pointer-events-none fixed inset-0 z-[60] grid place-items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            aria-hidden="true"
          >
            {['💖', '✨', '💫', '🎉', '💖'].map((emoji, i) => (
              <motion.span
                key={i}
                className="absolute text-2xl"
                initial={{ y: 16, x: (i - 2) * 30, opacity: 1, scale: 0.5 }}
                animate={{ y: -90 - i * 16, opacity: 0, scale: 1.25 }}
                transition={{ duration: 0.95, delay: i * 0.04, ease: 'easeOut' }}
              >
                {emoji}
              </motion.span>
            ))}
            <motion.span
              className="text-5xl drop-shadow-[0_0_18px_rgba(29, 122, 255,0.6)]"
              initial={{ scale: 0.4 }}
              animate={{ scale: [0.4, 1.3, 1] }}
              transition={{ duration: 0.55 }}
            >
              {burst.emoji}
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <label className="block"><span className="mb-1 block text-[11px] uppercase tracking-wider text-white/45">{label}</span><textarea className="input min-h-[72px] w-full resize-none py-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></label>;
}
function SmallBtn({ children, onClick, tone = 'ghost' }: { children: React.ReactNode; onClick: () => void; tone?: 'ghost' | 'primary' }) {
  return <button type="button" onClick={onClick} className={tone === 'primary' ? 'btn-primary px-3 py-2 text-xs' : 'btn-ghost px-3 py-2 text-xs'}>{children}</button>;
}
function Prompt({ label, text }: { label: string; text: string }) {
  return <motion.div key={text} initial={{ opacity: 0, y: 10, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }} className="rounded-xl bg-gradient-to-br from-[#ff2d55]/15 to-[#1d4ed8]/15 p-4 text-sm"><p className="text-[11px] uppercase tracking-wider text-white/45">{label}</p><p className="mt-2 text-white/90">{text}</p></motion.div>;
}
function DeckBar({ seen, total }: { seen: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((seen / total) * 100)) : 0;
  return (
    <div className="h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={seen} aria-label="Cards seen">
      <div className="h-full rounded-full bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] transition-all duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

const LADDER_LEVELS = ['light', 'personal', 'deep'] as const;
type LadderLevel = (typeof LADDER_LEVELS)[number];

function suggestedLadderLevel(played: number, matched: number): LadderLevel {
  const rate = played > 0 ? matched / (played * 2) : 0;
  if (played >= 5 || (played >= 3 && rate >= 0.5)) return 'deep';
  if (played >= 2 || rate >= 0.5) return 'personal';
  return 'light';
}

function QuestionLadder({ state, myId, text, guess, setText, setGuess, patch, bump, onAction }: any) {
  const level = (LADDER_LEVELS as readonly string[]).includes(state.level) ? (state.level as LadderLevel) : 'light';
  const seen = (state.seen as Record<string, string[]> | undefined) ?? {};
  const custom = cleanList(state.custom);
  const pool = mixPool(QUESTION_LADDER[level], custom);
  const currentPrompt = typeof state.prompt === 'string' ? state.prompt : '';
  const drawn = drawUnseen(pool, seen[level], level.length * 97 + 13, currentPrompt);
  const q = currentPrompt || drawn.text;
  const total = new Set(pool).size;
  const seenCount = drawn.seen.length;
  const stats = (state.stats as { played?: number; matched?: number } | undefined) ?? {};
  const played = stats.played ?? 0;
  const matched = stats.matched ?? 0;
  const suggested = suggestedLadderLevel(played, matched);
  const round = (state.round as Record<string, any>) ?? {};
  const mine = round[myId] ?? {};
  const otherId = Object.keys(round).find((k) => k !== myId);
  const theirs = otherId ? round[otherId] : null;
  const revealed = !!(mine.answer && theirs?.answer);
  const scored = !!round.scored;

  const nextPrompt = (nextLevel: LadderLevel) => {
    const nextPool = mixPool(QUESTION_LADDER[nextLevel], custom);
    const prior = Array.isArray(seen[nextLevel]) ? (seen[nextLevel] as unknown[]) : [];
    const nextSeen = level === nextLevel && currentPrompt ? [...prior, currentPrompt] : prior;
    const next = drawUnseen(nextPool, nextSeen, nextLevel.length * 97 + 13 + (nextSeen.length + 1) * 31);
    patch({
      level: nextLevel,
      prompt: next.text,
      seen: { ...seen, [nextLevel]: next.seen },
      round: {},
    });
    setText('');
    setGuess('');
    if (next.reset) onAction('TAP');
  };

  const scoreRound = () => {
    if (scored) return;
    const norm = (value: unknown) => String(value ?? '').toLowerCase().trim();
    const meRight = Boolean(mine.guess && theirs?.answer && norm(mine.guess) === norm(theirs.answer));
    const theyRight = Boolean(theirs?.guess && mine.answer && norm(theirs.guess) === norm(mine.answer));
    bump(meRight ? 1 : 0, theyRight ? 1 : 0);
    patch({
      round: { ...round, scored: true },
      stats: { played: played + 1, matched: matched + (meRight ? 1 : 0) + (theyRight ? 1 : 0) },
    });
    onAction('CUDDLE');
  };

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      {LADDER_LEVELS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => { if (l !== level) nextPrompt(l); onAction('TAP'); }}
          className={`relative rounded-full px-3 py-1.5 text-xs capitalize transition ${level === l ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`}
        >
          {l}
          {suggested === l && level !== l && <span className="ml-1 text-[10px] text-emerald-300">●</span>}
        </button>
      ))}
      <SmallBtn onClick={() => nextPrompt(level)}>Next question →</SmallBtn>
      {suggested !== level && (
        <SmallBtn tone="primary" onClick={() => nextPrompt(suggested)}>Adaptive next · {suggested}</SmallBtn>
      )}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
      <span>Deck {seenCount}/{total} seen{seenCount >= total && total > 0 ? ' · fresh cycle when exhausted' : ''}</span>
      <span>Rounds answered: {played} · {played < 2 ? `${2 - played} more to level up` : suggested === level ? 'top tier unlocked' : 'ready for the next tier'}</span>
    </div>
    <DeckBar seen={seenCount} total={total} />
    <Prompt label={`${level} question${state.prompt && drawn.reset ? ' · fresh cycle' : ''}`} text={q} />
    <p className="text-xs text-white/50">Mind-reader bet: guess their answer first. Right guess = they owe you a flirty dare. Wrong = you answer too. The ladder adapts to how well you read each other.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Your guess about them" value={guess} onChange={setGuess} placeholder="I think you'll say..." />
      <Field label="Your real answer" value={text} onChange={setText} placeholder="My real answer..." />
    </div>
    <div className="flex flex-wrap gap-2">
      <SmallBtn tone="primary" onClick={() => { if (!text.trim() && !guess.trim()) return; patch({ round: { ...round, [myId]: { guess: guess.trim(), answer: text.trim() } } }); onAction('HEART_EMOJI'); }}>Lock in</SmallBtn>
      {revealed && !scored && <SmallBtn onClick={scoreRound}>Score round</SmallBtn>}
      {revealed && scored && <span className="self-center text-xs text-emerald-200/80">Scored ✓ — hit Next for a new question</span>}
    </div>
    <div className="grid gap-3 text-sm sm:grid-cols-2">
      <div className="rounded-xl bg-black/20 p-3">
        <p className="mb-1 text-[11px] text-white/40">You</p>
        <p><span className="text-white/40">Guess:</span> {mine.guess || '—'}</p>
        <p><span className="text-white/40">Answer:</span> {mine.answer || '—'}</p>
      </div>
      <div className="rounded-xl bg-black/20 p-3">
        <p className="mb-1 text-[11px] text-white/40">Them</p>
        {revealed ? <>
          <p><span className="text-white/40">Guessed you:</span> {theirs?.guess || '—'}</p>
          <p><span className="text-white/40">Answer:</span> {theirs?.answer || '—'}</p>
        </> : <p className="text-white/40">Hidden until you both answer…</p>}
      </div>
    </div>
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Your own questions</p>
      <p className="mt-1 text-xs text-white/45">Write questions only the two of you would think of — they join the deck and never repeat.</p>
      <div className="mt-2 space-y-2">
        <AddPromptRow
          placeholder="Add a question for the deck…"
          buttonLabel="Add to deck"
          onAdd={(value) => {
            if (custom.includes(value)) return;
            patch({ custom: [...custom, value] });
            onAction('TAP');
          }}
        />
        <PromptDeckControls label="Added by you two" items={custom} onRemove={(item) => patch({ custom: custom.filter((entry) => entry !== item) })} />
      </div>
    </div>
    <p className="text-[11px] leading-relaxed text-white/35">{ADAPTIVE_TIP}</p>
  </div>;
}

const DARE_TIERS = ['sweet', 'spicy', 'bold'] as const;
type DareTier = (typeof DARE_TIERS)[number];
type CustomDare = { tier: DareTier; text: string };

function suggestedDareTier(rounds: number): DareTier {
  if (rounds >= 6) return 'bold';
  if (rounds >= 3) return 'spicy';
  return 'sweet';
}

function TruthDare({ state, myId, partnerId, patch, onAction }: any) {
  const tier: DareTier = (DARE_TIERS as readonly string[]).includes(state.tier) ? (state.tier as DareTier) : 'sweet';
  const kind: 'truth' | 'dare' = state.kind === 'dare' ? 'dare' : 'truth';
  const rounds = (state.rounds as number) ?? 0;
  const seen = (state.seen as Record<string, string[]> | undefined) ?? {};
  const customTruths = (Array.isArray(state.customTruths) ? state.customTruths : []).filter((item: unknown): item is CustomDare => Boolean(item && typeof item === 'object' && typeof (item as CustomDare).text === 'string')) as CustomDare[];
  const customDares = (Array.isArray(state.customDares) ? state.customDares : []).filter((item: unknown): item is CustomDare => Boolean(item && typeof item === 'object' && typeof (item as CustomDare).text === 'string')) as CustomDare[];
  const [addKind, setAddKind] = useState<'truth' | 'dare'>(kind);
  const [addTier, setAddTier] = useState<DareTier>(tier);
  const myCustom: CustomDare[] = kind === 'truth' ? customTruths : customDares;
  const addExisting: CustomDare[] = addKind === 'truth' ? customTruths : customDares;
  const addKey = addKind === 'truth' ? 'customTruths' : 'customDares';
  const tierCustom = myCustom.filter((item) => item.tier === tier).map((item) => item.text);
  const pool = mixPool(TRUTH_DARE[tier][kind === 'truth' ? 'truths' : 'dares'], tierCustom);
  const key = `${tier}:${kind}`;
  const currentPrompt = typeof state.prompt === 'string' ? state.prompt : '';
  const drawn = drawUnseen(pool, seen[key], key.length * 53 + 7, currentPrompt);
  const prompt = currentPrompt || drawn.text;
  const suggested = suggestedDareTier(rounds);
  const total = new Set(pool).size;
  const seenCount = drawn.seen.length;
  const veto = (state.veto as Record<string, boolean>) ?? {};
  const myVetoUsed = !!veto[myId];

  const draw = (nextKind: 'truth' | 'dare', nextTier: DareTier, advance: boolean) => {
    const nextCustom = nextKind === 'truth' ? customTruths : customDares;
    const nextPool = mixPool(
      TRUTH_DARE[nextTier][nextKind === 'truth' ? 'truths' : 'dares'],
      nextCustom.filter((item) => item.tier === nextTier).map((item) => item.text),
    );
    const nextKey = `${nextTier}:${nextKind}`;
    const prior = Array.isArray(seen[nextKey]) ? (seen[nextKey] as unknown[]) : [];
    const nextSeen = key === nextKey && prompt ? [...prior, prompt] : prior;
    const next = drawUnseen(nextPool, nextSeen, nextKey.length * 53 + 7 + (nextSeen.length + 1) * 29);
    patch({
      kind: nextKind,
      tier: nextTier,
      prompt: next.text,
      seen: { ...seen, [nextKey]: next.seen },
      rounds: advance ? rounds + 1 : rounds,
    });
    if (nextKind === 'dare') onAction('TAP');
  };

  const addCustom = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const existing: CustomDare[] = addKind === 'truth' ? customTruths : customDares;
    if (existing.some((item) => item.tier === addTier && item.text === clean)) return;
    patch({ [addKind === 'truth' ? 'customTruths' : 'customDares']: [...existing, { tier: addTier, text: clean }] });
    onAction('TAP');
  };

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      {DARE_TIERS.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => { if (t !== tier) draw(kind, t, false); onAction('TAP'); }}
          className={`relative rounded-full px-3 py-1.5 text-xs capitalize transition ${tier === t ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10'}`}
        >
          {t}
          {suggested === t && tier !== t && <span className="ml-1 text-[10px] text-emerald-300">●</span>}
        </button>
      ))}
      <span className="text-[11px] text-white/40">Rounds played: {rounds}</span>
    </div>

    <div className="flex flex-wrap gap-2">
      <SmallBtn tone={kind === 'truth' ? 'primary' : 'ghost'} onClick={() => draw('truth', tier, true)}>Truth</SmallBtn>
      <SmallBtn tone={kind === 'dare' ? 'primary' : 'ghost'} onClick={() => draw('dare', tier, true)}>Dare</SmallBtn>
      <SmallBtn onClick={() => draw(kind, tier, false)}>New prompt ↻</SmallBtn>
      {suggested !== tier && (
        <SmallBtn tone="primary" onClick={() => draw(kind, suggested, false)}>
          Adaptive next · {suggested} {suggestedDareTier(rounds + 1) === tier ? 'dare' : kind}
        </SmallBtn>
      )}
      {suggested === tier && rounds > 0 && <span className="self-center text-[11px] text-white/40">Top tier — you two are fearless.</span>}
    </div>

    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
      <span>No repeats · {seenCount}/{total} seen in {tier} {kind}s{tierCustom.length > 0 ? ` (${tierCustom.length} yours)` : ''}</span>
      <span>{rounds < 3 ? `${3 - rounds} rounds until spicy unlocks` : rounds < 6 ? `${6 - rounds} rounds until bold unlocks` : 'every tier unlocked'}</span>
    </div>
    <DeckBar seen={seenCount} total={total} />

    <Prompt label={`${tier} ${kind}`} text={prompt} />

    <div className="flex flex-wrap items-center gap-2">
      <SmallBtn onClick={() => { patch({ veto: { ...veto, [myId]: true } }); onAction('SHY_STICKER'); }}>{myVetoUsed ? 'Veto used' : 'Use my 1 veto token'}</SmallBtn>
      <span className="text-xs text-white/45">Veto: {myVetoUsed ? 'gone (be brave!)' : '1 left for the whole night'}{partnerId && veto[partnerId] ? ' · partner used theirs' : ''}</span>
    </div>
    <p className="text-xs text-white/45">No veto left? Refuse and your partner picks your lock screen/bio for 24 hours.</p>

    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Write your own truth or dare</p>
      <p className="mt-1 text-xs text-white/45">Add personal questions and dares — they join the {addTier} deck for both of you and never repeat.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(['truth', 'dare'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setAddKind(k)} className={`rounded-full px-3 py-1 text-[11px] font-semibold capitalize transition ${addKind === k ? 'bg-[#1d7aff]/30 text-white' : 'bg-white/5 text-white/55 hover:bg-white/10'}`}>{k}</button>
        ))}
        <span className="mx-1 self-center text-white/20">·</span>
        {DARE_TIERS.map((t) => (
          <button key={t} type="button" onClick={() => setAddTier(t)} className={`rounded-full px-2.5 py-1 text-[11px] capitalize transition ${addTier === t ? 'bg-white/20 text-white' : 'bg-white/5 text-white/50 hover:bg-white/10'}`}>{t}</button>
        ))}
      </div>
      <div className="mt-2 space-y-2">
        <AddPromptRow
          placeholder={addKind === 'truth' ? 'e.g. What is something you have never told anyone?' : 'e.g. Send a voice note singing our song'}
          buttonLabel={`Add ${addKind}`}
          onAdd={addCustom}
        />
        <PromptDeckControls
          label={`Your ${addKind}s · ${addTier}`}
          items={addExisting.filter((item) => item.tier === addTier).map((item) => item.text)}
          onRemove={(text) => patch({ [addKey]: addExisting.filter((item) => !(item.tier === addTier && item.text === text)) })}
        />
        {myCustom.some((item) => item.tier !== tier) && (
          <p className="text-[10px] text-white/35">
            You also have {myCustom.filter((item) => item.tier !== tier).length} custom {kind}(s) in other tiers.
          </p>
        )}
      </div>
    </div>
    <p className="text-[11px] leading-relaxed text-white/35">{ADAPTIVE_TIP} In Truth or Dare the tier suggestion climbs every 3 rounds.</p>
  </div>;
}

function KnowMe({ state, myId, partnerId, text, guess, setText, setGuess, patch, bump, onAction }: any) {
  const seen = (state.seen as string[] | undefined) ?? [];
  const custom = cleanList(state.custom);
  const pool = mixPool(KNOW_ME, custom);
  const currentQuestion = typeof state.q === 'string' ? state.q : '';
  const drawn = drawUnseen(pool, seen, 211, currentQuestion);
  const q = currentQuestion || drawn.text;
  const total = new Set(pool).size;
  const seenNow = drawn.seen;
  const seenCount = seenNow.length;
  const round = (state.round as Record<string, any>) ?? {};
  const mine = round[myId] ?? {};
  const theirs = partnerId ? round[partnerId] ?? {} : {};
  const revealed = !!(mine.answer && theirs?.answer);
  const scored = !!state.scored;
  const stats = (state.stats as { rounds?: number; hits?: number } | undefined) ?? {};
  const rounds = stats.rounds ?? 0;
  const hits = stats.hits ?? 0;

  const nextQuestion = () => {
    const next = drawUnseen(pool, seenNow, 211 + (seenNow.length + 1) * 37);
    patch({ q: next.text, seen: next.seen, round: {}, scored: false });
    setText('');
    setGuess('');
    if (next.reset) onAction('TAP');
  };

  const guessHit = (g?: string, a?: string) => {
    const gg = String(g ?? '').toLowerCase().trim();
    const aa = String(a ?? '').toLowerCase().trim();
    if (!gg || !aa) return false;
    if (aa.includes(gg) || gg.includes(aa)) return true;
    return gg.split(/\s+/).filter((w) => w.length >= 3).some((w) => aa.includes(w));
  };

  const score = () => {
    if (scored) return;
    const meRight = guessHit(mine.guess, theirs?.answer);
    const theyRight = guessHit(theirs?.guess, mine.answer);
    bump(meRight ? 1 : 0, theyRight ? 1 : 0);
    patch({ scored: true, stats: { rounds: rounds + 1, hits: hits + (meRight ? 1 : 0) + (theyRight ? 1 : 0) } });
    onAction('CUDDLE');
  };

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-white/45">No repeats · card {seenCount}/{total} seen{seenCount >= total && total > 0 ? ' · fresh cycle' : ''} · rounds {rounds}</p>
      <SmallBtn onClick={nextQuestion}>Next question →</SmallBtn>
    </div>
    <DeckBar seen={seenCount} total={total} />
    <Prompt label="How well do you know me?" text={q} />
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Your secret answer" value={text} onChange={setText} placeholder="Write your real answer..." />
      <Field label="Your guess about them" value={guess} onChange={setGuess} placeholder="What do you think theirs is?" />
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <SmallBtn tone="primary" onClick={() => { if (!text.trim() && !guess.trim()) return; patch({ round: { ...round, [myId]: { answer: text.trim(), guess: guess.trim() } } }); onAction('HEART_EMOJI'); }}>Lock in</SmallBtn>
      {revealed && !scored && <SmallBtn onClick={score}>Score guesses</SmallBtn>}
      {revealed && scored && <span className="text-xs text-emerald-200/80">Scored ✓ — hit Next for a fresh question</span>}
    </div>
    <div className="grid gap-3 text-sm sm:grid-cols-2">
      <div className="rounded-xl bg-black/20 p-3">
        <p className="mb-1 text-[11px] text-white/40">You</p>
        <p>{mine.answer || '—'}</p>
        <p className="mt-1 text-white/50">Your guess: {mine.guess || '—'}</p>
      </div>
      <div className="rounded-xl bg-black/20 p-3">
        <p className="mb-1 text-[11px] text-white/40">Them</p>
        {revealed ? <><p>{theirs.answer || '—'}</p><p className="mt-1 text-white/50">Their guess: {theirs.guess || '—'}</p></> : <p className="text-white/40">Reveals when both lock in.</p>}
      </div>
    </div>
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Your own questions</p>
      <p className="mt-1 text-xs text-white/45">Add things only your partner would know about you. They join the deck for both of you and will not repeat.</p>
      <div className="mt-2 space-y-2">
        <AddPromptRow
          placeholder="e.g. My secret comfort movie is…"
          buttonLabel="Add to deck"
          onAdd={(value) => { if (custom.includes(value)) return; patch({ custom: [...custom, value] }); onAction('TAP'); }}
        />
        <PromptDeckControls label="Added by you two" items={custom} onRemove={(item) => patch({ custom: custom.filter((entry) => entry !== item) })} />
      </div>
    </div>
    <p className="text-[11px] leading-relaxed text-white/35">{ADAPTIVE_TIP} In Know Me the deck shows a fresh card until every answer has been played.</p>
  </div>;
}

function StoryGame({ state, myId, partnerId, text, setText, patch, onAction }: any) {
  const [wordGuess, setWordGuess] = useState('');
  const starterIndex = Math.abs(Number(state.storyIdx ?? 0) || 0) % STORY_STARTERS.length;
  const storyStarter = STORY_STARTERS[starterIndex] ?? STORY_STARTER;
  const lines = (state.lines as { by: string; text: string }[]) ?? [];
  const partnerWords = (state.starterBy ?? myId) === myId ? SECRET_WORDS_B : SECRET_WORDS_A;
  const wordGuesses = (state.wordGuesses as Record<string, string[]>) ?? {};
  const myWordGuess = wordGuesses[myId] ?? [];
  const myFound = partnerWords.filter((w) => myWordGuess.includes(w)).length;
  const partnerIds = Object.keys(wordGuesses).filter((id) => id !== myId);
  const turn = (state.turn as string | null) ?? myId;
  const mineTurn = turn === myId;
  const myWords = (state.starterBy ?? myId) === myId ? SECRET_WORDS_A : SECRET_WORDS_B;
  return <div className="space-y-3">
    <Prompt label="Story starter" text={storyStarter} />
    <p className="text-xs text-white/50">Take turns adding 1-3 sentences. Your secret words (sneak them in naturally): <span className="text-white/80">{myWords.join(', ')}</span></p>
    <div className="max-h-44 space-y-2 overflow-auto rounded-xl bg-black/20 p-3 text-sm">
      {lines.length === 0 ? <p className="text-white/40">No lines yet. Start the story.</p> : lines.map((l, i) => <p key={i}><span className="text-white/40">{l.by === myId ? 'You' : 'Them'}:</span> {l.text}</p>)}
    </div>
    <Field label={mineTurn ? 'Your turn (1-3 sentences)' : "Waiting for them... (you can still add)"} value={text} onChange={setText} placeholder="Add the next part of the story..." />
    <div className="flex gap-2"><SmallBtn tone="primary" onClick={() => { if (!text.trim()) return; const next = [...lines, { by: myId, text: text.trim() }]; patch({ lines: next, turn: partnerId ?? myId, starterBy: state.starterBy ?? myId }); setText(''); onAction('TAP'); }}>Add to story</SmallBtn><SmallBtn onClick={() => patch({ lines: [], turn: myId, wordGuesses: {}, storyIdx: starterIndex + 1 })}>New story</SmallBtn></div>
    <div className="rounded-xl bg-black/20 p-3">
      <p className="text-[11px] uppercase tracking-wider text-white/40">Guess their secret words</p>
      <p className="mt-1 text-xs text-white/55">When the story feels done, each of you guesses the other&apos;s 3 code words. Every word they missed earns you a Virtual Cuddle Voucher ♡</p>
      <div className="mt-2 flex gap-2"><input className="input flex-1 py-2 text-sm" value={wordGuess} onChange={(e) => setWordGuess(e.target.value)} placeholder="velvet, midnight, honey…" aria-label="Guess their secret words" /><SmallBtn tone="primary" onClick={() => { const guesses = wordGuess.toLowerCase().split(/[\s,]+/).map((w: string) => w.trim()).filter(Boolean).slice(0, 6); if (!guesses.length) return; patch({ wordGuesses: { ...wordGuesses, [myId]: guesses } }); onAction('HEART_EMOJI'); }}>Lock guesses</SmallBtn></div>
      {myWordGuess.length > 0 && <p className="mt-2 text-sm text-pink-100">You found {myFound}/3 of theirs{myFound < 3 ? ' — the rest earn you cuddle vouchers.' : ' — nothing gets past you!'}</p>}
      {partnerIds.map((id) => <p key={id} className="mt-1 text-xs text-white/50">They locked their guesses in — reveal together when you both have.</p>)}
    </div>
  </div>;
}

function ComplimentDuel({ state, myId, partnerId, text, setText, patch, bump, onAction }: any) {
  const log = (state.log as { by: string; text: string }[]) ?? [];
  const round = (state.round as number) ?? 1;
  const emojiStory = (state.emojiStory as Record<string, { emojis: string; guess: string; tries: number }>) ?? {};
  const songPick = (state.songPick as Record<string, { song: string; why: string; guess: string }>) ?? {};
  const mineEmoji = emojiStory[myId];
  const theirEmoji = partnerId ? emojiStory[partnerId] : undefined;
  const mineSong = songPick[myId];
  const theirSong = partnerId ? songPick[partnerId] : undefined;
  const emojiRevealed = Boolean(mineEmoji?.emojis && theirEmoji?.emojis);
  const songRevealed = Boolean(mineSong?.song && theirSong?.song);
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">{[1, 2, 3].map((r) => <button key={r} type="button" onClick={() => patch({ round: r })} className={`rounded-full px-3 py-1.5 text-xs ${round === r ? 'bg-white/20' : 'bg-white/5 text-white/60'}`}>{r === 1 ? 'Round 1 · Compliments' : r === 2 ? 'Round 2 · Emoji story' : 'Round 3 · Song roulette'}</button>)}</div>
    {round === 1 && <>
      <Prompt label="Round 1 · 60-second compliment duel" text="Take turns firing rapid compliments — personality, style, voice, memories. No repeating, no pausing more than 3 seconds. Whoever hesitates loses and owes a flirty dare (slow wink, cheesy pickup line, or voice-note serenade)." />
      <div className="max-h-40 space-y-1 overflow-auto rounded-xl bg-black/20 p-3 text-sm">{log.length === 0 ? <p className="text-white/40">No compliments yet — go first.</p> : log.map((l, i) => <p key={i}><span className="text-pink-200/80">{l.by === myId ? 'You' : 'Them'}:</span> {l.text}</p>)}</div>
      <div className="flex gap-2"><input className="input flex-1 py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a compliment..." onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) { patch({ log: [...log, { by: myId, text: text.trim() }] }); setText(''); onAction('HEART_EMOJI'); } }} /><SmallBtn tone="primary" onClick={() => { if (!text.trim()) return; patch({ log: [...log, { by: myId, text: text.trim() }] }); setText(''); onAction('HEART_EMOJI'); }}>Send</SmallBtn></div>
    </>}
    {round === 2 && <div className="space-y-3">
      <Prompt label="Round 2 · Emoji story" text="Send 4 emojis that describe your ideal date night together. Your partner has 3 tries to guess the exact plan." />
      <Field label="Your 4 emojis" value={mineEmoji?.emojis ?? ''} onChange={(v) => patch({ emojiStory: { ...emojiStory, [myId]: { ...(mineEmoji ?? { guess: '', tries: 0 }), emojis: v } } })} placeholder="🕯️🍝🌙🚗" />
      <Field label="Your guess of their plan" value={mineEmoji?.guess ?? ''} onChange={(v) => patch({ emojiStory: { ...emojiStory, [myId]: { ...(mineEmoji ?? { emojis: '', tries: 0 }), guess: v } } })} placeholder="I think you mean…" />
      <div className="flex flex-wrap gap-2">
        <SmallBtn tone="primary" onClick={() => { if (!mineEmoji?.emojis && !mineEmoji?.guess) return; patch({ emojiStory: { ...emojiStory, [myId]: { emojis: mineEmoji?.emojis ?? '', guess: mineEmoji?.guess ?? '', tries: (mineEmoji?.tries ?? 0) + 1 } } }); onAction('HEART_EMOJI'); }}>Lock in guess ({(mineEmoji?.tries ?? 0)}/3)</SmallBtn>
        {emojiRevealed && <SmallBtn onClick={() => bump(1, 1)}>We decoded each other (+1 both)</SmallBtn>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">You sent</p><p className="text-xl">{mineEmoji?.emojis || '—'}</p><p className="mt-1 text-white/50">Your guess: {mineEmoji?.guess || '—'}</p></div>
        <div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">Them</p>{emojiRevealed ? <><p className="text-xl">{theirEmoji?.emojis}</p><p className="mt-1 text-white/50">Their guess: {theirEmoji?.guess || '—'}</p></> : <p className="text-white/40">Reveals when you both lock in.</p>}</div>
      </div>
    </div>}
    {round === 3 && <div className="space-y-3">
      <Prompt label="Round 3 · Song roulette" text="Pick a song that reminds you of your partner. Play the first 10 seconds together on the Music tab, then write the title and why you picked it. They guess both." />
      <Field label="Your song" value={mineSong?.song ?? ''} onChange={(v) => patch({ songPick: { ...songPick, [myId]: { ...(mineSong ?? { why: '', guess: '' }), song: v } } })} placeholder="Title — Artist" />
      <Field label="Why this song is them" value={mineSong?.why ?? ''} onChange={(v) => patch({ songPick: { ...songPick, [myId]: { ...(mineSong ?? { song: '', guess: '' }), why: v } } })} placeholder="It makes me think of…" />
      <Field label="Your guess: their song + why" value={mineSong?.guess ?? ''} onChange={(v) => patch({ songPick: { ...songPick, [myId]: { ...(mineSong ?? { song: '', why: '' }), guess: v } } })} placeholder="I think yours is…" />
      <SmallBtn tone="primary" onClick={() => { if (mineSong?.song || mineSong?.guess) onAction('HEART_EMOJI'); }}>Save my pick & guess</SmallBtn>
      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">Your song</p><p>{mineSong?.song || '—'}</p><p className="mt-1 text-white/50">{mineSong?.why || ''}</p></div>
        <div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">Them</p>{songRevealed ? <><p>{theirSong?.song}</p><p className="mt-1 text-white/50">{theirSong?.why}</p><p className="mt-1 text-white/50">Their guess: {theirSong?.guess || '—'}</p></> : <p className="text-white/40">Reveals when both save.</p>}</div>
      </div>
      {songRevealed && <SmallBtn onClick={() => { const hit = (guess?: string, song?: string) => Boolean(guess && song && guess.toLowerCase().includes(song.toLowerCase().split('—')[0].trim().slice(0, 8))); bump(hit(mineSong?.guess, theirSong?.song) ? 1 : 0, hit(theirSong?.guess, mineSong?.song) ? 1 : 0); }}>Score guesses</SmallBtn>}
    </div>}
  </div>;
}

function VibeGuess({ state, myId, mine, theirs, text, guess, setText, setGuess, patch, bump }: any) {
  const revealed = !!(mine.vibe && theirs.vibe);
  return <div className="space-y-3">
    <Prompt label="Emoji & Song Roulette" text="Send 3 emojis or a song line that describes how you feel about them. Your partner decodes it. Wrong guess = +10 seconds of staring contest." />
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Your vibe (emojis / song line)" value={text} onChange={setText} placeholder="🥺🌙🎶 or a lyric..." /><Field label="Your guess about theirs" value={guess} onChange={setGuess} placeholder="I think you mean..." /></div>
    <SmallBtn tone="primary" onClick={() => { if (!text.trim() && !guess.trim()) return; patch({ [myId]: { ...mine, vibe: text.trim() || mine.vibe, guess: guess.trim() || mine.guess } }); }}>Lock in</SmallBtn>
    <div className="grid gap-3 sm:grid-cols-2 text-sm"><div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">You sent</p><p>{mine.vibe || '—'}</p><p className="mt-1 text-white/50">Your guess: {mine.guess || '—'}</p></div><div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">Them</p>{revealed ? <><p>{theirs.vibe || '—'}</p><p className="mt-1 text-white/50">Their guess: {theirs.guess || '—'}</p></> : <p className="text-white/40">Hidden until both lock in.</p>}</div></div>
    {revealed && <SmallBtn onClick={() => bump(1,0)}>I decoded it (+1)</SmallBtn>}
  </div>;
}

const RATHER_SEP = '|||';

function WouldYouRather({ state, myId, partnerId, patch, onAction }: any) {
  const seen = (state.seen as string[] | undefined) ?? [];
  const customPairs = (Array.isArray(state.customPairs) ? state.customPairs : [])
    .filter((pair: unknown): pair is { a: string; b: string } =>
      Boolean(pair && typeof pair === 'object' && typeof (pair as any).a === 'string' && typeof (pair as any).b === 'string'),
    )
    .map((pair: { a: string; b: string }) => ({ a: pair.a.trim(), b: pair.b.trim() }))
    .filter((pair: { a: string; b: string }) => pair.a && pair.b);
  const presetKeys = WOULD_YOU_RATHER.map(([a, b]) => `${a}${RATHER_SEP}${b}`);
  const customKeys = customPairs.map((pair: { a: string; b: string }) => `${pair.a}${RATHER_SEP}${pair.b}`);
  const pool = [...customKeys, ...presetKeys];
  const currentPair = typeof state.pair === 'string' && state.pair.includes(RATHER_SEP) ? state.pair : '';
  const drawn = drawUnseen(pool, seen, 173, currentPair);
  const pairKey = currentPair || drawn.text;
  const [optA, optB] = pairKey.split(RATHER_SEP);
  const seenNow = drawn.seen;
  const total = new Set(pool).size;
  const votes = (state.votes as Record<string, number>) ?? {};
  const myVote = votes[myId];
  const theirVote = partnerId ? votes[partnerId] : undefined;
  const [draftA, setDraftA] = useState('');
  const [draftB, setDraftB] = useState('');

  const nextPair = () => {
    const next = drawUnseen(pool, seenNow, 173 + (seenNow.length + 1) * 43);
    patch({ pair: next.text, seen: next.seen, votes: {} });
    if (next.reset) onAction('TAP');
  };

  const addPair = () => {
    const a = draftA.trim();
    const b = draftB.trim();
    if (!a || !b) return;
    if (pool.includes(`${a}${RATHER_SEP}${b}`)) return;
    patch({ customPairs: [...customPairs, { a, b }] });
    setDraftA('');
    setDraftB('');
    onAction('HEART_EMOJI');
  };

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-white/50">
        Pick one — you both answer privately, then reveal. No repeats · {seenNow.length}/{total} seen.
      </p>
      <SmallBtn onClick={nextPair}>Next dilemma →</SmallBtn>
    </div>
    <DeckBar seen={seenNow.length} total={total} />
    <div className="grid gap-3 sm:grid-cols-2">
      {[optA, optB].map((opt, i) => (
        <button
          key={i}
          type="button"
          onClick={() => { patch({ votes: { ...votes, [myId]: i } }); onAction('TAP'); }}
          className={`relative rounded-2xl border p-4 text-left text-sm transition active:scale-[0.98] ${
            myVote === i ? 'border-[#1d7aff]/60 bg-[#1d7aff]/15 text-white' : 'border-white/10 bg-white/5 text-white/85 hover:bg-white/10'
          }`}
        >
          <span className="mb-1 block text-[11px] uppercase tracking-wider text-white/40">Option {i === 0 ? 'A' : 'B'}</span>
          <span>{opt}</span>
          {myVote === i && <span className="mt-2 block text-[11px] font-semibold text-pink-200">Your pick ✓</span>}
        </button>
      ))}
    </div>
    {myVote !== undefined && theirVote === undefined && (
      <p className="text-xs text-white/45">Locked in — waiting for them to pick (their choice stays hidden until they vote).</p>
    )}
    {myVote !== undefined && theirVote !== undefined && (
      <p className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm text-white/75">
        {myVote === theirVote
          ? `You both picked “${myVote === 0 ? optA : optB}”. Soulmate behavior. ♥`
          : `Different picks — you chose “${myVote === 0 ? optA : optB}”, they chose “${theirVote === 0 ? optA : optB}”. Talk about why.`}
      </p>
    )}
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Write your own dilemma</p>
      <p className="mt-1 text-xs text-white/45">Add your own this-or-that pairs — they join the deck for both of you and never repeat.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input
          className="input min-w-0 py-2 text-sm"
          value={draftA}
          onChange={(e) => setDraftA(e.target.value)}
          placeholder="Option A…"
          maxLength={120}
          aria-label="Your option A"
        />
        <input
          className="input min-w-0 py-2 text-sm"
          value={draftB}
          onChange={(e) => setDraftB(e.target.value)}
          placeholder="Option B…"
          maxLength={120}
          aria-label="Your option B"
        />
        <SmallBtn tone="primary" onClick={addPair}>Add pair</SmallBtn>
      </div>
      {customPairs.length > 0 && (
        <div className="mt-2">
          <PromptDeckControls
            label="Added by you two"
            items={customKeys}
            onRemove={(key) => patch({ customPairs: customPairs.filter((pair: { a: string; b: string }) => `${pair.a}${RATHER_SEP}${pair.b}` !== key) })}
          />
        </div>
      )}
    </div>
    <p className="text-[11px] leading-relaxed text-white/35">{ADAPTIVE_TIP} In Would You Rather a fresh cycle starts only after every pair has been played.</p>
  </div>;
}

function TwentyQuestions({ state, myId, text, setText, patch }: any) {
  const secretSet = !!state.secretBy;
  const qs = (state.questions as { by: string; text: string; answer?: string }[]) ?? [];
  const left = 20 - qs.length;
  return <div className="space-y-3">
    <Prompt label="20 Questions" text="One person thinks of something (a memory, place, object, person). The other asks up to 20 yes/no questions. Guess it before you run out." />
    {!secretSet ? <SmallBtn tone="primary" onClick={() => patch({ secretBy: myId, questions: [] })}>I'm thinking of something</SmallBtn> : <p className="text-xs text-white/55">{state.secretBy === myId ? 'You are thinking of something. Answer their questions.' : 'They are thinking of something. Ask yes/no questions!'}</p>}
    <p className="text-xs text-white/45">Questions left: {left}</p>
    <div className="max-h-40 space-y-1 overflow-auto rounded-xl bg-black/20 p-3 text-sm">{qs.map((q, i) => <p key={i}><span className="text-white/40">Q{i+1}:</span> {q.text} {q.answer ? <span className="text-pink-200">— {q.answer}</span> : ''}</p>)}</div>
    <div className="flex gap-2"><input className="input flex-1 py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={state.secretBy === myId ? 'Type yes/no answer for latest...' : 'Ask a yes/no question...'} />
      <SmallBtn tone="primary" onClick={() => { if (!text.trim()) return; if (state.secretBy === myId) { const next = [...qs]; const last = next[next.length-1]; if (last && !last.answer) last.answer = text.trim(); patch({ questions: next }); } else { patch({ questions: [...qs, { by: myId, text: text.trim() }] }); } setText(''); }}>Send</SmallBtn></div>
  </div>;
}

function TwoTruthsWish({ state, myId, mine, theirs, text, setText, patch }: any) {
  const revealed = !!(mine.items && theirs.items);
  return <div className="space-y-3">
    <Prompt label="Two Truths, One Lie, One Wish" text="Write 4 statements: two true, one lie, one wish. Your partner guesses which is the lie and which is the wish." />
    <Field label="Your 4 statements (one per line)" value={text} onChange={setText} placeholder={"1. ...\n2. ...\n3. ...\n4. (wish) ..."} />
    <SmallBtn tone="primary" onClick={() => { const items = text.split('\n').map((s: string)=>s.trim()).filter(Boolean).slice(0,4); if (!items.length) return; patch({ [myId]: { items } }); }}>Lock in</SmallBtn>
    <div className="grid gap-3 sm:grid-cols-2 text-sm"><div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">You</p>{(mine.items as string[]|undefined)?.map((it,i)=><p key={i}>{it}</p>) || <p className="text-white/40">—</p>}</div><div className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40 mb-1">Them</p>{revealed ? (theirs.items as string[]).map((it,i)=><p key={i}>{it}</p>) : <p className="text-white/40">Hidden until both lock in.</p>}</div></div>
  </div>;
}

function MemoryCapsule({ state, myId, text, setText, patch, onAction }: any) {
  const memories = (state.memories as { by: string; memory: string; sequel: string; at: number }[]) ?? [];
  const draft = (state.drafts as Record<string, any>) ?? {};
  const myDraft = draft[myId] ?? {};
  return <div className="space-y-3">
    <Prompt label="Memory Time-Capsule" text="Pick a memory (a date, song, photo, moment). Share the story. Then pitch a sequel for when you see each other in person." />
    <Field label="The memory" value={myDraft.memory ?? ''} onChange={(v) => patch({ drafts: { ...draft, [myId]: { ...myDraft, memory: v } } })} placeholder="A moment I keep replaying..." />
    <Field label="The sequel (when we meet)" value={myDraft.sequel ?? ''} onChange={(v) => patch({ drafts: { ...draft, [myId]: { ...myDraft, sequel: v } } })} placeholder="Next time, we should..." />
    <SmallBtn tone="primary" onClick={() => { const d = (state.drafts as any)?.[myId]; if (!d?.memory?.trim()) return; patch({ memories: [...memories, { by: myId, memory: d.memory.trim(), sequel: (d.sequel||'').trim(), at: serverNow() }], drafts: { ...draft, [myId]: { memory: '', sequel: '' } } }); onAction('HEART_EMOJI'); }}>Save to capsule</SmallBtn>
    <div className="space-y-2 max-h-44 overflow-auto">{memories.slice().reverse().map((m, i) => { const key = `${m.by}:${m.at}`; const votes = ((state.sequelVotes as Record<string, string[]>) ?? {})[key] ?? []; return <div key={i} className="rounded-xl bg-black/20 p-3 text-sm"><p className="text-[11px] text-white/40">{m.by===myId?'You':'Them'} · memory</p><p className="mt-1">{m.memory}</p>{m.sequel && <><p className="mt-1 text-pink-200/80">Sequel: {m.sequel}</p><button type="button" onClick={() => patch({ sequelVotes: { ...((state.sequelVotes as Record<string, string[]>) ?? {}), [key]: votes.includes(myId) ? votes : [...votes, myId] } })} className="mt-2 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/75 transition hover:bg-white/20">Vote this sequel ♡{votes.length ? ` · ${votes.length}` : ''}</button></>}</div>; })}</div>
  </div>;
}

function GratitudeJar({ state, myId, text, setText, patch, onAction }: any) {
  const notes = (state.notes as { by: string; text: string; at: number }[]) ?? [];
  return <div className="space-y-3">
    <Prompt label="Gratitude Jar" text="Drop small thank-yous and sweet notices. They add up." />
    <div className="flex gap-2"><input className="input flex-1 py-2 text-sm" value={text} onChange={(e)=>setText(e.target.value)} placeholder="Thank you for..." onKeyDown={(e)=>{ if(e.key==='Enter' && text.trim()){ patch({ notes:[...notes,{by:myId,text:text.trim(),at:serverNow()}] }); setText(''); onAction('HEART_EMOJI'); } }} /><SmallBtn tone="primary" onClick={() => { if(!text.trim()) return; patch({ notes:[...notes,{by:myId,text:text.trim(),at:serverNow()}] }); setText(''); onAction('HEART_EMOJI'); }}>Drop in jar</SmallBtn></div>
    <div className="space-y-2 max-h-44 overflow-auto">{notes.slice().reverse().map((n,i)=><div key={i} className="rounded-xl bg-black/20 px-3 py-2 text-sm"><span className="text-white/40">{n.by===myId?'You':'Them'}:</span> {n.text}</div>)}</div>
  </div>;
}

function DateRoulette({ state, patch, onAction }: any) {
  const pickIdx = (state.pick as number) ?? -1;
  return <div className="space-y-3">
    <Prompt label="Date Roulette" text="Spin a mini date idea for your next call. Commit to it." />
    <SmallBtn tone="primary" onClick={() => { patch({ pick: Math.floor(Math.random()*DATE_ROULETTE.length) }); onAction('TAP'); }}>Spin the wheel</SmallBtn>
    {pickIdx >= 0 && <div className="rounded-xl bg-white/10 p-4 text-center text-base font-semibold text-pink-100">{DATE_ROULETTE[pickIdx % DATE_ROULETTE.length]}</div>}
  </div>;
}

function LoveDice({ state, patch, onAction }: any) {
  const roll = (state.roll as { a: number; v: number; t: number } | null) ?? null;
  return <div className="space-y-3">
    <Prompt label="Love Dice" text="Roll an action + a vibe + a time limit. Do it on call." />
    <SmallBtn tone="primary" onClick={() => { patch({ roll: { a: Math.floor(Math.random()*LOVE_DICE_ACTIONS.length), v: Math.floor(Math.random()*LOVE_DICE_VIBES.length), t: Math.floor(Math.random()*LOVE_DICE_TIMES.length) } }); onAction('TAP'); }}>Roll the dice</SmallBtn>
    {roll && <div className="grid grid-cols-3 gap-2 text-center text-sm">{[['Action', pick(LOVE_DICE_ACTIONS, roll.a)],['Vibe', pick(LOVE_DICE_VIBES, roll.v)],['Time', pick(LOVE_DICE_TIMES, roll.t)]].map(([k,v]) => <div key={k} className="rounded-xl bg-black/20 p-3"><p className="text-[11px] text-white/40">{k}</p><p className="mt-1 font-semibold capitalize text-pink-100">{v}</p></div>)}</div>}
  </div>;
}

function DreamBoard({ state, myId, text, setText, patch, onAction }: any) {
  const items = (state.items as { by: string; text: string }[]) ?? [];
  return <div className="space-y-3">
    <Prompt label="Dream Board" text="Plan the next time you see each other. Big or small — add it to the board." />
    <div className="flex gap-2"><input className="input flex-1 py-2 text-sm" value={text} onChange={(e)=>setText(e.target.value)} placeholder="When we meet, we should..." onKeyDown={(e)=>{ if(e.key==='Enter' && text.trim()){ patch({ items:[...items,{by:myId,text:text.trim()}] }); setText(''); onAction('HEART_EMOJI'); } }} /><SmallBtn tone="primary" onClick={() => { if(!text.trim()) return; patch({ items:[...items,{by:myId,text:text.trim()}] }); setText(''); onAction('HEART_EMOJI'); }}>Add</SmallBtn></div>
    <div className="flex flex-wrap gap-2">{items.map((it,i)=><span key={i} className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/80">☁️ {it.text}</span>)}</div>
  </div>;
}

function Pictionary({ state, patch, onAction }: any) {
  const idx = (state.idx as number) ?? 0;
  const prompt = PICTIONARY[idx % PICTIONARY.length];
  return <div className="space-y-3">
    <Prompt label="Draw & Guess" text="One person draws this prompt on the Draw tab. The other guesses. No letters or words in the drawing!" />
    <div className="rounded-xl bg-white/10 p-4 text-center"><p className="text-[11px] text-white/40">Your prompt</p><p className="mt-1 text-xl font-semibold text-pink-100">{prompt}</p></div>
    <div className="flex gap-2"><SmallBtn tone="primary" onClick={() => { patch({ idx: Math.floor(Math.random()*PICTIONARY.length) }); onAction('TAP'); }}>New prompt</SmallBtn><span className="self-center text-xs text-white/45">Then open the <b>Draw together</b> tab to draw it live.</span></div>
  </div>;
}

function GeoGuess({ state, myId, partnerId, patch, bump, onAction }: any) {
  const idx = (state.idx as number) ?? 0;
  const round = GEO_ROUNDS[idx % GEO_ROUNDS.length];
  const guesses = (state.guesses as Record<string, number>) ?? {};
  const myGuess = guesses[myId];
  const theirGuess = partnerId ? guesses[partnerId] : undefined;
  const revealed = myGuess !== undefined && theirGuess !== undefined;
  return <div className="space-y-3">
    <Prompt label="Where are we? (GeoGuessr-style)" text={round.clue} />
    <div className="flex items-center justify-between"><p className="text-xs text-white/50">Round {(idx % GEO_ROUNDS.length) + 1}/{GEO_ROUNDS.length} · winner picks your next real-life date spot.</p><SmallBtn onClick={() => patch({ idx: idx + 1, guesses: {} })}>Next place</SmallBtn></div>
    <div className="grid gap-2 sm:grid-cols-2">
      {round.options.map((option, i) => <button key={option} type="button" disabled={myGuess !== undefined} onClick={() => { patch({ guesses: { ...guesses, [myId]: i } }); onAction('TAP'); }} className={`rounded-xl border p-3 text-left text-sm transition ${myGuess===i ? 'border-[#1d7aff]/60 bg-[#1d7aff]/10' : 'border-white/10 bg-white/5 hover:bg-white/10'} ${revealed && i===round.answer ? 'border-emerald-300/60' : ''}`}>{option}{theirGuess===i && <span className="ml-2 text-xs text-pink-200">· them</span>}</button>)}
    </div>
    {revealed && <div className="space-y-2"><p className="text-sm text-white/80">{round.fact}</p><SmallBtn tone="primary" onClick={() => bump(myGuess===round.answer?1:0, theirGuess===round.answer?1:0)}>Score round</SmallBtn></div>}
  </div>;
}

function BlindPortrait({ state, patch, onAction }: any) {
  const startedAt = (state.startedAt as number | null) ?? null;
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!startedAt) return;
    setNow(serverNow());
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, [startedAt]);
  const remaining = startedAt ? Math.max(0, Math.min(60, Math.ceil((startedAt + 60000 - now) / 1000))) : 60;
  return <div className="space-y-3">
    <Prompt label="Sync-and-sketch: blind portrait" text="Look only at each other’s faces — not your paper or screen — and draw. Open the Draw together tab and start at the same time. Save the chaos as a scrapbook memory." />
    <div className="rounded-xl bg-white/10 p-4 text-center"><p className="text-[11px] text-white/40">Time left</p><p className="text-3xl font-bold text-pink-100">{startedAt ? `${remaining}s` : '60s'}</p><p className="mt-1 text-xs text-white/50">{startedAt ? (remaining > 0 ? 'Drawing blind together… no peeking!' : 'Time! Compare your masterpieces.') : 'Both open Draw together, then press Start at the same time.'}</p></div>
    <div className="flex flex-wrap gap-2">
      <SmallBtn tone="primary" onClick={() => { patch({ startedAt: serverNow() }); onAction('TAP'); }}>Start together</SmallBtn>
      <SmallBtn onClick={() => patch({ startedAt: null })}>Stop / save</SmallBtn>
    </div>
  </div>;
}

function PillowFort({ state, myId, patch, onAction }: any) {
  const checks = (state.checks as Record<string, string[]>) ?? {};
  const doneCount = PILLOW_ITEMS.filter((item) => checks[item]?.length).length;
  return <div className="space-y-3">
    <Prompt label="Virtual Pillow Fort" text={`Shared-home rule: progress only together. ${doneCount}/${PILLOW_ITEMS.length} ready — when every box glows, you’re officially tucked in.`} />
    <div className="space-y-2">
      {PILLOW_ITEMS.map((item) => {
        const mine = checks[item]?.includes(myId);
        return <button key={item} type="button" onClick={() => { const next = { ...checks, [item]: mine ? (checks[item] ?? []).filter((id) => id !== myId) : [...(checks[item] ?? []), myId] }; patch({ checks: next }); onAction(mine ? 'TAP' : 'HEART_EMOJI'); }} className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-sm transition ${mine ? 'border-[#1d7aff]/50 bg-[#1d7aff]/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}><span>{item}</span><span className="text-xs text-white/50">{mine ? '✓ you' : 'tap when ready'}{(checks[item]?.length ?? 0) > 1 ? ' both ♡' : ''}</span></button>;
      })}
    </div>
  </div>;
}

function EscapeClues({ state, myId, partnerId, patch, bump, onAction }: any) {
  const seed = (state.seed as number) ?? 7;
  const clueRole = (state.clueRole as string | null) ?? null;
  const sequence = Array.from({ length: 4 }, (_, i) => ESCAPE_SYMBOLS[(seed * 3 + i * 2 + (seed % 3)) % ESCAPE_SYMBOLS.length]);
  const entered = (state.entered as string[]) ?? [];
  const solved = (state.solved as boolean) ?? false;
  const amClueHolder = clueRole === myId;
  const amSolver = !clueRole || clueRole !== myId;
  return <div className="space-y-3">
    <Prompt label="Co-op escape: clue room" text="Talk each other through it: only the clue holder sees the code. The solver enters symbols in order. No peeking at each other’s panel!" />
    <div className="flex flex-wrap gap-2">
      <SmallBtn tone={amClueHolder ? 'primary' : 'ghost'} onClick={() => patch({ clueRole: myId })}>I’ll hold the clues</SmallBtn>
      {partnerId && <SmallBtn tone={clueRole === partnerId ? 'primary' : 'ghost'} onClick={() => patch({ clueRole: partnerId })}>They’ll hold the clues</SmallBtn>}
      <SmallBtn onClick={() => patch({ seed: seed + 1, entered: [], solved: false })}>New lock</SmallBtn>
    </div>
    {amClueHolder && <div className="rounded-xl border border-[#1d7aff]/40 bg-[#1d7aff]/10 p-4 text-center"><p className="text-[11px] text-white/50">Clue holder only — tell your partner this order out loud:</p><p className="mt-2 text-3xl tracking-[0.3em] text-pink-100">{sequence.join(' ')}</p></div>}
    {amSolver && <div className="space-y-2">
      <p className="text-xs text-white/50">Solver pad · entered: <span className="text-base text-white/85">{entered.join(' ') || '—'}</span></p>
      <div className="flex flex-wrap gap-2">{ESCAPE_SYMBOLS.map((symbol) => <button key={symbol} type="button" disabled={solved} onClick={() => { const next = [...entered, symbol].slice(-4); const ok = next.length === 4 && next.every((value, i) => value === sequence[i]); patch({ entered: next, solved: ok }); onAction(ok ? 'CUDDLE' : 'TAP'); }} className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/10 text-xl transition hover:bg-white/20 disabled:opacity-40">{symbol}</button>)}</div>
      <SmallBtn onClick={() => patch({ entered: [] })}>Clear pad</SmallBtn>
    </div>}
    {solved && <div className="space-y-2"><p className="text-sm text-pink-100">Lock opened together ♡ {amClueHolder ? 'Your guiding voice did that.' : 'Great listening!'}</p><SmallBtn tone="primary" onClick={() => bump(1, 1)}>+1 both</SmallBtn></div>}
  </div>;
}

function TriviaShowdown({ state, myId, partnerId, patch, bump, onAction }: any) {
  const idx = (state.idx as number) ?? 0;
  const question = TRIVIA[idx % TRIVIA.length];
  const answers = (state.answers as Record<string, number>) ?? {};
  const myAnswer = answers[myId];
  const theirAnswer = partnerId ? answers[partnerId] : undefined;
  const revealed = myAnswer !== undefined && theirAnswer !== undefined;
  return <div className="space-y-3">
    <Prompt label={`Trivia showdown · question ${(idx % TRIVIA.length) + 1}/${TRIVIA.length}`} text={question.q} />
    <p className="text-xs text-white/50">Customise it on your call: replace any prompt with your own inside joke. Loser buys the winner’s next coffee/snack delivery.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {question.options.map((option, i) => <button key={option} type="button" disabled={myAnswer !== undefined} onClick={() => { patch({ answers: { ...answers, [myId]: i } }); onAction('TAP'); }} className={`rounded-xl border p-3 text-left text-sm transition ${myAnswer===i ? 'border-[#1d7aff]/60 bg-[#1d7aff]/10' : 'border-white/10 bg-white/5 hover:bg-white/10'} ${revealed && i===question.a ? 'border-emerald-300/60' : ''}`}>{option}{theirAnswer===i && <span className="ml-2 text-xs text-pink-200">· them</span>}</button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <SmallBtn onClick={() => patch({ idx: idx + 1, answers: {} })}>Next question</SmallBtn>
      {revealed && <SmallBtn tone="primary" onClick={() => bump(myAnswer===question.a?1:0, theirAnswer===question.a?1:0)}>Score round</SmallBtn>}
    </div>
  </div>;
}

function TryNotLaugh({ state, myId, text, setText, patch, onAction }: any) {
  const clips = (state.clips as { by: string; label: string }[]) ?? [];
  const events = (state.events as { by: string; text: string }[]) ?? [];
  const addClip = () => { if (!text.trim()) return; patch({ clips: [...clips, { by: myId, label: text.trim() }] }); setText(''); onAction('TAP'); };
  return <div className="space-y-3">
    <Prompt label="Try not to laugh" text="Queue up to 3 clips each (paste a title or link, then open it together). Keep water in your mouth — spit or laugh first and you owe a truth." />
    <div className="flex gap-2"><input className="input flex-1 py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Clip title or link…" onKeyDown={(e) => { if (e.key === 'Enter') addClip(); }} /><SmallBtn tone="primary" onClick={addClip}>Queue clip</SmallBtn></div>
    <div className="space-y-1.5">{clips.map((clip, i) => <div key={i} className="rounded-xl bg-black/20 px-3 py-2 text-sm"><span className="text-white/40">{clip.by===myId?'You':'Them'} queued:</span> {clip.label}</div>)}{clips.length===0 && <p className="text-sm text-white/40">No clips yet — queue the first one.</p>}</div>
    <SmallBtn onClick={() => { patch({ events: [...events, { by: myId, text: 'laughed / spat — owes a truth' }] }); onAction('LAUGH_EMOJI'); }}>I laughed — log it</SmallBtn>
    <div className="space-y-1 text-xs text-white/50">{events.slice().reverse().map((event, i) => <p key={i}>{event.by===myId?'You':'Them'}: {event.text}</p>)}</div>
  </div>;
}

function WordChain({ state, myId, text, setText, patch, onAction }: any) {
  const words = (state.words as { by: string; word: string }[]) ?? [];
  const [error, setError] = useState('');
  const last = words[words.length - 1]?.word;
  const needed = last ? last.slice(-1).toUpperCase() : null;
  const submit = () => {
    const word = text.trim();
    if (!word) return;
    if (needed && word[0].toUpperCase() !== needed) { setError(`Must start with “${needed}” — ${last} ends with it.`); return; }
    patch({ words: [...words, { by: myId, word }] });
    setText(''); setError(''); onAction('TAP');
  };
  return <div className="space-y-3">
    <Prompt label="Word chain" text={needed ? `Your word must start with ${needed} (from “${last}”). Sweet, silly or flirty — anything goes.` : 'Start the chain with any word. Each next word starts with the last letter of the previous one.'} />
    <div className="flex flex-wrap gap-1.5">{words.map((entry, i) => <span key={i} className={`rounded-full px-2.5 py-1 text-xs ${entry.by===myId?'bg-[#1d7aff]/20 text-pink-100':'bg-white/10 text-white/75'}`}>{entry.word}</span>)}{words.length===0 && <span className="text-sm text-white/40">No words yet.</span>}</div>
    <div className="flex gap-2"><input className="input flex-1 py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={needed ? `Starts with ${needed}…` : 'Type the first word…'} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} /><SmallBtn tone="primary" onClick={submit}>Add word</SmallBtn></div>
    {error && <p className="text-xs text-[#ff9db0]" role="alert">{error}</p>}
  </div>;
}

function StaringContest({ state, myId, patch, bump, onAction }: any) {
  const startedAt = (state.startedAt as number | null) ?? null;
  const loser = (state.loser as string | null) ?? null;
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!startedAt || loser) return;
    setNow(serverNow());
    const timer = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(timer);
  }, [startedAt, loser]);
  const remaining = startedAt && !loser ? Math.max(0, Math.min(45, Math.ceil((startedAt + 45000 - now) / 1000))) : 45;
  return <div className="space-y-3">
    <Prompt label="45-second staring contest" text="Eye contact on video, no looking away, no laughing. First to crack owes two dares. Wrong vibe guesses earlier add +10 seconds — agree a longer time on your call if you like." />
    <div className="rounded-xl bg-white/10 p-4 text-center"><p className="text-[11px] text-white/40">Time left</p><p className="text-3xl font-bold text-pink-100">{loser ? 'Done' : `${remaining}s`}</p>{loser && <p className="mt-1 text-sm text-pink-100">{loser===myId ? 'You cracked first — two dares owed!' : 'They cracked first — claim your two dares!'}</p>}</div>
    <div className="flex flex-wrap gap-2">
      <SmallBtn tone="primary" onClick={() => { patch({ startedAt: serverNow(), loser: null }); onAction('TAP'); }}>Start</SmallBtn>
      <SmallBtn onClick={() => { patch({ loser: myId }); bump(0, 1); onAction('LAUGH_EMOJI'); }}>I looked away / laughed</SmallBtn>
      <SmallBtn onClick={() => patch({ startedAt: null, loser: null })}>Reset</SmallBtn>
    </div>
  </div>;
}

const MEMORY_SYMBOLS = ['💗', '🌙', '🍓', '🧸', '🌸', '☕', '🎵', '✨'];
const TYPING_PHRASES_BASE = [
  'you are my favourite hello and my hardest goodbye',
  'even far away you feel like home to me',
  'every love song suddenly makes sense because of you',
  'count the miles, multiply by kisses, still not enough',
  'you are the calm in all of my chaos',
];
const TYPING_PHRASES = [...TYPING_PHRASES_BASE, ...TYPING_PHRASES_EXTRA];

function winnerOf3(board: (string | null)[], lines: number[][]): string | null {
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return null;
}

function fleetCells(seed: number, uid: string): string[][] {
  let h = (seed * 9301 + 49297) >>> 0;
  for (const ch of uid) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { h = (h * 1103515245 + 12345) >>> 0; return h / 4294967296; };
  const occupied = new Set<string>();
  const ships: string[][] = [];
  for (const len of [3, 2, 2]) {
    for (let tries = 0; tries < 60; tries++) {
      const horizontal = rnd() < 0.5;
      const x = Math.floor(rnd() * (horizontal ? 6 - len : 5));
      const y = Math.floor(rnd() * (horizontal ? 5 : 6 - len));
      const cells = Array.from({ length: len }, (_, i) => `${x + (horizontal ? i : 0)},${y + (horizontal ? 0 : i)}`);
      if (!cells.some((cell) => occupied.has(cell))) {
        cells.forEach((cell) => occupied.add(cell));
        ships.push(cells);
        break;
      }
    }
  }
  return ships;
}

function MemoryMatch({ state, myId, partnerId, patch, bump, onAction }: any) {
  const deck = (state.deck as number[]) ?? [];
  const flipped = (state.flipped as number[]) ?? [];
  const matched = (state.matched as number[]) ?? [];
  const turn = (state.turn as string | null) ?? null;
  const myTurn = !turn || turn === myId;
  const done = deck.length > 0 && matched.length === deck.length;
  const start = () => {
    const symbols = MEMORY_SYMBOLS.flatMap((_, i) => [i, i]);
    for (let i = symbols.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [symbols[i], symbols[j]] = [symbols[j], symbols[i]]; }
    patch({ deck: symbols, flipped: [], matched: [], turn: myId, scored: false });
    onAction('TAP');
  };
  const flip = (index: number) => {
    if (!myTurn || done || flipped.includes(index) || matched.includes(index) || flipped.length >= 2) return;
    const nextFlipped = [...flipped, index];
    if (nextFlipped.length < 2) { patch({ flipped: nextFlipped }); onAction('TAP'); return; }
    const [a, b] = nextFlipped;
    if (deck[a] === deck[b]) {
      patch({ flipped: [], matched: [...matched, a, b] });
      bump(1, 0);
      onAction('HEART_EMOJI');
    } else {
      patch({ flipped: nextFlipped });
      window.setTimeout(() => patch({ flipped: [], turn: partnerId ?? myId }), 950);
    }
  };
  return <div className="space-y-3">
    <Prompt label="Memory Match" text={done ? 'All pairs found — sweet memories, sharper minds. Start a rematch anytime.' : myTurn ? 'Your turn: flip two cards and find their twins.' : 'Their turn — watch their memory work.'} />
    <SmallBtn tone="primary" onClick={start}>New game</SmallBtn>
    {deck.length > 0 ? <div className="grid grid-cols-4 gap-2">
      {deck.map((symbol, i) => {
        const open = flipped.includes(i) || matched.includes(i);
        return <motion.button key={i} type="button" whileTap={{ scale: 0.94 }} onClick={() => flip(i)} disabled={!open && !myTurn} className={`aspect-square rounded-2xl border text-3xl transition ${matched.includes(i) ? 'border-emerald-300/50 bg-emerald-300/10' : open ? 'border-[#1d7aff]/50 bg-[#1d7aff]/15' : 'border-white/10 bg-white/5 hover:bg-white/10'}`} aria-label={open ? MEMORY_SYMBOLS[symbol] : `Card ${i + 1}`}>{open ? MEMORY_SYMBOLS[symbol] : '♡'}</motion.button>;
      })}
    </div> : <p className="text-sm text-white/45">Press “New game” to shuffle 8 emoji pairs. Matching keeps your turn.</p>}
  </div>;
}

function TicTacToe({ state, myId, partnerId, patch, bump, onAction }: any) {
  const board = (state.board as (string | null)[]) ?? Array(9).fill(null);
  const starter = (state.starter as string | null) ?? null;
  const turn = (state.turn as string | null) ?? starter;
  const myPiece = starter === myId ? 'X' : 'O';
  const winLines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const winnerPiece = winnerOf3(board, winLines);
  const winnerIsMe = winnerPiece !== null && winnerPiece === myPiece;
  const full = board.every(Boolean);
  const move = (i: number) => {
    if (!starter || board[i] || winnerPiece || turn !== myId) return;
    const next = [...board]; next[i] = myPiece;
    patch({ board: next, turn: partnerId ?? myId });
    onAction('TAP');
  };
  return <div className="space-y-3">
    <Prompt label="Tic-Tac-Toe Duel" text={!starter ? 'Press New game — you play X.' : winnerPiece ? (winnerIsMe ? 'You win! They owe you a compliment.' : 'They win — compliment owed, gracefully.' ) : full ? 'Draw — perfectly matched, as usual.' : turn === myId ? 'Your move (X goes first)' : 'Their move…'} />
    <SmallBtn tone="primary" onClick={() => patch({ board: Array(9).fill(null), starter: myId, turn: myId, scored: false })}>New game</SmallBtn>
    <div className="grid max-w-[280px] grid-cols-3 gap-2">
      {board.map((cell, i) => <button key={i} type="button" disabled={Boolean(cell) || !starter} onClick={() => move(i)} className="grid aspect-square place-items-center rounded-2xl border border-white/10 bg-white/5 text-3xl font-bold text-pink-100 transition hover:bg-white/10 disabled:opacity-90" aria-label={`Cell ${i + 1}`}>{cell ?? ''}</button>)}
    </div>
    {winnerPiece && !state.scored && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(winnerIsMe ? 1 : 0, winnerIsMe ? 0 : 1); }}>Claim the point</SmallBtn>}
  </div>;
}

function ConnectFour({ state, myId, partnerId, patch, bump, onAction }: any) {
  const columns = 7; const rows = 6;
  const board = (state.board as (string | null)[]) ?? Array(rows * columns).fill(null);
  const starter = (state.starter as string | null) ?? null;
  const turn = (state.turn as string | null) ?? starter;
  const myPiece = starter === myId ? '🔴' : '🟡';
  const winAt = (b: (string | null)[], piece: string) => {
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      if (b[y * columns + x] !== piece) continue;
      for (const [dx, dy] of dirs) {
        let ok = true;
        for (let k = 1; k < 4; k++) { const nx = x + dx * k; const ny = y + dy * k; if (nx < 0 || nx >= columns || ny < 0 || ny >= rows || b[ny * columns + nx] !== piece) { ok = false; break; } }
        if (ok) return true;
      }
    }
    return false;
  };
  const iWon = starter !== null && winAt(board, myPiece);
  const theyWon = starter !== null && partnerId !== null && winAt(board, myPiece === '🔴' ? '🟡' : '🔴');
  const drop = (col: number) => {
    if (!starter || turn !== myId || iWon || theyWon) return;
    const next = [...board];
    for (let y = rows - 1; y >= 0; y--) {
      const idx = y * columns + col;
      if (!next[idx]) { next[idx] = myPiece; patch({ board: next, turn: partnerId ?? myId }); onAction('TAP'); return; }
    }
  };
  return <div className="space-y-3">
    <Prompt label="Connect Four" text={!starter ? 'Press New game — you are 🔴 and go first.' : iWon ? 'Four in a row — you win! Claim your point below.' : theyWon ? 'They connected four. Rematch?' : turn === myId ? 'Your drop — tap a column' : 'Their drop…'} />
    <SmallBtn tone="primary" onClick={() => patch({ board: Array(rows * columns).fill(null), starter: myId, turn: myId, scored: false })}>New game</SmallBtn>
    <div className="grid max-w-[420px] grid-cols-7 gap-1.5 rounded-2xl border border-white/10 bg-white/5 p-2">
      {board.map((cell, i) => <button key={i} type="button" onClick={() => drop(i % columns)} disabled={!starter} className="grid aspect-square place-items-center rounded-full text-xl transition hover:bg-white/10" aria-label={`Column ${(i % columns) + 1}`}>{cell ?? '·'}</button>)}
    </div>
    {(iWon || theyWon) && !state.scored && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(iWon ? 1 : 0, theyWon ? 1 : 0); }}>Claim the point</SmallBtn>}
  </div>;
}

function LoveFleet({ state, myId, partnerId, patch, bump, onAction }: any) {
  const seed = (state.seed as number) ?? null;
  const guesses = (state.guesses as Record<string, string[]>) ?? {};
  const turn = (state.turn as string | null) ?? null;
  const myShips = seed !== null ? fleetCells(seed, myId) : [];
  const theirShips = seed !== null && partnerId ? fleetCells(seed, partnerId) : [];
  const myShipCells = new Set(myShips.flat());
  const theirShipCells = new Set(theirShips.flat());
  const myGuesses = guesses[myId] ?? [];
  const theirGuesses = partnerId ? (guesses[partnerId] ?? []) : [];
  const myHits = myGuesses.filter((g) => theirShipCells.has(g)).length;
  const theirHits = theirGuesses.filter((g) => myShipCells.has(g)).length;
  const totalShipCells = 7;
  const iWon = theirShipCells.size > 0 && myHits >= totalShipCells;
  const theyWon = myShipCells.size > 0 && theirHits >= totalShipCells;
  const guess = (x: number, y: number) => {
    if (seed === null || turn !== myId || iWon || theyWon) return;
    const cell = `${x},${y}`;
    if (myGuesses.includes(cell)) return;
    patch({ guesses: { ...guesses, [myId]: [...myGuesses, cell] }, turn: partnerId ?? myId });
    onAction(theirShipCells.has(cell) ? 'HEART_EMOJI' : 'TAP');
  };
  return <div className="space-y-3">
    <Prompt label="Love Fleet" text={seed === null ? 'Press New game — your secret fleet is placed for you.' : iWon ? 'Fleet sunk — your heart (and guesses) win!' : theyWon ? 'Your fleet is sunk. Rematch?' : turn === myId ? 'Your shot: tap a water cell on their sea' : 'Their shot — hold your breath'} />
    <SmallBtn tone="primary" onClick={() => patch({ seed: Math.floor(Math.random() * 100000), guesses: {}, turn: myId, scored: false })}>New game</SmallBtn>
    {seed !== null && <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="mb-1.5 text-xs text-white/50">Their sea — hits {myHits}/{totalShipCells}</p>
        <div className="grid max-w-[240px] grid-cols-5 gap-1.5">{Array.from({ length: 25 }, (_, i) => { const x = i % 5; const y = Math.floor(i / 5); const cell = `${x},${y}`; const guessed = myGuesses.includes(cell); const hit = guessed && theirShipCells.has(cell); return <button key={cell} type="button" disabled={guessed || turn !== myId} onClick={() => guess(x, y)} className={`grid aspect-square place-items-center rounded-lg border text-sm transition ${hit ? 'border-pink-300/60 bg-pink-300/20' : guessed ? 'border-white/10 bg-white/10 text-white/40' : 'border-white/10 bg-white/5 hover:bg-white/15'}`} aria-label={`Guess ${String.fromCharCode(65 + x)}${y + 1}`}>{hit ? '💥' : guessed ? '🌊' : '·'}</button>; })}</div>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-white/50">Your fleet — hits against you {theirHits}/{totalShipCells}</p>
        <div className="grid max-w-[240px] grid-cols-5 gap-1.5">{Array.from({ length: 25 }, (_, i) => { const x = i % 5; const y = Math.floor(i / 5); const cell = `${x},${y}`; const ship = myShipCells.has(cell); const attacked = theirGuesses.includes(cell); return <div key={cell} className={`grid aspect-square place-items-center rounded-lg border text-sm ${ship && attacked ? 'border-pink-300/60 bg-pink-300/20' : ship ? 'border-emerald-300/40 bg-emerald-300/10' : 'border-white/10 bg-white/[0.03]'}`}>{ship && attacked ? '💥' : ship ? '⛵' : attacked ? '🌊' : '·'}</div>; })}</div>
      </div>
    </div>}
    {(iWon || theyWon) && !state.scored && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(iWon ? 1 : 0, theyWon ? 1 : 0); }}>Claim the point</SmallBtn>}
  </div>;
}

function TypingRace({ state, myId, partnerId, patch, bump, onAction }: any) {
  const [draft, setDraft] = useState('');
  const idx = (state.idx as number) ?? 0;
  const phrase = TYPING_PHRASES[idx % TYPING_PHRASES.length];
  const finishes = (state.finishes as Record<string, number>) ?? {};
  const myFinish = finishes[myId];
  const theirFinish = partnerId ? finishes[partnerId] : undefined;
  const correctChars = phrase.split('').filter((ch, i) => draft[i] === ch).length;
  const progress = Math.round((correctChars / phrase.length) * 100);
  const finish = () => {
    if (draft.trim().toLowerCase() !== phrase.toLowerCase() || myFinish) return;
    const next: Record<string, number> = { ...finishes, [myId]: serverNow() };
    patch({ finishes: next });
    onAction('HEART_EMOJI');
    if (partnerId && next[String(partnerId)]) {
      const iWon = next[myId] < next[String(partnerId)];
      bump(iWon ? 2 : 1, iWon ? 1 : 2);
    }
  };
  return <div className="space-y-3">
    <Prompt label="Typing Race" text="Type the love note exactly. First finished scores 2, second scores 1 once both are done." />
    <div className="rounded-xl bg-white/10 p-4 text-center text-lg font-medium text-pink-100">“{phrase}”</div>
    <div className="h-2.5 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full bg-gradient-to-r from-[#ff2d55] to-[#1d7aff]" animate={{ width: `${progress}%` }} /></div>
    <p className="text-xs text-white/50">{progress}% correct{myFinish ? ' · you finished ✓' : ''}{theirFinish ? ' · they finished ✓' : ''}</p>
    <div className="flex gap-2">
      <input className="input flex-1 py-2 text-sm" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type it here…" disabled={Boolean(myFinish)} aria-label="Type the phrase" />
      <SmallBtn tone="primary" onClick={finish}>Finish</SmallBtn>
    </div>
    <SmallBtn onClick={() => { patch({ idx: idx + 1, finishes: {} }); setDraft(''); }}>Next phrase</SmallBtn>
  </div>;
}

function RapidFire({ state, myId, partnerId, patch, bump, onAction }: any) {
  const idx = (state.idx as number) ?? 0;
  const question = TRIVIA[idx % TRIVIA.length];
  const answers = (state.answers as Record<string, { choice: number; at: number }>) ?? {};
  const firstCorrectBy = (state.firstCorrectBy as string | null) ?? null;
  const myAnswer = answers[myId];
  const theirAnswer = partnerId ? answers[partnerId] : undefined;
  const revealed = Boolean(myAnswer && theirAnswer) || Boolean(firstCorrectBy);
  const answer = (choice: number) => {
    if (myAnswer) return;
    const entry = { choice, at: serverNow() };
    const nextAnswers = { ...answers, [myId]: entry };
    const isFirstCorrect = !firstCorrectBy && choice === question.a;
    patch({ answers: nextAnswers, firstCorrectBy: isFirstCorrect ? myId : firstCorrectBy });
    if (isFirstCorrect) bump(1, 0);
    onAction(isFirstCorrect ? 'CUDDLE' : 'TAP');
  };
  return <div className="space-y-3">
    <Prompt label={`Rapid-fire · question ${(idx % TRIVIA.length) + 1}/${TRIVIA.length}`} text={firstCorrectBy === myId ? 'You were fastest and correct — point to you!' : firstCorrectBy ? 'They beat you to it — next one is yours.' : question.q} />
    <div className="grid gap-2 sm:grid-cols-2">
      {question.options.map((option, i) => <button key={option} type="button" disabled={Boolean(myAnswer)} onClick={() => answer(i)} className={`rounded-xl border p-3 text-left text-sm transition ${myAnswer?.choice === i ? 'border-[#1d7aff]/60 bg-[#1d7aff]/10' : 'border-white/10 bg-white/5 hover:bg-white/10'} ${revealed && i === question.a ? 'border-emerald-300/60' : ''}`}>{option}{theirAnswer?.choice === i && <span className="ml-2 text-xs text-pink-200">· them</span>}</button>)}
    </div>
    <SmallBtn onClick={() => patch({ idx: idx + 1, answers: {}, firstCorrectBy: null })}>Next question</SmallBtn>
  </div>;
}

type CustomGame = { id: string; name: string; rules: string; win: string; by: string; at: number; emoji?: string; category?: string };

const GAME_CATEGORIES = [
  { id: 'cozy', label: 'Cozy', emoji: '🕯️' },
  { id: 'flirty', label: 'Flirty', emoji: '💋' },
  { id: 'silly', label: 'Silly', emoji: '🤪' },
  { id: 'competitive', label: 'Competitive', emoji: '🏆' },
  { id: 'deep', label: 'Deep', emoji: '🌙' },
] as const;
const GAME_EMOJIS = ['🎲', '💘', '🔥', '🎯', '🧩', '🎭', '🍿', '🌙', '🍀', '👑', '🎨', '🎵'];
const CARD_IDEAS_BASE = [
  'Send a voice note doing your best impression of your partner laughing.',
  'Describe your perfect date night in exactly five words — no more.',
  'Text the emoji you use most when talking to your partner and explain why.',
  'Reveal the last photo in your camera roll and tell the story behind it.',
  'Give your partner a new nickname on the spot and use it for the rest of the game.',
  'Send a selfie with the biggest smile you can manage in 10 seconds.',
  'Name three tiny things your partner does that make you feel loved.',
  'Do a dramatic movie-trailer voice announcing your partner’s name.',
  'Send the song lyric that best describes how you feel right now.',
  'Tell the story of your favorite memory together in three sentences.',
  'Type the first message you ever sent each other from memory.',
  'Compliment your partner’s laugh, eyes and voice without repeating an adjective.',
  'Pick a dessert that matches your partner’s personality and defend your choice.',
  'Send a 10-second slow-motion clap for your partner.',
  'Whisper the cheesiest pickup line you know like it’s a secret.',
  'Say “I appreciate you because…” and finish it with something they never expected.',
];
const CARD_IDEAS = [...CARD_IDEAS_BASE, ...CARD_IDEAS_EXTRA];

function CustomCreate({ state, myId, partnerId, patch, bump, onAction }: any) {
  const [name, setName] = useState('');
  const [rules, setRules] = useState('');
  const [win, setWin] = useState('');
  const [emoji, setEmoji] = useState(GAME_EMOJIS[0]);
  const [category, setCategory] = useState<string>('cozy');
  const [playText, setPlayText] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRules, setEditRules] = useState('');
  const [editWin, setEditWin] = useState('');

  const games = (Array.isArray(state.customGames) ? state.customGames : []) as CustomGame[];
  const plays = (state.plays as Record<string, Array<{ by: string; text: string; at: number }>>) ?? {};
  const cards = cleanList(state.cards);
  const cardSeen = cleanList(state.cardSeen);
  const cardPool = mixPool(CARD_IDEAS, cards);
  const currentCard = typeof state.card === 'string' ? state.card : '';
  const drawnCard = drawUnseen(cardPool, cardSeen, 409, currentCard);
  const card = currentCard || drawnCard.text;
  const seenNow = drawnCard.seen;
  const turn = (state.turn as string | undefined) ?? myId;

  const create = () => {
    if (!name.trim() || !rules.trim()) return;
    const game: CustomGame = {
      id: `${myId}-${serverNow()}`,
      name: name.trim(),
      rules: rules.trim(),
      win: win.trim(),
      by: myId,
      at: serverNow(),
      emoji,
      category,
    };
    patch({ customGames: [...games, game] });
    setName(''); setRules(''); setWin('');
    setOpenId(game.id);
    onAction('HEART_EMOJI');
  };

  const logRound = (gameId: string) => {
    if (!playText.trim()) return;
    const nextTurn = partnerId && (turn === myId ? partnerId : myId);
    patch({
      plays: { ...plays, [gameId]: [...(plays[gameId] ?? []), { by: myId, text: playText.trim(), at: serverNow() }] },
      turn: nextTurn,
    });
    setPlayText('');
    onAction('TAP');
  };

  const startEdit = (game: CustomGame) => {
    setEditingId(game.id);
    setEditName(game.name);
    setEditRules(game.rules);
    setEditWin(game.win);
  };

  const saveEdit = (gameId: string) => {
    if (!editName.trim() || !editRules.trim()) return;
    patch({
      customGames: games.map((game) => game.id === gameId
        ? { ...game, name: editName.trim(), rules: editRules.trim(), win: editWin.trim() }
        : game),
    });
    setEditingId(null);
    onAction('HEART_EMOJI');
  };

  const drawCard = () => {
    const next = drawUnseen(cardPool, seenNow, 409 + (seenNow.length + 1) * 47);
    patch({ card: next.text, cardSeen: next.seen });
    onAction('TAP');
  };

  const catMeta = (id?: string) => GAME_CATEGORIES.find((entry) => entry.id === id) ?? GAME_CATEGORIES[0];

  return <div className="space-y-3">
    <Prompt label="Create-A-Game Studio" text="Invent a game only the two of you would play. Pick a vibe, describe the rules and how to win, save it for both of you, then log your rounds and let the turn pass back and forth." />

    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Idea cards · no repeats</p>
        <span className="text-[11px] text-white/40">{seenNow.length}/{new Set(cardPool).size} seen</span>
      </div>
      <div className="mt-2 rounded-xl bg-gradient-to-br from-[#ff2d55]/20 to-[#1d4ed8]/20 p-3.5 text-sm text-white/90">
        🃏 {card}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <SmallBtn tone="primary" onClick={drawCard}>Draw another card ↻</SmallBtn>
      </div>
      <div className="mt-2 space-y-2">
        <AddPromptRow
          placeholder="Add your own card for game night…"
          buttonLabel="Add card"
          onAdd={(value) => { if (cards.includes(value)) return; patch({ cards: [...cards, value] }); onAction('TAP'); }}
        />
        <PromptDeckControls label="Your cards" items={cards} onRemove={(item) => patch({ cards: cards.filter((entry: string) => entry !== item) })} />
      </div>
    </div>

    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Invent our game</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {GAME_EMOJIS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setEmoji(item)}
            aria-label={`Pick ${item}`}
            className={`grid h-9 w-9 place-items-center rounded-xl text-lg transition ${emoji === item ? 'bg-[#1d7aff]/30 ring-1 ring-[#1d7aff]/60' : 'bg-white/5 hover:bg-white/10'}`}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {GAME_CATEGORIES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setCategory(entry.id)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${category === entry.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/55 hover:bg-white/10'}`}
          >
            {entry.emoji} {entry.label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Game name" value={name} onChange={setName} placeholder="e.g. Midnight Snack Roulette" />
        <Field label="How do you win? (optional)" value={win} onChange={setWin} placeholder="First to… wins a kiss / chooses the movie…" />
      </div>
      <div className="mt-3">
        <Field label="The rules" value={rules} onChange={setRules} placeholder="Take turns… whoever… loses owes…" />
      </div>
      <div className="mt-3">
        <SmallBtn tone="primary" onClick={create}>Save our game</SmallBtn>
        {(!name.trim() || !rules.trim()) && <span className="ml-2 text-[11px] text-white/35">Name + rules needed</span>}
      </div>
    </div>

    <div className="space-y-2">
      {games.length === 0 && <p className="text-sm text-white/40">No custom games yet — invent the first one above.</p>}
      {games.map((game) => {
        const meta = catMeta(game.category);
        const rounds = plays[game.id] ?? [];
        const open = openId === game.id;
        return (
          <div key={game.id} className="relative overflow-hidden rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
            <button type="button" onClick={() => setOpenId(open ? null : game.id)} className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open}>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-pink-50">{game.emoji ?? '🎲'} {game.name}</span>
                <span className="mt-0.5 block text-[11px] text-white/40">{meta.emoji} {meta.label} · {game.by === myId ? 'by you' : 'by them'} · {rounds.length} round{rounds.length === 1 ? '' : 's'}</span>
              </span>
              <span className="shrink-0 text-[11px] text-white/45">{open ? '▾' : '▸'}</span>
            </button>
            {open && (
              <div className="mt-2 space-y-2">
                {editingId === game.id ? (
                  <div className="space-y-2">
                    <Field label="Game name" value={editName} onChange={setEditName} />
                    <Field label="The rules" value={editRules} onChange={setEditRules} />
                    <Field label="How do you win?" value={editWin} onChange={setEditWin} />
                    <div className="flex gap-2">
                      <SmallBtn tone="primary" onClick={() => saveEdit(game.id)}>Save changes</SmallBtn>
                      <SmallBtn onClick={() => setEditingId(null)}>Cancel</SmallBtn>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap text-white/75">{game.rules}</p>
                    {game.win && <p className="text-pink-200/85">🏆 {game.win}</p>}
                  </>
                )}
                <p className={`text-[11px] ${turn === myId ? 'text-emerald-200/80' : 'text-white/45'}`}>
                  {turn === myId ? 'Your turn to log a round' : 'Their turn — you can still add yours'}
                </p>
                <div className="space-y-1">
                  {rounds.length === 0 && <p className="text-xs text-white/35">No rounds logged yet.</p>}
                  {rounds.map((entry, i) => (
                    <p key={i} className="text-xs text-white/60"><span className="text-white/40">{entry.by === myId ? 'You' : 'Them'}:</span> {entry.text}</p>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input className="input min-w-0 flex-1 py-2 text-sm" value={playText} onChange={(e) => setPlayText(e.target.value)} placeholder="Log this round…" onKeyDown={(e) => { if (e.key === 'Enter') logRound(game.id); }} aria-label="Log a round" maxLength={200} />
                  <SmallBtn tone="primary" onClick={() => logRound(game.id)}>Log round</SmallBtn>
                  <SmallBtn onClick={() => { bump(1, 0); onAction('CUDDLE'); }}>We played it! +1</SmallBtn>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  {game.by === myId && editingId !== game.id && (
                    <button type="button" onClick={() => startEdit(game)} className="text-white/40 underline-offset-2 hover:text-white/75 hover:underline">edit game</button>
                  )}
                  {game.by === myId && (
                    <button type="button" onClick={() => patch({ customGames: games.filter((g) => g.id !== game.id) })} className="text-white/35 underline-offset-2 hover:text-[#ff9db0] hover:underline">delete my game</button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  </div>;
}

const REV_DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];

/** Classic 8x8 opening: two white and two black discs in the middle. */
function reversiInitial(): (string | null)[] {
  const board: (string | null)[] = Array(64).fill(null);
  board[27] = 'W'; board[28] = 'B'; board[35] = 'B'; board[36] = 'W';
  return board;
}

function reversiFlips(board: (string | null)[], color: string, idx: number): number[] {
  if (board[idx]) return [];
  const opp = color === 'B' ? 'W' : 'B';
  const x0 = idx % 8; const y0 = Math.floor(idx / 8);
  const flips: number[] = [];
  for (const [dx, dy] of REV_DIRS) {
    const line: number[] = [];
    let x = x0 + dx; let y = y0 + dy;
    while (x >= 0 && x < 8 && y >= 0 && y < 8 && board[y * 8 + x] === opp) { line.push(y * 8 + x); x += dx; y += dy; }
    if (line.length && x >= 0 && x < 8 && y >= 0 && y < 8 && board[y * 8 + x] === color) flips.push(...line);
  }
  return flips;
}
function reversiMoveCount(board: (string | null)[], color: string): number {
  let n = 0;
  for (let i = 0; i < 64; i++) if (!board[i] && reversiFlips(board, color, i).length) n++;
  return n;
}

function Reversi({ state, myId, partnerId, patch, bump, onAction }: any) {
  const board = (state.board as (string | null)[]) ?? reversiInitial();
  const starter = (state.starter as string | null) ?? firstPlayer(myId, partnerId);
  const turn = (state.turn as string | null) ?? starter;
  const myColor = starter === myId ? 'B' : 'W';
  const oppColor = myColor === 'B' ? 'W' : 'B';
  const legal = starter && turn === myId ? reversiMoveCount(board, myColor) : 0;
  const ended = starter !== null && turn === null;
  const myCount = board.filter((c) => c === myColor).length;
  const theirCount = board.filter((c) => c === oppColor).length;
  const move = (idx: number) => {
    if (!starter || turn !== myId || ended) return;
    const flips = reversiFlips(board, myColor, idx);
    if (!flips.length) return;
    const next = [...board];
    next[idx] = myColor;
    flips.forEach((f) => { next[f] = myColor; });
    const oppMoves = reversiMoveCount(next, oppColor);
    const myMoves = reversiMoveCount(next, myColor);
    let nextTurn: string | null = partnerId ?? myId;
    if (oppMoves === 0 && myMoves > 0) nextTurn = myId;
    else if (oppMoves === 0 && myMoves === 0) nextTurn = null;
    patch({ board: next, turn: nextTurn, starter });
    onAction('TAP');
  };
  return <div className="space-y-3">
    <Prompt label="Reversi Duel" text={!starter ? 'Press New game — you play ⚫ and move first. Trap discs between yours and theirs to flip them.' : ended ? `Game over — you ${myCount} · them ${theirCount}. ${myCount === theirCount ? 'A perfect tie.' : myCount > theirCount ? 'You win!' : 'They win!'}` : turn === myId ? `Your turn ⚫ — ${legal} legal moves` : 'Their turn — watch the board flip'} />
    <SmallBtn tone="primary" onClick={() => { patch({ board: reversiInitial(), starter: myId, turn: myId, scored: false }); }}>New game</SmallBtn>
    <div className="grid max-w-[420px] grid-cols-8 gap-1 rounded-2xl border border-emerald-200/20 bg-emerald-900/30 p-2">
      {board.map((cell, i) => {
        const canMove = starter && turn === myId && !cell && reversiFlips(board, myColor, i).length > 0;
        return <button key={i} type="button" disabled={!canMove} onClick={() => move(i)} aria-label={`Cell ${i + 1}`} className={`grid aspect-square place-items-center rounded-md text-lg transition ${canMove ? 'bg-emerald-300/20 hover:bg-emerald-300/35' : 'bg-black/25'}`}>{cell === 'B' ? '⚫' : cell === 'W' ? '⚪' : canMove ? '·' : ''}</button>;
      })}
    </div>
    <p className="text-xs text-white/50">You ⚫ {myCount} · Them ⚪ {theirCount}</p>
    {ended && !state.scored && myCount !== theirCount && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(myCount > theirCount ? 1 : 0, theirCount > myCount ? 1 : 0); }}>Claim the point</SmallBtn>}
  </div>;
}

const WORDLE_WORDS = ['HEART', 'BLOOM', 'DREAM', 'SMILE', 'ADORE', 'HONEY', 'SWEET', 'BLUSH', 'SPARK', 'FLAME', 'PETAL', 'CHARM'];
function wordleFeedback(guess: string, word: string): Array<'green' | 'yellow' | 'gray'> {
  const result: Array<'green' | 'yellow' | 'gray'> = Array(5).fill('gray');
  const remaining: Record<string, number> = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === word[i]) result[i] = 'green';
    else remaining[word[i]] = (remaining[word[i]] ?? 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === 'green') continue;
    if (remaining[guess[i]] > 0) { result[i] = 'yellow'; remaining[guess[i]]--; }
  }
  return result;
}

function WordleDuo({ state, myId, partnerId, patch, bump, onAction }: any) {
  const [draft, setDraft] = useState('');
  const idx = (state.idx as number) ?? 0;
  const word = WORDLE_WORDS[idx % WORDLE_WORDS.length];
  const guesses = (state.guesses as Array<{ by: string; word: string }>) ?? [];
  const turn = (state.turn as string | null) ?? myId;
  const solvedBy = (state.solvedBy as string | null) ?? null;
  const myTurn = turn === myId && !solvedBy && guesses.length < 12;
  const submit = () => {
    const guess = draft.trim().toUpperCase();
    if (!myTurn || !/^[A-Z]{5}$/.test(guess)) return;
    const solved = guess === word;
    patch({ guesses: [...guesses, { by: myId, word: guess }], turn: partnerId ?? myId, solvedBy: solved ? myId : solvedBy });
    if (solved) bump(2, 0);
    setDraft('');
    onAction(solved ? 'CUDDLE' : 'TAP');
  };
  return <div className="space-y-3">
    <Prompt label="Wordle Duo" text={solvedBy ? (solvedBy === myId ? 'You cracked it — +2 points!' : 'They cracked it! Next word is yours to hunt.') : guesses.length >= 12 ? `Out of guesses — the word was ${word}.` : myTurn ? 'Your guess: type any 5-letter word' : 'Their guess… take turns, solve together'} />
    <div className="space-y-1.5">
      {guesses.map((g, gi) => (
        <div key={gi} className="flex items-center gap-1.5">
          <span className={`w-14 flex-none text-[11px] ${g.by === myId ? 'text-pink-200/80' : 'text-white/45'}`}>{g.by === myId ? 'You' : 'Them'}</span>
          {wordleFeedback(g.word, word).map((fb, i) => <span key={i} className={`grid h-9 w-9 place-items-center rounded-lg text-sm font-bold ${fb === 'green' ? 'bg-emerald-400/80 text-emerald-950' : fb === 'yellow' ? 'bg-amber-300/80 text-amber-950' : 'bg-white/10 text-white/60'}`}>{g.word[i]}</span>)}
        </div>
      ))}
      {Array.from({ length: Math.max(0, 6 - guesses.length) }).map((_, i) => <div key={`empty-${i}`} className="flex gap-1.5 opacity-30">{Array.from({ length: 5 }).map((__, j) => <span key={j} className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 text-sm text-white/40">·</span>)}</div>)}
    </div>
    <div className="flex gap-2">
      <input className="input w-44 py-2 text-center text-lg font-bold uppercase tracking-[0.3em]" maxLength={5} value={draft} onChange={(e) => setDraft(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} disabled={!myTurn} placeholder="5 letters" aria-label="Your guess" />
      <SmallBtn tone="primary" onClick={submit}>Guess</SmallBtn>
    </div>
    <SmallBtn onClick={() => patch({ idx: idx + 1, guesses: [], turn: myId, solvedBy: null })}>New word</SmallBtn>
  </div>;
}

const HANGMAN_WORDS = [
  { cat: 'A city we dream of visiting', word: 'PARIS' },
  { cat: 'Our favourite sweet treat', word: 'CHOCOLATE' },
  { cat: 'What we drink on movie night', word: 'POPCORN' },
  { cat: 'A flower that means love', word: 'ROSE' },
  { cat: 'Our perfect lazy morning', word: 'PANCAKES' },
  { cat: 'Where we watch the stars', word: 'ROOFTOP' },
];
const GARDEN_STAGES = ['🌱 seed', '🌿 sprout', '🪴 growing', '🌻 blooming', '🌷 flourishing', '🥀 wilting', '🍂 faded', '💀 game over'];

function Hangman({ state, myId, partnerId, patch, bump, onAction }: any) {
  const wordIdx = (state.wordIdx as number) ?? 0;
  const setter = (state.setter as string | null) ?? null;
  const letters = (state.letters as string[]) ?? [];
  const entry = HANGMAN_WORDS[wordIdx % HANGMAN_WORDS.length];
  const iAmSetter = setter === myId;
  // Without a partner you play both sides, so the setter can still guess.
  const iAmGuesser = setter !== null && (!iAmSetter || !partnerId);
  const wrong = letters.filter((l) => !entry.word.includes(l)).length;
  const guessedCorrect = entry.word.split('').every((ch) => letters.includes(ch));
  const lost = wrong >= 7 && !guessedCorrect;
  const guess = (letter: string) => {
    if (!iAmGuesser || letters.includes(letter) || guessedCorrect || lost) return;
    const next = [...letters, letter];
    const complete = entry.word.split('').every((ch) => next.includes(ch));
    patch({ letters: next, solved: complete });
    if (complete) bump(1, 0);
    onAction(complete ? 'CUDDLE' : 'TAP');
  };
  return <div className="space-y-3">
    <Prompt label="Hangman Garden" text={!setter ? 'Press New game — you hide the word, they guess it letter by letter. Seven wrong guesses and the garden wilts.' : lost ? `The garden faded — the word was ${entry.word}.` : guessedCorrect ? 'Word found! The garden is in full bloom 🌸' : iAmSetter ? `Your secret word: ${entry.word} — give hints, watch them squirm.` : `Category: ${entry.cat} — pick a letter`} />
    <div className="flex items-center gap-3">
      <span className="text-4xl" aria-hidden="true">{GARDEN_STAGES[Math.min(wrong, GARDEN_STAGES.length - 1)]}</span>
      <span className="text-2xl font-bold tracking-[0.35em] text-pink-100">{iAmSetter || guessedCorrect || lost ? entry.word : entry.word.split('').map((ch) => (letters.includes(ch) ? ch : '_')).join(' ')}</span>
    </div>
    <SmallBtn tone="primary" onClick={() => patch({ wordIdx: Math.floor(Math.random() * HANGMAN_WORDS.length), setter: myId, letters: [], solved: false })}>New game</SmallBtn>
    {setter && (
      <div className="flex flex-wrap gap-1.5">
        {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) => (
          <button key={letter} type="button" disabled={!iAmGuesser || letters.includes(letter) || guessedCorrect || lost} onClick={() => guess(letter)} className={`grid h-9 w-9 place-items-center rounded-lg border text-sm font-semibold transition ${letters.includes(letter) ? (entry.word.includes(letter) ? 'border-emerald-300/60 bg-emerald-300/15 text-emerald-100' : 'border-white/10 bg-white/5 text-white/30 line-through') : 'border-white/15 bg-white/5 hover:bg-white/15 disabled:opacity-60'}`} aria-label={`Guess ${letter}`}>{letter}</button>
        ))}
      </div>
    )}
    <p className="text-xs text-white/45">{letters.length ? `Guessed: ${letters.join(', ')} · wrong ${wrong}/7` : 'No letters guessed yet.'}</p>
  </div>;
}

type PoseName = 'idle' | 'punch' | 'kick' | 'block' | 'hurt' | 'heal' | 'ko' | 'dodge' | 'victory';
type Joint = [number, number];
type StickPose = { head: Joint; neck: Joint; hip: Joint; elbowL: Joint; handL: Joint; elbowR: Joint; handR: Joint; kneeL: Joint; footL: Joint; kneeR: Joint; footR: Joint };

const STICK_POSES: Record<PoseName, StickPose> = {
  idle: { head: [0, -98], neck: [0, -80], hip: [0, -40], elbowL: [-26, -50], handL: [-20, -32], elbowR: [26, -50], handR: [20, -32], kneeL: [-14, -18], footL: [-23, 0], kneeR: [14, -18], footR: [23, 0] },
  punch: { head: [8, -94], neck: [5, -78], hip: [-2, -40], elbowL: [-30, -54], handL: [-28, -36], elbowR: [44, -76], handR: [78, -72], kneeL: [-16, -18], footL: [-28, 0], kneeR: [18, -18], footR: [28, 0] },
  kick: { head: [-8, -90], neck: [-5, -77], hip: [0, -42], elbowL: [-34, -58], handL: [-42, -44], elbowR: [26, -58], handR: [34, -42], kneeL: [-10, -18], footL: [-20, 0], kneeR: [42, -62], footR: [84, -58] },
  block: { head: [0, -96], neck: [0, -79], hip: [0, -40], elbowL: [22, -58], handL: [18, -82], elbowR: [30, -62], handR: [26, -86], kneeL: [-14, -18], footL: [-25, 0], kneeR: [14, -18], footR: [25, 0] },
  hurt: { head: [-16, -90], neck: [-11, -75], hip: [0, -40], elbowL: [-32, -44], handL: [-38, -26], elbowR: [10, -46], handR: [4, -30], kneeL: [-18, -18], footL: [-28, 0], kneeR: [10, -18], footR: [20, 0] },
  heal: { head: [0, -100], neck: [0, -81], hip: [0, -40], elbowL: [-18, -62], handL: [-10, -86], elbowR: [18, -62], handR: [10, -86], kneeL: [-14, -18], footL: [-23, 0], kneeR: [14, -18], footR: [23, 0] },
  ko: { head: [-58, -14], neck: [-38, -10], hip: [0, -6], elbowL: [-30, 6], handL: [-44, 2], elbowR: [24, 4], handR: [40, -2], kneeL: [-16, -2], footL: [-28, 0], kneeR: [18, -2], footR: [30, 0] },
  dodge: { head: [6, -84], neck: [4, -68], hip: [-2, -36], elbowL: [-24, -48], handL: [-22, -30], elbowR: [24, -54], handR: [20, -38], kneeL: [-16, -16], footL: [-26, 0], kneeR: [16, -16], footR: [26, 0] },
  victory: { head: [0, -102], neck: [0, -83], hip: [0, -41], elbowL: [-26, -68], handL: [-22, -96], elbowR: [26, -68], handR: [22, -96], kneeL: [-14, -18], footL: [-23, 0], kneeR: [14, -18], footR: [23, 0] },
};

const PUNCH_WINDUP: StickPose = {
  head: [-6, -96], neck: [-4, -79], hip: [2, -40],
  elbowL: [-28, -54], handL: [-26, -36],
  elbowR: [24, -62], handR: [-6, -70],
  kneeL: [-18, -18], footL: [-30, 0], kneeR: [10, -18], footR: [18, 0],
};

const KICK_WINDUP: StickPose = {
  head: [-6, -96], neck: [-4, -79], hip: [0, -40],
  elbowL: [-30, -56], handL: [-30, -40],
  elbowR: [26, -56], handR: [28, -40],
  kneeL: [-14, -18], footL: [-24, 0], kneeR: [8, -50], footR: [-4, -34],
};

const BLOCK_IMPACT: StickPose = {
  head: [-3, -95], neck: [-2, -78], hip: [0, -40],
  elbowL: [24, -60], handL: [22, -84],
  elbowR: [32, -64], handR: [30, -88],
  kneeL: [-16, -18], footL: [-28, 0], kneeR: [12, -18], footR: [20, 0],
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const segment = (t: number, from: number, to: number) => ease((t - from) / (to - from || 1));

function lerpJoint(a: Joint, b: Joint, t: number): Joint {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function lerpPose(a: StickPose, b: StickPose, t: number): StickPose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return {
    head: lerpJoint(a.head, b.head, t),
    neck: lerpJoint(a.neck, b.neck, t),
    hip: lerpJoint(a.hip, b.hip, t),
    elbowL: lerpJoint(a.elbowL, b.elbowL, t),
    handL: lerpJoint(a.handL, b.handL, t),
    elbowR: lerpJoint(a.elbowR, b.elbowR, t),
    handR: lerpJoint(a.handR, b.handR, t),
    kneeL: lerpJoint(a.kneeL, b.kneeL, t),
    footL: lerpJoint(a.footL, b.footL, t),
    kneeR: lerpJoint(a.kneeR, b.kneeR, t),
    footR: lerpJoint(a.footR, b.footR, t),
  };
}

function idlePose(clock: number, phaseOffset: number): StickPose {
  const p = STICK_POSES.idle;
  const bob = Math.sin(clock / 520 + phaseOffset) * 1.7;
  const sway = Math.sin(clock / 760 + phaseOffset * 1.4) * 1.1;
  const arm = Math.sin(clock / 460 + phaseOffset * 1.7) * 2.4;
  return {
    ...p,
    head: [p.head[0] + sway, p.head[1] + bob],
    neck: [p.neck[0] + sway * 0.6, p.neck[1] + bob * 0.7],
    hip: [p.hip[0], p.hip[1] + bob * 0.25],
    elbowL: [p.elbowL[0] + sway * 0.4, p.elbowL[1] + arm],
    handL: [p.handL[0] + sway * 0.6, p.handL[1] + arm * 1.5],
    elbowR: [p.elbowR[0] + sway * 0.4, p.elbowR[1] - arm],
    handR: [p.handR[0] + sway * 0.6, p.handR[1] - arm * 1.5],
    footL: [p.footL[0] - bob * 0.2, p.footL[1]],
    footR: [p.footR[0] + bob * 0.2, p.footR[1]],
  };
}

function StickFigure({
  pose,
  color,
  flip,
  ko,
  glow = 0,
  guard = 0,
}: {
  pose: StickPose;
  color: string;
  flip?: boolean;
  ko?: boolean;
  glow?: number;
  guard?: number;
}) {
  const j = (pt: Joint) => `${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`;
  return (
    <g transform={flip ? 'scale(-1 1)' : undefined} fill="none" strokeLinecap="round" strokeLinejoin="round">
      {glow > 0.02 && (
        <g stroke={color} strokeWidth={14} opacity={0.22 * glow}>
          <line x1={pose.head[0]} y1={pose.head[1] + 12} x2={pose.neck[0]} y2={pose.neck[1]} />
          <line x1={pose.neck[0]} y1={pose.neck[1]} x2={pose.hip[0]} y2={pose.hip[1]} />
          <polyline points={`${j(pose.neck)} ${j(pose.elbowL)} ${j(pose.handL)}`} />
          <polyline points={`${j(pose.neck)} ${j(pose.elbowR)} ${j(pose.handR)}`} />
          <polyline points={`${j(pose.hip)} ${j(pose.kneeL)} ${j(pose.footL)}`} />
          <polyline points={`${j(pose.hip)} ${j(pose.kneeR)} ${j(pose.footR)}`} />
        </g>
      )}
      <g stroke={color} strokeWidth={6}>
        <circle cx={pose.head[0]} cy={pose.head[1]} r={13} fill="rgba(15,8,28,0.55)" strokeWidth={5} />
        <line x1={pose.head[0]} y1={pose.head[1] + 12} x2={pose.neck[0]} y2={pose.neck[1]} />
        <line x1={pose.neck[0]} y1={pose.neck[1]} x2={pose.hip[0]} y2={pose.hip[1]} />
        <polyline points={`${j(pose.neck)} ${j(pose.elbowL)} ${j(pose.handL)}`} />
        <polyline points={`${j(pose.neck)} ${j(pose.elbowR)} ${j(pose.handR)}`} />
        <polyline points={`${j(pose.hip)} ${j(pose.kneeL)} ${j(pose.footL)}`} />
        <polyline points={`${j(pose.hip)} ${j(pose.kneeR)} ${j(pose.footR)}`} />
      </g>
      {/* expressive eyes so the fight reads on video calls */}
      <g stroke="none" fill={ko ? '#ffb020' : '#ffffff'}>
        {ko ? (
          <>
            <text x={pose.head[0] - 6} y={pose.head[1] + 4} fontSize={10} textAnchor="middle">×</text>
            <text x={pose.head[0] + 6} y={pose.head[1] + 4} fontSize={10} textAnchor="middle">×</text>
          </>
        ) : (
          <>
            <circle cx={pose.head[0] + 4} cy={pose.head[1] - 2} r={1.9} />
            <circle cx={pose.head[0] + 9} cy={pose.head[1] - 2} r={1.9} />
          </>
        )}
      </g>
      {guard > 0.05 && (
        <g transform={`translate(${pose.handL[0] + 26} ${pose.handL[1] - 4})`} opacity={guard}>
          <path d="M -22 -30 Q 0 -48 22 -30 L 18 20 Q 0 36 -18 20 Z" fill="rgba(255,217,61,0.16)" stroke="#ffb020" strokeWidth={2.2} />
          <path d="M -10 -20 L 10 14 M 10 -20 L -10 14" stroke="rgba(255,217,61,0.55)" strokeWidth={1.5} />
        </g>
      )}
      {ko && <text x={-52} y={-34} fontSize={18} stroke="none" fill="#ffb020" transform={flip ? 'scale(-1 1)' : undefined}>✦ ✦</text>}
    </g>
  );
}

type DuelAction = {
  id?: string;
  by?: string;
  kind?: 'punch' | 'kick' | 'block' | 'heal';
  dmg?: number;
  blocked?: boolean;
  miss?: boolean;
  ko?: boolean;
  at?: number;
};
const DUEL_ACTION_MS = 1150;

function actionActive(action: DuelAction | null): boolean {
  if (!action?.kind || typeof action.at !== 'number') return false;
  const elapsed = serverNow() - action.at;
  return elapsed >= -150 && elapsed < DUEL_ACTION_MS;
}

type DuelFrame = {
  pose: StickPose;
  /** Screen-space offset from the fighter's home spot. */
  dx: number;
  glow: number;
  guard: number;
  flash: number;
  heal: number;
  koFall: boolean;
};

function StickmanDuel({ state, myId, partnerId, patch, bump, onAction }: any) {
  const hp = (state.hp as Record<string, number>) ?? {};
  const turn = (state.turn as string | null) ?? myId;
  const guard = (state.guard as Record<string, boolean>) ?? {};
  const healsUsed = (state.healsUsed as Record<string, number>) ?? {};
  const winner = (state.winner as string | null) ?? null;
  const action = (state.action as DuelAction | null) ?? null;
  const opponentId = partnerId ?? 'partner';
  const myHp = hp[myId] ?? 100;
  const theirHp = hp[opponentId] ?? 100;
  const myTurn = turn === myId && !winner && !actionActive(action);
  const last = (state.last as string) ?? 'Two stick legends enter the arena. Loser owes a cuddle.';
  const [clock, setClock] = useState(() => serverNow());

  // One shared rAF loop drives breathing, lunges, knockback and effects on both
  // screens from the same server-clock timeline.
  useEffect(() => {
    let raf = 0;
    let lastPaint = 0;
    const loop = (stamp: number) => {
      if (stamp - lastPaint > 24) {
        lastPaint = stamp;
        setClock(serverNow());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const elapsed = action?.at ? clock - action.at : DUEL_ACTION_MS + 1;
  const active = Boolean(action && action.kind && elapsed >= -150 && elapsed < DUEL_ACTION_MS);
  const t = active ? clamp01(elapsed / DUEL_ACTION_MS) : 1;

  const actorSide: 'left' | 'right' = action?.by === myId ? 'left' : 'right';
  const loserSide: 'left' | 'right' | null = winner ? (winner === myId ? 'right' : 'left') : null;

  const baseIdleL = idlePose(clock, 0);
  const baseIdleR = idlePose(clock, Math.PI * 0.9);

  const buildSide = (side: 'left' | 'right'): DuelFrame => {
    const idle = side === 'left' ? baseIdleL : baseIdleR;
    const home = side === 'left' ? 170 : 470;
    const sign = side === 'left' ? 1 : -1;
    const isActor = side === actorSide;
    const frame: DuelFrame = { pose: idle, dx: 0, glow: 0, guard: 0, flash: 0, heal: 0, koFall: false };

    // Winner/loser pose once the duel has ended (and after any finishing blow finishes animating).
    if (winner && !active) {
      if (side === loserSide) {
        frame.pose = STICK_POSES.ko;
        frame.dx = sign * 26;
        frame.koFall = true;
        return frame;
      }
      const bounce = Math.abs(Math.sin(clock / 260)) * 5;
      frame.pose = lerpPose(idle, STICK_POSES.victory, 0.72 + Math.sin(clock / 220) * 0.08);
      frame.dx = -bounce * 0.6;
      frame.glow = 0.7;
      return frame;
    }

    if (!active || !action?.kind) return frame;

    if (isActor) {
      if (action.kind === 'punch' || action.kind === 'kick') {
        const strikePose = action.kind === 'punch' ? STICK_POSES.punch : STICK_POSES.kick;
        const windPose = action.kind === 'punch' ? PUNCH_WINDUP : KICK_WINDUP;
        const wind = segment(t, 0, 0.22);
        const strike = segment(t, 0.22, 0.48);
        const recoil = segment(t, 0.68, 1);
        let pose = lerpPose(idle, windPose, wind);
        pose = lerpPose(pose, strikePose, strike);
        pose = lerpPose(pose, idle, recoil);
        const lunge = (action.kind === 'punch' ? 56 : 72) * strike * (1 - recoil);
        const back = -10 * wind * (1 - strike);
        frame.pose = pose;
        frame.dx = sign * (lunge + back);
        frame.glow = Math.max(strike * (1 - recoil) * 0.9, 0);
        return frame;
      }
      if (action.kind === 'block') {
        const up = segment(t, 0, 0.24);
        const down = segment(t, 0.74, 1);
        frame.pose = lerpPose(lerpPose(idle, STICK_POSES.block, up), idle, down);
        frame.dx = -sign * 7 * up * (1 - down);
        frame.guard = up * (1 - down);
        frame.glow = frame.guard * 0.5;
        return frame;
      }
      if (action.kind === 'heal') {
        const raise = segment(t, 0, 0.28);
        const lower = segment(t, 0.78, 1);
        const upPose = lerpPose(idle, STICK_POSES.heal, raise);
        frame.pose = lerpPose(upPose, idle, lower);
        frame.heal = raise * (1 - lower);
        frame.glow = frame.heal;
        frame.dx = -sign * 4 * frame.heal;
        return frame;
      }
      return frame;
    }

    // Defender side.
    if (action.kind === 'punch' || action.kind === 'kick') {
      const impactT = 0.46;
      if (t < impactT) {
        // Slight brace while the attack closes in.
        const brace = segment(t, 0.12, impactT);
        if (action.blocked) {
          frame.pose = lerpPose(idle, STICK_POSES.block, brace);
          frame.guard = brace * 0.85;
        } else if (action.miss) {
          frame.pose = lerpPose(idle, STICK_POSES.dodge, brace * 0.9);
          frame.dx = sign * -10 * brace;
        }
        return frame;
      }
      const after = clamp01((t - impactT) / (1 - impactT));
      if (action.miss) {
        const duck = segment(t, 0.42, 0.56);
        const rise = segment(t, 0.72, 1);
        frame.pose = lerpPose(lerpPose(idle, STICK_POSES.dodge, duck), idle, rise);
        frame.dx = sign * -14 * duck * (1 - rise);
        return frame;
      }
      if (action.blocked) {
        const hit = segment(t, impactT, 0.56);
        const recover = segment(t, 0.72, 1);
        frame.pose = lerpPose(lerpPose(idle, STICK_POSES.block, hit), idle, recover);
        frame.guard = hit * (1 - recover) * 0.9;
        frame.dx = sign * 16 * hit * (1 - recover * 0.5);
        frame.flash = hit * (1 - recover) * 0.6;
        return frame;
      }
      const stagger = segment(t, impactT, impactT + 0.14);
      const settle = segment(t, 0.78, 1);
      if (action.ko) {
        const fall = segment(t, 0.54, 0.94);
        frame.pose = lerpPose(lerpPose(idle, STICK_POSES.hurt, stagger), STICK_POSES.ko, fall);
        frame.dx = sign * (26 * stagger + 18 * fall);
        frame.flash = stagger * (1 - fall * 0.5);
        frame.glow = stagger * 0.6;
        frame.koFall = fall > 0.85;
        return frame;
      }
      frame.pose = lerpPose(
        lerpPose(lerpPose(idle, STICK_POSES.hurt, stagger), STICK_POSES.block, action.blocked ? 1 : 0),
        idle,
        settle,
      );
      frame.dx = sign * 26 * stagger * (1 - settle * 0.55);
      frame.flash = stagger * (1 - settle);
      frame.glow = stagger * 0.55 * (1 - settle);
      return frame;
    }

    return frame;
  };

  const left = buildSide('left');
  const right = buildSide('right');

  // Screen shake on a clean hit.
  const impactActive = active && action && (action.kind === 'punch' || action.kind === 'kick') && !action.miss && t >= 0.46;
  const sinceImpact = active ? Math.max(0, t - 0.46) : 1;
  const shakeAmp = impactActive ? Math.max(0, 5.5 * (1 - sinceImpact / 0.22)) : 0;
  const shakeX = Math.sin(clock / 14) * shakeAmp;
  const shakeY = Math.cos(clock / 17) * shakeAmp * 0.7;

  // FX coordinates.
  const actorX = actorSide === 'left' ? 170 + left.dx : 470 + right.dx;
  const targetX = actorSide === 'left' ? 470 + right.dx : 170 + left.dx;
  const forward = actorSide === 'left' ? 1 : -1;
  const hitX = targetX - forward * 12;
  const showStrike = active && (action?.kind === 'punch' || action?.kind === 'kick') && t > 0.18 && t < 0.72;
  const showImpact = active && action && (action.kind === 'punch' || action.kind === 'kick') && !action.miss && t >= 0.46 && t < 0.78;
  const showBlockSpark = active && action && (action.kind === 'punch' || action.kind === 'kick') && action.blocked && !action.miss && t >= 0.46 && t < 0.76;
  const showHeal = active && action?.kind === 'heal' && t > 0.05 && t < 0.9;
  const showDust = active && action && (action.kind === 'punch' || action.kind === 'kick') && !action.miss && (t < 0.56 || t > 0.86);

  const act = (kind: 'punch' | 'kick' | 'block' | 'heal') => {
    if (!myTurn) return;
    const at = serverNow();
    const actionId = `${myId}-${at}-${Math.random().toString(36).slice(2, 7)}`;
    const nextHp: Record<string, number> = { ...hp, [myId]: myHp, [opponentId]: theirHp };
    let nextGuard: Record<string, boolean> = { ...guard };
    let nextAction: DuelAction = { id: actionId, by: myId, kind, at };
    let text = '';
    if (kind === 'block') {
      nextGuard[myId] = true;
      nextGuard[opponentId] = false;
      text = 'Block up! The next hit will sting half as much.';
    } else if (kind === 'heal') {
      const used = healsUsed[myId] ?? 0;
      if (used >= 2) return;
      nextHp[myId] = Math.min(100, myHp + 14);
      nextAction = { ...nextAction, dmg: 0 };
      patch({ hp: nextHp, guard: nextGuard, action: nextAction, healsUsed: { ...healsUsed, [myId]: used + 1 }, turn: partnerId ?? myId, last: `Heal +14 - hearts mended (heal left: ${2 - used - 1}).` });
      onAction('HEART_EMOJI');
      return;
    } else {
      const missed = kind === 'kick' && Math.random() < 0.25;
      let dmg = kind === 'punch' ? 8 + Math.floor(Math.random() * 7) : 12 + Math.floor(Math.random() * 9);
      const blocked = Boolean(guard[opponentId]);
      if (blocked) dmg = Math.max(1, Math.round(dmg / 2));
      nextGuard = { [myId]: false, [opponentId]: false };
      if (missed) {
        text = 'Kick whiffs through the air!';
        nextAction = { ...nextAction, miss: true, dmg: 0, blocked: false };
      } else {
        nextHp[opponentId] = Math.max(0, theirHp - dmg);
        text = blocked ? `Blocked! Only ${dmg} damage.` : `${kind === 'punch' ? 'Punch' : 'Kick'} lands for ${dmg}!`;
        nextAction = { ...nextAction, miss: false, dmg, blocked };
      }
      const ko = (nextHp[opponentId] ?? 100) <= 0;
      if (ko) nextAction = { ...nextAction, ko: true };
      patch({ hp: nextHp, guard: nextGuard, action: nextAction, turn: ko ? null : (partnerId ?? myId), winner: ko ? myId : null, last: ko ? `${text} K.O.!` : text });
      if (ko) bump(2, 0);
      onAction(ko ? 'CUDDLE' : 'TAP');
      return;
    }
    patch({ hp: nextHp, guard: nextGuard, action: nextAction, turn: partnerId ?? myId, last: text });
    onAction('SHY_STICKER');
  };

  const myHealsLeft = Math.max(0, 2 - (healsUsed[myId] ?? 0));
  const sway = Math.sin(clock / 340) * 4;

  return <div className="space-y-3">
    <Prompt label="Stickman Duel" text={winner ? (winner === myId ? 'K.O.! You win the duel (and a cuddle).' : 'K.O.! They win - demand a rematch.') : active ? 'Fight in motion...' : myTurn ? 'Your move, stick legend' : 'Their move...'} />
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.07] via-[#241531]/50 to-transparent p-3">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#ff2d55]/10 to-transparent" aria-hidden="true" />
      <div className="relative mb-1 flex items-center justify-between gap-2 text-xs text-white/60">
        <span>You - {myHp} HP</span>
        <span className="min-w-0 flex-1 truncate text-center text-[11px] text-white/70" aria-live="polite">{last}</span>
        <span>Them - {theirHp} HP</span>
      </div>
      <div className="relative mb-2 flex gap-2">
        <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full rounded-full bg-gradient-to-r from-[#ff2d55] to-[#6db8ff]" animate={{ width: `${myHp}%` }} transition={{ duration: 0.35 }} /></div>
        <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10"><motion.div className="ml-auto h-full rounded-full bg-gradient-to-l from-[#3b82f6] to-[#7dd3fc]" animate={{ width: `${theirHp}%` }} transition={{ duration: 0.35 }} /></div>
      </div>
      <svg viewBox="0 0 640 190" className="relative w-full select-none" role="img" aria-label="Animated stickman duel arena">
        <defs>
          <radialGradient id="duel-spot" cx="50%" cy="80%" r="65%">
            <stop offset="0%" stopColor="rgba(29, 122, 255,0.20)" />
            <stop offset="100%" stopColor="rgba(29, 122, 255,0)" />
          </radialGradient>
          <linearGradient id="duel-ground" x1="0" x2="1">
            <stop offset="0%" stopColor="rgba(255,143,171,0.25)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.3)" />
            <stop offset="100%" stopColor="rgba(127,212,255,0.25)" />
          </linearGradient>
        </defs>
        <ellipse cx={320 + sway} cy={169} rx={270} ry={30} fill="url(#duel-spot)" />
        <line x1={20} y1={152} x2={620} y2={152} stroke="url(#duel-ground)" strokeWidth={3} strokeLinecap="round" />
        <g transform={`translate(${shakeX.toFixed(2)} ${shakeY.toFixed(2)})`}>
          {/* rope / ring posts for arena feel */}
          <line x1={16} y1={88} x2={16} y2={156} stroke="rgba(255,255,255,0.18)" strokeWidth={4} strokeLinecap="round" />
          <line x1={624} y1={88} x2={624} y2={156} stroke="rgba(255,255,255,0.18)" strokeWidth={4} strokeLinecap="round" />
          <line x1={16} y1={100} x2={624} y2={100} stroke="rgba(255,255,255,0.07)" strokeWidth={2} />
          <line x1={16} y1={130} x2={624} y2={130} stroke="rgba(255,255,255,0.07)" strokeWidth={2} />

          {/* strike speed streaks behind the attacking fighter */}
          {showStrike && actorSide && (
            <g opacity={Math.min(1, segment(t, 0.18, 0.28) * (1 - segment(t, 0.58, 0.72))) * 0.85}>
              {[0, 1, 2, 3].map((i) => {
                const x = actorX - forward * (58 + i * 16);
                return (
                  <line
                    key={i}
                    x1={x}
                    y1={74 + i * 13}
                    x2={x - forward * (32 + i * 8)}
                    y2={74 + i * 13}
                    stroke={actorSide === 'left' ? 'rgba(255,143,171,0.65)' : 'rgba(127,212,255,0.65)'}
                    strokeWidth={2.6}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>
          )}

          {/* feet dust on lunge / landing */}
          {showDust && (
            <g opacity={0.55}>
              {[0, 1, 2].map((i) => {
                const p = t < 0.56 ? t / 0.56 : (t - 0.86) / 0.14;
                const baseX = actorSide === 'left' ? 150 : 490;
                const drift = (i - 1) * 18 * p + forward * (i - 1) * 6;
                return (
                  <circle
                    key={i}
                    cx={baseX + drift}
                    cy={149 - p * 10 - i * 2}
                    r={3 + p * 6 + i}
                    fill="rgba(255,255,255,0.35)"
                    opacity={Math.max(0, 1 - p)}
                  />
                );
              })}
            </g>
          )}

          {/* left fighter (you) */}
          <g transform={`translate(${(170 + left.dx).toFixed(2)} 152)`}>
            <StickFigure pose={left.pose} color="#ff9db0" ko={winner ? winner !== myId : left.koFall} glow={left.glow} guard={left.guard} />
            {left.flash > 0.02 && (
              <circle cx={0} cy={-58} r={42} fill="rgba(255,120,140,0.22)" opacity={left.flash} />
            )}
          </g>

          {/* right fighter (them), mirrored to face left */}
          <g transform={`translate(${(470 + right.dx).toFixed(2)} 152)`}>
            <StickFigure pose={right.pose} color="#7FD4FF" flip ko={winner ? winner !== opponentId : right.koFall} glow={right.glow} guard={right.guard} />
            {right.flash > 0.02 && (
              <circle cx={0} cy={-58} r={42} fill="rgba(127,212,255,0.22)" opacity={right.flash} />
            )}
          </g>

          {/* block impact spark */}
          {showBlockSpark && (
            <g transform={`translate(${hitX} 96)`} opacity={segment(t, 0.46, 0.52) * (1 - segment(t, 0.64, 0.76))}>
              <path d="M -18 0 L -6 -4 L -2 -16 L 2 -16 L 6 -4 L 18 0 L 6 4 L 2 16 L -2 16 L -6 4 Z" fill="#ffb020" opacity={0.85} />
              <text x={0} y={-28} fontSize={12} fontWeight={800} fill="#dbeafe" textAnchor="middle">BLOCK</text>
            </g>
          )}

          {/* hit burst + damage number */}
          {showImpact && (
            <g transform={`translate(${hitX} 88)`}>
              <g transform={`scale(${(0.45 + segment(t, 0.46, 0.6) * 0.85).toFixed(2)})`} opacity={1 - segment(t, 0.64, 0.78)}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const a = (Math.PI * 2 * i) / 8 + 0.3;
                  const r1 = 12;
                  const r2 = 30 + i * 0.8;
                  return <line key={i} x1={Math.cos(a) * r1} y1={Math.sin(a) * r1} x2={Math.cos(a) * r2} y2={Math.sin(a) * r2} stroke={i % 2 ? '#ffb020' : '#ff9db0'} strokeWidth={3.2} strokeLinecap="round" />;
                })}
                <circle cx={0} cy={0} r={9} fill="#ffffffC4" opacity={0.9} />
              </g>
              {action?.dmg ? (
                <text
                  x={actorSide === 'left' ? 20 : -20}
                  y={-24 - segment(t, 0.46, 0.78) * 26}
                  fontSize={20}
                  fontWeight={900}
                  fill="#FFE1E9"
                  textAnchor="middle"
                  opacity={1 - segment(t, 0.66, 0.78)}
                >
                  -{action.dmg}
                </text>
              ) : null}
            </g>
          )}
          {active && action && (action.kind === 'punch' || action.kind === 'kick') && action.miss && t >= 0.42 && t < 0.76 && (
            <text x={hitX} y={78} fontSize={18} fontWeight={800} fill="rgba(255,255,255,0.75)" textAnchor="middle" opacity={1 - segment(t, 0.62, 0.76)}>
              MISS
            </text>
          )}

          {/* heal aura */}
          {showHeal && (
            <g transform={`translate(${actorX} 152)`}>
              {[0, 1, 2].map((i) => {
                const p = (t * 1.4 + i * 0.28) % 1;
                return (
                  <circle
                    key={i}
                    cx={Math.sin((i + t * 5) * 2.1) * 18}
                    cy={-22 - p * 96}
                    r={2.5 + p * 4}
                    fill="none"
                    stroke="#7dd3fc"
                    strokeWidth={2}
                    opacity={Math.sin(p * Math.PI) * 0.85}
                  />
                );
              })}
              <ellipse cx={0} cy={-6} rx={38 + Math.sin(clock / 200) * 4} ry={8} fill="rgba(127,255,212,0.16)" />
              <text x={0} y={-116 - Math.sin(clock / 240) * 3} fontSize={17} textAnchor="middle" fill="#7dd3fc" fontWeight={800}>+14</text>
            </g>
          )}

          {/* guard shimmer on a standing block */}
          {active && action?.kind === 'block' && t > 0.15 && t < 0.75 && (
            <g transform={`translate(${actorX + forward * 28} 100)`} opacity={Math.sin(clamp01((t - 0.15) / 0.6) * Math.PI) * 0.8}>
              <ellipse cx={0} cy={0} rx={16} ry={34} fill="rgba(255,217,61,0.12)" stroke="rgba(255,217,61,0.55)" strokeWidth={2} />
            </g>
          )}

          {winner && !active && (
            <g transform="translate(320 46)">
              <motion.g initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
                <rect x={-58} y={-24} width={116} height={36} rx={18} fill="rgba(255,217,61,0.15)" stroke="rgba(255,217,61,0.55)" />
                <text x={0} y={1} textAnchor="middle" fontSize={22} fontWeight={900} fill="#ffb020">K.O.!</text>
              </motion.g>
            </g>
          )}
        </g>
      </svg>
    </div>
    <div className="flex flex-wrap gap-2">
      <SmallBtn tone="primary" onClick={() => act('punch')}>Punch</SmallBtn>
      <SmallBtn tone="primary" onClick={() => act('kick')}>Kick</SmallBtn>
      <SmallBtn onClick={() => act('block')}>Block</SmallBtn>
      <SmallBtn onClick={() => act('heal')}>Heal ({myHealsLeft} left)</SmallBtn>
      <SmallBtn onClick={() => patch({ hp: { [myId]: 100, [opponentId]: 100 }, poses: {}, guard: {}, healsUsed: {}, action: null, turn: myId, winner: null, last: 'Back to full health. Fight!' })}>New duel</SmallBtn>
    </div>
    <p className="text-[11px] text-white/40">Both screens replay the same blows in sync - punch, kick, block or heal (twice per duel). A kick can miss; blocking halves the next hit.</p>
  </div>;
}

type LoveCoupon = { id: string; title: string; detail: string; from: string; redeemedBy?: string; at: number };

function LoveCoupons({ state, myId, patch, onAction }: any) {
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const coupons = (state.coupons as LoveCoupon[]) ?? [];
  const create = () => {
    if (!title.trim()) return;
    patch({ coupons: [...coupons, { id: `${myId}-${serverNow()}`, title: title.trim(), detail: detail.trim(), from: myId, at: serverNow() }] });
    setTitle(''); setDetail('');
    onAction('HEART_EMOJI');
  };
  const redeem = (coupon: LoveCoupon) => {
    patch({ coupons: coupons.map((c) => (c.id === coupon.id ? { ...c, redeemedBy: myId } : c)) });
    onAction('CUDDLE');
  };
  return <div className="space-y-3">
    <Prompt label="Love Coupons" text="Make little promises your partner can redeem anytime — a hug, breakfast in bed, picking the next movie. Gift one, redeem one." />
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Coupon promise" value={title} onChange={setTitle} placeholder="e.g. One long hug, no letting go first" />
      <Field label="Detail (optional)" value={detail} onChange={setDetail} placeholder="Redeemable at 2am, with snacks…" />
    </div>
    <SmallBtn tone="primary" onClick={create}>Gift this coupon 🎟️</SmallBtn>
    <div className="grid gap-2 sm:grid-cols-2">
      {coupons.slice().reverse().map((coupon) => (
        <div key={coupon.id} className={`rounded-2xl border border-dashed p-3 ${coupon.redeemedBy ? 'border-white/15 bg-white/[0.03] opacity-60' : 'border-[#1d7aff]/40 bg-[#1d7aff]/10'}`}>
          <p className="text-[10px] uppercase tracking-wider text-white/45">{coupon.from === myId ? 'For them, from you' : 'For you, from them'}</p>
          <p className="mt-1 font-semibold text-pink-50">🎟️ {coupon.title}</p>
          {coupon.detail && <p className="mt-0.5 text-xs text-white/60">{coupon.detail}</p>}
          {coupon.redeemedBy ? <p className="mt-2 text-xs text-emerald-200/80">Redeemed {coupon.redeemedBy === myId ? 'by you' : 'by them'} ✓</p>
            : coupon.from !== myId && <SmallBtn tone="primary" onClick={() => redeem(coupon)}>Redeem it</SmallBtn>}
        </div>
      ))}
      {coupons.length === 0 && <p className="text-sm text-white/40">No coupons yet — gift the first one above.</p>}
    </div>
  </div>;
}

const CHESS_GLYPHS: Record<string, string> = { wP: '♙', wN: '♘', wB: '♗', wR: '♖', wQ: '♕', wK: '♔', bP: '♟', bN: '♞', bB: '♝', bR: '♜', bQ: '♛', bK: '♚' };

function ChessDuel({ state, myId, partnerId, patch, bump, onAction }: any) {
  const [selected, setSelected] = useState<number | null>(null);
  const board = (state.board as ChessBoard | undefined) ?? initialChessBoard();
  const starter = (state.starter as string | null) ?? firstPlayer(myId, partnerId);
  const turnUser = (state.turnUser as string | null) ?? starter;
  const winner = (state.winner as string | null) ?? null;
  const myColor = starter === myId ? 'w' : 'b';
  const turnColor = turnUser === myId ? myColor : (myColor === 'w' ? 'b' : 'w');
  const status = starter ? chessStatus(board, turnColor) : 'playing';
  const legal = selected !== null && turnUser === myId && !winner ? legalChessMoves(board, selected) : [];
  const clickCell = (idx: number) => {
    if (!starter || winner || turnUser !== myId) return;
    const code = board[idx];
    if (selected !== null && legal.includes(idx)) {
      const next = applyChessMove(board, selected, idx);
      const oppColor = myColor === 'w' ? 'b' : 'w';
      const nextStatus = chessStatus(next, oppColor);
      const isMate = nextStatus === 'checkmate';
      patch({
        board: next,
        starter,
        turnUser: isMate ? null : (partnerId ?? myId),
        winner: isMate ? myId : null,
        lastMove: chessNotation(selected, idx),
      });
      if (isMate) bump(2, 0);
      setSelected(null);
      onAction(isMate ? 'CUDDLE' : 'TAP');
      return;
    }
    if (code && code[0] === myColor) setSelected(idx);
    else setSelected(null);
  };
  return <div className="space-y-3">
    <Prompt label="Chess Duel" text={!starter ? 'Press New game — you play White ♙ and move first. Tap a piece, then a highlighted square.' : winner ? (winner === myId ? 'Checkmate! You win the duel ♛' : 'Checkmate — they win. Rematch?') : status === 'checkmate' ? 'Checkmate!' : status === 'stalemate' ? 'Stalemate — honours shared.' : turnUser === myId ? `Your move (${status === 'check' ? 'you are in check — defend your king!' : myColor === 'w' ? 'White' : 'Black'})` : 'Their move…'} />
    <SmallBtn tone="primary" onClick={() => { patch({ board: initialChessBoard(), starter: myId, turnUser: myId, winner: null, scored: false, lastMove: '' }); setSelected(null); }}>New game</SmallBtn>
    <div className="grid max-w-[420px] grid-cols-8 gap-0.5 rounded-2xl border border-white/10 bg-black/30 p-2">
      {board.map((code, i) => {
        const x = i % 8;
        const y = Math.floor(i / 8);
        const isTarget = legal.includes(i);
        const isSel = selected === i;
        return (
          <button key={i} type="button" onClick={() => clickCell(i)} aria-label={`Square ${'abcdefgh'[x]}${8 - y}`} className={`grid aspect-square place-items-center rounded-md text-2xl leading-none transition sm:text-3xl ${isSel ? 'bg-[#1d7aff]/40' : isTarget ? 'bg-emerald-300/25 hover:bg-emerald-300/40' : (x + y) % 2 ? 'bg-white/[0.07]' : 'bg-white/[0.02]'}`}>
            {code ? <span className={code[0] === 'b' ? 'text-[#1c1426] drop-shadow-[0_0_2px_rgba(255,255,255,0.65)]' : 'text-[#ffffff]'}>{CHESS_GLYPHS[code]}</span> : isTarget ? <span className="text-emerald-200/70">·</span> : ''}
          </button>
        );
      })}
    </div>
    <p className="text-xs text-white/45">{state.lastMove ? `Last move: ${String(state.lastMove)}` : 'White moves first.'} · Pawns auto-promote to queens. Castling/en-passant sit this dance out.</p>
  </div>;
}

function Duo2048({ state, patch, bump, onAction }: any) {
  const board = (state.board as number[] | undefined) ?? Array(16).fill(0);
  const score = (state.score as number) ?? 0;
  const started = (state.started as boolean) ?? false;
  const over = started && !has2048Moves(board);
  const won = board.some((v) => v >= 2048);
  const tileClass = (v: number) => v === 0 ? 'bg-white/[0.04] text-transparent' : v <= 4 ? 'bg-[#FFE3EA] text-[#a51d3a]' : v <= 32 ? 'bg-[#ffc2ce] text-[#a51d3a]' : v <= 128 ? 'bg-[#ff9db0] text-white' : v <= 512 ? 'bg-[#1d7aff] text-white' : 'bg-[#1d4ed8] text-white shadow-[0_0_18px_rgba(29, 122, 255,0.55)]';
  const move = (dir: SlideDirection) => {
    if (!started || over) return;
    const result = slide2048(board, dir);
    if (!result.moved) return;
    const nextBoard = spawn2048Tile(result.board, Math.random);
    const milestone = !won && nextBoard.some((v) => v >= 2048);
    patch({ board: nextBoard, score: score + result.gained, started: true });
    if (milestone) bump(2, 2);
    onAction(milestone ? 'CUDDLE' : 'TAP');
  };
  const start = () => {
    let b = Array(16).fill(0);
    b = spawn2048Tile(b, Math.random);
    b = spawn2048Tile(b, Math.random);
    patch({ board: b, score: 0, started: true });
    onAction('TAP');
  };
  return <div className="space-y-3">
    <Prompt label="2048 Duo" text={!started ? 'Press New game, then slide together — either of you can move. Reach 2048 as a team!' : over ? `No moves left — team score ${score}. One more run?` : won ? `2048 reached together! 🎉 Keep going for a higher score (team ${score}).` : `Team score ${score} — slide with the arrows below`} />
    <SmallBtn tone="primary" onClick={start}>New game</SmallBtn>
    <div className="grid max-w-[340px] grid-cols-4 gap-2">
      {board.map((v, i) => <div key={i} className={`grid aspect-square place-items-center rounded-xl text-xl font-extrabold ${tileClass(v)}`}>{v || '·'}</div>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <SmallBtn onClick={() => move('up')}>↑ Up</SmallBtn>
      <SmallBtn onClick={() => move('left')}>← Left</SmallBtn>
      <SmallBtn onClick={() => move('down')}>↓ Down</SmallBtn>
      <SmallBtn onClick={() => move('right')}>Right →</SmallBtn>
    </div>
  </div>;
}

function MinesweeperDuo({ state, myId, partnerId, patch, bump, onAction }: any) {
  const seed = (state.seed as number | null) ?? null;
  const revealed = (state.revealed as number[]) ?? [];
  const flags = (state.flags as number[]) ?? [];
  const blownBy = (state.blownBy as string | null) ?? null;
  const size = 8;
  const mineCount = 10;
  const mines = seed !== null ? minefield(seed, size, mineCount) : new Set<number>();
  const won = seed !== null && revealed.length >= size * size - mineCount && !blownBy;
  const reveal = (idx: number) => {
    if (seed === null || blownBy || won || revealed.includes(idx) || flags.includes(idx)) return;
    if (mines.has(idx)) {
      patch({ blownBy: myId, revealed: [...revealed, idx] });
      bump(0, 1);
      onAction('LAUGH_EMOJI');
      return;
    }
    const fresh = revealRegion(mines, size, idx).filter((c) => !revealed.includes(c));
    const nextRevealed = [...revealed, ...fresh];
    patch({ revealed: nextRevealed });
    onAction(nextRevealed.length >= size * size - mineCount ? 'CUDDLE' : 'TAP');
  };
  const toggleFlag = (idx: number) => {
    if (seed === null || blownBy || won || revealed.includes(idx)) return;
    patch({ flags: flags.includes(idx) ? flags.filter((f) => f !== idx) : [...flags, idx] });
  };
  const numColor = (n: number) => ['text-white/30', 'text-[#7FD4FF]', 'text-emerald-300', 'text-[#ff9db0]', 'text-violet-300', 'text-amber-300', 'text-pink-300', 'text-white', 'text-white'][n] ?? 'text-white';
  return <div className="space-y-3">
    <Prompt label="Minesweeper Duo" text={seed === null ? 'Press New game — 10 mines hide under this 8×8 heart. Numbers count neighbouring mines.' : blownBy ? (blownBy === myId ? 'BOOM — you found a mine! Point to them.' : 'They hit a mine — point to you!') : won ? 'Field cleared together — sharp minds, both of you 💗' : `Revealed ${revealed.length}/${size * size - mineCount} safe cells — take turns, tap a cell to reveal, 🚩 to flag`} />
    <SmallBtn tone="primary" onClick={() => patch({ seed: Math.floor(Math.random() * 1000000), revealed: [], flags: [], blownBy: null, scored: false })}>New game</SmallBtn>
    {seed !== null && (
      <div className="grid max-w-[420px] grid-cols-8 gap-1">
        {Array.from({ length: size * size }, (_, idx) => {
          const isRevealed = revealed.includes(idx);
          const isMine = mines.has(idx);
          const count = neighborMineCount(mines, size, idx);
          return (
            <button
              key={idx}
              type="button"
              disabled={isRevealed || Boolean(blownBy)}
              onClick={() => reveal(idx)}
              onContextMenu={(e) => { e.preventDefault(); toggleFlag(idx); }}
              aria-label={`Cell ${idx + 1}`}
              className={`grid aspect-square place-items-center rounded-lg border text-sm font-bold transition ${isRevealed ? (isMine ? 'border-[#ff2d55]/60 bg-[#ff2d55]/25' : 'border-white/10 bg-white/[0.06]') : 'border-white/15 bg-white/10 hover:bg-white/20'}`}
            >
              {isRevealed ? (isMine ? '💣' : count > 0 ? <span className={numColor(count)}>{count}</span> : '') : flags.includes(idx) ? '🚩' : '·'}
            </button>
          );
        })}
      </div>
    )}
    <p className="text-xs text-white/45">Right-click (or long-press) a cell to plant a flag. Clicking a mine ends the run.</p>
  </div>;
}

// ----------------------------------------------------------------- checkers --
function checkersInitial(): (string | null)[] {
  const board: (string | null)[] = Array(64).fill(null);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if ((x + y) % 2 !== 1) continue;
      if (y < 3) board[y * 8 + x] = 'w';
      if (y > 4) board[y * 8 + x] = 'r';
    }
  }
  return board;
}

function CheckersDuel({ state, myId, partnerId, patch, bump, onAction }: any) {
  const board = (state.board as (string | null)[]) ?? checkersInitial();
  const starter = (state.starter as string | null) ?? firstPlayer(myId, partnerId);
  const turn = (state.turn as string | null) ?? starter;
  const winner = (state.winner as string | null) ?? null;
  const chainFrom = (state.chainFrom as number | null) ?? null;
  const [sel, setSel] = useState<number | null>(null);
  const myColor = starter === myId ? 'r' : 'w';
  const sideOf = (p: string) => p.toLowerCase();
  const colorOfTurn = turn === starter ? 'r' : 'w';
  const isMinePiece = (p: string | null) => Boolean(p && sideOf(p) === myColor);
  const myTurn = Boolean(starter) && !winner && turn === myId;
  const dirsFor = (p: string) => {
    const king = p === p.toUpperCase();
    const ys = king ? [-1, 1] : p === 'r' ? [-1] : [1];
    const out: Array<[number, number]> = [];
    for (const dy of ys) for (const dx of [-1, 1]) out.push([dx, dy]);
    return out;
  };
  const inside = (x: number, y: number) => x >= 0 && x < 8 && y >= 0 && y < 8;
  const capturesFrom = (b: (string | null)[], from: number) => {
    const p = b[from];
    const out: Array<{ to: number; over: number }> = [];
    if (!p) return out;
    const x = from % 8, y = Math.floor(from / 8);
    for (const [dx, dy] of dirsFor(p)) {
      const ox = x + dx, oy = y + dy, tx = x + 2 * dx, ty = y + 2 * dy;
      if (!inside(tx, ty)) continue;
      const over = b[oy * 8 + ox];
      if (over && sideOf(over) !== sideOf(p) && !b[ty * 8 + tx]) out.push({ to: ty * 8 + tx, over: oy * 8 + ox });
    }
    return out;
  };
  const stepsFrom = (b: (string | null)[], from: number) => {
    const p = b[from];
    const out: number[] = [];
    if (!p) return out;
    const x = from % 8, y = Math.floor(from / 8);
    for (const [dx, dy] of dirsFor(p)) {
      const tx = x + dx, ty = y + dy;
      if (inside(tx, ty) && !b[ty * 8 + tx]) out.push(ty * 8 + tx);
    }
    return out;
  };
  const capturesForColor = (b: (string | null)[], color: string) => {
    const moves: Array<{ from: number; to: number; over: number }> = [];
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p || sideOf(p) !== color) continue;
      for (const c of capturesFrom(b, i)) moves.push({ from: i, ...c });
    }
    return moves;
  };
  const hasAnyMove = (b: (string | null)[], color: string) => {
    if (capturesForColor(b, color).length > 0) return true;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (p && sideOf(p) === color && stepsFrom(b, i).length > 0) return true;
    }
    return false;
  };
  const allCaptures = myTurn ? capturesForColor(board, colorOfTurn) : [];
  const mustCapture = allCaptures.length > 0;
  const active = chainFrom ?? sel;
  const myCaptures = active !== null ? capturesFrom(board, active).filter((c) => sideOf(board[active] ?? '') === myColor) : [];
  const mySteps = active !== null && !mustCapture && sideOf(board[active] ?? '') === myColor ? stepsFrom(board, active) : [];
  const destinations = new Set<number>([...myCaptures.map((c) => c.to), ...mySteps]);

  const clickSquare = (idx: number) => {
    if (!starter || winner || !myTurn) return;
    if (chainFrom !== null) {
      if (destinations.has(idx)) playMove(chainFrom, idx);
      return;
    }
    const piece = board[idx];
    if (isMinePiece(piece)) {
      if (mustCapture && !allCaptures.some((c) => c.from === idx)) {
        setSel(idx);
        return;
      }
      setSel(sel === idx ? null : idx);
      return;
    }
    if (sel !== null && destinations.has(idx)) playMove(sel, idx);
  };

  const playMove = (from: number, to: number) => {
    const p = board[from];
    if (!p) return;
    const cap = capturesFrom(board, from).find((c) => c.to === to);
    const next = [...board];
    next[from] = null;
    let moved = p;
    const ty = Math.floor(to / 8);
    if (moved === 'r' && ty === 0) moved = 'R';
    if (moved === 'w' && ty === 7) moved = 'W';
    next[to] = moved;
    if (cap) next[cap.over] = null;
    const further = cap ? capturesFrom(next, to) : [];
    const oppColor = myColor === 'r' ? 'w' : 'r';
    if (further.length > 0) {
      setSel(to);
      patch({ board: next, starter, chainFrom: to, turn: myId });
      onAction('TAP');
      return;
    }
    setSel(null);
    let nextWinner: string | null = null;
    if (!hasAnyMove(next, oppColor)) nextWinner = myId;
    else if (!hasAnyMove(next, myColor)) nextWinner = partnerId ?? null;
    patch({ board: next, starter, chainFrom: null, turn: partnerId ?? myId, winner: nextWinner, scored: false });
    if (nextWinner === myId) onAction('CUDDLE');
    else onAction(cap ? 'LAUGH_EMOJI' : 'TAP');
  };

  const iWon = winner !== null && winner === myId;
  const theyWon = winner !== null && winner !== myId;
  const pieceCount = (color: string) => board.filter((p) => p && sideOf(p) === color).length;
  return <div className="space-y-3">
    <Prompt label="Checkers Duel" text={!starter ? 'Press New game — you play first (red, moving up). Captures are compulsory; reach the far row to crown a king.' : iWon ? 'You win! Claim the point below.' : theyWon ? 'They win this round — rematch?' : chainFrom !== null ? 'Double jump! Keep jumping with the same piece.' : mustCapture ? 'Capture available — you must take it.' : myTurn ? 'Your move — pick a piece, then a highlighted square.' : 'Their move…'} />
    <div className="flex flex-wrap items-center gap-2">
      <SmallBtn tone="primary" onClick={() => { setSel(null); patch({ board: checkersInitial(), starter: myId, turn: myId, winner: null, chainFrom: null, scored: false }); }}>New game</SmallBtn>
      <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/65">🔴 you {pieceCount(myColor)} · ⚪ them {pieceCount(myColor === 'r' ? 'w' : 'r')}</span>
    </div>
    <div className="mx-auto grid max-w-[420px] grid-cols-8 overflow-hidden rounded-2xl border border-white/15">
      {board.map((cell, i) => {
        const x = i % 8, y = Math.floor(i / 8);
        const dark = (x + y) % 2 === 1;
        const selected = active === i && myTurn;
        const isDest = myTurn && destinations.has(i);
        return (
          <button
            key={i}
            type="button"
            onClick={() => clickSquare(i)}
            disabled={!starter}
            aria-label={`Square ${String.fromCharCode(97 + x)}${8 - y}`}
            className={`relative grid aspect-square place-items-center transition ${dark ? 'bg-[#3b1f4a]' : 'bg-[#f3e4ec]/85'} ${selected ? 'ring-2 ring-inset ring-[#ffb020]' : ''} ${isDest ? 'cursor-pointer' : ''}`}
          >
            {isDest && !cell && <span className="absolute h-3.5 w-3.5 rounded-full bg-[#ffb020]/85 shadow-[0_0_10px_rgba(255,217,61,0.8)]" />}
            {isDest && cell && <span className="absolute inset-1 rounded-full ring-2 ring-[#ffb020]" />}
            {cell && (
              <span className={`grid h-[72%] w-[72%] place-items-center rounded-full text-[11px] font-black shadow-md ${sideOf(cell) === 'r' ? 'bg-gradient-to-br from-[#ff6b81] to-[#a8123a] text-white/90' : 'bg-gradient-to-br from-[#fffffffb] to-[#d9c3d1] text-[#6b3550]'}`}>
                {cell === cell.toUpperCase() ? '♛' : ''}
              </span>
            )}
          </button>
        );
      })}
    </div>
    {winner && !state.scored && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(iWon ? 1 : 0, theyWon ? 1 : 0); }}>Claim the point</SmallBtn>}
  </div>;
}

// ------------------------------------------------------------- dots & boxes --
function DotsBoxes({ state, myId, partnerId, patch, bump, onAction }: any) {
  const N = 5; // 5 x 5 dots -> 4 x 4 boxes
  const B = N - 1;
  const h = (state.h as boolean[]) ?? Array(N * B).fill(false);
  const v = (state.v as boolean[]) ?? Array(B * N).fill(false);
  const owner = (state.owner as (string | null)[]) ?? Array(B * B).fill(null);
  const starter = (state.starter as string | null) ?? null;
  const turn = (state.turn as string | null) ?? starter;
  const winner = (state.winner as string | null) ?? null;
  const myTurn = Boolean(starter) && !winner && turn === myId;

  const completedBoxes = (nh: boolean[], nv: boolean[], no: (string | null)[]) => {
    const found: number[] = [];
    for (let by = 0; by < B; by++) {
      for (let bx = 0; bx < B; bx++) {
        const bi = by * B + bx;
        if (no[bi]) continue;
        const sides = { top: nh[by * B + bx], bottom: nh[(by + 1) * B + bx], left: nv[by * N + bx], right: nv[by * N + bx + 1] };
        if (sides.top && sides.bottom && sides.left && sides.right) found.push(bi);
      }
    }
    return found;
  };
  const play = (kind: 'h' | 'v', idx: number) => {
    if (!myTurn) return;
    if (kind === 'h' ? h[idx] : v[idx]) return;
    const nh = kind === 'h' ? h.map((val, i) => (i === idx ? true : val)) : h;
    const nv = kind === 'v' ? v.map((val, i) => (i === idx ? true : val)) : v;
    const done = completedBoxes(nh, nv, owner);
    const no = [...owner];
    for (const bi of done) no[bi] = myId;
    const filled = no.filter(Boolean).length;
    if (filled === B * B) {
      const myCount = no.filter((o) => o === myId).length;
      const theirCount = no.filter((o) => o && o !== myId).length;
      const w = myCount === theirCount ? null : myCount > theirCount ? myId : partnerId ?? null;
      patch({ h: nh, v: nv, owner: no, turn: myId, winner: w ?? 'draw', scored: false });
      onAction(myCount >= theirCount ? 'CUDDLE' : 'TAP');
      return;
    }
    patch({ h: nh, v: nv, owner: no, turn: done.length > 0 ? myId : partnerId ?? myId });
    if (done.length >= 2) onAction('CUDDLE');
    else if (done.length === 1) onAction('HEART_EMOJI');
    else onAction('TAP');
  };

  const myBoxes = owner.filter((o) => o === myId).length;
  const theirBoxes = owner.filter((o) => o && o !== myId).length;
  const drawn = winner === 'draw';
  const iWon = winner === myId;
  const theyWon = Boolean(winner) && !drawn && !iWon;

  const cells: React.ReactNode[] = [];
  for (let gy = 0; gy < N * 2 - 1; gy++) {
    for (let gx = 0; gx < N * 2 - 1; gx++) {
      const y = gy / 2, x = gx / 2;
      if (gy % 2 === 0 && gx % 2 === 0) {
        cells.push(<span key={`${gx}-${gy}`} className="m-auto h-2 w-2 rounded-full bg-white/55" />);
      } else if (gy % 2 === 0 && gx % 2 === 1) {
        const hy = gy / 2, hx = (gx - 1) / 2;
        const hi = hy * B + hx;
        const on = h[hi];
        cells.push(
          <button key={`h${hi}`} type="button" disabled={!starter || on} onClick={() => play('h', hi)} aria-label={`Horizontal line row ${hy + 1} col ${hx + 1}`}
            className="group grid h-full w-full place-items-center disabled:cursor-default">
            <span className={`h-1.5 w-full rounded-full transition ${on ? 'bg-gradient-to-r from-[#ff2d55] to-[#1d7aff] shadow-[0_0_8px_rgba(29, 122, 255,0.6)]' : 'bg-white/[0.12] group-hover:bg-white/35'}`} />
          </button>,
        );
      } else if (gy % 2 === 1 && gx % 2 === 0) {
        const vy = (gy - 1) / 2, vx = gx / 2;
        const vi = vy * N + vx;
        const on = v[vi];
        cells.push(
          <button key={`v${vi}`} type="button" disabled={!starter || on} onClick={() => play('v', vi)} aria-label={`Vertical line row ${vy + 1} col ${vx + 1}`}
            className="group grid h-full w-full place-items-center disabled:cursor-default">
            <span className={`h-full w-1.5 rounded-full transition ${on ? 'bg-gradient-to-b from-[#ff2d55] to-[#1d7aff] shadow-[0_0_8px_rgba(29, 122, 255,0.6)]' : 'bg-white/[0.12] group-hover:bg-white/35'}`} />
          </button>,
        );
      } else {
        const by = (gy - 1) / 2, bx = (gx - 1) / 2;
        const bi = by * B + bx;
        const who = owner[bi];
        const mine = who === myId;
        cells.push(
          <div key={`b${bi}`} className={`grid place-items-center rounded-md text-lg transition ${who ? (mine ? 'bg-[#ff2d55]/35 text-pink-50' : 'bg-[#3b82f6]/30 text-sky-50') : 'bg-white/[0.03]'}`}>
            {who ? (mine ? '💗' : '💙') : ''}
          </div>,
        );
      }
    }
  }

  return <div className="space-y-3">
    <Prompt label="Dots & Boxes" text={!starter ? 'Press New game — take turns drawing lines between dots. Close the fourth side of a box to claim it and earn another turn.' : drawn ? 'Perfectly even — a draw made in heaven.' : iWon ? 'Most boxes — you win! Claim your point.' : theyWon ? 'They claimed the most boxes. Run it back?' : myTurn ? 'Your turn — draw a line. Complete a box to go again!' : 'Their turn…'} />
    <div className="flex flex-wrap items-center gap-2">
      <SmallBtn tone="primary" onClick={() => patch({ h: Array(N * B).fill(false), v: Array(B * N).fill(false), owner: Array(B * B).fill(null), starter: myId, turn: myId, winner: null, scored: false })}>New game</SmallBtn>
      <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/65">💗 you {myBoxes} · 💙 them {theirBoxes}</span>
    </div>
    <div className="mx-auto grid aspect-square w-full max-w-[420px] grid-cols-9 grid-rows-9 gap-0.5 rounded-2xl border border-white/10 bg-black/25 p-3">
      {cells}
    </div>
    {winner && !drawn && !state.scored && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(iWon ? 1 : 0, theyWon ? 1 : 0); }}>Claim the point</SmallBtn>}
  </div>;
}

// ----------------------------------------------------------------- mancala --
const MANCALA_CYCLE = [0, 1, 2, 3, 4, 5, 6, 12, 11, 10, 9, 8, 7, 13];
function mancalaInitial(): number[] {
  // 0-5: south pits · 6: south store · 7-12: north pits · 13: north store
  return [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0];
}

function Mancala({ state, myId, partnerId, patch, bump, onAction }: any) {
  const board = (state.board as number[]) ?? mancalaInitial();
  const starter = (state.starter as string | null) ?? firstPlayer(myId, partnerId);
  const turn = (state.turn as string | null) ?? starter;
  const winner = (state.winner as string | null) ?? null;
  const amSouth = starter === myId;
  const myPits = amSouth ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
  const myStore = amSouth ? 6 : 13;
  const theirStore = amSouth ? 13 : 6;
  const myTurn = Boolean(starter) && !winner && turn === myId;
  const myCount = board[myStore] ?? 0;
  const theirCount = board[theirStore] ?? 0;

  const sow = (pit: number) => {
    if (!myTurn || !myPits.includes(pit) || board[pit] <= 0) return;
    const next = [...board];
    const southTurn = turn === starter;
    const oppStore = southTurn ? 13 : 6;
    const ownStore = southTurn ? 6 : 13;
    let stones = next[pit];
    next[pit] = 0;
    let cycleIdx = MANCALA_CYCLE.indexOf(pit);
    let last = pit;
    while (stones > 0) {
      cycleIdx = (cycleIdx + 1) % MANCALA_CYCLE.length;
      const slot = MANCALA_CYCLE[cycleIdx];
      if (slot === oppStore) continue;
      next[slot] += 1;
      last = slot;
      stones -= 1;
    }
    // Capture: last stone lands in an own pit that was empty before the drop
    // (so it now holds exactly one stone) and the opposite pit is non-empty.
    let captured = false;
    const ownsLastPit = southTurn ? last >= 0 && last <= 5 : last >= 7 && last <= 12;
    if (ownsLastPit && board[last] === 0 && last !== pit) {
      const opposite = 12 - last;
      if (next[opposite] > 0) {
        next[ownStore] += next[last] + next[opposite];
        next[last] = 0;
        next[opposite] = 0;
        captured = true;
      }
    }
    const southEmpty = next.slice(0, 6).every((n) => n === 0);
    const northEmpty = next.slice(7, 13).every((n) => n === 0);
    if (southEmpty || northEmpty) {
      // Sweep remaining stones into their own stores.
      for (let i = 0; i < 6; i++) { next[6] += next[i]; next[i] = 0; }
      for (let i = 7; i < 13; i++) { next[13] += next[i]; next[i] = 0; }
      const southTotal = next[6], northTotal = next[13];
      const w = southTotal === northTotal ? 'draw' : southTotal > northTotal ? starter : partnerId ?? null;
      patch({ board: next, starter, winner: w ?? 'draw', turn: myId, scored: false });
      onAction(w === myId ? 'CUDDLE' : 'TAP');
      return;
    }
    const extraTurn = last === ownStore;
    patch({ board: next, starter, turn: extraTurn ? myId : partnerId ?? myId });
    if (captured) onAction('HEART_EMOJI');
    else if (extraTurn) onAction('TAP');
    else onAction('TAP');
  };

  const drawn = winner === 'draw';
  const iWon = winner === myId;
  const theyWon = Boolean(winner) && !drawn && !iWon;
  const renderPit = (idx: number, mine: boolean) => {
    const stones = board[idx] ?? 0;
    const clickable = mine && myTurn && stones > 0;
    return (
      <button
        key={idx}
        type="button"
        disabled={!clickable}
        onClick={() => sow(idx)}
        aria-label={`${mine ? 'Your' : 'Their'} pit ${idx}`}
        className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-full border px-1 py-1.5 transition ${clickable ? 'border-[#ff9db0]/50 bg-[#ff2d55]/10 hover:bg-[#ff2d55]/20' : 'border-white/10 bg-white/[0.04]'} ${mine ? '' : 'opacity-90'}`}
      >
        <span className="text-base font-extrabold leading-none text-white/90">{stones}</span>
        <span className="flex max-w-full flex-wrap justify-center gap-[2px]" aria-hidden="true">
          {Array.from({ length: Math.min(stones, 8) }, (_, i) => (
            <span key={i} className={`h-1.5 w-1.5 rounded-full ${mine ? 'bg-[#ff9db0]' : 'bg-[#9FC7FF]'}`} />
          ))}
        </span>
      </button>
    );
  };

  return <div className="space-y-3">
    <Prompt label="Mancala Harvest" text={!starter ? 'Press New game — you play the bottom row. Pick one of your pits and sow its stones counter-clockwise. Last stone in your store = free turn; land in an empty pit to capture the opposite stones.' : drawn ? 'Dead even — a draw!' : iWon ? 'Biggest harvest — you win! Claim the point.' : theyWon ? 'They harvested more. Rematch?' : myTurn ? 'Your turn — tap one of your pits (bottom row).' : 'Their turn…'} />
    <div className="flex flex-wrap items-center gap-2">
      <SmallBtn tone="primary" onClick={() => patch({ board: mancalaInitial(), starter: myId, turn: myId, winner: null, scored: false })}>New game</SmallBtn>
      <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/65">🏺 you {myCount} · them {theirCount}</span>
    </div>
    <div className="mx-auto max-w-[520px] rounded-2xl border border-white/10 bg-black/25 p-2.5">
      <div className="flex items-stretch gap-2">
        <div className="grid w-12 flex-none place-items-center rounded-full border border-[#9FC7FF]/30 bg-[#3b82f6]/10">
          <div className="text-center"><p className="text-lg font-extrabold text-sky-100">{board[13] ?? 0}</p><p className="text-[9px] uppercase tracking-wider text-sky-200/60">{amSouth ? 'them' : 'you'}</p></div>
        </div>
        <div className="flex-1 space-y-2">
          <div className="grid grid-cols-6 gap-1.5">{[7, 8, 9, 10, 11, 12].map((idx) => renderPit(idx, myPits.includes(idx)))}</div>
          <div className="h-1" />
          <div className="grid grid-cols-6 gap-1.5">{[0, 1, 2, 3, 4, 5].map((idx) => renderPit(idx, myPits.includes(idx)))}</div>
        </div>
        <div className="grid w-12 flex-none place-items-center rounded-full border border-[#ff9db0]/35 bg-[#ff2d55]/10">
          <div className="text-center"><p className="text-lg font-extrabold text-pink-100">{board[6] ?? 0}</p><p className="text-[9px] uppercase tracking-wider text-pink-200/60">{amSouth ? 'you' : 'them'}</p></div>
        </div>
      </div>
    </div>
    {winner && !drawn && !state.scored && <SmallBtn tone="primary" onClick={() => { patch({ scored: true }); bump(iWon ? 1 : 0, theyWon ? 1 : 0); }}>Claim the point</SmallBtn>}
  </div>;
}

function TapGame({ selected, state, myId, partnerId, onGameAction, onAction }: { selected: string; state: Record<string, unknown>; myId: string; partnerId: string | null; onGameAction: (game: string, action: GameAction, patch?: Record<string, unknown>) => void; onAction: (action: InteractionAction) => void; }) {
  const data = state as { glow?: number; taps?: Record<string, number>; target?: number; winner?: string | null };
  const myTaps = data.taps?.[myId] ?? 0;
  const theirTaps = partnerId ? data.taps?.[partnerId] ?? 0 : 0;
  const target = data.target ?? 20;
  return <div className="space-y-4">
    {selected === 'glow-sync' && <div><div className="h-4 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full bg-gradient-to-r from-[#ff2d55] to-[#6db8ff]" animate={{ width: `${data.glow ?? 0}%` }} /></div><p className="mt-2 text-sm text-white/60">Shared glow: {data.glow ?? 0}%</p></div>}
    {selected === 'heart-link' && <div className="flex items-end gap-2 h-28">{[myTaps, theirTaps].map((v, i) => <div key={i} className="flex-1 flex flex-col items-center gap-1"><motion.div className="w-full rounded-t-xl bg-gradient-to-t from-[#ff2d55] to-[#6db8ff]" animate={{ height: Math.max(8, v * 8) }} /><span className="text-[11px] text-white/50">{i===0?'You':'Them'} · {v}</span></div>)}</div>}
    {selected === 'tap-race' && <div className="space-y-2"><div className="flex justify-between text-xs text-white/60"><span>You {myTaps}/{target}</span><span>Them {theirTaps}/{target}</span></div><div className="h-3 rounded-full bg-white/10 overflow-hidden"><motion.div className="h-full bg-[#ff2d55]" animate={{ width: `${Math.min(100,(myTaps/target)*100)}%` }} /></div>{data.winner && <p className="text-sm text-pink-100">{data.winner === myId ? 'You won! Tiny squeak victory.' : 'They won! Demand a rematch.'}</p>}</div>}
    <div className="flex gap-2"><SmallBtn tone="primary" onClick={() => { onGameAction(selected, 'tap'); onAction(selected === 'heart-link' ? 'HEART_EMOJI' : 'TAP'); }}>{selected === 'heart-link' ? 'Send a heart' : 'Tap!'}</SmallBtn><SmallBtn onClick={() => onGameAction(selected, 'reset')}>Reset</SmallBtn></div>
  </div>;
}
