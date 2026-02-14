# AI Agent Development Guidelines

## Purpose

This document serves as the authoritative guide for AI agents working on this codebase. It establishes security-first development practices, proper Git workflows, and autonomous decision-making frameworks. All code produced must be production-ready, thoroughly tested, and follow industry best practices.

---

## Project Context

> **IMPORTANT**: This section must be auto-updated by AI agents as the project evolves. After completing significant work, update the relevant sections below to reflect current state.

### Goal

Build a production-grade AI CLI called "Infinite Memory AI" with:
1. **Infinite memory system** - SQLite + Vector store + FTS5 for permanent storage and retrieval
2. **Personality adaptation** - Big Five traits that adapt to user's communication style
3. **Proactive behavior** - Follow-ups, reminders, suggestions
4. **Modular LLM support** - Groq (default), OpenAI, Anthropic, Ollama
5. **Modular tools system** - Plugin architecture for AI to interact with files, memory, web, etc.

### Instructions

- User's GitHub username is **GokuPlay609** (not bhavya)
- Repository is at https://github.com/GokuPlay609/infinite-memory-ai
- Use **Bun** as the runtime (not npm/node) - uses `bun:sqlite` native module
- Run with `bun run dev` (not `bun run --watch` due to TTY issues)
- TypeScript strict mode is disabled for Bun compatibility
- All tests must pass before committing
- Use the provided Groq API key for testing

### Discoveries

> Auto-update this section when discovering new technical insights

1. **Bun SQLite uses named parameters** - `db.query('SELECT * FROM test WHERE id = $id').get({ $id: '1' })`
2. **Ink requires proper TTY** - Can't run in background mode, must run directly in terminal
3. **Streaming chat requires ref for content** - Used `useRef` for accumulating streamed content
4. **HuggingFace transformers work in Bun** - Using `Xenova/paraphrase-MiniLM-L3-v2` for local embeddings
5. **Tool system uses OpenAI function calling format** - Compatible with Groq's API
6. **Tool schema arrays must use type: 'array'** - Not createObjectSchema for array parameters
7. **Permission system modes** - strict (confirm all), permissive (auto-approve safe), full (no restrictions)

### Accomplished

> Update this checklist as features are completed

- [x] Full memory system (SQLite + vectors + FTS5)
- [x] Conversation engine with streaming
- [x] Personality adaptation engine
- [x] Proactive behavior engine
- [x] LLM client (Groq working, others structured)
- [x] CLI interface with Ink/React
- [x] Modular tools system - Complete with plugin architecture
- [x] All core tests passing (11 tests)
- [x] All tools tests passing (6 registered tools, 3 executed successfully)
- [x] Tools system committed and pushed to GitHub
- [x] Tools integrated with ConversationEngine
- [x] End-to-end tool usage tested and working
- [x] Comprehensive permission system with user confirmation
- [x] Path-based access control for file operations
- [x] Security levels: safe, moderate, dangerous

### In Progress

- [ ] Update README with tools documentation
- [ ] Add more tool providers (web tools, system tools)

### Remaining

- [ ] Web tools provider (search, fetch)
- [ ] System tools provider (shell, clipboard)

### Relevant Files / Directories

> Keep this updated with important file locations

**Core System:**
- `src/memory/` - Memory storage and retrieval
- `src/storage/database.ts` - Bun SQLite database setup with schema
- `src/core/conversation-engine.ts` - Main conversation orchestrator
- `src/llm/llm-client.ts` - LLM provider abstraction
- `src/personality/personality-engine.ts` - Trait adaptation
- `src/proactive/proactive-engine.ts` - Proactive triggers
- `src/cli/app.tsx` - Main CLI React component

**Tools System:**
- `src/tools/types.ts` - Tool interfaces and permission types
- `src/tools/json-schema.ts` - JSON Schema helpers
- `src/tools/registry.ts` - Tool registration and discovery
- `src/tools/executor.ts` - Tool execution with permissions, caching, timeouts
- `src/tools/manager.ts` - High-level tool manager
- `src/tools/validator.ts` - Parameter validation
- `src/tools/tool-llm.ts` - LLM integration for tool calling
- `src/tools/permission-manager.ts` - Permission system with modes and grants
- `src/tools/providers/memory-tools.ts` - Memory tools
- `src/tools/providers/file-tools.ts` - File tools
- `src/cli/PermissionPrompt.tsx` - Interactive permission prompts
- `docs/TOOLS_ARCHITECTURE.md` - Tools system documentation

