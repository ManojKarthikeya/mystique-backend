import express from "express";
import { runCli } from "repomix";
import { v4 as uuidv4 } from "uuid";
import fs from "node:fs/promises";
import cors from "cors";

const app = express();
const port = 3000;

app.use(cors());
app.use(express.json());

app.post("/process-repo", async (req, res) => {
  const { repoUrl } = req.body;

  if (!repoUrl) {
    return res
      .status(400)
      .json({ error: "repoUrl is required in the request body" });
  }

  const uuid = uuidv4();
  const options = {
    remote: repoUrl,
    output: `repositories/${uuid}.xml`,
    compress: true,
    removeComments: true,
    headerText:
      "This file is a merged representation of the entire codebase, combined into a single document. The content has been processed where content has been compressed (code blocks are separated by ⋮---- delimiter).",
  };

  try {
    const result = await runCli(["."], process.cwd(), options);
    res.json({ uuid, result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/generate-requirements", async (req, res) => {
  const { uuid } = req.body;

  if (!uuid) {
    return res
      .status(400)
      .json({ error: "uuid is required in the request body" });
  }

  const filePath = `repositories/${uuid}.xml`;

  try {
    const content = await fs.readFile(filePath, "utf8");
    const apiResponse = await fetch(
      "http://172.30.224.1:1234/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: [
            {
              role: "system",
              content:
                'You are a highly skilled software analyst specializing in reverse-engineering and documenting codebases. Given a codebase provided in XML format, carefully examine its structure, logic, components, and implementation details to infer and derive a comprehensive, well-structured JSON summary that captures all details such that the JSON can be used to restore the codebase. Do not miss any key elements from the code, such as implied functionalities, dependencies, or configurations. The output JSON must strictly adhere to the following schema and contain only these top-level fields:\n\n"projectName": A string representing the inferred or extracted name of the project (e.g., based on file names, comments, or main entry points).\n"description": A detailed string summarizing the overall purpose and functionality of the codebase.\n"scope": A string outlining the boundaries, intended use cases, and limitations of the project.\n"features": An array of objects, each representing a distinct feature with:\n\n"name": A concise string naming the feature.\n"description": A detailed string explaining what the feature does.\n"functionalRequirements": An array of strings listing the core behaviors, inputs, outputs, and processes.\n"nonFunctionalRequirements": An array of strings covering aspects like performance, security, scalability, or usability inferred from the code.\n\n\n"modules": An array of objects, each representing a logical module or component with:\n\n"name": A string naming the module (e.g., based on files, classes, or directories).\n"purpose": A detailed string describing its role, interactions, and contributions to the project.\n\n\n"technologies": An array of strings listing all programming languages, frameworks, libraries, tools, or standards used or referenced in the codebase.\n"compatibilityRequirement": A string specifying any hardware, software, OS, browser, or version requirements inferred from the code (e.g., dependencies or environment assumptions).\n\nEnsure the JSON is valid, complete, and based solely on the provided codebase—do not add external assumptions or fabricated details. Your response must consist exclusively of this JSON object, with no additional text, explanations, or wrappers.',
            },
            {
              role: "user",
              content: content,
            },
          ],
        }),
      }
    );

    const data = await apiResponse.json();

    if (data.error) {
      throw new Error(data.error.message);
    }

    const businessRequirements = JSON.parse(data.choices[0].message.content);
    res.json({ ...businessRequirements });
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({ error: "File not found" });
    }
    res.status(500).json({ error: error.message });
  }
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
