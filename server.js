require('dotenv').config();
const express = require('express');
const puppeteer = require('puppeteer');
const Anthropic = require('@anthropic-ai/sdk');
const axios = require('axios');
const pdf = require('pdf-parse');

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = process.env.PORT || 3000;
const STUDENT_EMAIL = process.env.STUDENT_EMAIL;
const STUDENT_SECRET = process.env.STUDENT_SECRET;

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ready', timestamp: new Date().toISOString() });
});

// Main quiz endpoint
app.post('/quiz', async (req, res) => {
  try {
    const { email, secret, url } = req.body;

    // Validate JSON
    if (!email || !secret || !url) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Validate secret
    if (secret !== STUDENT_SECRET) {
      return res.status(403).json({ error: 'Invalid secret' });
    }

    // Respond immediately
    res.status(200).json({ status: 'processing', url });

    // Process quiz asynchronously
    solveQuiz(url, email, secret).catch(err => {
      console.error('Quiz solving error:', err);
    });

  } catch (error) {
    console.error('Server error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Quiz solving logic
async function solveQuiz(initialUrl, email, secret) {
  let currentUrl = initialUrl;
  const startTime = Date.now();
  const TIMEOUT = 180000; // 3 minutes

  while (currentUrl && (Date.now() - startTime) < TIMEOUT) {
    try {
      console.log(`Processing: ${currentUrl}`);
      
      const instructions = await fetchQuizInstructions(currentUrl);
      console.log('Instructions:', instructions);

      const answer = await generateAnswer(instructions);
      console.log('Answer:', answer);

      const result = await submitAnswer(instructions.submitUrl, {
        email,
        secret,
        url: currentUrl,
        answer
      });

      console.log('Result:', result);

      if (result.correct && result.url) {
        currentUrl = result.url;
      } else if (!result.correct && result.url) {
        currentUrl = result.url;
      } else {
        break;
      }
    } catch (error) {
      console.error('Error solving quiz:', error);
      break;
    }
  }
}

async function fetchQuizInstructions(url) {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForTimeout(2000);
    
    const content = await page.evaluate(() => document.body.innerText);
    const html = await page.content();
    
    const submitUrlMatch = html.match(/https?:\/\/[^\s"']+\/submit/i);
    const submitUrl = submitUrlMatch ? submitUrlMatch[0] : null;

    const fileLinks = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a[href]'));
      return links.map(a => ({
        text: a.innerText,
        href: a.href
      })).filter(link => 
        link.href.match(/\.(pdf|csv|json|xlsx|txt)$/i)
      );
    });

    return { content, html, submitUrl, fileLinks };
  } finally {
    await browser.close();
  }
}

async function generateAnswer(instructions) {
  const { content, fileLinks } = instructions;
  
  let fileData = null;
  if (fileLinks.length > 0) {
    fileData = await downloadAndProcessFile(fileLinks[0].href);
  }

  const prompt = `You are solving a data analysis quiz. Here are the instructions:

${content}

${fileData ? `File content: ${JSON.stringify(fileData).substring(0, 5000)}` : ''}

Analyze the question and provide the answer in the exact format requested. 
If it asks for a number, return just the number.
If it asks for a string, return just the string.
If it asks for a JSON object, return the JSON object.
Think step by step, then provide your final answer.`;

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 4000,
    messages: [{ role: 'user', content: prompt }]
  });

  const response = message.content[0].text;
  return parseAnswer(response, content);
}

function parseAnswer(response, question) {
  if (question.match(/sum|total|count|average|mean/i)) {
    const numberMatch = response.match(/\b\d+(\.\d+)?\b/);
    if (numberMatch) return parseFloat(numberMatch[0]);
  }

  const jsonMatch = response.match(/\{[^}]+\}/);
  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[0]);
    } catch (e) {}
  }

  if (response.match(/\b(true|false)\b/i)) {
    return response.match(/\btrue\b/i) ? true : false;
  }

  return response.trim();
}

async function downloadAndProcessFile(url) {
  const response = await axios.get(url, { responseType: 'arraybuffer' });
  const buffer = Buffer.from(response.data);

  if (url.endsWith('.pdf')) {
    const data = await pdf(buffer);
    return { type: 'pdf', text: data.text };
  }

  if (url.endsWith('.csv')) {
    const text = buffer.toString('utf-8');
    return { type: 'csv', text };
  }

  if (url.endsWith('.json')) {
    const text = buffer.toString('utf-8');
    return { type: 'json', data: JSON.parse(text) };
  }

  return { type: 'unknown', text: buffer.toString('utf-8') };
}

async function submitAnswer(submitUrl, payload) {
  const response = await axios.post(submitUrl, payload, {
    headers: { 'Content-Type': 'application/json' }
  });
  return response.data;
}

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Email: ${STUDENT_EMAIL}`);
});