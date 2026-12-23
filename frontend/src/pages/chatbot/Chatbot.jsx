import { useState } from "react";
import axios from "axios";
import { server } from "../../main";
import "./chatbot.css";

const Chatbot = () => {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSendMessage = async () => {
    if (!inputText.trim() || isLoading) return;

    const prompt = inputText.trim();
    const updatedMessages = [...messages, { role: "user", content: prompt }];
    setMessages(updatedMessages);
    setInputText("");
    setIsLoading(true);

    try {
      const { data } = await axios.post(`${server}/api/chat`, {
        messages: updatedMessages.slice(-20).map(({ role, content }) => ({
          role: role === "bot" ? "assistant" : role,
          content,
        })),
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });

      const botReply = { role: "bot", content: data.reply };

      setMessages((prevMessages) => [...prevMessages, botReply]);
    } catch (error) {
      console.error("Error fetching API:", error);
      const botReply = { role: "bot", content: error.response?.data?.message || "Oops! Something went wrong. Please try again." };
      setMessages((prevMessages) => [...prevMessages, botReply]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      console.error("Clipboard copy failed", error);
    }
  };

  const handleVoiceInput = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return;
    const recognition = new Recognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      const voiceText = event.results[0][0].transcript;
      setInputText(voiceText);
    };

    recognition.onerror = (err) => {
      console.error("Speech recognition error:", err.error);
    };

    recognition.start();
  };

  return (
    <div className="chatbot">
      <div className="chatbox">
        {messages.map((msg, index) => (
          <div key={index} className={`message ${msg.role}`}>
            {msg.role === "bot" ? (
              <div className="bot-message-wrapper">
                <div className="bot-message-content">
                  {msg.content.split("\n").map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
                </div>
                <button className="copy-button" onClick={() => handleCopy(msg.content)}>
                  Copy
                </button>
              </div>
            ) : (
              msg.content.split("\n").map((line, idx) => <p key={idx}>{line}</p>)
            )}
          </div>
        ))}
        {isLoading && (
          <div className="message bot loading">
            <div className="dot-flashing"></div>
          </div>
        )}
      </div>

      <div className="input-area">
        <input
          type="text"
          placeholder="Type your message..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
        />
        <button onClick={handleVoiceInput}>🎙</button>
        <button onClick={handleSendMessage}>Send</button>
      </div>
    </div>
  );
};

export default Chatbot;
