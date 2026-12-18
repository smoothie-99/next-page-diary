import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 1e8 });
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /sb_secret_[A-Za-z0-9_-]{15,}/,
  /postgres(?:ql)?:\/\/[^\s/]+:[^\s/]+@/,
  /gh[pousr]_[a-zA-Z0-9]{30,}/,
  /github_pat_[A-Za-z0-9_]{35,}/,
  /AKIA[A-Z0-9]{16}/,
  /eyJ[A-Za-z_0-9-]{12,}\.eyJ[A-Za-z_0-9-]{12,}\.[\w-]+/,
];
let count = 0;
function scan(label, text) {
  count++;
  if (patterns.some((p) => p.test(text))) {
    console.error("Review possible secret in", label);
    process.exitCode = 1;
  }
}
for (const f of git("ls-files", "-z").split("\0").filter(Boolean))
  scan(f, readFileSync(f, "utf8"));
for (const f of readdirSync("dist", { recursive: true }))
  if (statSync("dist/" + f).isFile())
    scan(f, readFileSync("dist/" + f, "utf8"));
scan("history", git("log", "--all", "-p", "--no-color"));
console.log(count, "checks including local git history and dist");
