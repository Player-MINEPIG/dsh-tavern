// Bundled as source text, evaluated inside QuickJS. No browser handles cross in.
// Build from modules so the lockfile also controls the DOM utilities in QuickJS.
import * as DOM from 'linkedom'
globalThis.__TavernDOM = DOM
