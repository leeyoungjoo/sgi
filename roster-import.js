/* 지부 설정 > 엑셀 파일로 명단 불러오기
   - "4부 도전 명단"(신입·재입회 좌담회 개인별 참석현황)과 "회우 명단"(개인별 좌담회 참석현황) .xls 파일을
     이 기기(브라우저)에서만 읽어서 명단에 합친 뒤, 평소처럼 [저장]으로 서버에 저장합니다.
   - 파일 자체는 어디에도 올리지 않습니다.
   - sub.html 의 state, newMemberId, renderTabs, renderAll, saveRoster, canEditNow, needEdit, showToast, escapeHtml 을 사용합니다. */

let importPending = { fourBu: null, newMembers: null };  // 종류별로 읽어 둔 파일 내용
let importDeleteMissing = { fourBu: false, newMembers: false };

function loadXlsxLib() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "vendor/xlsx.full.min.js";
    s.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error("엑셀 읽기 도구를 불러오지 못했습니다."));
    s.onerror = () => reject(new Error("엑셀 읽기 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요."));
    document.head.appendChild(s);
  });
}

const IMPORT_DEPTS = ["장년부", "여성부", "남자부", "여자부"];  // 이 네 부서만 명단에 넣음
const normDist = v => String(v || "").trim().replace(/\s*지구$/, "");
const normGroup = v => String(v || "").trim().replace(/\s*반$/, "");

function impCell(v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); }

async function readSheetRows(file) {
  const XLSX = await loadXlsxLib();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const rows = [];
  wb.SheetNames.forEach(n => {
    XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "", raw: false, blankrows: false })
      .forEach(r => rows.push(r.map(impCell)));
  });
  return rows;
}

function findYear(rows, upto, re) {
  for (let i = 0; i < Math.min(upto, rows.length); i++) {
    for (const c of rows[i]) { const m = c.match(re); if (m) return parseInt(m[1], 10); }
  }
  return null;
}

// 4부 도전 명단: 지부 | 지구 | 반 | 성명 | 부서 | 역직 | 등록일 | 1~12월 | 정규 | 정규 | 연고자 성명 | 역직
// 정규좌담회 참석 = ★ (☆ 입회 전, △ 방문, ♡ 우호는 세지 않음)
function parseFourBuRows(rows) {
  const out = [], skipped = [];
  let hdr = null, idx = null;
  const year = findYear(rows, rows.length, /(\d{4})년\s*월별/) || findYear(rows, 6, /(\d{4})년/) || new Date().getFullYear();
  for (const r of rows) {
    if (r.includes("성명") && r.includes("지구") && r.includes("반")) {
      hdr = r;
      const names = r.map((h, i) => h === "성명" ? i : -1).filter(i => i >= 0);
      idx = {
        name: names[0], conn: names.length > 1 ? names[names.length - 1] : -1,
        dist: r.indexOf("지구"), group: r.indexOf("반"), dept: r.indexOf("부서"),
        months: r.map((h, i) => /^\d{1,2}$/.test(h) && +h >= 1 && +h <= 12 ? [i, +h] : null).filter(Boolean)
      };
      continue;
    }
    if (!hdr || !/^\d+$/.test(r[0] || "")) continue;
    const name = r[idx.name] || "";
    if (!name) continue;
    const dept = r[idx.dept] || "";
    if (!IMPORT_DEPTS.includes(dept)) { skipped.push(`${name}(${dept || "부서 없음"})`); continue; }
    out.push({
      name, dept, district: normDist(r[idx.dist]), group: normGroup(r[idx.group]),
      connection: idx.conn >= 0 ? (r[idx.conn] || "") : "",
      slots: idx.months.filter(([i]) => (r[i] || "").includes("★")).map(([, m]) => `${String(year % 100).padStart(2, "0")}.${String(m).padStart(2, "0")}`),
      year
    });
  }
  return { ok: !!hdr, rows: out, bad: [], skipped, year };
}

