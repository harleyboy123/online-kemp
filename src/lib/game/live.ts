import { supabase } from "@/integrations/supabase/client";
import type { Game } from "./rules";
import type { Json } from "@/integrations/supabase/types";
export async function liveAction(
  code: string | null,
  action: string,
  args: Record<string, Json | undefined> = {},
) {
  const clean = Object.fromEntries(
    Object.entries(args).filter(([, v]) => v !== undefined),
  ) as Record<string, Json>;
  const { data, error } = await supabase.rpc("kemps_action", {
    ...(code === null ? {} : { c: code }),
    action,
    args: clean,
  });
  if (error) throw new Error(error.message);
  return data as unknown as Game;
}
