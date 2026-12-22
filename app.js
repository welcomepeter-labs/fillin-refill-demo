/* global Fillin */
"use strict";

const { stations, controllerEvents, seed, saveProduct, recordUsage, recordController, deviceState, summary } = Fillin;
const storageKey = "fillin-team-demo-v1";
const content = document.querySelector("#content");
const stationName = (id) => stations.find((item) => item.id === id)?.name ?? id;
const number = new Intl.NumberFormat("ko-KR");
const date = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const ml = (quantity) => number.format(quantity) + " mL";
const time = (value) => value ? date.format(new Date(value)) : "—";
const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const selected = (current, possible) => current === possible ? " selected" : "";
const icons = {
  home: '<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-7h6v7"/>',
  stock: '<path d="m3 7 9-4 9 4-9 5-9-5v10l9 4 9-4V7M12 12v9M7.5 5l9 5"/>',
  chart: '<path d="M3 3v18h18M7 16l4-5 4 2 5-7"/>',
  device: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2.5 2.5 0 0 0 4 0"/>',
  droplet: '<path d="M12 2c-3 5-7 8-7 13a7 7 0 0 0 14 0c0-5-4-8-7-13z"/>',
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + "</svg>";
}
document.querySelectorAll("[data-icon]").forEach((element) => { element.innerHTML = icon(element.dataset.icon); });

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.version === 1) return saved;
  } catch { /* Start with the demo fixture if storage is unavailable. */ }
  return seed();
}

let state = load();
let activeStation = stations[0].id;
let slot = state.products[0].id;
let usageStation = "all";
let days = 7;
let feedbackTimer;
let page = "home";

const connected = () => state.products.filter((item) => item.name);
const unread = () => state.alerts.filter((item) => !item.read && !item.resolvedAt).length;
const activeAlerts = () => state.alerts.filter((item) => !item.resolvedAt);
const siteOptions = (current, all = false) => (all ? '<option value="all">전체 스테이션</option>' : "") + stations.map((station) =>
  `<option value="${station.id}"${selected(current, station.id)}>${station.name}</option>`).join("");
const badge = (label, tone = "normal") => `<span class="badge ${tone}">${label}</span>`;
const empty = (message) => `<div class="empty">${message}</div>`;
const headings = (title, copy, action = "") => `<div class="page-heading"><div><h1>${title}</h1><p>${copy}</p></div>${action}</div>`;
const panelHead = (title, context, link = "") => `<header class="panel-head"><div><h2>${title}</h2><span>${context}</span></div>${link}</header>`;
const link = (target, label, style = "") => `<a class="${style || "text-link"}" href="#${target}">${label}</a>`;

function tank(product) {
  const percent = Math.round(product.stock / product.capacity * 100);
  const low = Boolean(product.name && product.stock <= product.threshold);
  const levelLabel = low ? "임계값 도달" : "정상";
  const stock = product.name
    ? `<div class="tank ${low ? "low" : ""}" role="img" aria-label="${escape(product.name)} ${percent}%"><i style="height:${percent}%"></i><strong>${percent}%</strong></div>
      <strong class="tank-volume">${ml(product.stock)}</strong><div class="tank-meta"><span>임계값 ${ml(product.threshold)}</span>${badge(levelLabel, low ? "warning" : "normal")}</div>`
    : `<div class="tank empty-tank"><span>연결 가능한 빈 슬롯</span></div>${link("inventory", "제품 등록")}`;
  return `<article class="tank-card"><div class="tank-title"><strong>${escape(product.name || "미연결")}</strong><span>슬롯 ${product.slot}</span></div>${stock}</article>`;
}

function graph(trend) {
  const maximum = Math.max(1, ...trend.map(([, value]) => value));
  const density = trend.length > 14 ? " compact" : "";
  return `<div class="bar-chart${density}" role="img" aria-label="기간별 일일 원액 사용량">${trend.map(([label, quantity], index) =>
    `<div class="bar-col" title="${label} · ${ml(quantity)}"><div class="bar-track"><i style="height:${quantity / maximum * 100}%"></i></div><span>${trend.length <= 14 || index % 5 === 0 || index === trend.length - 1 ? label.slice(5).replace("-", "/") : ""}</span></div>`).join("")}</div>`;
}

