import { useEffect, useRef } from "react";

/**
 * Returns a ref that always holds the latest value, updated after commit.
 * Replaces the `ref.current = value` during-render pattern, which the React
 * Compiler flags and which can tear under concurrent rendering.
 */
export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
