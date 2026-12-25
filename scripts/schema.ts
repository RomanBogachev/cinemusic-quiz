import { scenarioV2 } from "../lib/scenarioV2";
import { scenario } from "../lib/scenario";
import { jsonDescription, zodToJsonSchema } from "zod-to-json-schema";
import { writeFileSync } from "node:fs";
writeFileSync(
  "public/templates/quiz-import.v1.0.schema.json",
  JSON.stringify(zodToJsonSchema(scenario, { $refStrategy: "none" }), null, 2) + "\n",
);

writeFileSync(
  "public/templates/quiz-import.v2.0.schema.json",
  JSON.stringify(zodToJsonSchema(scenarioV2, { $refStrategy: "none", postProcess: jsonDescription }), null, 2) + "\n",
);
