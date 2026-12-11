import solc from "solc";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const files = ["contracts/MandateAccount.sol", "contracts/mocks/Mocks.sol", "contracts/testnet/TestnetRouter.sol", "contracts/testnet/TestnetFactory.sol"];

const sources = {};
for (const f of files) sources[f] = { content: fs.readFileSync(path.join(root, f), "utf8") };

const input = {
  language: "Solidity",
  sources,
  settings: {
    evmVersion: "shanghai",
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};

const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === "error");
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage);
  process.exit(1);
}
for (const w of (out.errors || []).filter((e) => e.severity === "warning")) {
  if (!/This declaration shadows|SPDX/.test(w.message)) console.warn("warn:", w.message);
}

const artifacts = {};
for (const [file, contracts] of Object.entries(out.contracts)) {
  for (const [name, c] of Object.entries(contracts)) {
    artifacts[name] = { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
  }
}

const outDir = path.join(root, "lib", "generated");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "artifacts.json"), JSON.stringify(artifacts, null, 2));
console.log(
  "compiled:",
  Object.keys(artifacts).join(", "),
  "| sizes:",
  Object.entries(artifacts).map(([k, v]) => `${k}=${(v.bytecode.length / 2) | 0}b`).join(" ")
);
