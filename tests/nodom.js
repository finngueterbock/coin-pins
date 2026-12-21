// Minimal browser globals for the data-only tests (fetch/XHR pruning, no DOM).
// inject.js also sets up its page layers at load time, so they need stubs.
global.Element = class {};
global.Node = { TEXT_NODE: 3 };
global.MutationObserver = class { observe() {} };
global.document = { documentElement: null, head: null, addEventListener() {}, createElement: () => ({ isConnected: false }) };
global.location = { href: 'test', pathname: '/' };
global.addEventListener = () => {};