function alertsList(alerts, manage = false) {
  if (!alerts.length) return empty("표시할 발주 알림이 없습니다.");
  return `<ul class="records">${alerts.map((item) => `<li><div><strong>${escape(item.name)} ${badge(item.resolvedAt ? "해소" : item.read ? "확인" : "확인 필요", item.resolvedAt ? "normal" : "warning")}</strong><span>${stationName(item.station)} · 감지 ${ml(item.stock)} / 임계값 ${ml(item.threshold)}</span></div>${manage && !item.read ? `<button type="button" class="button secondary" data-read="${escape(item.id)}">확인</button>` : `<time>${time(item.timestamp)}</time>`}</li>`).join("")}</ul>`;
}

function logsTable(logs) {
  if (!logs.length) return empty("등록된 장비 로그가 없습니다.");
  return `<div class="table-scroll"><table><thead><tr><th scope="col">시각 (KST)</th><th scope="col">장비</th><th scope="col">제어 이벤트</th><th scope="col">상태</th></tr></thead><tbody>
    ${logs.map((event) => `<tr><td>${time(event.timestamp)}</td><td>${event.station}</td><td><strong>${escape(event.title)}</strong><small>${escape(event.message)}</small></td><td>${badge(event.severity === "error" ? "오류" : "정상", event.severity === "error" ? "critical" : "normal")}</td></tr>`).join("")}</tbody></table></div>`;
}

function home() {
  const usage = summary(state, new Date(), 7);
  const stationsWithErrors = stations.filter((station) => deviceState(state, station.id).error).length;
  const metrics = [
    ["inventory", "stock", "연결 제품", `${connected().length}종`, "스테이션 2대"],
    ["usage", "chart", "오늘 원액 사용량", ml(usage.trend.at(-1)[1]), "리필 사용 기록 기준"],
    ["devices", "device", "오류 장비", `${stationsWithErrors}대`, "최신 오류·복구 상태"],
    ["alerts", "bell", "재고 임계값 알림", `${activeAlerts().length}건`, unread() ? `미확인 ${unread()}건` : "현재 미확인 알림 없음"],
  ];
  return headings("운영 현황", "기기에 연결된 원액 잔량과 오늘 확인할 작업입니다.", link("inventory", "제품·재고 관리", "button")) +
    `<div class="metrics">${metrics.map(([target, symbol, label, value, detail]) => `<a href="#${target}"><span>${icon(symbol)} ${label}</span><strong>${value}</strong><small>${detail}</small></a>`).join("")}</div>
    <section class="panel">${panelHead("리필스테이션 원액 잔량", "스테이션당 3개 슬롯 · mL", link("inventory", "재고 등록"))}
      <div class="station-tabs" role="group" aria-label="스테이션 선택">${stations.map((station) => `<button data-station="${station.id}" aria-pressed="${activeStation === station.id}"><strong>${station.name}</strong><small>${station.location} · ${station.id}</small>${deviceState(state, station.id).error ? badge("점검 필요", "critical") : badge("정상")}</button>`).join("")}</div>
      <div class="tanks">${state.products.filter((item) => item.station === activeStation).map(tank).join("")}</div>
    </section>
    <div class="dashboard-grid">
      <section class="panel">${panelHead("최근 7일 사용량", ml(usage.total), link("usage", "사용 분석"))}${graph(usage.trend)}</section>
      <section class="panel">${panelHead("발주 알림", "임계값 도달", link("alerts", "전체 알림"))}${alertsList(activeAlerts().slice(0, 3))}</section>
      <section class="panel span-two">${panelHead("최근 장비 상태 로그", "제어기 이벤트", link("devices", "전체 로그"))}${logsTable(state.logs.slice(0, 4))}</section>
    </div>`;
}

