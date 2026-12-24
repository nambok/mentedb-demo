# mentedb-demo

Interactive demos for [MenteDB](https://mentedb.com): AI memory in action.

**Live**: [demo.mentedb.com](https://demo.mentedb.com)

## The demos

| Page | What it shows |
| --- | --- |
| `/chat` | One message, two answers: the same model (Amazon Nova Lite on Bedrock) with MenteDB memory and without |
| `/graph` | One shared knowledge graph that grows from what visitors type |
| `/agent-files` | The same task with a whole AGENTS.md and with only the rules that fit, with tokens, cost and time |
| `/two-people` | Two people and one agent: each has memories of their own, and one fact is shared |
| `/long-conversation` | One conversation of six weeks, answered with MenteDB and without, with tokens, cost and time |

The chat sends every message twice: once with what MenteDB recalls, once with the conversation alone.
Three people come with example memories, one starts with none, and each has guided steps. Beside the
answers it shows what was recalled, what was saved a few seconds later, and which older fact a new
one replaced.

Demo memories are kept for about 3 hours, then removed.

## Architecture

```
demo.mentedb.com
├── /*       S3 + CloudFront (Vite React SPA)
└── /api/*   Lambda Function URL (calls the MenteDB API and Bedrock)
```

- API keys stored in **AWS Secrets Manager** (never in code)
- Rate limiting via DynamoDB (500 requests per hour and IP, 30 for agent file comparisons, 30 for judging them,
  20 for questions about the long conversation)
- Origin-locked to demo.mentedb.com

## Development

```bash
# Frontend
cd frontend && npm install && npm run dev

# Lambda (requires AWS credentials)
cd lambda/demo && npm install && npm run dev
```

The conversation of `/long-conversation` is in `frontend/src/data/longConversation.ts`. A scheduled
function (`lambda/demo/loadLong.ts`) loads it into MenteDB and counts the tokens the chart shows. After a
change to the text it forgets the old copy and loads the new one by itself, which takes about an hour.

## Checking the answers

These ask the live demos what the pages suggest, and print each question with what a good answer
holds and the answer that came back. A person reads the result. They need Node 24 and no packages.

```bash
node checks/answers.mjs                 # all: graph, chat, people and files, about 20 minutes
node checks/answers.mjs graph           # or only one of them
node checks/judge.mjs                   # whether the judge of the agent files is reliable
```

The judge compares the two answers of `/agent-files`. The page shows its verdict only when
`SHOW_VERDICT` in `frontend/src/pages/AgentFiles.tsx` is on. `DEMO_URL` sets another address.

## Security

This is a **public repository**. All secrets are managed via AWS Secrets Manager and are never committed to code. The Lambda validates the Origin header and rate-limits by IP.

## License

Apache 2.0
