/** @type {import("next").NextConfig} */
// NEXT_DIST_DIR lets the browser test run its own dev server beside one already running.
module.exports = { reactStrictMode: true, agentRules: false, distDir: process.env.NEXT_DIST_DIR || '.next' };