// 회우 명단: No. | 부서 | 성명 | 역직 | 소속(…OO지구 OO반) | 입회년도 | 교학 | 1월~12월 | 정규 | 방문 | 우호
// 정규좌담회 참석 = O (♡ 우호, - 불참)
function parseNewMemberRows(rows) {
  const out = [], bad = [], skipped = [];
  let hdr = null, idx = null;
  const year = findYear(rows, 6, /(\d{4})년/) || new Date().getFullYear();
  for (const r of rows) {
    if (r.includes("성명") && r.includes("소속")) {
      hdr = r;
      idx = {
        name: r.indexOf("성명"), dept: r.indexOf("부서"), aff: r.indexOf("소속"),
        months: r.map((h, i) => { const m = h.match(/^(\d{1,2})월$/); return m ? [i, +m[1]] : null; }).filter(Boolean)
      };
      continue;
    }
    if (!hdr || !/^\d+$/.test(r[0] || "")) continue;
    const name = r[idx.name] || "";
    if (!name) continue;
    const dept = r[idx.dept] || "";
    if (!IMPORT_DEPTS.includes(dept)) { skipped.push(`${name}(${dept || "부서 없음"})`); continue; }
    const aff = r[idx.aff] || "";
    // 소속: "동제주권 제남지역 이도지부 공설지구 공설반" → 지부 다음이 지구, 그 다음이 반 ("지구"·"반"이 없어도 됨)
    const tok = aff.split(" ").filter(Boolean);
    const bi = tok.findIndex(t => /지부$/.test(t));
    let dist = "", grp = "";
    if (bi >= 0 && tok[bi + 1]) { dist = tok[bi + 1]; grp = tok[bi + 2] || ""; }
    else { const m = aff.match(/(\S+?)지구\s*(\S*?)$/); if (m) { dist = m[1]; grp = m[2]; } }
    if (!dist) { bad.push(`${name} (소속: ${aff || "없음"})`); continue; }
    out.push({
      name, dept, district: normDist(dist), group: normGroup(grp),
      slots: idx.months.filter(([i]) => /^[Oo○◯]$/.test(r[i] || "")).map(([, mm]) => `${String(year % 100).padStart(2, "0")}.${String(mm).padStart(2, "0")}`),
      year
    });
  }
  return { ok: !!hdr, rows: out, bad, skipped, year };
}

// 파일의 지구·반 이름을 지부 설정의 이름에 맞춤 (예: 반 "2" → "이도2", "추자도" → "추자"). 없으면 설정에 추가할 이름을 돌려줌
function resolvePlace(cfg, dist, group) {
  const ds = cfg.districts;
  const nd = normDist(dist);
  let d = ds.find(x => normDist(x) === nd) || ds.find(x => nd.startsWith(normDist(x)) || normDist(x).startsWith(nd)) || nd;
  if (!ds.includes(d)) ds.push(d);
  const gs = cfg.groups[d] || (cfg.groups[d] = []);
  let g = "";
  const ng = normGroup(group);
  if (ng) {
    const cands = /^\d+$/.test(ng) ? [normDist(d) + ng, ng] : [ng];
    g = gs.find(x => cands.includes(normGroup(x))) || gs.find(x => ng.startsWith(normGroup(x)) || normGroup(x).startsWith(ng)) || cands[0];
    if (!gs.includes(g)) gs.push(g);
  }
  return { district: d, group: g };
}

function sortSlots(a) { return a.filter(Boolean).sort((x, y) => x.localeCompare(y)); }

// 읽은 파일 내용을 지금 명단에 합친 결과(미리보기용 새 명단)를 만듦
function buildImport(key, parsed, base) {
  const cfg = base.config;
  const list = base[key];
  const used = new Set();
  const added = [], changed = [], same = [];
  const fields = key === "fourBu" ? ["dept", "district", "group", "connection", "slots"] : ["dept", "district", "group", "slots", "count"];
  parsed.forEach(x => {
    const p = resolvePlace(cfg, x.district, x.group);
    const yy = String(x.year % 100).padStart(2, "0") + ".";
    // 같은 이름 중에서 같은 지구·반 → 같은 지구 → 아무나 순으로 찾음 (이미 짝지은 사람은 제외)
    const cands = list.filter(m => !used.has(m) && (m.name || "").trim() === x.name);
    const m = cands.find(c => normDist(c.district) === normDist(p.district) && normGroup(c.group) === normGroup(p.group)) || cands.find(c => normDist(c.district) === normDist(p.district)) || cands[0];
    if (m) {
      used.add(m);
      const before = JSON.stringify(fields.map(f => m[f] ?? ""));
      const keep = (m.slots || []).filter(s => s && !s.startsWith(yy));
      let slots = sortSlots([...new Set([...keep, ...x.slots])]);
      m.dept = x.dept || m.dept;
      m.district = p.district;
      m.group = p.group || m.group;
      if (key === "fourBu") {
        if (x.connection) m.connection = x.connection;
        slots = slots.slice(-10);
        m.slots = [...slots, ...Array(10 - slots.length).fill("")];
      } else {
        m.slots = slots;
        m.count = slots.length;
      }
      (before === JSON.stringify(fields.map(f => m[f] ?? "")) ? same : changed).push(m.name);
    } else {
      const slots = sortSlots(x.slots);
      const nm = key === "fourBu"
        ? { id: newMemberId(), no: list.length + 1, dept: x.dept || "여성부", district: p.district, group: p.group, name: x.name, actPray: "", connection: x.connection || "",
            slots: [...slots.slice(-10), ...Array(Math.max(0, 10 - slots.length)).fill("")] }
        : { id: newMemberId(), district: p.district, dept: x.dept || "여성부", group: p.group, name: x.name, count: slots.length, slots, actPray: "", connection: "" };
      list.push(nm);
      used.add(nm);
      added.push(x.name);
    }
  });
  const missing = list.filter(m => !used.has(m));
  return { added, changed, same, missing };
}

