import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePickupNotices } from "@/hooks/use-pickup-notices";

afterEach(() => vi.useRealTimers());

describe("pickup notice stack", () => {
  it("stacks pickups and removes each after exactly five seconds", () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => usePickupNotices());
    act(() => result.current.show("You", 45));
    act(() => vi.advanceTimersByTime(1000));
    act(() => result.current.show("Milo", 7));
    expect(result.current.notices.map((notice) => notice.card)).toEqual([45, 7]);
    act(() => vi.advanceTimersByTime(3999));
    expect(result.current.notices).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.notices.map((notice) => notice.card)).toEqual([7]);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.notices).toEqual([]);
    unmount();
  });
  it("clears notices and pending timers when leaving the round", () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => usePickupNotices());
    act(() => result.current.show("You", 45));
    act(() => result.current.clear());
    expect(result.current.notices).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    unmount();
  });
});