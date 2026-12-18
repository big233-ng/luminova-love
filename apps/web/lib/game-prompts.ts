/**
 * Shared game prompts.
 *
 * Lives in its own tiny module so RoomClient can read the pictionary prompt
 * without pulling the whole (lazy-loaded) GamesPanel chunk into the room's
 * initial bundle.
 */
export const PICTIONARY_PROMPTS = [
  'first date',
  'long hug',
  'airport reunion',
  'movie night',
  'love letter',
  'slow dance',
  'sunset walk',
  'inside joke',
  'breakfast in bed',
  'starry sky',
  'rainy kiss',
  'shared hoodie',
] as const;
