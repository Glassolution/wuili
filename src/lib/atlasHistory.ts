import { supabase, withFreshSupabaseSession } from "@/integrations/supabase/client";

export type AtlasThreadSummary = {
  id: string;
  title: string;
  updated_at: string;
};

export const atlasThreadsQueryKey = (userId: string | null | undefined) => ["atlas-threads", userId];

export const atlasRecentThreadsQueryKey = (userId: string) => [...atlasThreadsQueryKey(userId), "recent"];

export const atlasMessagesQueryKey = (threadId: string) => ["atlas-messages", threadId];

export async function fetchRecentAtlasThreads(userId: string, signal: AbortSignal): Promise<AtlasThreadSummary[]> {
  const { data, error } = await withFreshSupabaseSession(() =>
    supabase
      .from("atlas_threads")
      .select("id, title, updated_at, atlas_messages!inner(id)")
      .eq("user_id", userId)
      .eq("atlas_messages.role", "assistant")
      .limit(1, { referencedTable: "atlas_messages" })
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(15)
      .abortSignal(signal),
  );

  if (error) throw error;
  return (data ?? []).map(({ id, title, updated_at }) => ({ id, title, updated_at }));
}
