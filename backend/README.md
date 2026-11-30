# MoveAI backend

## Setup

From this `backend` folder, create and use one virtual environment:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Set `GROQ_API_KEY` in `backend/.env`. Keep the key private and do not commit
the `.env` file.

## Run

Start the API from this folder:

```powershell
python -m uvicorn main:app --reload
```

The API listens at `http://127.0.0.1:8000`. Chat failures return a generic
message to the browser; the backend terminal now logs the full exception for
diagnosis.
