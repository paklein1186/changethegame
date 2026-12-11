import { defineTool } from "@lovable.dev/mcp-js";
import { INTEGRATION_EXAMPLE, INTEGRATION_FORMAT, INTEGRATION_GUIDE } from "../../integration/format";

export default defineTool({
  name: "describe_integration_format",
  title: "Describe the network integration dossier",
  description:
    "Explain how to bring the signed-in person's learning network or organisation onto changethegame: the dossier format, its rules and an example. Call this before preparing a dossier for find_existing and propose_integration.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.getUserId()) return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    const text = `${INTEGRATION_GUIDE}\n\nExample:\n${JSON.stringify(INTEGRATION_EXAMPLE, null, 2)}`;
    return {
      content: [{ type: "text", text }],
      structuredContent: { format: INTEGRATION_FORMAT, guide: INTEGRATION_GUIDE, example: INTEGRATION_EXAMPLE },
    };
  },
});
