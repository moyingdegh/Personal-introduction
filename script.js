const navLinks = document.querySelectorAll(".site-nav a");

for (const link of navLinks) {
  link.addEventListener("click", (event) => {
    const targetId = link.getAttribute("href");
    if (targetId.startsWith("#")) {
      event.preventDefault();
      document.querySelector(targetId)?.scrollIntoView({ behavior: "smooth" });
    }
  });
}

const chatbotToggle = document.getElementById("chatbot-toggle");
const chatbotClose = document.getElementById("chatbot-close");
const chatbotPanel = document.getElementById("chatbot-panel");
const chatbotForm = document.getElementById("chatbot-form");
const chatbotInput = document.getElementById("chatbot-input");
const chatbotMessages = document.getElementById("chatbot-messages");

const knowledgeIndexUrl = "knowledge/index.json";
const isFileProtocol = window.location.protocol === "file:";
let knowledgeDocs = [];
let knowledgeLoaded = false;
let knowledgeLoadAttempted = false;

chatbotToggle?.addEventListener("click", async () => {
  chatbotPanel.classList.remove("hidden");
  chatbotPanel.setAttribute("aria-hidden", "false");
  chatbotInput.focus();

  if (!knowledgeLoaded && !knowledgeLoadAttempted) {
    await initializeKnowledge();
  }
});

chatbotClose?.addEventListener("click", () => {
  chatbotPanel.classList.add("hidden");
  chatbotPanel.setAttribute("aria-hidden", "true");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !chatbotPanel.classList.contains("hidden")) {
    chatbotPanel.classList.add("hidden");
    chatbotPanel.setAttribute("aria-hidden", "true");
  }
});

chatbotForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = chatbotInput.value.trim();
  if (!question) {
    return;
  }

  appendMessage("user", question);
  chatbotInput.value = "";
  chatbotInput.disabled = true;

  if (!knowledgeLoaded && !knowledgeLoadAttempted) {
    await initializeKnowledge();
  }

  const answer = await findAnswerFromKnowledge(question);
  appendMessage("bot", answer.text, answer.source);
  chatbotInput.disabled = false;
  chatbotInput.focus();
});

async function initializeKnowledge() {
  knowledgeLoadAttempted = true;

  if (isFileProtocol) {
    knowledgeDocs = loadFallbackKnowledgeFromPage();
    knowledgeLoaded = true;
    appendMessage(
      "bot",
      "当前页面通过 file:// 打开，已直接加载当前页面中的内容作为知识库。要读取外部 Markdown 文档，可改用本地 HTTP 服务器访问。",
      "系统提示",
    );
    return;
  }

  try {
    const response = await fetch(knowledgeIndexUrl);
    if (!response.ok) {
      throw new Error(
        `无法加载知识库索引：${response.status} ${response.statusText}`,
      );
    }

    const indexData = await response.json();
    if (!Array.isArray(indexData) || indexData.length === 0) {
      knowledgeDocs = loadFallbackKnowledgeFromPage();
      knowledgeLoaded = true;
      appendMessage(
        "bot",
        "当前 knowledge/index.json 为空，已自动加载当前页面内容作为知识库。",
        "系统提示",
      );
      return;
    }

    const loadedDocs = await Promise.all(
      indexData.map(async (item) => {
        const docResponse = await fetch(item.path);
        if (!docResponse.ok) {
          throw new Error(`无法加载 Markdown 文档：${item.path}`);
        }
        const markdown = await docResponse.text();
        return {
          title: item.title || item.path,
          path: item.path,
          content: stripMarkdown(markdown),
        };
      }),
    );

    knowledgeDocs =
      loadedDocs.length > 0 ? loadedDocs : loadFallbackKnowledgeFromPage();
    knowledgeLoaded = true;
    if (loadedDocs.length === 0) {
      appendMessage(
        "bot",
        "未读取到 Markdown 文档，已自动加载当前页面内容作为知识库。",
        "系统提示",
      );
    }
  } catch (error) {
    knowledgeDocs = loadFallbackKnowledgeFromPage();
    knowledgeLoaded = true;
    appendMessage(
      "bot",
      `未能加载外部知识库，已回退为当前页面内容检索。错误信息：${error.message}`,
      "系统提示",
    );
  }
}

async function findAnswerFromKnowledge(question) {
  // 优先调用 AI 接口
  try {
    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    if (res.ok) {
      const data = await res.json();
      return { text: data.answer, source: "AI 回答" };
    }
  } catch {
    // 接口不可用，回退本地匹配
  }

  // ---- 以下为本地关键词匹配回退 ----
  if (knowledgeDocs.length === 0) {
    return {
      text: "当前知识库尚未配置内容，或未能读取 Markdown 文档。请先在 knowledge/index.json 中添加文档配置。",
      source: "知识库",
    };
  }

  const query = question.toLowerCase();

  // 优先精确匹配：问题原文在文档中完整出现
  for (const doc of knowledgeDocs) {
    const content = doc.content.toLowerCase();
    if (content.indexOf(query) !== -1) {
      return {
        text: extractSnippet(content, query),
        source: doc.title,
      };
    }
  }

  // 模糊匹配：统计唯一匹配词数，低于 4 视为不相关
  const hits = knowledgeDocs
    .map((doc) => {
      const titleScore = countMatches(doc.title.toLowerCase(), query) * 3;
      const contentScore = countMatches(doc.content.toLowerCase(), query);
      return {
        doc,
        score: titleScore + contentScore,
      };
    })
    .filter((item) => item.score >= 4)
    .sort((a, b) => b.score - a.score);

  if (hits.length === 0) {
    return {
      text: "知识库中没有找到相关答案，可以换个问法试试。",
      source: "知识库检索",
    };
  }

  const best = hits[0].doc;
  return {
    text: extractSnippet(best.content.toLowerCase(), query),
    source: best.title,
  };
}

