import { readFileSync, writeFileSync } from "node:fs";

const docs = [
  ["README.md", "README"],
  ["AGENTS.md", "AGENTS.md"],
  ["TESTING.md", "Testing"],
  ["DEMO_SCRIPT.md", "Demo script"],
  ["SUBMISSION.md", "Submission pack"],
];

const header = `# Mandate - full documentation

> Onchain mandate account for AI agents trading tokenized stocks on Base. Testnet-only reference implementation.

Source: https://github.com/itzebe/mandate
Live: https://mandate-smoky.vercel.app
`;

const body = docs
  .map(([file, title]) => `\n\n---\n\n# ${title}\n\n${readFileSync(file, "utf8")}`)
  .join("");

writeFileSync("public/llms-full.txt", header + body);
console.log("wrote public/llms-full.txt");
