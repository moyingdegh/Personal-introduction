export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return new Response(null, { status: 405 });
  }

  const { question } = await request.json();
  if (!question) {
    return Response.json({ error: "请输入问题" }, { status: 400 });
  }

  // 从已部署的静态文件中加载知识库
  const url = new URL(request.url);
  const origin = url.origin;

  try {
    const indexRes = await fetch(`${origin}/knowledge/index.json`);
    const index = await indexRes.json();

    let knowledge = "";
    for (const item of index) {
      const mdRes = await fetch(`${origin}/${item.path}`);
      const md = await mdRes.text();
      knowledge += `\n---\n${md}\n`;
    }

    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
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
      }),
    });

    const data = await response.json();
    return Response.json({ answer: data.choices[0].message.content });
  } catch (err) {
    return Response.json({ error: "AI 回答失败：" + err.message }, {
      status: 500,
    });
  }
}
