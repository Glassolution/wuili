import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

const parseFavoriteIds = (raw: string | null) => {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
};

const areSameFavoriteIds = (current: string[], next: string[]) =>
  current.length === next.length && current.every((id, index) => id === next[index]);

export const useLocalFavorites = (storagePrefix: string, changedEvent: string) => {
  const { user } = useAuth();
  const [favoritedIds, setFavoritedIds] = useState<string[]>([]);
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null);

  const favoritesStorageKey = `${storagePrefix}${user?.id ? `-${user.id}` : ""}`;

  const readFavorites = useCallback(() => {
    if (typeof window === "undefined") return [];
    try {
      return parseFavoriteIds(window.localStorage.getItem(favoritesStorageKey));
    } catch {
      return [];
    }
  }, [favoritesStorageKey]);

  useEffect(() => {
    const storedFavorites = readFavorites();
    setFavoritedIds((current) =>
      areSameFavoriteIds(current, storedFavorites) ? current : storedFavorites,
    );
    setHydratedStorageKey(favoritesStorageKey);
  }, [favoritesStorageKey, readFavorites]);

  useEffect(() => {
    if (hydratedStorageKey !== favoritesStorageKey || typeof window === "undefined") return;

    try {
      window.localStorage.setItem(favoritesStorageKey, JSON.stringify(favoritedIds));
      window.dispatchEvent(
        new CustomEvent(changedEvent, {
          detail: { storageKey: favoritesStorageKey },
        }),
      );
    } catch {
      // Armazenamento indisponível: os favoritos continuam valendo em memória.
    }
  }, [changedEvent, favoritedIds, favoritesStorageKey, hydratedStorageKey]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const syncFavorites = (event: Event) => {
      if (event instanceof StorageEvent && event.key !== favoritesStorageKey) return;
      if (event instanceof CustomEvent && event.detail?.storageKey !== favoritesStorageKey) return;

      const storedFavorites = readFavorites();
      setFavoritedIds((current) =>
        areSameFavoriteIds(current, storedFavorites) ? current : storedFavorites,
      );
    };

    window.addEventListener("storage", syncFavorites);
    window.addEventListener(changedEvent, syncFavorites);

    return () => {
      window.removeEventListener("storage", syncFavorites);
      window.removeEventListener(changedEvent, syncFavorites);
    };
  }, [changedEvent, favoritesStorageKey, readFavorites]);

  const toggleFavorite = useCallback((itemId: string) => {
    setFavoritedIds((current) =>
      current.includes(itemId)
        ? current.filter((id) => id !== itemId)
        : [...current, itemId],
    );
  }, []);

  const removeFavorites = useCallback((ids: ReadonlySet<string>) => {
    setFavoritedIds((current) => current.some((id) => ids.has(id)) ? current.filter((id) => !ids.has(id)) : current);
  }, []);

  return {
    favoritedIds: hydratedStorageKey === favoritesStorageKey ? favoritedIds : [],
    removeFavorites,
    toggleFavorite,
  };
};
