import { useCallback, useEffect, useRef, useState } from "react";
import { PICKUP_NOTICE_MS } from "@/lib/game/pickups";

export function usePickupNotices() {
  const [notices, setNotices] = useState<{ id: number; name: string; card: number }[]>([]);
  const sequence = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const clear = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    setNotices([]);
  }, []);
  const show = useCallback((name: string, card: number) => {
    const id = ++sequence.current;
    setNotices((current) => [...current, { id, name, card }]);
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      setNotices((current) => current.filter((notice) => notice.id !== id));
    }, PICKUP_NOTICE_MS));
  }, []);
  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach(clearTimeout);
      activeTimers.clear();
    };
  }, []);
  return { notices, show, clear };
}