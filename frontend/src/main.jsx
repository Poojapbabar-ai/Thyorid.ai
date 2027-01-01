import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const RED = ["Sudden or severe pain in the lower tummy or pelvis", "Fainting, chest pain, trouble breathing or a racing heart", "Very heavy bleeding (a pad every hour or two)", "I may be pregnant and have pain or bleeding"];
const SYM = ["Weight gain without a clear reason", "Weight loss without trying", "Hair fall or very dry hair", "Irregular or missed periods", "Pimples or acne", "Extra hair on face, chest or tummy", "Trouble concentrating or remembering", "Very tired most days", "Feeling unusually cold or hot", "Swelling at the front of the neck"];
const NEXT = { emergency: "Get medical help now. Call 112.", soon: "Book a doctor’s visit this week", routine: "Plan a doctor’s visit in the next few weeks" };

const post = async (url, body) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error();
  return r.json();
};

function Check() {
  const [picked, setPicked] = useState([]);
  const [long, setLong] = useState(false);
  const [ok, setOk] = useState(false);
  const [level, setLevel] = useState("");
  const [msg, setMsg] = useState("");
  const [day, setDay] = useState("");
  const toggle = t => { setLevel(""); setPicked(p => p.includes(t) ? p.filter(x => x !== t) : [...p, t]); };
  const box = t => <label key={t} className="chip"><input type="checkbox" checked={picked.includes(t)} onChange={() => toggle(t)} /><span>{t}</span></label>;
  const symptoms = picked.filter(t => SYM.includes(t));

  async function go() {
    setMsg("");
    const urgent = picked.filter(t => RED.includes(t));
    if (urgent.length) return setLevel("emergency");
    if (!ok) return setMsg("Please confirm your age and consent.");
    if (!symptoms.length) return setMsg("Tick at least one symptom.");
    try { setLevel((await post("/api/check", { symptoms, over_two_weeks: long })).level); }
    catch { setMsg("Could not reach the server. Try again. If you feel very unwell, see a doctor now."); }
  }
  const summary = `Thyroid.ai summary (not a diagnosis)\nNext step: ${NEXT[level]}\n\nSymptoms:\n- ${symptoms.join("\n- ")}\nMore than 2 weeks: ${long ? "yes" : "no"}\n\nAsk your doctor:\n- What could be causing this?\n- Do I need blood tests or a scan?\n- When should I come back?`;
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([summary], { type: "text/plain" }));
    a.download = "symptom-summary.txt";
    a.click();
  }
  function remind() {
    if (!day) return setMsg("Pick a reminder date first.");
    const n = new Date(day + "T00:00:00Z"); n.setUTCDate(n.getUTCDate() + 1);
    const d = s => s.replaceAll("-", "");
    window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=Doctor+visit&dates=${d(day)}/${d(n.toISOString().slice(0, 10))}&recur=RRULE:FREQ%3DDAILY%3BCOUNT%3D7`, "_blank", "noopener");
  }
  return <section>
    <h2>Anything urgent right now?</h2>{RED.map(box)}
    <h2>What have you noticed?</h2><div className="grid">{SYM.map(box)}</div>
    <label className="chip"><input type="checkbox" checked={long} onChange={e => { setLong(e.target.checked); setLevel(""); }} /><span>This has lasted more than 2 weeks</span></label>
    <label className="chip"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span>I am 18 or older and agree to send my ticked answers to Thyroid.ai. They are not saved.</span></label>
    <button onClick={go}>See my next step</button>
    <button className="ghost" onClick={() => { setPicked([]); setLong(false); setLevel(""); setDay(""); setMsg("Your answers are cleared."); }}>Delete my answers</button>
    <p role="status">{msg}</p>
    {level && <div className={"result " + level}>
      <h2>{NEXT[level]}</h2>
      {level !== "emergency" && <>
        <button onClick={download}>Download summary</button>
        <p><a href="https://www.google.com/maps/search/gynaecologist+near+me" target="_blank" rel="noopener">Find gynaecologists</a></p>
        <p><a href="https://www.google.com/maps/search/endocrinologist+near+me" target="_blank" rel="noopener">Find endocrinologists</a></p>
        <p><a href="https://www.google.com/maps/search/hospitals+near+me" target="_blank" rel="noopener">Find hospitals</a></p>
        <input type="date" aria-label="Reminder date" value={day} onChange={e => setDay(e.target.value)} />
        <button className="ghost" onClick={remind}>Remind me to visit</button>
      </>}
    </div>}
  </section>;
}

function ChatBox() {
  const [q, setQ] = useState("");
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  async function send() {
    const question = q.trim();
    if (question.length < 2 || busy) return;
    setBusy(true); setQ("");
    let answer;
    try { answer = (await post("/api/chat", { question })).answer; }
    catch { answer = "Could not get an answer. Try again in a minute."; }
    setLog(l => [...l, { question, answer }]); setBusy(false);
  }
  return <section>
    <p>General information only, not a diagnosis. Don’t type your name, phone number or other personal details. Questions may be processed by Google Gemini.</p>
    {log.map((m, i) => <div key={i}><p className="me">{m.question}</p><p className="bot">{m.answer}</p></div>)}
    <input value={q} maxLength={500} placeholder="Ask about thyroid or PCOS" aria-label="Your question" onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} />
    <button onClick={send} disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
    <button className="ghost" onClick={() => setLog([])}>Delete chat</button>
  </section>;
}

function Lab() {
  const [v, setV] = useState({ age: "", tsh: "", t3: "", t4: "" });
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (k, label) => <label key={k}>{label}<input type="number" step="any" min="0" value={v[k]} onChange={e => { setV({ ...v, [k]: e.target.value }); setOut(""); }} /></label>;
  async function run() {
    if (v.age < 18 || v.age > 100 || v.tsh === "") return setOut("Enter your age (18 or older) and TSH.");
    setBusy(true);
    const num = x => (x === "" ? null : Number(x));
    try {
      const r = await post("/api/lab-demo", { age: Number(v.age), tsh: Number(v.tsh), t3_ng_dl: num(v.t3), t4_ug_dl: num(v.t4) });
      setOut(`Demo pattern: ${r.demo_pattern}. ${r.note}`);
    } catch { setOut("Could not check these values. Check the numbers and units."); }
    setBusy(false);
  }
  return <section>
    <p>Demo only, for adult women. It can miss real thyroid problems. Do not use it if you are pregnant. Your values are sent to the server and not saved.</p>
    {field("age", "Age")}{field("tsh", "TSH (µIU/mL)")}{field("t3", "Total T3 (ng/dL), optional")}{field("t4", "Total T4 (µg/dL), optional")}
    <button onClick={run} disabled={busy}>{busy ? "Checking…" : "Check values"}</button>
    <button className="ghost" onClick={() => { setV({ age: "", tsh: "", t3: "", t4: "" }); setOut(""); }}>Delete my values</button>
    <p role="status">{out}</p>
  </section>;
}

function Report() {
  const [file, setFile] = useState(null);
  const [ok, setOk] = useState(false);
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  function send() {
    if (!file || !ok) return setOut("Choose a photo and tick the box.");
    if (file.size > 4 * 1024 * 1024) return setOut("Choose a photo under 4 MB.");
    setBusy(true); setOut("");
    const reader = new FileReader();
    reader.onload = async () => {
      try { setOut((await post("/api/report", { mime: file.type, data: reader.result.split(",")[1] })).answer); }
      catch { setOut("Could not read it. Check your Gemini key and try a clear JPG or PNG."); }
      setBusy(false);
    };
    reader.readAsDataURL(file);
  }
  return <section>
    <p>Upload a photo of a written ultrasound report. Cover your name and ID numbers first. This explains words only and is not a diagnosis.</p>
    <input type="file" accept="image/jpeg,image/png" aria-label="Report photo" onChange={e => { setFile(e.target.files[0]); setOut(""); }} />
    <label className="chip"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span>I am 18 or older and agree to send this photo to Google Gemini to explain it.</span></label>
    <button onClick={send} disabled={busy}>{busy ? "Reading…" : "Explain my report"}</button>
    <p className="bot" role="status" hidden={!out}>{out}</p>
  </section>;
}

function App() {
  const [tab, setTab] = useState("check");
  return <main>
    <header><h1>Thyroid.ai</h1><p>Understand your symptoms and know your next step. We are not doctors.</p></header>
    <nav>{[["check", "Symptom check"], ["chat", "Ask a question"], ["lab", "Lab values (demo)"], ["report", "Upload report"]].map(([k, n]) => <button key={k} className={tab === k ? "" : "ghost"} onClick={() => setTab(k)}>{n}</button>)}</nav>
    <div hidden={tab !== "check"}><Check /></div>
    <div hidden={tab !== "chat"}><ChatBox /></div>
    <div hidden={tab !== "lab"}><Lab /></div>
    <div hidden={tab !== "report"}><Report /></div>
  </main>;
}
createRoot(document.getElementById("root")).render(<App />);