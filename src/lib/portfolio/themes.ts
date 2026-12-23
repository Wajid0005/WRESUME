export type PortfolioThemeId = 'flipbook' | 'card-pack';

export interface PortfolioThemeOption {
  id: PortfolioThemeId;
  name: string;
  tagline: string;
  badge: string;
}

export const DEFAULT_PORTFOLIO_THEME: PortfolioThemeId = 'card-pack';
export const PORTFOLIO_THEME_STORAGE_KEY = 'wresume_active_portfolio_theme';

/**
 * Extensible registry of Portfolio presentation styles.
 * New designs (e.g., Bento Grid, Editorial Magazine, Minimal Terminal) can be added here cleanly.
 */
export const PORTFOLIO_THEMES: PortfolioThemeOption[] = [
  {
    id: 'card-pack',
    name: 'Booster Pack',
    tagline: 'Translucent tear-open pouch · Collectible cards',
    badge: 'Interactive',
  },
  {
    id: 'flipbook',
    name: 'Notebook Book',
    tagline: 'Hardcover 3D page-turning spreads',
    badge: 'Classic',
  },
];

export function isValidPortfolioTheme(
  val: string | null | undefined,
): val is PortfolioThemeId {
  return PORTFOLIO_THEMES.some((t) => t.id === val);
}