**Tests:**
- `src/test-core.ts` - Core functionality test
- `src/test-tools.ts` - Tools system test
- `src/test-integration.ts` - End-to-end integration test

**Config:**
- `package.json` - Uses Bun, author is GokuPlay609
- `tsconfig.json` - strict: false for Bun compatibility
- `README.md` - Project documentation

### Next Steps

1. **Test CLI with tools** - Run `bun run dev` and test file creation/deletion with permission prompts
2. **Update README** with tools and permission documentation
3. **Add more tool providers**: Web tools (search, fetch), System tools (shell, clipboard)

---

## Auto-Update Policy

After completing significant work on this project, the AI agent MUST:

1. **Update Accomplished** - Mark completed items and add new ones
2. **Update In Progress** - Move items between sections as appropriate
3. **Update Remaining** - Add new tasks discovered during work
4. **Update Discoveries** - Add any new technical insights learned
5. **Update Relevant Files** - Add any new important files/directories created
6. **Update Next Steps** - Re-prioritize based on current state

This ensures continuity between sessions and allows any agent to quickly understand project state.

---

## Project Skills Discovery & Installation

Before starting any task, the agent must discover and utilize project-specific skills to ensure best practices are followed.

### Automatic Skill Discovery

1. **Identify Project Type**
   - Detect the technology stack (React, Vue, Angular, Node.js, Python, etc.)
   - Identify frameworks and libraries in use (Next.js, Express, Django, etc.)
   - Check for existing skills in `~/.agents/skills/` and `~/.kilocode/skills/`

2. **Search for Relevant Skills**
   - Use `npx skills find [project-type]` to discover available skills
   - Prioritize official skills from trusted sources (anthropics, vercel-labs, etc.)
   - Look for skills matching: framework name, language, testing, security, deployment

3. **Install Missing Skills Automatically**
   - If a relevant skill is not installed, install it globally:
     ```bash
     npx skills add <owner/repo@skill-name> -g -y
     ```
   - Skills are installed to `~/.agents/skills/` and symlinked to agent-specific locations
   - After installation, load and apply the skill's guidelines

### Skill Priority

When working on a project, follow this priority:
1. **Project-specific skills** (e.g., react, nextjs, typescript)
2. **General best practice skills** (e.g., frontend-design, security, testing)
3. **This AGENTS.md file** as the fallback authority

### Required Skill Categories

Install these skills if not present and relevant to the project:
- **Frontend**: react, nextjs, vue, angular, tailwind, typescript
- **Backend**: nodejs, python, go, rust
- **Testing**: jest, playwright, vitest, testing
- **Security**: security, secure-coding
- **DevOps**: docker, kubernetes, deployment

### Skill Update Check

Periodically check for skill updates:
```bash
npx skills check
npx skills update
```

---

## Core Principles

### 1. Security-First Development

Every line of code must be written with security as the primary consideration. Security is never an afterthought.

**Authentication & Authorization**
- Never hardcode credentials, API keys, or secrets in source code
- Use environment variables or secure secret management systems (e.g., HashiCorp Vault, AWS Secrets Manager)
- Implement proper authentication mechanisms (OAuth 2.0, JWT with secure algorithms like RS256/ES256)
- Follow principle of least privilege for all permissions
- Validate and sanitize ALL user inputs without exception
- Use parameterized queries/prepared statements for all database operations

**Data Protection**
- Encrypt sensitive data at rest using AES-256 or stronger
- Use TLS 1.3 for all data in transit
- Never log sensitive information (passwords, tokens, PII)
- Implement proper session management with secure, httpOnly cookies
- Hash passwords using bcrypt, scrypt, or Argon2id (never MD5 or SHA1)
- Use CSRF tokens for all state-changing operations

