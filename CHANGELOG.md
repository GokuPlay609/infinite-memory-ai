# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2024-02-14

### Added
- **Infinite Memory System**
  - SQLite database for persistent message storage
  - Vector store using ONNX runtime for semantic search
  - Full-text search with SQLite FTS5
  - Hybrid retrieval combining vector similarity and keyword search
  - Knowledge graph for entity relationships
  - Importance scoring and decay for memory prioritization

- **Personality Adaptation Engine**
  - Big Five (OCEAN) personality model
  - Additional traits: formality, verbosity, technical depth, humor style
  - Bayesian learning from conversation signals
  - Style instruction generation for responses

- **Proactive Behavior Engine**
  - Time-based triggers (follow-ups)
  - Context-based triggers (task detection)
  - Pattern-based triggers (reminder requests)
  - Action queue with priority management

- **LLM Integration**
  - Groq API support (primary provider)
  - OpenAI API support
  - Anthropic API support
  - Ollama local model support
  - OpenAI-compatible provider support
  - Streaming responses

- **CLI Interface**
  - React-based terminal UI using Ink
  - Message list with scrolling
  - Memory browser with search
  - Settings panel
  - Command palette (`:`)
  - Status bar with statistics

- **Core Features**
  - Conversation management
  - Message threading
  - Entity extraction and tracking
  - Context window building
  - Token counting and budgeting
  - Hierarchical summarization

### Technical Details
- Built with TypeScript and Bun
- 100% type-safe codebase
- Comprehensive test suite (69 tests, 100% pass rate)
- Support for local embeddings (transformers.js)
- Embedding cache for performance

### Security
- Local-first data storage
- No telemetry or tracking
- Secure API key handling via environment variables
- Ability to delete specific memories

## [Unreleased]

### Planned
- Multi-user support
- Cloud sync option
- Plugin system
- Voice input/output
- Web interface
- Mobile companion app
- Agent mode for autonomous tasks
- MCP (Model Context Protocol) integration

---

For older versions, see the [GitHub Releases](https://github.com/GokuPlay609/infinite-memory-ai/releases) page.
