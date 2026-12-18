// Opens the best available map app for the platform.
export function openInMaps(opts: { address?: string | null; lat?: number | null; lng?: number | null; label?: string | null }) {
  const { address, lat, lng, label } = opts;
  const ua = navigator.userAgent;
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(ua);
  const validCoordinates = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  const query = validCoordinates
    ? `${lat},${lng}`
    : address
      ? encodeURIComponent(address)
      : label
        ? encodeURIComponent(label)
        : '';
  if (!query) return;
  const url = isApple
    ? `https://maps.apple.com/?q=${query}${label && validCoordinates ? `&ll=${lat},${lng}` : ''}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
