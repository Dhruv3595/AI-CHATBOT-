# 🤖 AI-Assisted IT Support Chatbot
👨‍💻 **Developed By**
**Dhruv Pandya**
*Full Stack Developer*

GitHub: https://github.com/Dhruv3595
LinkedIn: https://linkedin.com/in/dhruv-pandya07


*Enterprise AI-Powered Service Desk & Automated IT Support Platform*

The AI-Assisted IT Support Chatbot is a state-of-the-art full-stack platform designed to modernize internal IT support. It leverages Multi-Model Generative AI (OpenAI, Gemini, Groq) and a robust backend to provide instant technical assistance, intelligent triage, and automated ticket escalation.

## 🚀 Vision
Turn reactive IT support into a proactive, instantly accessible service. By resolving common issues automatically and intelligently routing complex problems to the right human agents, organizations can drastically reduce downtime and improve employee productivity.

## ✨ Key Functionalities

**1. 🤖 Intelligent Chat Assistance**
*   **Multi-Model Support**: Bring-your-own-key (BYOK) support for OpenAI, Google Gemini, and Groq to power the chat experience.
*   **Local Fallback**: Built-in local IT support fallback for demonstrations without requiring an active API key.
*   **Contextual Conversations**: Maintains full conversation history to provide seamless and context-aware support.

**2. 🧠 Smart Triage & Escalation**
*   **Automated Ticket Creation**: Automatically escalates conversations into actionable support tickets based on the context of the chat.
*   **Intelligent Routing**: Detects urgent issues, security incidents, outages, and low-confidence AI responses to escalate them immediately.

**3. 📊 Admin Ticket Panel**
*   **Comprehensive Tracking**: Track ticket status, priority, category, assignee, and resolution in one centralized dashboard.
*   **Service Desk Interface**: A React-based service desk interface allowing IT staff to manage user requests and monitor automated escalations efficiently.

**4. 🎨 Modern UI/UX**
*   **Responsive Design**: Fully responsive layout that works flawlessly on desktop and mobile devices.
*   **Theme Support**: Built-in dark and light themes for user comfort and preference.

## 🛠️ Tech Stack

**📱 Frontend (Client)**
*   **React 18**: Component-based UI library.
*   **Vite**: Next-generation frontend tooling for lightning-fast development.
*   **Lucide React**: Beautiful and consistent iconography.
*   **Vanilla CSS**: Custom styling for responsive layouts and themes.

**⚙️ Backend (Server)**
*   **FastAPI**: High-performance Python web framework for building APIs.
*   **Uvicorn**: Lightning-fast ASGI server.
*   **Python**: Core backend logic and AI integration.

**🧠 Intelligence (AI)**
*   **Multiple LLMs**: Integration with OpenAI, Google Gemini, and Groq APIs.
*   **Custom Triage Logic**: Python-based NLP logic for escalation and categorization.

**🗄️ Database**
*   **SQLite**: Lightweight, serverless SQL database for storing conversations, messages, and support tickets.

## 📂 Project Structure

```text
AI CHATBOT/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI routes
│   │   ├── providers.py     # OpenAI, Gemini, Groq, and local response adapters
│   │   ├── knowledge.py     # IT support triage and escalation logic
│   │   └── database.py      # SQLite storage layer
│   ├── requirements.txt     # Python dependencies
│   └── API_KEYS_SETUP.md    # Detailed API Key instructions
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx          # Main React application
│   │   ├── main.jsx         # React entry point
│   │   └── styles.css       # Interface styling
│   ├── package.json         # JS Dependencies
│   └── index.html
│
└── README.md                # You are here
```

## 🚀 Quick Start

**1. Backend Setup**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
*Note: The backend will create `backend/data/supportdesk.db` automatically.*

**2. Frontend Setup**
Open a **second terminal**:
```powershell
cd frontend
npm install
npm run dev
```

**3. API Keys Configuration**
API keys are configured securely on the server using environment variables.
1. Edit `backend/.env` and add your API keys (OPENAI_API_KEY, GEMINI_API_KEY, GROQ_API_KEY).
2. Restart the backend after adding keys.
*You can use the `Local Assist` provider without any API key for demonstrations.*

**4. Access**
*   **Web App**: http://127.0.0.1:5173
*   **API / Backend**: http://127.0.0.1:8000

## 📜 License
This project is licensed under the MIT License.

## 🤝 Support
For enterprise support or custom integration requests, please contact the development team.

© 2026 AI-Assisted IT Support Chatbot
