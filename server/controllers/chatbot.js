import TryCatch from "../middlewares/TryCatch.js";

export const chat = TryCatch(async (req, res) => {
  const messages = req.body.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20)
    return res.status(400).json({ message: "Send between 1 and 20 messages" });
  if (!messages.every((message) => typeof message.content === "string" && message.content.trim() && message.content.length <= 4000))
    return res.status(400).json({ message: "Messages must contain text under 4000 characters" });
  if (!process.env.OPENROUTER_API_KEY)
    return res.status(503).json({ message: "Chatbot is not configured" });

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "X-Title": "Diplomate",
      ...(process.env.frontendurl ? { "HTTP-Referer": process.env.frontendurl } : {}),
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat-v3-0324:free",
      messages: messages.map((message) => ({
        role: message.role === "assistant" ? "assistant" : "user",
        content: message.content.trim(),
      })),
    }),
    signal: AbortSignal.timeout(30000),
  });

  const data = await response.json();
  if (!response.ok) {
    const error = new Error("Chat service request failed");
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }
  const reply = data?.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw new Error("Chat service returned no reply");
  res.json({ reply });
});
