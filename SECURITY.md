# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 1.x.x   | :white_check_mark: |
| < 1.0   | :x:                |

## Reporting a Vulnerability

We take security vulnerabilities seriously. If you discover a security vulnerability in Infinite Memory AI, please report it responsibly.

### How to Report

**Please DO NOT report security vulnerabilities through public GitHub issues.**

Instead, please report them via:

1. **GitHub Security Advisories** (Preferred)
   - Go to the [Security tab](https://github.com/GokuPlay609/infinite-memory-ai/security) of the repository
   - Click "Report a vulnerability"
   - Fill out the form with details

2. **Email**
   - Send an email to the maintainer with details about the vulnerability
   - Include: Description, Steps to reproduce, Potential impact, Suggested fix (if any)

### What to Include

When reporting a vulnerability, please include:

- **Description**: A clear description of the vulnerability
- **Type**: Type of vulnerability (e.g., injection, XSS, data exposure)
- **Affected versions**: Which versions are affected
- **Steps to reproduce**: Detailed steps to reproduce the issue
- **Impact**: What could an attacker do with this vulnerability?
- **Proof of concept**: If available, a minimal example demonstrating the issue
- **Suggested fix**: If you have ideas on how to fix the issue

### Response Timeline

- **Initial Response**: Within 48 hours
- **Triage**: Within 7 days
- **Fix**: Depends on severity, typically within 30 days for critical issues
- **Disclosure**: After fix is released and users have had time to update

### Security Best Practices

When using Infinite Memory AI, please follow these security practices:

1. **API Keys**: Never commit API keys to version control
   - Use environment variables
   - Use `.env` files (add to `.gitignore`)
   - Consider using secret management tools

2. **Data Privacy**: 
   - Your conversation data is stored locally
   - Be aware of what information you share with the AI
   - Use the `:forget` command to delete sensitive messages

3. **Access Control**:
   - Protect your data directory
   - Consider encrypting sensitive data
   - Be cautious when sharing memory exports

4. **Updates**:
   - Keep the application updated
   - Monitor security advisories
   - Review changes in release notes

### Known Security Considerations

1. **Local Storage**: All conversation data is stored in SQLite databases locally. Ensure your system has appropriate access controls.

2. **LLM API Calls**: Messages are sent to external LLM providers. Review each provider's privacy policy.

3. **Memory Export**: Exported data contains all conversations. Handle export files securely.

4. **Embedding Cache**: Embedding cache may contain text snippets. Clear cache if needed.

### Security Features

- Local-first storage (data never leaves your machine except for LLM API calls)
- No telemetry or tracking
- Ability to delete specific messages or all data
- Ability to export and review all stored data

## Security Updates

Security updates will be released as patch versions and announced via:
- GitHub Releases
- Security Advisories
- Commit messages (for minor fixes)
