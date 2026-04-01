module.exports = [
  {
    name: "eval usage",
    pattern: /eval\(/g,
    severity: "HIGH",
    message: "Avoid eval() — possible RCE"
  },
  {
    name: "hardcoded secret",
    pattern: /(api_key|password)\s*=\s*["']/i,
    severity: "CRITICAL",
    message: "Hardcoded secret detected"
  },
  {
    name: "SQL injection",
    pattern: /SELECT .* \+ .* FROM/i,
    severity: "HIGH",
    message: "Possible SQL Injection"
  }
];
