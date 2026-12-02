
const definitions = {
  weekly: {
    title: "🗓️ برنامه‌ریزی هفتگی",
    fields: [
      ["day", "روز هفته", "select", ["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"]],
      ["subject", "درس یا فعالیت", "text"],
      ["time", "ساعت", "time"]
    ]
  },
  exams: {
    title: "📝 برنامه امتحانات",
    fields: [
      ["subject", "نام درس", "text"],
      ["date", "تاریخ امتحان", "date"],
      ["note", "توضیح کوتاه", "text"]
    ]
  },
  notes: {
    title: "📒 یادداشت و جزوه",
    fields: [
      ["title", "عنوان یادداشت", "text"],
      ["body", "متن یادداشت", "textarea"]
    ]
  },
  stats: { title: "📊 آمار ساعات مطالعه", special: "stats" },
  timer: { title: "⏱️ تایمر مطالعه", special: "timer" },
  achievements: { title: "🏆 دستاوردها و امتیازها", special: "achievements" },
  homework: {
    title: "📚 مدیریت تکالیف",
    fields: [
      ["title", "تکلیف", "text"],
      ["subject", "درس", "text"],
      ["date", "مهلت انجام", "date"]
    ]
  },
  goals: {
    title: "🎯 هدف‌گذاری درسی",
    fields: [
      ["title", "هدف من", "text"],
      ["target", "مقدار هدف", "text"],
      ["date", "تا تاریخ", "date"]
    ]
  },
  habits: {
    title: "🌱 عادت‌های روزانه",
    fields: [["title", "عادت خوب", "text"]]
  },
  books: {
    title: "📖 مدیریت کتاب‌ها",
    fields: [
      ["title", "نام کتاب", "text"],
      ["author", "نویسنده یا درس", "text"],
      ["status", "وضعیت", "select", ["برای مطالعه","در حال مطالعه","تمام‌شده"]]
    ]
  }
};

let store = {};
let active = "";
let timerSeconds = 25 * 60;
let timerInterval = null;
let timerRunning = false;

const $ = id => document.getElementById(id);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));

async function load() {
  try {
    const r = await fetch("/api/features");
    store = await r.json();
  } catch (e) {
    store = {};
  }
}

async function save() {
  $("saveStatus").textContent = "در حال ذخیره…";
  try {
    const r = await fetch("/api/features", {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify(store)
    });
    $("saveStatus").textContent = r.ok
      ? "ذخیره شد 🌈"
      : "ذخیره انجام نشد؛ دوباره تلاش کن.";
  } catch (e) {
    $("saveStatus").textContent = "ارتباط با سرور برقرار نشد.";
  }
}

function arr(key) {
  if (!Array.isArray(store[key])) store[key] = [];
  return store[key];
}

function openFeature(key) {
  active = key;
  $("featureGrid").hidden = true;
  $("featurePanel").hidden = false;
  $("panelTitle").textContent = definitions[key].title;
  renderFeature();
}

function formHtml(fields) {
  return `<form class="feature-form" id="featureForm">
    ${fields.map(([key,label,type,opts]) => {
      if (type === "textarea")
        return `<label>${label}<textarea name="${key}" required rows="3"></textarea></label>`;
      if (type === "select")
        return `<label>${label}<select name="${key}">
          ${opts.map(o => `<option>${o}</option>`).join("")}
        </select></label>`;
      return `<label>${label}<input name="${key}" type="${type}" placeholder="${label}" required></label>`;
    }).join("")}
    <button class="primary">ثبت</button>
  </form>`;
}

function listHtml(items, key) {
  if (!items.length) return `<p class="muted">هنوز موردی ثبت نشده.</p>`;
  return `<div class="feature-list">
    ${items.map((x,i) => `<article>
      <div>
        <b>${esc(x.title || x.subject || x.body || "ثبت‌شده")}</b>
        <small>${esc([x.day,x.subject,x.time,x.date,x.note,x.author,x.status,x.target,x.body].filter(Boolean).join(" · "))}</small>
        ${key === "studyLogs" ? `<small>${esc(x.minutes)} دقیقه مطالعه</small>` : ""}
      </div>
      <button class="delete" data-del="${i}">×</button>
    </article>`).join("")}
  </div>`;
}

function bindDeletes(key) {
  $("panelBody").querySelectorAll("[data-del]").forEach(b => {
    b.onclick = () => {
      arr(key).splice(+b.dataset.del, 1);
      save();
      renderFeature();
    };
  });
}

