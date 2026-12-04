import { isSliceEnabled } from './slice/flag';
// The game is a static import so it is ready as soon as the page loads (a dynamic
// import would run after the load event). Only the slice shell is a lazy chunk.
import './main';

if (isSliceEnabled()) void import('./slice/shell/main');
