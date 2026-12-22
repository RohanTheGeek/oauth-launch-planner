import type { NextConfig } from "next";

const config: NextConfig = { poweredByHeader: false, serverExternalPackages: ["@anthropic-ai/claude-agent-sdk"] };
export default config;
