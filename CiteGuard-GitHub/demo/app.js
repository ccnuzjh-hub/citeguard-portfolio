'use strict';
(() => {
  const data = window.CITEGUARD_DATA;
  const freeze = value => {if (value && typeof value === 'object' && !Object.isFrozen(value)) {Object.freeze(value);Object.values(value).forEach(freeze);}return value;};
  freeze(data);
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct = value => `${(value * 100).toFixed(1)}%`;
  const num = value => Number(value).toLocaleString('en-US');
  const stageNames = {dev_rep1:'第一次',dev_rep2:'第二次'};
  const policyNames = {seed:'原始 Prompt',candidate:'R3 候选'};
  const reviewNames = {support:'支持',unsupported:'不支持',needs_review:'证据不足 · 待复核'};
  const allowedDecisions = new Set(Object.keys(reviewNames));
  const caseIds = new Set(data.cases.map(x => x.id));
  const storageKey = 'citeguard.review.exp06.v1';
  let reviews = new Map();
  let storageAvailable = true;
  let selectedId = 'sciciteval_0071';
  let currentView = 'overview';
  let toastTimer;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(stored)) for (const record of stored) {
      if (record && caseIds.has(record.id) && allowedDecisions.has(record.decision) && typeof record.note === 'string') {
        reviews.set(record.id, {id:record.id,decision:record.decision,note:record.note.slice(0,6000),updated_at:String(record.updated_at || '')});
      }
    }
  } catch (_) {storageAvailable = false;}
  const unstableCount = data.cases.filter(x=>x.unstable).length;
  $('#unstable-nav').textContent = unstableCount;
  function toast(message) {
    clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;
    toastTimer=setTimeout(()=>{$('#toast').hidden=true;},4200);
  }
  function showView(view) {
    if (!['overview','workbench','rubric'].includes(view)) view='overview';
    currentView=view;
    for (const item of document.querySelectorAll('[data-view]')) {
      const active=item.dataset.view===view;
      if (item.classList.contains('nav-item')) {item.classList.toggle('active',active);item.setAttribute('aria-pressed',String(active));}
    }
    for (const section of document.querySelectorAll('main > section.page')) section.hidden=section.id!==`view-${view}`;
    $('#page-label').textContent={overview:'评测总览',workbench:'案例复核',rubric:'判定规则'}[view];
    history.replaceState(null,'',`#${view}`);
    if (view==='workbench') {renderList();renderCase();}
    window.scrollTo({top:0,behavior:'instant'});
  }
  function download(value, filename) {
    const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json;charset=utf-8'});
    const url=URL.createObjectURL(blob);const anchor=document.createElement('a');
    anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function updateReviewCounts() {
    $('#review-count').textContent=reviews.size;
    $('#review-progress').textContent=`已记录 ${reviews.size} / ${data.cases.length} 条人工结论`;
  }
  function resultTag(row) {
    if (row.status!=='valid') return '<span class="tag amber">需人工复核</span>';
    return row.predicted ? '<span class="tag green">支持</span>' : '<span class="tag red">不支持</span>';
  }
  function renderOverview() {
    const a=data.metrics.dev_rep1,b=data.metrics.dev_rep2;
    const total=data.analysis.usage;
    const rounds=Object.entries(data.metrics).map(([stage,r])=>{
      const delta=(r.candidate.strict_accuracy-r.seed.strict_accuracy)*100;
      return `<div class="round"><div class="round-title"><strong>${stageNames[stage]} Dev 对照</strong><span class="delta ${delta>0?'positive':'negative'}">${delta>0?'+':''}${delta.toFixed(1)} 个百分点</span></div>${['seed','candidate'].map(policy=>`<div class="bar-row"><span>${policy==='seed'?'基线':'R3'}</span><div class="track"><div class="bar ${policy==='candidate'?'r3':''}" style="width:${(r[policy].strict_accuracy*100).toFixed(4)}%"></div></div><div class="bar-value">${pct(r[policy].strict_accuracy)} <small>· ${Math.round(r[policy].strict_accuracy*r[policy].n)}/${r[policy].n}</small></div></div>`).join('')}<div class="round-note">漏放 ${r.seed.confusion.fp} → ${r.candidate.confusion.fp} 条 · 误报 ${r.seed.confusion.fn} → ${r.candidate.confusion.fn} 条</div></div>`;
    }).join('');
    $('#view-overview').innerHTML=`
      <div class="page-heading"><div><div class="eyebrow">EVALUATION WORKSPACE / EXP06</div><h1 id="overview-title">每个版本，都要经得起复验</h1><p>学术引文支持关系评测与人工复核 · ${esc(data.meta.date)} · ${esc(data.meta.model)}</p></div><span class="quiet-pill">真实历史结果 · 无新增 API 调用</span></div>
      <div class="hero"><div><span class="tag amber">候选未晋级</span><h1>单次提升，没有稳定复现</h1><p>R3 在第一次多答对 5 条，第二次少答对 1 条。两轮均取得完整有效结果，候选未同时通过产品门槛。</p><button class="button primary" data-view="workbench">查看真实案例 <span>↗</span></button></div><div class="hero-side"><small>当前版本决策</small><b>保留原始 Prompt</b><p>R3 作为候选保存。<br>确认集按预定规则未启动。</p></div></div>
      <div class="stat-grid"><div class="stat"><div class="stat-label">不同评测样本<span>↗</span></div><div class="stat-number">42 <em>条</em></div><small>来自 ${data.meta.paper_groups} 个论文组 · 两轮使用同一批样本</small></div><div class="stat"><div class="stat-label">最终有效判定<span>✓</span></div><div class="stat-number">168<em>/168</em></div><small>两策略 × 两轮 · 格式重试恢复 2 次</small></div><div class="stat"><div class="stat-label">候选重复一致率<span>≈</span></div><div class="stat-number">92.9<em>%</em></div><small>39/42 条判断一致 · 不等于正确率</small></div><div class="stat"><div class="stat-label">记录 Token 用量<span>◇</span></div><div class="stat-number">${num(total.prompt_tokens+total.completion_tokens)}</div><small>输入 ${num(total.prompt_tokens)} · 输出 ${num(total.completion_tokens)}</small></div></div>
      <div class="two-col"><div class="card"><div class="card-header"><div><h2>正确率对照</h2><p>同一模型、同一输出保障，独立重复调用</p></div><div class="legend"><span><i></i>原始 Prompt</span><span><i class="r3"></i>R3 候选</span></div></div>${rounds}</div>
      <div class="card"><div class="decision-title"><h2>版本验收路径</h2><span class="tag gray">受控优化</span></div><div class="decision-list"><div class="decision-step"><span class="step-icon">✓</span><div><strong>冻结输入与规则</strong><small>固定模型、提示词、数据与调用预算</small></div></div><div class="decision-step"><span class="step-icon">✓</span><div><strong>完成两轮 Dev 配对复验</strong><small>首次通过；第二次漏放未减少、损失上升</small></div></div><div class="decision-step"><span class="step-icon warn">!</span><div><strong>门槛拒绝候选晋级</strong><small>少漏放、低损失、正确率不下降需同时满足</small></div></div><div class="decision-step"><span class="step-icon skip">—</span><div><strong>确认集未启动</strong><small>前置门槛未通过，当前没有确认集新结果</small></div></div></div><div class="decision-foot">这 168 条输出来自 42 条不同样本。重复调用用于观察波动，不增加独立样本数。</div></div></div>
      <div class="card"><div class="card-header"><div><h2>产品代价与可靠性</h2><p>优先减少错误引用漏放，同时控制正确引用误报与人工负担</p></div><span class="tag green">最终覆盖率 100%</span></div><div class="table-wrap"><table aria-label="完整评测指标"><thead><tr><th>轮次 / 策略</th><th>正确数</th><th>错误引用漏放</th><th>正确引用误报</th><th>综合损失</th><th>复核队列</th><th>格式重试</th><th>门槛</th></tr></thead><tbody>${Object.entries(data.metrics).flatMap(([stage,r])=>['seed','candidate'].map(policy=>{const m=r[policy];return `<tr><td>${stageNames[stage]} · ${policy==='seed'?'基线':'R3'}</td><td>${Math.round(m.n*m.strict_accuracy)}/${m.n}</td><td>${m.confusion.fp}/21</td><td>${m.confusion.fn}/21</td><td>${m.weighted_loss}</td><td>${m.review_queue}</td><td>${m.format_retry_items}</td><td>${policy==='seed'?'<span class="tag gray">对照</span>':`<span class="tag ${r.passed?'green':'amber'}">${r.passed?'通过':'未通过'}</span>`}</td></tr>`;})).join('')}</tbody></table></div><p class="table-note">综合损失 = 2 × 错误引用漏放 + 正确引用误报 + 格式弃答。权重是产品假设；人工复核的正确性没有被预先计入模型效果。</p></div>
      <div class="bottom-note"><span>提供商默认温度 · 模型名称未独立验证 · 本次不是全新外部盲测</span><button class="button small" id="export-summary">导出实验摘要 ↗</button></div>`;
  }
  function matchesFilter(item) {
    const filter=$('#case-filter').value;
    const query=$('#case-search').value.trim().toLowerCase();
    if (query && !`${item.id} ${item.claim} ${item.twist_category} ${item.audit?.title||''}`.toLowerCase().includes(query)) return false;
    if (filter==='unstable' && !item.unstable) return false;
    if (filter==='reviewed' && !reviews.has(item.id)) return false;
    if (filter==='candidate_error') {const row=item.outputs.dev_rep2.candidate;if(row.status==='valid' && row.predicted===item.expected)return false;}
    return true;
  }
  function renderList() {
    const cases=data.cases.filter(matchesFilter).sort((a,b)=>Number(b.unstable)-Number(a.unstable)||a.id.localeCompare(b.id));
    $('#case-list').innerHTML=cases.length ? cases.map(item=>`<button class="case-item ${item.id===selectedId?'selected':''}" data-case-id="${esc(item.id)}" aria-label="打开案例 ${esc(item.id)}" ${item.id===selectedId?'aria-current="true"':''}><div class="case-item-top"><span class="case-code">${esc(item.id.replace('sciciteval_','#'))}</span>${reviews.has(item.id)?'<span class="reviewed-mark">已记录 ✓</span>':item.unstable?'<span class="audit-count"><i class="mini-dot"></i>判断不一致</span>':''}</div><p>${esc(item.claim)}</p><small>${esc(item.audit?.title||item.twist_category||'常规支持关系')}</small></button>`).join('') : '<div class="empty-state">没有匹配的案例。<br>试试其他关键词或筛选条件。</div>';
    if (cases.length && !cases.some(x=>x.id===selectedId)) {selectedId=cases[0].id;renderList();return;}
    if (cases.length) renderCase();
    else $('#case-detail').innerHTML='<div class="card empty-state">没有匹配的案例。请调整搜索或筛选条件。</div>';
    updateReviewCounts();
  }
  function renderCase() {
    const item=data.cases.find(x=>x.id===selectedId);
    if (!item) return;
    const record=reviews.get(item.id);
    $('#case-detail').innerHTML=`<div class="case-top"><span class="case-id">${esc(item.id)} · 证据组 ${esc(item.group_id.replace('qasa:',''))}</span><div class="tags">${item.unstable?'<span class="tag amber">两轮判断不一致</span>':'<span class="tag gray">两轮判断一致</span>'}${record?'<span class="tag green">已保存人工记录</span>':''}</div></div>
      <div class="card claim-card"><span class="label-line">待核查的引用陈述 · CLAIM</span><p class="claim-text" lang="en">${esc(item.claim)}</p></div>
      ${item.audit?`<div class="audit-note"><strong>初步审查笔记 · ${esc(item.audit.title)} · 待领域裁定</strong>${esc(item.audit.note)}</div>`:''}
      <div class="detail-columns"><div class="card"><span class="label-line">给定的证据片段 · EVIDENCE</span><p class="evidence-text" lang="en">${esc(item.passage)}</p><div class="source-caption">证据来自该样本提供的被引文本。本界面没有补充外部论文或检索新证据。</div></div>
      <div class="review-side"><div class="card"><h3>模型判断对照</h3><table class="model-table" aria-label="当前案例模型判断"><thead><tr><th>调用轮次</th><th>原始 Prompt</th><th>R3 候选</th></tr></thead><tbody>${Object.entries(item.outputs).map(([stage,outputs])=>`<tr><td>${stageNames[stage]}</td><td>${resultTag(outputs.seed)}</td><td>${resultTag(outputs.candidate)}</td></tr>`).join('')}</tbody></table><div class="reason-list">${Object.entries(item.outputs).flatMap(([stage,outputs])=>['seed','candidate'].map(policy=>`<details><summary>${stageNames[stage]} · ${policyNames[policy]} · 查看理由${outputs[policy].format_retry_used?' · 已格式重试':''}</summary><p lang="en">${esc(outputs[policy].reason||'无有效理由，需人工查看。')}</p></details>`)).join('')}</div></div>
      <form class="card review-card" id="review-form"><h3>记录人工结论</h3><p>结论独立保存，不会改写原始标签或模型分数。</p>${Object.entries(reviewNames).map(([value,label])=>`<label class="review-choice"><input type="radio" name="decision" value="${value}" ${record?.decision===value?'checked':''} required><span>${label}</span></label>`).join('')}<label for="review-note">复核依据（必填）</label><textarea id="review-note" required minlength="3" maxlength="6000" placeholder="引用证据中的关键表述，并说明你的判断。">${esc(record?.note||'')}</textarea><button class="button primary" type="submit">保存人工记录</button><div class="review-meta">${record?`上次保存：${esc(new Date(record.updated_at).toLocaleString('zh-CN'))}`:'记录保存在当前浏览器；分享或留档请导出。'}</div></form>
      <details class="gold-reference"><summary>展开原始参考标签</summary><p><strong>${esc(item.original_label)}</strong>${item.twist_category?` · ${esc(item.twist_category)}`:''}<br>来自 SciCiteVal 的原始标注，不代表本次人工审查已经确认该标签。复核记录不会覆盖它。</p></details></div></div>`;
  }
  function renderRubric() {
    $('#view-rubric').innerHTML=`<div class="page-heading"><div><div class="eyebrow">REVIEW RUBRIC / V0.1</div><h1 id="rubric-title">先明确边界，再作出结论</h1><p>用于人工审查的建议稿。尚待领域复核，不是已经验证的自动语义风险分类器。</p></div><span class="tag amber">建议稿 · 待领域裁定</span></div><div class="rubric-grid">${data.rules.map((rule,i)=>`<article class="card rule-card"><div class="rule-number">0${i+1} / REVIEW BOUNDARY</div><h2>${esc(rule.title)}</h2><div class="rule-question">${esc(rule.question)}</div><p>${esc(rule.guidance)}</p><button class="button" data-open-case="${esc(rule.example)}">查看对应案例 ${esc(rule.example.replace('sciciteval_','#'))} ↗</button></article>`).join('')}</div><div class="rule-boundary"><h2>统一的人工审查流程</h2><ul><li>把陈述拆成实体、关系、数字和限定条件，对照给定证据逐项核查。</li><li>关键事实均被直接支持或必要蕴含时记为“支持”；存在明确矛盾或关键缺失时记为“不支持”。</li><li>专业推断、措辞意义或证据范围仍有争议时记为“证据不足 · 待复核”，并保留原文依据。</li><li>原始数据标签与人工结论分开保存。不能为了提高候选分数，改写历史标签或删除困难样本。</li></ul></div><div class="card" style="margin-top:20px"><h2>这份规则如何使用</h2><p style="font-size:12px;color:#7a8a6f;margin:12px 0 0">这里的规则用于人工审查。已有格式保障处理的是 JSON 无效后的重试与回退；本演示没有宣称已经自动识别语义歧义。案例上的“两轮判断不一致”来自两次真实输出的对比。</p></div>`;
  }
  document.addEventListener('click',event=>{
    const nav=event.target.closest('[data-view]');if(nav){showView(nav.dataset.view);return;}
    const caseButton=event.target.closest('[data-case-id]');if(caseButton){selectedId=caseButton.dataset.caseId;renderList();renderCase();return;}
    const ruleButton=event.target.closest('[data-open-case]');if(ruleButton){selectedId=ruleButton.dataset.openCase;$('#case-search').value='';$('#case-filter').value='all';showView('workbench');return;}
    if(event.target.closest('.brand')){event.preventDefault();showView('overview');return;}
    if(event.target.closest('#export-summary')){
      download({meta:data.meta,metrics:data.metrics,analysis:data.analysis},'CiteGuard-exp06-summary.json');return;
    }
    if(event.target.closest('#export-reviews')){
      if(!reviews.size){toast('尚无人工复核记录。先打开案例并保存结论。');return;}
      download({type:'CiteGuard human review records',source_experiment:data.meta.experiment,
        dataset_sha256:data.meta.dataset_sha256,rubric_version:data.meta.rubric_version,
        exported_at:new Date().toISOString(),original_labels_modified:false,
        records:[...reviews.values()]},'CiteGuard-human-reviews.json');
    }
  });
  $('#case-search').addEventListener('input',renderList);
  $('#case-filter').addEventListener('change',renderList);
  document.addEventListener('submit',event=>{
    if(event.target.id!=='review-form')return;
    event.preventDefault();
    const form=event.target;
    const decision=new FormData(form).get('decision');const note=$('#review-note').value.trim();
    if(!allowedDecisions.has(decision)||note.length<3){toast('请选择结论，并填写至少 3 个字符的复核依据。');return;}
    reviews.set(selectedId,{id:selectedId,decision,note,updated_at:new Date().toISOString()});
    try{localStorage.setItem(storageKey,JSON.stringify([...reviews.values()]));storageAvailable=true;}catch(_){storageAvailable=false;}
    renderList();renderCase();updateReviewCounts();
    toast(storageAvailable?'人工结论已保存。原始标签和实验分数未改变。':'浏览器存储不可用，请立即导出本次复核记录。');
  });
  renderOverview();renderRubric();updateReviewCounts();showView(location.hash.slice(1)||'overview');
  if(!storageAvailable)toast('当前浏览器存储不可用，复核后请导出记录。');
})();
