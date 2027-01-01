import os, time
from pathlib import Path
import httpx
from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer

app = FastAPI(title="Thyroid.ai API")

class Check(BaseModel):
    urgent: list[str] = Field(default=[], max_length=10)
    symptoms: list[str] = Field(default=[], max_length=20)
    over_two_weeks: bool = False

class Chat(BaseModel):
    question: str = Field(min_length=2, max_length=500)

PRIORITY = {"Swelling at the front of the neck", "Weight loss without trying"}
hits: dict[str, list[float]] = {}

def limit(request: Request):
    """Simple in-memory limit: 20 chat questions a minute per connection."""
    ip, now = request.client.host, time.time()
    hits[ip] = [t for t in hits.get(ip, []) if now - t < 60]
    if len(hits[ip]) >= 20:
        raise HTTPException(429, "Too many questions. Wait a minute.")
    hits[ip].append(now)

# RAG: each paragraph in knowledge/*.md is one searchable note
notes = [p.strip() for f in sorted((Path(__file__).parent / "knowledge").glob("*.md"))
         for p in f.read_text(encoding="utf-8").split("\n\n") if p.strip()]
vec = TfidfVectorizer(stop_words="english")
matrix = vec.fit_transform(notes)

def search(q: str):
    scores = (matrix @ vec.transform([q]).T).toarray().ravel()
    return [notes[i] for i in scores.argsort()[::-1][:3] if scores[i] > 0.08]

@app.post("/api/check")
def check(d: Check):
    s = set(d.symptoms)
    if d.urgent:
        level = "emergency"
    elif s & PRIORITY or len(s) >= 4 or (d.over_two_weeks and len(s) >= 2):
        level = "soon"
    else:
        level = "routine"
    return {"level": level}

URGENT = ("severe pain", "sudden pain", "chest pain", "faint", "can't breathe", "cannot breathe", "heavy bleeding")
CRISIS = ("suicide", "kill myself", "end my life", "self harm", "want to die")

@app.post("/api/chat")
async def chat(d: Chat, request: Request):
    limit(request)
    q = d.question.lower()
    if any(w in q for w in CRISIS):
        return {"answer": "I'm really sorry you're feeling this way. Please call Tele-MANAS on 14416 now, or 112 if you are in immediate danger, and tell someone near you."}
    if any(w in q for w in URGENT):
        return {"answer": "This may need urgent care. Call 112 or go to the nearest emergency department now."}
    found = search(d.question)
    if not found:
        return {"answer": "I don't have information on that yet. Please ask a doctor."}
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return {"answer": found[0]}
    rules = ("You help adult women with general thyroid and PCOS information. Answer in simple words, under 120 words, "
             "using only the NOTES. Never diagnose, never name medicines or doses. If the notes do not answer, say so "
             "and suggest a doctor.\nNOTES:\n" + "\n\n".join(found))
    model = os.getenv("GEMINI_MODEL") or "gemini-3.8-flash"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key},
                json={"systemInstruction": {"parts": [{"text": rules}]},
                      "contents": [{"role": "user", "parts": [{"text": d.question}]}]})
            r.raise_for_status()
            return {"answer": r.json()["candidates"][0]["content"]["parts"][0]["text"]}
    except (httpx.HTTPError, KeyError, IndexError):
        return {"answer": found[0]}



import joblib

lab_model = joblib.load(Path(__file__).parent / "model_five.pkl")

class Lab(BaseModel):
    age: int = Field(ge=18, le=100)
    tsh: float = Field(ge=0, le=600)                              # µIU/mL
    t3_ng_dl: float | None = Field(default=None, ge=0, le=1200)   # total T3
    t4_ug_dl: float | None = Field(default=None, ge=0, le=40)     # total T4

@app.post("/api/lab-demo")
def lab_demo(d: Lab):
    nan = float("nan")
    t3 = nan if d.t3_ng_dl is None else d.t3_ng_dl * 0.01536   # to nmol/L
    t4 = nan if d.t4_ug_dl is None else d.t4_ug_dl * 12.87     # to nmol/L
    result = lab_model.predict([[d.age, 1, d.tsh, t3, t4]])[0]  # 1 = female
    return {"demo_pattern": str(result), "note": "Demo only, not a diagnosis. Show your report to a doctor."}



import report
report.register(app, limit)