function appendMessage(role, text, source) {
  const messageItem = document.createElement("div");
  messageItem.className = `chatbot-message ${role}`;

  const content = document.createElement("p");

  const MAX_VISIBLE = 400;
  const fullText = text;
  if (fullText.length > MAX_VISIBLE) {
    const truncated = fullText.slice(0, MAX_VISIBLE);
    const span = document.createElement("span");
    span.textContent = truncated;
    const ellipsis = document.createTextNode("…");
    content.append(span, ellipsis);

    const expandBtn = document.createElement("button");
    expandBtn.className = "chatbot-expand";
    expandBtn.textContent = "显示完整内容";
    expandBtn.addEventListener("click", () => {
      content.textContent = fullText;
      expandBtn.remove();
    });
    messageItem.appendChild(content);
    messageItem.appendChild(expandBtn);
  } else {
    content.textContent = fullText;
    messageItem.appendChild(content);
  }

  if (source) {
    const note = document.createElement("small");
    note.textContent = `来源：${source}`;
    messageItem.appendChild(note);
  }

  if (chatbotMessages.querySelector(".chatbot-empty")) {
    chatbotMessages.innerHTML = "";
  }
  chatbotMessages.appendChild(messageItem);
  chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
}

const stopChars = new Set(
  "的了是在有不就也都和与而且可以之其中上下来去为所被把让从到着吧吗呢啊嗯哦哈呀这那它他她我们个种些将会还能还没要对",
);

function countMatches(text, query) {
  const terms = query
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean);

  // 中文处理：三字词 + 双字词 + 单字（过滤停用字）
  const chineseChars = query.match(/[一-鿿]/g);
  if (chineseChars && chineseChars.length > 0) {
    for (let i = 0; i < chineseChars.length - 2; i++) {
      const trigram = chineseChars[i] + chineseChars[i + 1] + chineseChars[i + 2];
      if (!terms.includes(trigram)) terms.push(trigram);
    }
    for (let i = 0; i < chineseChars.length - 1; i++) {
      const bigram = chineseChars[i] + chineseChars[i + 1];
      if (!terms.includes(bigram)) terms.push(bigram);
    }
    for (const char of chineseChars) {
      if (!stopChars.has(char) && !terms.includes(char)) terms.push(char);
    }
  }

  // 统计唯一匹配的词数（不重复计数）
  let count = 0;
  const seen = new Set();
  for (const term of terms) {
    if (seen.has(term)) continue;
    seen.add(term);
    const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    if (regex.test(text)) {
      count++;
    }
  }
  return count;
}

function extractSnippet(text, query) {
  // 精确匹配：只取匹配行及其后一行（问答对）
  const index = text.indexOf(query);
  if (index !== -1) {
    const lineStart = text.lastIndexOf("\n", index);
    const start = lineStart === -1 ? 0 : lineStart + 1;
    let end = index + query.length;
    for (let i = 0; i < 2; i++) {
      const nl = text.indexOf("\n", end);
      if (nl === -1) { end = text.length; break; }
      end = nl + 1;
    }
    return text.slice(start, end).trim();
  }

  // 模糊匹配：找到匹配字符最多的段落，只展示该段
  const lines = text.split(/\n+/);
  const queryChars = new Set(query.replace(/[^一-鿿]/g, ""));
  let bestIdx = 0;
  let bestScore = 0;
  for (let i = 0; i < lines.length; i++) {
    let score = 0;
    for (const char of queryChars) {
      if (lines[i].includes(char)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestScore > 0) {
    return lines[bestIdx].trim();
  }

  return text.slice(0, 600) + (text.length > 600 ? "..." : "");
}

function stripMarkdown(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[(.*?)\]\([^\)]+\)/g, "$1")
    .replace(/#{1,6}\s*/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/>\s*/g, "")
    .replace(/\n{2,}/g, "\n")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function loadFallbackKnowledgeFromPage() {
  const sections = Array.from(document.querySelectorAll("main section"));
  if (sections.length === 0) {
    return [
      {
        title: "页面内容",
        path: "page",
        content: document.body.innerText.trim(),
      },
    ];
  }

  return sections.map((section) => {
    const heading = section.querySelector("h2, h1, h3, h4, h5, h6");
    const title = heading?.textContent?.trim() || section.id || "页面内容";
    const nodes = Array.from(
      section.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,dd,dt"),
    );
    const content = nodes
      .map((node) => node.textContent.trim())
      .filter(Boolean)
      .join("\n");
    return {
      title,
      path: "page",
      content,
    };
  });
}
