# LLM Analysis Quiz Solver

Automated quiz solver for the LLM Analysis Quiz project.

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create `.env` file with your credentials:
```
PORT=3000
STUDENT_EMAIL=your-email@example.com
STUDENT_SECRET=your-secret
ANTHROPIC_API_KEY=sk-ant-...
```

3. Run the server:
```bash
npm start
```

## Deployment

Deploy to Render, Railway, or Heroku:

### Render
1. Connect GitHub repo
2. Set environment variables
3. Deploy

### Railway
```bash
railway login
railway init
railway up
```

## Testing

Test with demo endpoint:
```bash
curl -X POST http://localhost:3000/quiz \
  -H "Content-Type: application/json" \
  -d '{
    "email": "your-email@example.com",
    "secret": "your-secret",
    "url": "https://tds-llm-analysis.s-anand.net/demo"
  }'
```

## License

MIT