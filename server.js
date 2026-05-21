import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json());
app.use(express.static(__dirname));

// 加载知识库内容
function loadKnowledge() {
  try {
    const index = JSON.parse(
      readFileSync(join(__dirname, "knowledge", "index.json"), "utf-8"),
    );
    let content = "";
    for (const item of index) {
      const path = join(__dirname, item.path);
      content += `\n---\n${readFileSync(path, "utf-8")}\n`;
    }
    return content.trim();
  } catch {
    return null;
  }
}

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: "https://api.deepseek.com",
});

app.post("/api/ask", async (req, res) => {
  const { question } = req.body;
  if (!question) return res.status(400).json({ error: "请输入问题" });

  const knowledge = loadKnowledge();

  try {
    const response = await client.chat.completions.create({
      model: "deepseek-chat",
      max_tokens: 300,
      messages: [
        {
          role: "system",
          content: `你是一个基于知识库回答问题的助手。

根据下面的知识库内容回答用户问题。规则：
- 回答简洁，直接给答案，不要铺垫
- 知识库能找到就回答，找不到就说"知识库中没有相关答案"
- 不要编造，不要发挥

知识库内容：
${knowledge || "(空)"}`,
        },
        { role: "user", content: question },
      ],
    });

    res.json({ answer: response.choices[0].message.content });
  } catch (err) {
    console.error("API error:", err.message);
    res.status(500).json({ error: "AI 回答失败：" + err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
