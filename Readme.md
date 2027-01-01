# Thyroid.ai

A prototype that helps adult women notice thyroid and PCOS related symptoms and take the next step. It is **not a medical device and not a diagnosis**.

## Features
- Symptom check with a suggested time to see a doctor
- Summary download, doctor search on Google Maps and a calendar reminder
- Basic RAG chat (TF-IDF search over starter notes, optionally answered by Gemini)
- Lab values tab (demo model)

## Tech
React (Vite), FastAPI, scikit-learn, Docker Compose

## Run
1. Create a `.env` file in this folder. `GEMINI_API_KEY=your_key` is optional.
2. Start Docker Desktop, then run `docker compose up --build`.
3. Open http://localhost:3000

## Data and model
- Thyroid Disease Data (Kaggle, emmanuelfwerr), built from UCI Machine Learning Repository data. It is old research data, not records of Indian women today.
- HistGradientBoostingClassifier using age, sex, TSH, T3 and TT4.
- One test split: hypo recall 0.98 (118 cases), hyper recall 0.67 (30 cases). It misses about 1 in 3 hyper cases.

## Limits
- Symptom rules and chat notes have not been reviewed by a doctor.
- Chat emergency detection only matches a few phrases.
- T3 and T4 unit conversion must be confirmed against the dataset.
- No HTTPS, login or security review yet.
- Check CDSCO and data protection requirements before any real use.