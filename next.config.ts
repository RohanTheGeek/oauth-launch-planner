import type { NextConfig } from "next";

const config: NextConfig = { poweredByHeader: false, agentRules: false, devIndicators: false, serverExternalPackages: ["@anthropic-ai/claude-agent-sdk"] };
export default config;