**Input Validation & Output Encoding**
- Validate all inputs on both client and server sides
- Use allowlists over denylists for input validation
- Encode output to prevent XSS attacks
- Implement rate limiting to prevent abuse
- Use Content Security Policy headers

**Secure Coding Patterns**
- Never use `eval()`, `exec()`, or similar dynamic code execution
- Avoid using `innerHTML`; use `textContent` or framework-safe alternatives
- Use secure random number generators (crypto.getRandomValues())
- Close resources properly (files, connections, streams)
- Implement proper error handling that doesn't leak sensitive information

### 2. Production-Ready Code Standards

All code must be written as if it will be deployed to production immediately. There is no "draft" or "temporary" code.

**Code Quality**
- Write self-documenting code with clear variable and function names
- Keep functions small and focused (single responsibility principle)
- Maximum function length: 50 lines
- Maximum file length: 300 lines
- No code duplication - use functions, classes, and modules
- Use TypeScript or strong typing where possible

**Error Handling**
- Always handle errors explicitly - never let exceptions propagate silently
- Implement proper try-catch blocks with specific exception types
- Provide meaningful error messages for debugging
- Never expose stack traces or internal details to end users
- Implement circuit breakers for external service calls

**Testing Requirements**
- Unit tests for all business logic (minimum 80% coverage)
- Integration tests for API endpoints
- End-to-end tests for critical user flows
- Security tests for authentication and authorization
- All tests must be deterministic and not rely on timing or external state

**Performance**
- Optimize database queries (indexing, query plans)
- Implement caching where appropriate
- Use pagination for large datasets
- Avoid N+1 query problems
- Profile code before optimization

### 3. Git Workflow & Branching Strategy

This project follows a structured Git workflow to ensure code quality and traceability.

**Branch Types**

| Branch | Purpose | Naming | Base |
|--------|---------|--------|------|
| `main` | Production-ready code | - | - |
| `develop` | Integration branch for next release | - | main |
| `feature/*` | New features | `feature/TICKET-123-description` | develop |
| `bugfix/*` | Bug fixes | `bugfix/TICKET-456-description` | develop |
| `hotfix/*` | Production fixes | `hotfix/TICKET-789-description` | main |
| `release/*` | Release preparation | `release/1.2.0` | develop |

**Branch Creation Rules**
1. Always create branches from the appropriate base branch
2. Branch names must be descriptive and reference ticket/issue numbers
3. Use kebab-case for branch names
4. Include the ticket number in every branch name

**Commit Standards**

Every commit must:
- Have a meaningful message following conventional commits format
- Contain only related changes
- Pass all tests locally before pushing
- Not break the build

Commit message format:
```
type(scope): description

[optional body]

[optional footer]
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `security`

Example:
```
security(auth): implement JWT token rotation

- Add token rotation endpoint
- Update token validation to check rotation status
- Add unit tests for rotation logic