async function onImportFiles(key, input) {
  if (!canEditNow()) { needEdit(); input.value = ""; return; }
  const files = [...input.files];
  input.value = "";
  if (!files.length) return;
  const box = document.getElementById("impResult");
  box.innerHTML = `<p class="imp-msg">파일을 읽는 중...</p>`;
  try {
    const rows = [], bad = [], skipped = [], names = [];
    for (const f of files) {
      const sheet = await readSheetRows(f);
      const isNm = sheet.some(r => r.includes("성명") && r.includes("소속"));
      const is4 = sheet.some(r => r.includes("성명") && r.includes("지구") && r.includes("반"));
      if (key === "fourBu" && !is4) throw new Error(`'${f.name}'은(는) 4부 도전 명단 형식이 아닙니다.${isNm ? " 회우 명단 칸에서 선택하세요." : ""}`);
      if (key === "newMembers" && !isNm) throw new Error(`'${f.name}'은(는) 회우 명단 형식이 아닙니다.${is4 ? " 4부 도전 명단 칸에서 선택하세요." : ""}`);
      const p = key === "fourBu" ? parseFourBuRows(sheet) : parseNewMemberRows(sheet);
      rows.push(...p.rows);
      bad.push(...p.bad);
      skipped.push(...p.skipped);
      names.push(f.name);
    }
    if (!rows.length) throw new Error(skipped.length ? "장년부·여성부·남자부·여자부 회원이 없습니다." : "파일에서 명단을 찾지 못했습니다.");
    importPending[key] = { rows, bad, skipped, names };
    importDeleteMissing[key] = false;
    renderImportPreview();
  } catch (err) {
    importPending[key] = null;
    renderImportPreview();
    box.insertAdjacentHTML("afterbegin", `<p class="imp-msg imp-err">${escapeHtml(err.message)}</p>`);
  }
}

function importPreviewState() {
  const base = JSON.parse(JSON.stringify(state));
  base.config = base.config || {};
  base.config.districts = (base.config.districts || []).slice();
  base.config.groups = base.config.groups || {};
  const before = JSON.stringify({ d: base.config.districts, g: base.config.groups });
  const res = {};
  ["fourBu", "newMembers"].forEach(k => {
    if (!importPending[k]) return;
    if (!Array.isArray(base[k])) base[k] = [];
    res[k] = buildImport(k, importPending[k].rows, base);
    if (importDeleteMissing[k]) { const miss = new Set(res[k].missing); base[k] = base[k].filter(m => !miss.has(m)); }
  });
  const cfgChanged = before !== JSON.stringify({ d: base.config.districts, g: base.config.groups });
  return { base, res, cfgChanged };
}

