const form = document.getElementById("check");
const claim = document.getElementById("claim");
const passage = document.getElementById("passage");
const button = form.querySelector("button[type=submit]");
const example = document.getElementById("example");
const clear = document.getElementById("clear");
const result = document.getElementById("result");
const verdict = document.getElementById("verdict");
const reason = document.getElementById("reason");

function showResult(title, detail = "", kind = "") {
  verdict.textContent = title;
  reason.textContent = detail;
  reason.hidden = !detail;
  result.dataset.kind = kind;
  result.hidden = false;
}

form.addEventListener("input", () => {
  result.hidden = true;
});

form.addEventListener("reset", () => {
  result.hidden = true;
  claim.focus();
});

example.addEventListener("click", () => {
  claim.value = "干预八周后，参与者收缩压平均下降 15 mmHg。";
  passage.value = "八周后，干预组收缩压较基线平均下降 8 mmHg。";
  showResult("示例结果 · 原文不足以支持这项陈述",
    "原文报告的是下降 8 mmHg，陈述把降幅写成了 15 mmHg。", "warning");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.disabled) return;
  const input = { claim: claim.value.trim(), passage: passage.value.trim() };
  if (!input.claim || !input.passage) {
    showResult("请填完整两段文字", "", "warning");
    (input.claim ? passage : claim).focus();
    return;
  }

  button.disabled = example.disabled = clear.disabled = claim.readOnly = passage.readOnly = true;
  showResult("正在核查…");
  try {
    const response = await fetch("./api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(120000),
    });
    const data = await response.json();
    if (response.ok && typeof data.supported === "boolean") {
      showResult(data.supported ? "原文支持这项陈述" : "原文不足以支持这项陈述",
        data.reason, data.supported ? "" : "warning");
    } else {
      showResult("暂未获得核查结论", data.message || "请稍后重试。", "warning");
    }
  } catch {
    showResult("暂未获得核查结论", "实时核查服务暂时无法连接，请稍后重试。", "warning");
  } finally {
    button.disabled = example.disabled = clear.disabled = claim.readOnly = passage.readOnly = false;
  }
});
