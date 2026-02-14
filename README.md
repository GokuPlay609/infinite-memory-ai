# 🧠 Infinite Memory AI CLI

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![Bun](https://img.shields.io/badge/Bun-Compatible-black.svg)](https://bun.sh/)
[![Tests](https://img.shields.io/badge/Tests-69%20passed-brightgreen.svg)](#testing)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

A production-grade AI CLI with **truly infinite memory** capabilities. Every conversation, every word, every context is permanently stored, indexed, and retrievable. The system auto-adapts personality and exhibits proactive behavior.

## ✨ Features

### 📚 Infinite Memory System
- **Hybrid Storage**: SQLite for structured data + Vector store for semantic search
- **Full-Text Search**: Every word indexed with FTS5
- **Semantic Retrieval**: Vector embeddings for meaning-based search
- **Knowledge Graph**: Entity extraction and relationship tracking
- **Exact Recall**: Find exact phrases, timestamps, and context

### 🎭 Personality Adaptation
- **Big Five Model**: Openness, Conscientiousness, Extraversion, Agreeableness, Neuroticism
- **Style Learning**: Formality, verbosity, technical depth, humor style
- **Bayesian Updates**: Gradual adaptation based on conversation signals
- **Confidence Scoring**: Knows how confident it is about your preferences

### 🚀 Proactive Behavior
- **Follow-ups**: Checks in on previous discussions
- **Reminders**: Time-based and context-aware reminders
- **Suggestions**: Proactively offers relevant information
- **Connection Notices**: Links related topics across conversations

### 🔌 Modular LLM Support
| Provider | Status | Notes |
|----------|--------|-------|
| Groq | ✅ Default | Fast inference, generous free tier |
| OpenAI | ✅ Supported | GPT-4, GPT-3.5-turbo |
| Anthropic | ✅ Supported | Claude models |
| Ollama | ✅ Supported | Run local models |
| Custom | ✅ Supported | Any OpenAI-compatible API |

## 🚀 Quick Start

### Prerequisites
- Node.js >= 18 or Bun >= 1.0
- A Groq API key ([get free key](https://console.groq.com/keys))

### Installation

```bash
# Clone the repository
git clone https://github.com/bhavya/infinite-memory-ai.git
cd infinite-memory-ai

# Install dependencies
bun install

# Set your API key
export GROQ_API_KEY=your_api_key_here

# Run the CLI
bun run dev
```

### Alternative: Using npm

```bash
npm install
npm run build
export GROQ_API_KEY=your_api_key_here
npm run start
```

## 📖 Usage

### Basic Conversation

Just start typing! The AI remembers everything from previous conversations.

```
> Hi, my name is Alex and I love TypeScript.

🤖 Hello Alex! Great to meet you. I'll remember that you're a TypeScript enthusiast.

> What programming language did I say I like?

🤖 You mentioned that you love TypeScript!
```

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Ctrl+C` | Exit |
| `Ctrl+F` | Open Memory Browser |
| `Ctrl+P` | Open Settings |
| `Ctrl+N` | New Conversation |
| `:` | Enter Command Mode |
| `Esc` | Close overlay panels |

### Commands

Press `:` to enter command mode:

| Command | Description |
|---------|-------------|
| `help` | Show available commands |
| `new` | Start a new conversation |
| `stats` | Show memory statistics |
| `search <query>` | Search memories |
| `export` | Export all data to JSON |
| `import <file>` | Import data from JSON |
| `clear` | Clear the screen |
| `personality` | Show personality profile |
| `model <name>` | Switch LLM model |
| `forget <id>` | Delete a message |
| `summary` | Generate conversation summary |
| `quit` | Exit the application |

## ⚙️ Configuration

Configuration is stored in `data/config.json`. Edit it directly or use the settings panel (`Ctrl+P`).

### LLM Configuration

```json
{
  "llm": {
    "provider": "groq",
    "model": "llama-3.3-70b-versatile",
    "max_tokens": 4096,
    "temperature": 0.7,
    "streaming": true
  }
}
```

### Embedding Configuration

```json
{
  "embedding": {
    "provider": "local",
    "model": "Xenova/paraphrase-MiniLM-L3-v2",
    "dimensions": 384,
    "cache_enabled": true
  }
}
```

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────┐
│                  CLI Interface                   │
│              (Ink + React)                       │
└─────────────────────────────────────────────────┘
                      │
┌─────────────────────────────────────────────────┐
│              Conversation Engine                 │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐           │
│  │ Memory  │ │   LLM   │ │Personal-│           │
│  │Retriever│ │ Client  │ │ ity Eng.│           │
│  └─────────┘ └─────────┘ └─────────┘           │
└─────────────────────────────────────────────────┘
                      │
┌─────────────────────────────────────────────────┐
│                 Memory Layer                     │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐           │
│  │ SQLite  │ │ Vector  │ │ Full-   │           │
│  │  Store  │ │  Store  │ │Text Srch│           │
│  └─────────┘ └─────────┘ └─────────┘           │
└─────────────────────────────────────────────────┘
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed documentation.

## 📁 Project Structure

```
infinite-memory-ai/
├── src/
│   ├── cli/           # CLI interface (Ink/React)
│   ├── core/          # Core conversation engine
│   ├── memory/        # Memory storage and retrieval
│   ├── embedding/     # Embedding generation
│   ├── personality/   # Personality adaptation
│   ├── proactive/     # Proactive behavior engine
│   ├── llm/           # LLM provider integrations
│   ├── storage/       # Database layer
│   ├── utils/         # Utilities
│   └── types/         # TypeScript types
├── tests/             # Test files (69 tests)
├── data/              # User data (git-ignored)
└── dist/              # Build output
```

## 🧪 Testing

| Test Suite | Tests | Status |
|------------|-------|--------|
| Comprehensive | 45 | ✅ 100% Pass |
| Stress Tests | 24 | ✅ 100% Pass |

```bash
# Run all tests
bun test

# Run specific test suites
npm run test:comprehensive
npm run test:stress
npm run test:integration
```

## 🔒 Privacy & Security

- **Local-first**: All data stored locally on your machine
- **No telemetry**: We don't track anything
- **You own your data**: Export, import, or delete at any time
- **Secure**: API keys via environment variables only

See [SECURITY.md](SECURITY.md) for our security policy.

## 🤝 Contributing

Contributions are welcome! Please read:

- [CONTRIBUTING.md](CONTRIBUTING.md) - Development guidelines
- [ARCHITECTURE.md](ARCHITECTURE.md) - System architecture

### Development Setup

```bash
# Install dependencies
bun install

# Run in development mode
bun run dev

# Type check
bun run typecheck

# Run tests
bun test
```

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [Groq](https://groq.com/) for fast LLM inference
- [Hugging Face Transformers.js](https://huggingface.co/docs/transformers.js) for local embeddings
- [Ink](https://github.com/vadimdemedes/ink) for the terminal UI framework
- [Better SQLite3](https://github.com/WiseLibs/better-sqlite3) for the database

## 📊 Stats

![GitHub stars](https://img.shields.io/github/stars/bhavya/infinite-memory-ai?style=social)
![GitHub forks](https://img.shields.io/github/forks/bhavya/infinite-memory-ai?style=social)
![GitHub issues](https://img.shields.io/github/issues/bhavya/infinite-memory-ai)

---

<p align="center">
  Made with ❤️ by <a href="https://github.com/bhavya">Bhavya</a>
</p>
