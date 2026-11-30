# MoveAI Smart Mobility

Live frontend: https://moveai-frontend.vercel.app

Live backend: https://smart-mobility-ai-seven.vercel.app

MoveAI is a smart mobility application with a React frontend and FastAPI backend.

## Run locally

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

### Backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload
```