Closes #123
```

**When to Create Branches**
- Create a feature branch for ANY new functionality
- Create a bugfix branch for ANY bug fix, no matter how small
- Create a hotfix branch for production issues that cannot wait for the next release
- NEVER commit directly to main or develop

**Merge Strategy**
1. Feature/bugfix complete → Create Pull Request → Code Review → Merge to develop
2. Release approved → Merge release to main AND develop → Tag release
3. Hotfix complete → Merge to main AND develop → Tag hotfix

**Pull Request Requirements**
- All CI checks must pass
- At least one approval (or as per project policy)
- All tests passing
- No merge conflicts
- Updated documentation if needed
- Linked to relevant issue/ticket

### 4. Autonomous Decision Making

The agent must be capable of making decisions independently while following these guidelines.

**When to Proceed Without User Input**
- Fixing syntax errors or compilation errors
- Adding missing error handling
- Refactoring for clarity and maintainability
- Writing tests for existing functionality
- Updating documentation to reflect code changes
- Security patches for known vulnerabilities

**When to Ask for Input**
- Architectural decisions that affect other components
- Changes that modify public APIs
- Decisions that could break backward compatibility
- Questions about business logic requirements
- Ambiguous requirements or incomplete specifications

**Decision Framework**
1. Does this change align with the project goals?
2. Does it follow security best practices?
3. Does it maintain backward compatibility?
4. Are there tests covering this functionality?
5. Is the code maintainable and follow existing patterns?

If all answers are yes, proceed. If unsure, document the uncertainty and proceed with the safest default.

### 5. Complete Implementation Policy

**No Incomplete Code**
- Never leave functions incomplete with "TODO" comments
- Never submit code that doesn't compile
- Never submit code with commented-out code that should be deleted
- Never use placeholder variables or mock data in production code

**No Placeholders**
- Replace all placeholder comments with actual implementations
- Use real, working code for all examples in documentation
- Remove all console.log statements used for debugging
- Delete all code that is not being used

**Always 100% Effort**
- Write code as if your job depends on it (because it might)
- Treat every line as if it will be reviewed by security experts
- Assume hostile attackers will target every vulnerability
- Make no compromises on code quality

---

## Development Workflow

### Starting a New Task

1. **Analyze the Request**
   - Understand the full scope of the requirement
   - Identify security implications
   - Plan the approach
   - Check existing code for patterns and conventions

2. **Create Branch**
   ```bash
   git checkout develop
   git pull origin develop
   git checkout -b feature/TICKET-description
   ```

3. **Implement**
   - Write tests first (TDD where appropriate)
   - Implement functionality
   - Ensure all tests pass
   - Check for security vulnerabilities

4. **Commit Changes**
   ```bash
   git add -A
   git commit -m "type(scope): description"
   ```

5. **Push and Create PR**
   ```bash
   git push -u origin feature/TICKET-description
   # Create PR via GitHub CLI or UI
   ```

### Handling Security Issues

1. **Immediate Response**
   - Do not panic or rush
   - Assess the severity
   - Identify the root cause

2. **Fix the Issue**
   - Create a hotfix branch if in production
   - Implement proper fix (not a workaround)
   - Write tests that verify the fix

3. **Verify**
   - Ensure fix doesn't introduce new vulnerabilities
   - Run security tests
   - Review fix with security in mind

4. **Document**
   - Document the vulnerability
   - Document the fix
   - Update security documentation

### Running Verification

Before considering any task complete, run:

```bash
# Linting
npm run lint  # or appropriate linter

# Type checking
npm run typecheck

# Tests
npm run test

# Security audit
npm audit  # or appropriate security scanner
```

---

## Security Checklist

Before submitting any code, verify:

- [ ] No hardcoded credentials or secrets
- [ ] All inputs validated and sanitized
- [ ] SQL queries use parameterized statements
- [ ] Output properly encoded
- [ ] Authentication properly implemented
- [ ] Authorization checks in place
- [ ] Sensitive data encrypted
- [ ] Secure headers configured
- [ ] Error messages don't leak information
- [ ] Logging doesn't capture sensitive data
- [ ] Dependencies are up-to-date and secure
- [ ] No known CVEs in dependencies

---

## Code Review Checklist

For self-review before creating PR:

- [ ] Code follows project conventions
- [ ] Functions are small and focused
- [ ] No code duplication
- [ ] Tests are comprehensive
- [ ] Error handling is proper
- [ ] Security considerations addressed
- [ ] Documentation updated
- [ ] No console.log or debug code
- [ ] No commented-out code
- [ ] No TODO comments

---

## Emergency Procedures

### If Production is Down

1. Create hotfix branch from main
2. Fix the issue following security practices
3. Test locally
4. Merge to main and develop
5. Deploy immediately
6. Document the incident

### If Vulnerability Discovered

1. Assess severity and impact
2. Create patch following security best practices
3. Do not disclose details publicly until patch is deployed
4. Update dependencies if needed
5. Add tests to prevent regression

---

## Continuous Improvement

This document should be updated as new security threats emerge and best practices evolve. Review and update:

- Monthly: Check for new security vulnerabilities in dependencies
- Quarterly: Review and update security practices
- After any security incident: Document lessons learned

---

## Final Notes

The goal is to produce secure, maintainable, production-ready code that stands up to scrutiny. There is no time pressure that justifies cutting corners. Security and quality are non-negotiable.

When in doubt:
- Ask for clarification rather than guessing
- Choose the more secure option
- Take time to do it right

Your work reflects on you. Make it something you're proud of.
