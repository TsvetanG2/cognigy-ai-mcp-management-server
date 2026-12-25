/**
 * create_ai_agent tool
 * Creates an AI Agent in a project.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { definedOnly, jsonResult } from "./helpers.js";

const inputSchema = z.object({
  projectId: z.string().describe("The project ID to create the AI Agent in"),
  name: z.string().min(1).describe("Name of the AI Agent"),
  description: z.string().max(1000).optional().describe("What the agent is and does (max 1000 characters)"),
  instructions: z
    .string()
    .max(1000)
    .optional()
    .describe("Instructions the agent follows in every job (max 1000 characters)"),
  speakingStyle: z
    .object({
      completeness: z.string().optional().describe("For example 'concise' or 'balanced'"),
      formality: z.string().optional().describe("For example 'formal' or 'balanced'"),
    })
    .optional()
    .describe("How the agent speaks"),
  safetySettings: z
    .object({
      avoidHarmfulContent: z.boolean().optional(),
      avoidUngroundedContent: z.boolean().optional(),
      avoidCopyrightInfringements: z.boolean().optional(),
      preventJailbreakAndManipulation: z.boolean().optional(),
    })
    .optional()
    .describe("Safety settings. All are on by default for new agents."),
  knowledgeReferenceId: z
    .string()
    .optional()
    .describe("Reference ID (UUID) of the knowledge store the agent uses as base knowledge"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually create the AI Agent."),
});

export function registerCreateAiAgent(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "create_ai_agent",
    "Creates a new Cognigy.AI AI Agent with a persona, instructions and safety settings. To start from a ready-made agent instead, use hire_ai_agent. MUTATING: Set dryRun=false to create.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (args) => {
      const { dryRun, projectId, name, speakingStyle, ...optional } = inputSchema.parse(args);
      const agent = {
        projectId,
        name,
        ...definedOnly(optional),
        // The API does not fill in the missing half of a partial speaking style
        ...(speakingStyle
          ? {
              speakingStyle: {
                completeness: "balanced",
                formality: "balanced",
                ...definedOnly(speakingStyle),
              },
            }
          : {}),
      };

      if (dryRun) {
        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to create the AI Agent.",
          wouldCreate: agent,
        });
      }

      // The API accepts partial safety settings, but the client's types do not
      const created = await client.createAiAgent(
        agent as Parameters<CognigyClient["createAiAgent"]>[0]
      );

      return jsonResult({
        created: true,
        aiAgent: { id: created._id, referenceId: created.referenceId, name: created.name },
      });
    }
  );
}
