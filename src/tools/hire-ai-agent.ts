/**
 * hire_ai_agent tool
 * Creates an AI Agent from a template.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CognigyClient } from "../cognigy-client.js";
import type { Config } from "../config.js";
import { jsonResult } from "./helpers.js";

const inputSchema = z.object({
  projectId: z.string().describe("The project ID to add the AI Agent to"),
  templateId: z.string().describe("The template ID from list_ai_agent_templates"),
  dryRun: z
    .boolean()
    .default(true)
    .describe("If true (default), validates without executing. Set to false to actually hire the AI Agent."),
});

export function registerHireAiAgent(
  server: McpServer,
  client: CognigyClient,
  _config: Config
): void {
  server.tool(
    "hire_ai_agent",
    "Adds a ready-made AI Agent to a Cognigy.AI project from a template, including its flows and other resources. Runs as an async task: check it with get_task. MUTATING: Set dryRun=false to hire.",
    inputSchema.shape,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async (args) => {
      const { projectId, templateId, dryRun } = inputSchema.parse(args);
      const { templates } = await client.getAiAgentHiringTemplates({});
      const template = templates.find((candidate) => candidate.templateId === templateId);

      if (!template) {
        return jsonResult(
          {
            error: `Unknown templateId: ${templateId}`,
            availableTemplateIds: templates.map((candidate) => candidate.templateId),
          },
          true
        );
      }

      if (dryRun) {
        return jsonResult({
          dryRun: true,
          message: "Validation passed. Set dryRun=false to hire the AI Agent.",
          wouldHire: { projectId, templateId, name: template.aiAgentName },
        });
      }

      // The API returns a task, but the client types the result as empty
      const task = (await client.hireAiAgent({ projectId, templateId })) as {
        _id?: string;
        status?: string;
      };

      return jsonResult({
        started: true,
        templateId,
        taskId: task._id,
        status: task.status,
        note: "Hiring runs in the background. Use get_task to check progress, then list_ai_agents.",
      });
    }
  );
}