function inventory() {
  const product = state.products.find((item) => item.id === slot);
  return headings("제품·재고 등록", "연결 슬롯에 제품을 등록하고 현재 재고와 알림 임계값을 설정합니다.") +
    `<div class="dashboard-grid inventory-grid">
      <section class="panel">${panelHead("연결 제품", "현재 재고")}
        <ul class="records">${state.products.map((item) => `<li><div><strong>${escape(item.name || "미연결")}</strong><span>${stationName(item.station)} · 슬롯 ${item.slot}</span></div><div class="record-actions">${item.name ? ml(item.stock) : "—"}<button type="button" data-edit="${item.id}" class="button secondary${slot === item.id ? " current" : ""}">${item.name ? "수정" : "등록"}</button></div></li>`).join("")}</ul>
      </section>
      <section class="panel">${panelHead(product.name ? "제품·재고 수정" : "연결 제품 등록", stationName(product.station) + " · 슬롯 " + product.slot)}
        <form id="product-form" class="form">
          <label>제품명<input name="name" required maxlength="40" value="${escape(product.name)}" placeholder="예: 주방 세제"></label>
          <label>현재 재고 (mL)<input name="stock" type="number" min="0" max="1000000" step="1" required value="${product.stock}"></label>
          <label>알림 임계값 (mL)<input name="threshold" type="number" min="0" max="1000000" step="1" required value="${product.threshold}"></label>
          <label>탱크 최대 용량 (mL)<input name="capacity" type="number" min="1" max="1000000" step="1" required value="${product.capacity}"></label>
          <p class="hint">현재 재고가 임계값 이하에 도달하면 발주 알림이 생성됩니다.</p>
          <button class="button">저장</button>
        </form>
      </section>
    </div>`;
}

function usageView() {
  const usage = summary(state, new Date(), days, usageStation);
  return headings("사용 분석", "리필 기록에서 기간과 스테이션별 원액 사용량을 확인합니다.") +
    `<div class="filters"><label>스테이션 <select id="usage-station">${siteOptions(usageStation, true)}</select></label><label>기간 <select id="usage-days"><option value="7"${selected(days, 7)}>최근 7일</option><option value="30"${selected(days, 30)}>최근 30일</option></select></label></div>
    <div class="dashboard-grid">
      <section class="panel">${panelHead("일별 사용량", ml(usage.total))}${graph(usage.trend)}
        <ul class="records">${usage.byProduct.map(([name, quantity]) => `<li><strong>${escape(name)}</strong><span>${ml(quantity)}</span></li>`).join("") || "<li>해당 기간에 사용 기록이 없습니다.</li>"}</ul></section>
      <section class="panel">${panelHead("리필 사용 기록", "데모 입력")}
        <form id="usage-form" class="form"><label>연결 제품<select name="productId" required>${connected().map((product) => `<option value="${product.id}">${escape(product.name)} · ${stationName(product.station)} (${ml(product.stock)})</option>`).join("")}</select></label>
          <label>사용량 (mL)<input name="quantity" type="number" min="1" step="1" required value="250"></label>
          <label>휴대전화 (선택 · 테스트 번호)<input name="phone" type="tel" maxlength="16" autocomplete="off" placeholder="예: 010-0000-0000"></label>
          <p class="hint">기본 식별 기준은 기록 시각입니다. 번호를 입력하면 끝 4자리만 데모에 저장됩니다.</p><button class="button">사용 기록 저장</button></form>
      </section>
      <section class="panel span-two">${panelHead("리필 이력", `${usage.usages.length}건`)}
        ${usage.usages.length ? `<div class="table-scroll"><table><thead><tr><th scope="col">기록 시각 (KST)</th><th scope="col">장비</th><th scope="col">제품</th><th scope="col">사용량</th><th scope="col">휴대전화</th></tr></thead><tbody>${usage.usages.slice(0, 30).map((event) => `<tr><td>${time(event.timestamp)}</td><td>${event.station}</td><td>${escape(event.name)}</td><td>${ml(event.quantity)}</td><td>${event.phoneLast4 ? "•••• " + escape(event.phoneLast4) : "—"}</td></tr>`).join("")}</tbody></table></div>` : empty("선택한 기간의 리필 이력이 없습니다.")}</section>
    </div>`;
}