function bindForm(key) {
  const form = $("featureForm");
  if (!form) return;

  form.onsubmit = e => {
    e.preventDefault();
    const obj = Object.fromEntries(new FormData(form).entries());

    if (key === "stats") {
      obj.minutes = +obj.minutes;
      obj.title = obj.subject || "مطالعه";
      arr("studyLogs").unshift(obj);
    } else {
      arr(key).unshift(obj);
    }

    save();
    renderFeature();
  };
}

function fmt(s) {
  return `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
}

function stopTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  timerRunning = false;
}

function toggleTimer() {
  if (timerRunning) {
    stopTimer();
    $("timerStart").textContent = "ادامه";
    return;
  }

  timerRunning = true;
  $("timerStart").textContent = "توقف";

  timerInterval = setInterval(() => {
    timerSeconds = Math.max(0, timerSeconds - 1);
    $("timerClock").textContent = fmt(timerSeconds);

    if (!timerSeconds) {
      stopTimer();
      arr("studyLogs").unshift({
        title: "مطالعه با تایمر",
        subject: "مطالعه",
        minutes: 25
      });
      save();
      $("timerStart").textContent = "تمام شد";
      $("saveStatus").textContent = "آفرین! یک جلسه مطالعه ثبت شد 🎉";
    }
  }, 1000);
}

function resetTimer() {
  stopTimer();
  timerSeconds = 25 * 60;
  renderFeature();
}

function renderFeature() {
  const d = definitions[active];
  const body = $("panelBody");

  if (d.special === "timer") {
    body.innerHTML = `
      <div class="timer-box">
        <div class="timer-clock" id="timerClock">${fmt(timerSeconds)}</div>
        <p>یک بازه تمرکز کوتاه برای شروع انتخاب کن.</p>
        <div class="timer-actions">
          <button class="primary" id="timerStart">شروع</button>
          <button class="secondary" id="timerReset">شروع دوباره</button>
        </div>
        <div class="timer-presets">
          <button data-min="15">۱۵ دقیقه</button>
          <button data-min="25">۲۵ دقیقه</button>
          <button data-min="45">۴۵ دقیقه</button>
        </div>
      </div>`;

    $("timerStart").onclick = toggleTimer;
    $("timerReset").onclick = resetTimer;

    body.querySelectorAll("[data-min]").forEach(b => {
      b.onclick = () => {
        stopTimer();
        timerSeconds = +b.dataset.min * 60;
        renderFeature();
      };
    });
    return;
  }

  if (d.special === "stats") {
    const logs = arr("studyLogs");
    const total = logs.reduce((a,x) => a + (+x.minutes || 0), 0);

    body.innerHTML = `
      <div class="stat-summary">
        <strong>${Math.floor(total/60)} ساعت و ${total%60} دقیقه</strong>
        <span>مجموع زمان مطالعه ثبت‌شده</span>
      </div>
      ${formHtml([
        ["minutes","مدت مطالعه (دقیقه)","number"],
        ["subject","نام درس","text"]
      ])}
      ${listHtml(logs,"studyLogs")}`;

    bindForm("stats");
    bindDeletes("studyLogs");
    return;
  }

  if (d.special === "achievements") {
    const points = arr("points").reduce((a,x) => a + (+x.value || 0), 0);

    body.innerHTML = `
      <div class="stat-summary">
        <strong>⭐ ${points} امتیاز</strong>
        <span>پیشرفتت رو دنبال کن.</span>
      </div>
      <div class="inline-form">
        <input id="pointReason" placeholder="برای چه کاری امتیاز گرفتی؟">
        <button class="primary" id="addPoint">ثبت ۱۰ امتیاز</button>
      </div>
      ${listHtml(arr("points"),"points")}`;

    bindDeletes("points");

    $("addPoint").onclick = () => {
      const reason = $("pointReason").value.trim();
      if (!reason) return;
      arr("points").unshift({title:reason,value:10});
      save();
      renderFeature();
    };
    return;
  }

  body.innerHTML = formHtml(d.fields) + listHtml(arr(active),active);
  bindForm(active);
  bindDeletes(active);
}

document.querySelectorAll("[data-feature]").forEach(b => {
  b.onclick = () => openFeature(b.dataset.feature);
});

$("backToTiles").onclick = () => {
  $("featurePanel").hidden = true;
  $("featureGrid").hidden = false;
  stopTimer();
};

load();
