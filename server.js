// یار درس - سرور امن نسخه ۴
// نیازمند Node.js 18 یا جدیدتر
const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

if (!GEMINI_API_KEY) {
console.error("خطا: متغیر GEMINI_API_KEY تنظیم نشده است.");
process.exit(1);
}

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

const db = new Database(process.env.DB_FILE || path.join(__dirname, "yar-dars.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(  CREATE TABLE IF NOT EXISTS quotas (   client_id TEXT PRIMARY KEY,   used INTEGER NOT NULL DEFAULT 0,   locked_until INTEGER NOT NULL DEFAULT 0   )  );

const getQuota = db.prepare("SELECT used, locked_until FROM quotas WHERE client_id = ?");
const upsertQuota = db.prepare(  INSERT INTO quotas (client_id, used, locked_until) VALUES (?, ?, ?)   ON CONFLICT(client_id) DO UPDATE SET used=excluded.used, locked_until=excluded.locked_until  );

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/chat", async (req, res) => {
const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
const clientId = typeof req.body.clientId === "string" ? req.body.clientId : "";

if (!message || message.length > 4000) {
return res.status(400).json({ error: "پیام خالی است یا بیش از حد طولانی است." });
}
if (!/^[a-zA-Z0-9_-]{12,100}$/.test(clientId)) {
return res.status(400).json({ error: "شناسه دستگاه معتبر نیست؛ صفحه را تازه‌سازی کن." });
}

const now = Date.now();
let quota = getQuota.get(clientId) || { used: 0, locked_until: 0 };

if (quota.locked_until > now) {
return res.status(429).json({
error: "۱۰۰۰ پیام استفاده شده؛ بعد از پایان ۱۰ ساعت دوباره فعال می‌شود.",
lockedUntil: quota.locked_until,
remaining: 0
});
}
if (quota.locked_until && quota.locked_until <= now) quota = { used: 0, locked_until: 0 };
if (quota.used >= 1000) {
const until = now + 10 * 60 * 60 * 1000;
upsertQuota.run(clientId, 1000, until);
return res.status(429).json({ error: "سهمیه تمام شد؛ ۱۰ ساعت بعد دوباره تلاش کن.", lockedUntil: until, remaining: 0 });
}

try {
const apiResponse = await fetch(
https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)},
{
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({
systemInstruction: {
parts: [{ text: "تو معلم مهربان و دقیق فارسی برای دانش‌آموز پایه هفتم هستی. پاسخ‌ها را ساده، مرحله‌به‌مرحله و آموزشی بده. در ریاضی راه‌حل را توضیح بده و فقط جواب نهایی نده. اگر سؤال مبهم است یک سؤال روشن‌کننده بپرس. برای موضوعات غیر درسی محترمانه و کوتاه پاسخ بده. از کاربر اطلاعات شخصی، رمز یا کلید API نخواه." }]
},
contents: [{ role: "user", parts: [{ text: message }] }],
generationConfig: { temperature: 0.6, maxOutputTokens: 900 }
})
}
);

const data = await apiResponse.json();  
if (!apiResponse.ok) {  
  console.error("Gemini API error:", apiResponse.status, JSON.stringify(data).slice(0, 1200));  
  return res.status(apiResponse.status === 429 ? 503 : 502).json({  
    error: apiResponse.status === 429  
      ? "سهمیه رایگان سرویس هوش مصنوعی فعلاً پر شده؛ بعداً دوباره امتحان کن."  
      : "سرویس هوش مصنوعی موقتاً پاسخ نداد. تنظیمات سرور را بررسی کن."  
  });  
}  

const reply = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();  
if (!reply) return res.status(502).json({ error: "پاسخ خالی از سرویس هوش مصنوعی دریافت شد." });  

const used = quota.used + 1;  
const lockedUntil = used >= 1000 ? now + 10 * 60 * 60 * 1000 : 0;  
upsertQuota.run(clientId, used, lockedUntil);  

return res.json({  
  reply,  
  remaining: Math.max(0, 1000 - used),  
  lockedUntil: lockedUntil || null  
});

} catch (err) {
console.error("Server error:", err);
return res.status(500).json({ error: "خطای سرور. کمی بعد دوباره امتحان کن." });
}
});

app.listen(PORT, () => console.log(Yar Dars server listening on ${PORT}));
