# mentedb-demo

Interactive demos for [MenteDB](https://mentedb.com): AI memory in action.

**Live**: [demo.mentedb.com](https://demo.mentedb.com)

## The demos

| Page | What it shows |
| --- | --- |
| `/chat` | One message, two answers: the same model (Amazon Nova Lite on Bedrock) with MenteDB memory and without |
| `/graph` | One shared knowledge graph that grows from what visitors type |
| `/agent-files` | A real AGENTS.md read once, then only the rules that fit a task |
| `/two-people` | Two people and one agent: each has memories of their own, and one fact is shared |
| `/long-conversation` | One conversation of six weeks, answered with MenteDB and without, with tokens, cost and time |

The chat has:

- **4 guided scenarios**, one for each persona and one that starts with an empty memory
- **3 personas** (developer, student, product manager) that come with example memories
- **Free chat** for your own messages
- **Memory activity**: what the agent recalled for an answer, what was saved from it a few
  seconds later, and which older fact a new one replaced

Demo memories are kept for about 3 hours, then removed.

## Architecture

```
demo.mentedb.com
├── /*       S3 + CloudFront (Vite React SPA)
└── /api/*   Lambda Function URL (calls the MenteDB API and Bedrock)
```

- API keys stored in **AWS Secrets Manager** (never in code)
- Rate limiting via DynamoDB (500 requests per hour and IP, 20 for questions about the long conversation)
- Origin-locked to demo.mentedb.com

## Development

```bash
# Frontend
cd frontend && npm install && npm run dev

# Lambda (requires AWS credentials)
cd lambda/demo && npm install && npm run dev
```

The conversation of `/long-conversation` is in `frontend/src/data/longConversation.ts`. After changing
it, load it into MenteDB again and commit the record this writes, from which the chart is drawn:

```bash
cd lambda/demo
MENTEDB_API_URL=... MENTEDB_API_KEY=... npm run load:long -- --measure --fresh
```

`--measure` counts the tokens with the model and needs AWS credentials for Bedrock.

## Security

This is a **public repository**. All secrets are managed via AWS Secrets Manager and are never committed to code. The Lambda validates the Origin header and rate-limits by IP.

## License

Apache 2.0
