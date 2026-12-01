import { useLocalFavorites } from "@/hooks/useLocalFavorites";

export const useCatalogFavorites = () => useLocalFavorites("velo-favorites", "velo:catalog-favorites-changed");
