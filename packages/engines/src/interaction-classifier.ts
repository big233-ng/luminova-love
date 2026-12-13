import type { InteractionAction } from '@luminova/types';

export interface RawInteraction {
  kind: 'input' | 'keydown' | 'pointer' | 'scroll' | 'gesture' | 'module';
  value?: string;
  previousValue?: string;
  key?: string;
  gesture?: 'swipe' | 'drag' | 'pinch' | 'zoom' | 'longpress' | 'scroll';
  module?: string;
  at?: number;
}

const heartEmojis = ['❤️', '♥', '💕', '💖', '💗', '🥰'];
const laughEmojis = ['😂', '😆', '🤣', '😹'];
const shyEmojis = ['🥺', '😳', '😊', '☺️', '🫣'];

function containsAny(text: string, list: string[]): boolean {
  return list.some((emoji) => text.includes(emoji));
}

interface AttachedElement {
  element: HTMLInputElement | HTMLTextAreaElement;
  onInput: () => void;
  intervalId: number;
  emit: (action: InteractionAction) => void;
}

/**
 * Turns observable UI events into explicit actions.
 * It never guesses feelings — only what the user actually typed or tapped.
 */
export class InteractionTracker {
  private lastInputAt = 0;
  private strokes: number[] = [];
  private lastValue = '';
  private attachedElements: AttachedElement[] = [];

  classify(event: RawInteraction): InteractionAction {
    const at = event.at ?? Date.now();

    if (event.kind === 'keydown' && event.key === 'Backspace') return 'DELETE';

    if (event.kind === 'input') {
      const value = event.value ?? '';
      const previous = event.previousValue ?? this.lastValue;
      const isDeleting = value.length < previous.length;
      const added = isDeleting ? '' : value.slice(previous.length);
      this.lastValue = value;

      if (isDeleting) return 'DELETE';

      if (containsAny(added, heartEmojis)) return 'HEART_EMOJI';
      if (containsAny(added, laughEmojis)) return 'LAUGH_EMOJI';
      if (containsAny(added, shyEmojis)) return 'SHY_EMOJI';

      if (value.length > 0) {
        this.strokes.push(at);
        this.strokes = this.strokes.filter((t) => at - t < 1000);
        this.lastInputAt = at;
        return this.strokes.length > 5 ? 'FAST_TYPING' : 'TEXTING';
      }
    }

    if (event.kind === 'pointer') {
      if (event.gesture === 'longpress') return 'LONG_PRESS';
      return 'TAP';
    }

    if (event.kind === 'scroll') return 'SCROLL';

    if (event.kind === 'gesture') {
      switch (event.gesture) {
        case 'swipe': return 'SWIPE';
        case 'drag': return 'DRAG';
        case 'pinch': return 'PINCH';
        case 'zoom': return 'ZOOM';
        case 'longpress': return 'LONG_PRESS';
        case 'scroll': return 'SCROLL';
        default: return 'TAP';
      }
    }

    if (event.kind === 'module') {
      const map: Record<string, InteractionAction> = {
        music: 'MUSIC_PLAY',
        sleep: 'SLEEP_MODE',
        travel: 'TRAVEL_UPDATE',
        world: 'WORLD_DECORATE',
        game: 'GAME_ACTION',
        investing: 'INVESTING',
        sticker: 'STICKER',
        shy: 'SHY_STICKER',
      };
      return map[event.module ?? ''] ?? 'TAP';
    }

    return 'TAP';
  }

  /** Call while the user is in a text field; returns PAUSE after quiet time. */
  checkPause(now = Date.now(), idleMs = 2000): InteractionAction | null {
    if (this.lastInputAt > 0 && now - this.lastInputAt >= idleMs) {
      this.lastInputAt = 0;
      this.strokes = [];
      return 'PAUSE';
    }
    return null;
  }

  /** Attach to a DOM input element. Returns a detach function. */
  attachInput(
    element: HTMLInputElement | HTMLTextAreaElement,
    emit: (action: InteractionAction) => void,
  ): () => void {
    let previous = element.value;

    const onInput = () => {
      const action = this.classify({
        kind: 'input',
        value: element.value,
        previousValue: previous,
      });
      previous = element.value;
      emit(action);
    };

    const intervalId = window.setInterval(() => {
      const pause = this.checkPause();
      if (pause) emit(pause);
    }, 1000);

    element.addEventListener('input', onInput);
    
    const attached: AttachedElement = { element, onInput, intervalId, emit };
    this.attachedElements.push(attached);

    return () => {
      element.removeEventListener('input', onInput);
      window.clearInterval(intervalId);
      this.attachedElements = this.attachedElements.filter(
        (a) => a.element !== element
      );
    };
  }

  /** Detach all tracked elements. Call this when the component unmounts. */
  detachAll(): void {
    for (const attached of this.attachedElements) {
      attached.element.removeEventListener('input', attached.onInput);
      window.clearInterval(attached.intervalId);
    }
    this.attachedElements = [];
    this.strokes = [];
    this.lastInputAt = 0;
    this.lastValue = '';
  }
}
