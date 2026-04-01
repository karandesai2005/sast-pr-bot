const fs = require("fs");
const { execSync } = require("child_process");
const rules = require("../rules/rules");

async function getFetch() {
  if (typeof globalThis.fetch === "function") {
    return globalThis.fetch.bind(globalThis);
  }

  const { default: fetch } = await import("node-fetch");
  return fetch;
}

function getPullRequestEvent() {
  const eventPath = process.env.GITHUB_EVENT_PATH;

  if (!eventPath || !fs.existsSync(eventPath)) {
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(eventPath, "utf-8"));
  } catch (err) {
    console.log("Error reading GitHub event payload:", err);
    return null;
  }
}

function getPullRequestContext() {
  const event = getPullRequestEvent();

  return {
    event,
    prNumber: event?.pull_request?.number,
    baseSha: event?.pull_request?.base?.sha,
    headSha: event?.pull_request?.head?.sha,
    repo: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN
  };
}

async function getChangedFilesFromGitHub() {
  const { repo, token, prNumber } = getPullRequestContext();

  if (!repo || !token || !prNumber) {
    return [];
  }

  const fetch = await getFetch();
  const files = [];
  let page = 1;

  while (true) {
    const url = `https://api.github.com/repos/${repo}/pulls/${prNumber}/files?per_page=100&page=${page}`;
    const response = await fetch(url, {
      headers: {
        Authorization: `token ${token}`,
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Failed to fetch PR files: ${response.status} ${errorBody}`);
    }

    const pageFiles = await response.json();

    if (!Array.isArray(pageFiles) || pageFiles.length === 0) {
      break;
    }

    pageFiles.forEach(file => {
      if (file.filename?.endsWith(".js")) {
        files.push(file.filename);
      }
    });

    if (pageFiles.length < 100) {
      break;
    }

    page += 1;
  }

  return files;
}

async function getChangedFiles() {
  const { baseSha, headSha } = getPullRequestContext();

  try {
    const command = baseSha && headSha
      ? `git diff --name-only ${baseSha} ${headSha}`
      : "git diff --name-only HEAD~1";
    const output = execSync(command, { encoding: "utf-8" });

    return output
      .split("\n")
      .map(file => file.trim())
      .filter(file => file.endsWith(".js"));
  } catch (err) {
    console.log("Error getting changed files:", err);
  }

  try {
    return await getChangedFilesFromGitHub();
  } catch (err) {
    console.log("Error getting changed files from GitHub:", err);
    return [];
  }
}

function scanFile(file) {
  const content = fs.readFileSync(file, "utf-8");
  const issues = [];

  rules.forEach(rule => {
    rule.pattern.lastIndex = 0;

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
    return "No vulnerabilities found!";
  }

  let report = "## SAST Scan Report\n\n";

  issues.forEach(issue => {
    report += `- **${issue.severity}**: ${issue.message} in \`${issue.file}\`\n`;
  });

  return report;
}

async function commentOnPR(report) {
  const { repo, token, prNumber } = getPullRequestContext();

  if (!repo || !token || !prNumber) {
    console.log("Skipping PR comment: missing GitHub Actions pull request context.");
    return;
  }

  const url = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments`;
  const fetch = await getFetch();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `token ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ body: report })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Failed to comment on PR: ${response.status} ${errorBody}`);
  }
}

(async () => {
  const files = await getChangedFiles();
  const allIssues = [];

  files.forEach(file => {
    const issues = scanFile(file);
    allIssues.push(...issues);
  });

  const report = formatReport(allIssues);
  console.log(report);

  await commentOnPR(report);
})();
