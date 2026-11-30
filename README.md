# MoveAI Smart Mobility

Live deployment: https://smart-mobility-crdjhqil1-ankur-f44c.vercel.app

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
