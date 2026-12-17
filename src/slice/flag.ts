export function isSliceEnabled(search = location.search, storage?: Storage): boolean {
  if (new URLSearchParams(search).get('slice') === '1') return true;
  try {
    const value = (storage ?? localStorage).getItem('zhuyin-spire-slice');
    return value === '1' || value === 'true';
  } catch {
    return false;
  }
}

/** Stage-two flag is independent of, and does not enable, the main slice. */
export function isRyuuSliceEnabled(search = location.search, storage?: Storage): boolean {
  if (new URLSearchParams(search).get('slice.ryuu') === '1') return true;
  try {
    const value = (storage ?? localStorage).getItem('zhuyin-spire-slice-ryuu');
    return value === '1' || value === 'true';
  } catch {
    return false;
  }
}