function devices() {
  return headings("장비 상태 로그", "리필스테이션 제어기에서 보고하는 정상 통신, 오류, 복구 이벤트를 확인합니다.") +
    `<div class="dashboard-grid">
      <section class="panel">${panelHead("스테이션 상태", "마지막 제어 이벤트")}<ul class="records">${stations.map((station) => {
        const status = deviceState(state, station.id);
        return `<li><div><strong>${station.name}</strong><span>${station.id} · ${station.location} · ${time(status.lastSeen)}</span></div>${status.error ? badge("점검 필요", "critical") : badge("정상")}</li>`;
      }).join("")}</ul></section>
      <section class="panel">${panelHead("제어 이벤트 테스트", "시뮬레이션")}<form id="device-form" class="form">
        <label>스테이션<select name="station">${siteOptions(stations[0].id)}</select></label><label>이벤트<select name="code">${Object.entries(controllerEvents).map(([key, value]) => `<option value="${key}">${value.title}</option>`).join("")}</select></label>
        <button class="button">로그 추가</button></form></section>
      <section class="panel span-two">${panelHead("제어 이벤트 이력", `${state.logs.length}건`)}${logsTable(state.logs)}</section>
    </div>`;
}

function alertView() {
  return headings("발주 알림", "연결 제품의 재고가 지정한 임계값 이하에 도달하면 알립니다.", link("inventory", "임계값 설정", "button secondary")) +
    `<section class="panel">${panelHead("임계값 알림 이력", `진행 중 ${activeAlerts().length}건 · 콘솔 내 알림`)}${alertsList(state.alerts, true)}</section>
    <section class="panel">${panelHead("발주 기능 로드맵", "")}<ol class="roadmap"><li>${badge("MVP")}<strong>임계값 알림</strong><p>현재 재고를 기준으로 확인이 필요한 품목을 알립니다.</p></li><li>${badge("다음 단계", "neutral")}<strong>예측 기반 알림</strong><p>사용량 데이터가 쌓이면 소진 예상 시점으로 알립니다.</p></li><li>${badge("후속 단계", "neutral")}<strong>자동 발주</strong><p>발주 제안, 점주 확인 및 공급사 주문을 연결할 예정입니다.</p></li></ol></section>`;
}

const pages = { home, inventory, usage: usageView, devices, alerts: alertView };
function render() {
  page = location.hash.slice(1);
  if (!Object.hasOwn(pages, page)) page = "home";
  document.querySelectorAll("[data-nav]").forEach((item) => {
    if (item.dataset.nav === page) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  const count = document.querySelector("#unread-count");
  count.hidden = unread() === 0;
  count.textContent = unread();
  content.innerHTML = pages[page]();
}

function notify(message) {
  const feedback = document.querySelector("#feedback");
  feedback.textContent = message;
  feedback.hidden = false;
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 4500);
}

function update(action, message) {
  const next = structuredClone(state);
  const alerts = next.alerts.length;
  try {
    action(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
    state = next;
    render();
    notify(message + (next.alerts.length > alerts ? " 새로운 발주 알림이 생성됐습니다." : ""));
  } catch (error) {
    notify(error instanceof Error ? error.message : "기록을 저장할 수 없습니다.");
  }
}

content.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.station) {
    activeStation = button.dataset.station;
    render();
    content.querySelector(`[data-station="${activeStation}"]`)?.focus();
  } else if (button.dataset.edit) {
    slot = button.dataset.edit;
    render();
    content.querySelector("#product-form input")?.focus();
  } else if (button.dataset.read) {
    update((next) => { next.alerts.find((item) => item.id === button.dataset.read).read = true; }, "알림을 확인했습니다.");
    content.querySelector("[data-read]")?.focus();
  }
});

content.addEventListener("change", (event) => {
  if (event.target.id === "usage-station") usageStation = event.target.value;
  else if (event.target.id === "usage-days") days = Number(event.target.value);
  else return;
  const controlId = event.target.id;
  render();
  document.getElementById(controlId)?.focus();
});

content.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(event.target));
  const now = new Date().toISOString();
  if (event.target.id === "product-form") update((next) => saveProduct(next, { ...input, id: slot }, now), "제품과 재고를 저장했습니다.");
  if (event.target.id === "usage-form") update((next) => recordUsage(next, input, now), "사용량을 기록하고 재고를 차감했습니다.");
  if (event.target.id === "device-form") update((next) => recordController(next, input.station, input.code, now), "제어 이벤트를 기록했습니다.");
});

window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
  content.focus({ preventScroll: true });
});
render();
