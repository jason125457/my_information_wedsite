import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  // 2026-12 redesign: the old feed pages became filters of the news section. Kept so bookmarks still work.
  async redirects() {
    return [
      { source: "/digest", destination: "/news?view=digest", permanent: false },
      { source: "/saved", destination: "/news?view=saved", permanent: false },
      { source: "/read-later", destination: "/news?view=read-later", permanent: false },
      { source: "/history", destination: "/news?view=history", permanent: false },
    ];
  },
};

export default nextConfig;
