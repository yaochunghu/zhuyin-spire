import { isSliceEnabled } from './slice/flag';

// No top-level await here: with one, the bundler emits a tiny chunk for every
// lazily imported voice clip URL (1,600+ extra files) instead of one shared chunk.
if (isSliceEnabled()) {
  void import('./slice/shell/main');
} else {
  void import('./main');
}
