export function isSliceEnabled(search = location.search, storage?: Storage): boolean {
  if (new URLSearchParams(search).get('slice') === '1') return true;
  try {
    const value = (storage ?? localStorage).getItem('zhuyin-spire-slice');
    return value === '1' || value === 'true';
  } catch {
    return false;
  }
}
