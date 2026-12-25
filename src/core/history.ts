export const MAX_HISTORY_DEPTH = 50;

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  maxDepth: number;
}

export function createHistory<T>(initial: T, maxDepth = MAX_HISTORY_DEPTH): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    maxDepth: Math.max(1, maxDepth),
  };
}

export function pushHistory<T>(state: HistoryState<T>, next: T): HistoryState<T> {
  const nextPast = [...state.past, state.present];
  const trimmedPast =
    nextPast.length > state.maxDepth
      ? nextPast.slice(nextPast.length - state.maxDepth)
      : nextPast;
  return {
    past: trimmedPast,
    present: next,
    future: [],
    maxDepth: state.maxDepth,
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) {
    return state;
  }
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    maxDepth: state.maxDepth,
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) {
    return state;
  }
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    maxDepth: state.maxDepth,
  };
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
