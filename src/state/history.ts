export const MAX_HISTORY = 100;

export interface HistoryState<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  readonly maxSize: number;
}

function normalizeMaxSize(maxSize: number): number {
  if (!Number.isFinite(maxSize)) {
    return MAX_HISTORY;
  }
  return Math.max(0, Math.floor(maxSize));
}

/**
 * Creates a bounded immutable undo/redo history initialized with `initial`.
 */
export function createHistory<T>(initial: T, maxSize: number = MAX_HISTORY): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    maxSize: normalizeMaxSize(maxSize),
  };
}

/**
 * Pushes `next` onto history, truncating any redo branch and capping past length to `maxSize`.
 * Returns the existing state reference unchanged when `equals(present, next)` is true.
 */
export function pushHistory<T>(
  state: HistoryState<T>,
  next: T,
  equals: (a: T, b: T) => boolean = Object.is,
): HistoryState<T> {
  if (equals(state.present, next)) {
    return state;
  }

  if (state.maxSize === 0) {
    return {
      past: [],
      present: next,
      future: [],
      maxSize: 0,
    };
  }

  const nextPast =
    state.past.length >= state.maxSize
      ? [...state.past.slice(state.past.length - state.maxSize + 1), state.present]
      : [...state.past, state.present];

  return {
    past: nextPast,
    present: next,
    future: [],
    maxSize: state.maxSize,
  };
}

/**
 * Steps one snapshot backward without mutating `state`.
 */
export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) {
    return state;
  }

  const previous = state.past[state.past.length - 1];
  if (previous === undefined) {
    return state;
  }

  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    maxSize: state.maxSize,
  };
}

/**
 * Steps one snapshot forward without mutating `state`.
 */
export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) {
    return state;
  }

  const next = state.future[0];
  if (next === undefined) {
    return state;
  }

  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    maxSize: state.maxSize,
  };
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
