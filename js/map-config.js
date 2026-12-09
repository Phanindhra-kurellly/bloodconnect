// Map settings. Change TILE_URL here if you move to another OpenStreetMap-based
// tile provider. tile.openstreetmap.org is a donated service with a usage policy:
// https://operations.osmfoundation.org/policies/tiles/
// It is fine for a small community site, not for heavy traffic, and has no guarantee.
export const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' +
  ' · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Report a map issue</a>';
export const DEFAULT_CENTER = [17.39, 78.49]; // Hyderabad
export const DEFAULT_ZOOM = 7;
export const MAX_ZOOM = 16; // positions are approximate, so street-level zoom is not useful
export const RADIUS_OPTIONS_KM = [5, 10, 25, 50, 100];
