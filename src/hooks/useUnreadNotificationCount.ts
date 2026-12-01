import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { NotificationRow } from "@/lib/notifications";

export const useUnreadNotificationCount = (userId?: string) => {
  const { data: count = 0 } = useQuery({
    queryKey: ["notifications", userId],
    enabled: Boolean(userId),
    refetchInterval: 60_000,
    queryFn: async () => {
      // Usa o mesmo cache das 20 notificações recentes do sino. A tabela ainda não está no tipo gerado.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as NotificationRow[];
    },
    select: (rows) => rows.filter((row) => !row.read).length,
  });

  return count;
};
