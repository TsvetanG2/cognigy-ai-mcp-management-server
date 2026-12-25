/**
 * get_ai_agent tool
 * Gets the configuration of an AI Agent.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
  aiAgentId: z.string().describe("The AI Agent ID to retrieve"),
});

export function registerGetAiAgent(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "get_ai_agent",
    "Gets the full configuration of a Cognigy.AI AI Agent: instructions, speaking style, safety settings, voice and knowledge. Use get_ai_agent_jobs to see what the agent does in flows.",
    inputSchema.shape,
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    async (args) => {
      const { aiAgentId } = inputSchema.parse(args);
      const agent = await client.readAiAgent({ aiAgentId });

      return jsonResult({
        id: agent._id,
        referenceId: agent.referenceId,
        name: agent.name,
        description: agent.description,
        instructions: agent.instructions,
        speakingStyle: agent.speakingStyle,
        safetySettings: agent.safetySettings,
        knowledgeReferenceId: agent.knowledgeReferenceId,
        contactProfilesOption: agent.contactProfilesOption,
        contactProfilesSelected: agent.contactProfilesSelected,
        enableAutoLanguageDetection: agent.enableAutoLanguageDetection,
        enableVoiceConfigs: agent.enableVoiceConfigs,
        voiceConfigs: agent.enableVoiceConfigs ? agent.voiceConfigs : undefined,
        createdAt: agent.createdAt,
        lastChanged: agent.lastChanged,
      });
    }
  );
}