function renderImportPreview() {
  const box = document.getElementById("impResult");
  if (!importPending.fourBu && !importPending.newMembers) { box.innerHTML = ""; return; }
  const { base, res, cfgChanged } = importPreviewState();
  const LABEL = { fourBu: "4부 도전 명단", newMembers: "회우 명단" };
  const names = a => a.length ? `<div class="imp-names">${a.slice(0, 40).map(n => escapeHtml(n)).join(", ")}${a.length > 40 ? ` 외 ${a.length - 40}명` : ""}</div>` : "";
  let html = "";
  ["fourBu", "newMembers"].forEach(k => {
    const r = res[k];
    if (!r) return;
    const p = importPending[k];
    html += `<div class="imp-card">
      <div class="imp-title">${LABEL[k]} <span class="imp-files">${p.names.map(escapeHtml).join(", ")} · ${p.rows.length}명</span>
        <button type="button" class="imp-x" title="취소" onclick="importPending['${k}']=null;renderImportPreview()">×</button></div>
      <div class="imp-stats"><span class="imp-add">추가 ${r.added.length}</span><span class="imp-chg">변경 ${r.changed.length}</span><span>그대로 ${r.same.length}</span><span class="imp-miss">파일에 없음 ${r.missing.length}</span></div>
      ${r.added.length ? `<details><summary>추가될 사람 ${r.added.length}명</summary>${names(r.added)}</details>` : ""}
      ${r.changed.length ? `<details><summary>바뀔 사람 ${r.changed.length}명</summary>${names(r.changed)}</details>` : ""}
      ${r.missing.length ? `<details><summary>지금 명단에만 있는 사람 ${r.missing.length}명</summary>${names(r.missing.map(m => m.name))}</details>
        <label class="imp-del"><input type="checkbox" ${importDeleteMissing[k] ? "checked" : ""} onchange="importDeleteMissing['${k}']=this.checked;renderImportPreview()"> 파일에 없는 ${r.missing.length}명은 명단에서 삭제</label>` : ""}
      ${p.skipped.length ? `<details><summary>부서가 장년부·여성부·남자부·여자부가 아니라 제외 ${p.skipped.length}명</summary>${names(p.skipped)}</details>` : ""}
      ${p.bad.length ? `<p class="imp-msg imp-err">소속을 읽지 못해 건너뜀: ${p.bad.map(escapeHtml).join(", ")}</p>` : ""}
    </div>`;
  });
  if (cfgChanged) html += `<p class="imp-msg">지부 설정에 없던 지구·반이 추가됩니다: 지구 ${escapeHtml(base.config.districts.join(", "))}</p>`;
  html += `<p class="imp-msg">참석한 달은 파일의 해당 연도만 바꾸고, 다른 연도 기록과 활동자·기원자는 그대로 둡니다. 올린 명단은 반별 → 장년부·여성부·남자부·여자부 → 이름 가나다순으로 정렬됩니다.</p>
    <button type="button" class="btn btn-save-modal imp-apply" onclick="applyImport()">명단에 반영하고 저장</button>`;
  box.innerHTML = html;
}

function sortByGroupName(list, cfg) {
  const ds = cfg.districts || [];
  const order = (arr, v) => { const i = arr.indexOf(v); return i < 0 ? arr.length : i; };
  list.sort((a, b) =>
    order(ds, a.district) - order(ds, b.district) ||
    order((cfg.groups || {})[a.district] || [], a.group || "") - order((cfg.groups || {})[b.district] || [], b.group || "") ||
    order(IMPORT_DEPTS, a.dept) - order(IMPORT_DEPTS, b.dept) ||
    (a.name || "").localeCompare(b.name || "", "ko"));
}

function applyImport() {
  if (!canEditNow()) { needEdit(); return; }
  const { base, res } = importPreviewState();
  const parts = [];
  if (res.fourBu) parts.push(`4부 추가 ${res.fourBu.added.length}·변경 ${res.fourBu.changed.length}${importDeleteMissing.fourBu ? `·삭제 ${res.fourBu.missing.length}` : ""}`);
  if (res.newMembers) parts.push(`회우 추가 ${res.newMembers.added.length}·변경 ${res.newMembers.changed.length}${importDeleteMissing.newMembers ? `·삭제 ${res.newMembers.missing.length}` : ""}`);
  const del = (importDeleteMissing.fourBu && res.fourBu?.missing.length) || (importDeleteMissing.newMembers && res.newMembers?.missing.length);
  if (del && !confirm(`파일에 없는 사람을 명단에서 삭제합니다.\n${parts.join("\n")}\n\n계속할까요?`)) return;
  // 올린 명단: 지구 → 반(지부 설정 순서) → 부서(장년부·여성부·남자부·여자부) → 이름 가나다순
  if (res.fourBu) sortByGroupName(base.fourBu, base.config);
  if (res.newMembers) sortByGroupName(base.newMembers, base.config);
  state.config = base.config;
  state.fourBu = base.fourBu;
  state.newMembers = base.newMembers;
  importPending = { fourBu: null, newMembers: null };
  importDeleteMissing = { fourBu: false, newMembers: false };
  document.getElementById("impResult").innerHTML = "";
  closeConfig();
  renderTabs();
  renderAll();
  showToast(`엑셀 반영: ${parts.join(" / ")}`);
  saveRoster();
}
