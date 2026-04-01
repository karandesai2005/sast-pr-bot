const fs = require("fs");
const { execSync } = require("child_process");
const fetch = require("node-fetch");
const rules = require("../rules/rules");

function getChangedFiles() {
  try {
    const output = execSync("git diff --name-only HEAD~1", {
      encoding: "utf-8"
    });
    return output.split("\n").filter(f => f.endsWith(".js"));
  } catch (err) {
    console.log("Error getting changed files:", err);
    return [];
  }
}

function scanFile(file) {
  const content = fs.readFileSync(file, "utf-8");
  let issues = [];

  rules.forEach(rule => {
    if (rule.pattern.test(content)) {
      issues.push({
        file,
        severity: rule.severity,
        message: rule.message
      });
    }
  });

  return issues;
}

function formatReport(issues) {
  if (issues.length === 0) {
    return "✅ No vulnerabilities found!";
  }

  let report = "## 🚨 SAST Scan Report\n\n";

  issues.forEach(issue => {
    report += \`- **\${issue.severity}**: \${issue.message} in \\\`\${issue.file}\\\`\n\`;
  });

  return report;
}

async function commentOnPR(report) {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const prNumber = process.env.GITHUB_REF.split("/")[2];

  const url = \`https://api.github.com/repos/\${repo}/issues/\${prNumber}/comments\`;

  await fetch(url, {
    method: "POST",
    headers: {
      Authorization: \`token \${token}\`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ body: report })
  });
}

(async () => {
  const files = getChangedFiles();
  let allIssues = [];

  files.forEach(file => {
    const issues = scanFile(file);
    allIssues.push(...issues);
  });

  const report = formatReport(allIssues);
  console.log(report);

  await commentOnPR(report);
})();
