# Contributing to Infinite Memory AI

First off, thank you for considering contributing to Infinite Memory AI! It's people like you that make this project great.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Setup](#development-setup)
- [Project Structure](#project-structure)
- [Coding Standards](#coding-standards)
- [Testing](#testing)
- [Submitting Changes](#submitting-changes)
- [Release Process](#release-process)

## Code of Conduct

This project and everyone participating in it is governed by basic principles of respect and collaboration. By participating, you are expected to:

- Be respectful of differing viewpoints
- Gracefully accept constructive criticism
- Focus on what is best for the community
- Show empathy towards other community members

## Getting Started

### Prerequisites

- **Node.js** >= 18 or **Bun** >= 1.0
- **Git**
- A **Groq API key** (free tier available) or other LLM provider

### Fork and Clone

1. Fork the repository on GitHub
2. Clone your fork locally:
   ```bash
   git clone https://github.com/YOUR_USERNAME/infinite-memory-ai.git
   cd infinite-memory-ai
   ```

## Development Setup

### Using Bun (Recommended)

```bash
# Install Bun if you haven't
curl -fsSL https://bun.sh/install | bash

# Install dependencies
bun install

# Run in development mode
bun run dev

# Run tests
bun test

# Type check
bun run typecheck
```

### Using npm

```bash
# Install dependencies
npm install

# Build the project
npm run build

# Run the CLI
npm run start
```

### Environment Setup

Create a `.env` file:
```env
GROQ_API_KEY=your_api_key_here
```

## Project Structure

```
infinite-memory-ai/
├── src/
│   ├── cli/                 # Terminal UI components (Ink/React)
│   │   ├── app.tsx          # Main application component
│   │   └── components/      # UI components
│   │
│   ├── core/                # Core business logic
│   │   └── conversation-engine.ts
│   │
│   ├── memory/              # Memory and storage systems
│   │   ├── message-store.ts
│   │   ├── vector-store.ts
│   │   └── hybrid-retriever.ts
│   │
│   ├── embedding/           # Embedding generation
│   │   └── embedding-engine.ts
│   │
│   ├── personality/         # Personality adaptation
│   │   └── personality-engine.ts
│   │
│   ├── proactive/           # Proactive behavior
│   │   └── proactive-engine.ts
│   │
│   ├── llm/                 # LLM provider integrations
│   │   ├── llm-client.ts
│   │   └── providers.ts
│   │
│   ├── storage/             # Database layer
│   │   └── database.ts
│   │
│   ├── utils/               # Utility functions
│   │   ├── logger.ts
│   │   ├── tokenizer.ts
│   │   └── config.ts
│   │
│   └── types/               # TypeScript type definitions
│
├── tests/                   # Test files
├── data/                    # User data (git-ignored)
└── dist/                    # Build output (git-ignored)
```

## Coding Standards

### TypeScript

- Use strict TypeScript configuration
- Prefer interfaces over types for object shapes
- Use explicit return types for functions
- Avoid `any` - use `unknown` if type is truly unknown

### Code Style

- Use tabs for indentation (follow existing files)
- Use semicolons
- Use single quotes for strings
- Maximum line length: 100 characters
- Maximum function length: 50 lines
- Maximum file length: 300 lines

### Naming Conventions

- **Files**: `kebab-case.ts` for modules, `PascalCase.tsx` for components
- **Classes**: `PascalCase`
- **Functions**: `camelCase`
- **Constants**: `SCREAMING_SNAKE_CASE`
- **Interfaces**: `PascalCase` (no `I` prefix)

### Comments

- Write self-documenting code
- Add comments for complex logic
- Use JSDoc for public APIs
- Update comments when code changes

## Testing

### Running Tests

```bash
# Run all tests
bun test

# Run specific test file
bun test tests/memory.test.ts

# Run comprehensive tests
npm run test:comprehensive

# Run stress tests
npm run test:stress
```

### Test Guidelines

- Write tests for new features
- Write tests for bug fixes
- Aim for high coverage on critical paths
- Use descriptive test names
- Test edge cases

### Test Categories

1. **Unit Tests**: Test individual functions and classes
2. **Integration Tests**: Test component interactions
3. **Stress Tests**: Test performance and edge cases

## Submitting Changes

### Branch Naming

- `feature/description` - New features
- `fix/description` - Bug fixes
- `docs/description` - Documentation changes
- `refactor/description` - Code refactoring
- `test/description` - Test improvements

### Commit Messages

Follow conventional commits:

```
type(scope): description

[optional body]

[optional footer]
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `security`

Examples:
```
feat(memory): add temporal retrieval
fix(embedding): handle empty string input
docs(readme): update installation instructions
```

### Pull Request Process

1. Create a feature branch from `main`
2. Make your changes
3. Add/update tests
4. Update documentation if needed
5. Run all tests and ensure they pass
6. Submit a pull request

### PR Checklist

- [ ] Code follows project style guidelines
- [ ] All tests pass
- [ ] New tests added for new functionality
- [ ] Documentation updated
- [ ] PR description is clear and complete
- [ ] Linked to relevant issue

## Release Process

1. Version bump in `package.json`
2. Update `CHANGELOG.md`
3. Create git tag
4. Build and publish
5. Create GitHub release

## Getting Help

- **Documentation**: Check the `README.md` and `ARCHITECTURE.md`
- **Issues**: Search existing issues or create a new one
- **Discussions**: Use GitHub Discussions for questions

## Recognition

Contributors are recognized in:
- Git commit history
- Release notes for significant contributions
- README acknowledgments

Thank you for contributing! 🎉
