/** Single source of truth for every realtime event name. Shared across server, web, and mobile. */
export const Events = {
  // connection
  IDENTIFY: 'user:identify',
  RESUME: 'user:resume',
  CONNECTED: 'user:connected',
  TIME_SYNC: 'time:sync',

  // rooms
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_JOINED: 'room:joined',
  ROOM_MEMBER_JOINED: 'room:member-joined',
  ROOM_MEMBER_LEFT: 'room:member-left',
  ROOM_ERROR: 'room:error',
  ROOM_ACTIVITY: 'room:activity',
  ROOM_ACTIVITY_UPDATE: 'room:activity:update',

  // chat
  CHAT_SEND: 'chat:send',
  CHAT_NEW: 'chat:new',
  CHAT_DELETE: 'chat:delete',
  CHAT_DELETED: 'chat:deleted',
  CHAT_EDIT: 'chat:edit',
  CHAT_EDITED: 'chat:edited',
  CHAT_SEEN: 'chat:seen',
  CHAT_REACTION_UPDATE: 'chat:reaction:update',
  CHAT_TYPING: 'chat:typing',

  // media + playback sync
  MEDIA_LOAD: 'media:load',
  MEDIA_LOADED: 'media:loaded',
  MOVIE_SYNC: 'movie:sync',
  MOVIE_STATE: 'movie:state',
  MOVIE_REQUEST: 'movie:state:request',
  QUEUE_UPDATE: 'queue:update',
  QUEUE_STATE: 'queue:state',

  // character mirroring
  INTERACTION: 'interaction:trigger',
  CHARACTER_UPDATE: 'character:update',
  CHARACTER_SET: 'character:set',
  CHARACTER_CHANGED: 'character:changed',
  REACTION_SEND: 'reaction:send',
  REACTION_NEW: 'reaction:new',

  // presence
  PRESENCE_HEARTBEAT: 'presence:heartbeat',
  PRESENCE_UPDATE: 'presence:update',
  SNEAK_START: 'sneak:start',
  SNEAK_END: 'sneak:end',

  // shared systems
  GAME_ACTION: 'game:action',
  GAME_STATE: 'game:state',
  WORLD_UPDATE: 'world:update',
  WORLD_STATE: 'world:state',
  TIMELINE_NEW: 'timeline:new',

  // Couple OS waves
  WAVE_UPDATE: 'wave:update',
  WAVE_STATE: 'wave:state',
  WAVE_REQUEST: 'wave:state:request',
  AI_REQUEST: 'ai:request',
  AI_RESPONSE: 'ai:response',
  BIOMETRIC_SAMPLE: 'biometric:sample',
  BIOMETRIC_STATE: 'biometric:state',

  // drawing together
  DRAWING_STROKE: 'drawing:stroke',
  DRAWING_CLEAR: 'drawing:clear',
  DRAWING_STATE: 'drawing:state',

  // shared music
  MUSIC_LOAD: 'music:load',
  MUSIC_SYNC: 'music:sync',
  MUSIC_LYRICS: 'music:lyrics',
  MUSIC_STATE: 'music:state',

  // watch-together invitations
  WATCH_INVITE: 'watch:invite',

  // shared media shelf (imported from YouTube / Spotify / MovieBox / …)
  SHELF_REQUEST: 'shelf:request',
  SHELF_STATE: 'shelf:state',
  SHELF_IMPORT: 'shelf:import',
  SHELF_UPDATE: 'shelf:update',
  SHELF_REMOVE: 'shelf:remove',

  // calls (WebRTC signalling relayed through the room)
  CALL_SIGNAL: 'call:signal',
  CALL_HANGUP: 'call:hangup',

  // couple snaps (co-hosted live camera + filters, relayed through the room)
  SNAP_SIGNAL: 'snap:signal',
  SNAP_SENT: 'snap:sent',

  // live face blendshape sync (partner avatar mirrors your webcam face)
  LIVE_FACE: 'live:face',
} as const;

export type EventType = typeof Events[keyof typeof Events];
