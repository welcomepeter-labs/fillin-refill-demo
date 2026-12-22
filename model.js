(function (root) {
  "use strict";

  const stations = [
    { id: "RS-001", name: "리필스테이션 01", location: "1층 로비" },
    { id: "RS-002", name: "리필스테이션 02", location: "2층 커뮤니티" },
  ];
  const usageDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });
  const day = (value) => usageDay.format(new Date(value));
  const dateOffset = (date, days) => new Date(new Date(date).getTime() + days * 86400000);
  const error = (message) => { throw new Error(message); };
  const volume = (value, label) => {
    const number = Number(value);
    if (String(value).trim() === "" || !Number.isSafeInteger(number) || number < 0 || number > 1000000) {
      error(`${label}은 0~1,000,000 사이의 정수 mL로 입력하세요.`);
    }
    return number;
  };

  function idAt(records, timestamp) {
    let sequence = 1;
    while (records.some((record) => record.id === `${timestamp}/${sequence}`)) sequence++;
    return `${timestamp}/${sequence}`;
  }

  function checkThreshold(state, product, timestamp) {
    const active = state.alerts.find((item) => item.productId === product.id && !item.resolvedAt);
    if (product.stock > product.threshold || !product.name) {
      if (active) active.resolvedAt = timestamp;
      return;
    }
    if (active) return;
    state.alerts.unshift({
      id: idAt(state.alerts, timestamp), productId: product.id, name: product.name, station: product.station,
      stock: product.stock, threshold: product.threshold, timestamp, read: false, resolvedAt: null,
    });
  }

  function saveProduct(state, input, timestamp) {
    const product = state.products.find((item) => item.id === input.id);
    if (!product) error("등록 가능한 연결 슬롯을 선택하세요.");
    const name = String(input.name).trim();
    if (!name || name.length > 40) error("제품명을 1~40자로 입력하세요.");
    if (state.products.some((other) => other.id !== product.id && other.station === product.station && other.name.toLowerCase() === name.toLowerCase())) {
      error("같은 스테이션에 이미 연결된 제품입니다.");
    }
    const stock = volume(input.stock, "현재 재고");
    const threshold = volume(input.threshold, "임계값");
    const capacity = volume(input.capacity, "최대 용량");
    if (!capacity || stock > capacity || threshold > capacity) error("최대 용량은 0보다 크고, 현재 재고와 임계값 이상이어야 합니다.");
    if (product.name && product.name !== name) {
      const previousAlert = state.alerts.find((item) => item.productId === product.id && !item.resolvedAt);
      if (previousAlert) previousAlert.resolvedAt = timestamp;
    }
    Object.assign(product, { name, stock, threshold, capacity, updatedAt: timestamp });
    checkThreshold(state, product, timestamp);
  }

  function recordUsage(state, input, timestamp) {
    const product = state.products.find((item) => item.id === input.productId && item.name);
    if (!product) error("사용할 연결 제품을 선택하세요.");
    const quantity = volume(input.quantity, "사용량");
    if (quantity === 0 || quantity > product.stock) error("사용량은 1 mL 이상이며 현재 재고 이하여야 합니다.");
    const phone = String(input.phone ?? "").trim();
    const normalized = phone.replace(/[\s()-]/g, "");
    if (phone && !/^\+?\d{7,15}$/.test(normalized)) error("전화번호를 확인하거나 빈칸으로 두세요.");

    const contact = {
      phoneNumber: normalized.replace(/^(01\d)(\d{3,4})(\d{4})$/, "$1-$2-$3"),
    };
    state.usage.unshift({
      id: idAt(state.usage, timestamp), timestamp, productId: product.id, name: product.name,
      station: product.station, quantity, ...(phone ? contact : {}),
    });
    product.stock -= quantity;
    product.updatedAt = timestamp;
    checkThreshold(state, product, timestamp);
  }

  function summary(state, now, days, station = "all") {
    const labels = Array.from({ length: days }, (_, index) => day(dateOffset(now, index - days + 1)));
    const first = labels[0];
    const last = labels.at(-1);
    const usages = state.usage.filter((event) => {
      const date = day(event.timestamp);
      return date >= first && date <= last && (station === "all" || station === event.station);
    });
    const byDay = new Map(labels.map((label) => [label, 0]));
    const byProduct = new Map();
    for (const event of usages) {
      const date = day(event.timestamp);
      byDay.set(date, byDay.get(date) + event.quantity);
      byProduct.set(event.name, (byProduct.get(event.name) || 0) + event.quantity);
    }
    return {
      usages, trend: [...byDay], byProduct: [...byProduct].sort((a, b) => b[1] - a[1]),
      total: usages.reduce((total, event) => total + event.quantity, 0),
    };
  }

  function seed(now = new Date()) {
    const at = (minutes) => new Date(now.getTime() - minutes * 60000).toISOString();
    const config = [
      ["샴푸", 156200, 35000], ["컨디셔너", 128000, 30000], ["바디워시", 24400, 30000],
      ["핸드워시", 82000, 30000], ["세정제", 16000, 20000], ["", 0, 20000],
    ];
    const state = { version: 1, products: [], usage: [], alerts: [] };
    config.forEach(([name, stock, threshold], index) => {
      const station = stations[Math.floor(index / 3)].id;
      const slot = index % 3 + 1;
      state.products.push({ id: `${station}-${slot}`, station, slot, name, stock, threshold, capacity: 200000, updatedAt: at(5) });
    });
    for (let offset = 29; offset >= 0; offset--) {
      for (const [index, product] of [...state.products.entries()].reverse()) {
        if (!product.name || (index + offset) % 7 === 0) continue;
        const timestamp = at(offset * 1440 + 1 + index * 4);
        const contact = offset === 0 && index === 1 ? { phoneNumber: "010-0000-0000" } : {};
        state.usage.unshift({ id: idAt(state.usage, timestamp), timestamp, productId: product.id, name: product.name, station: product.station, quantity: 120 + ((offset * 31 + index * 123) % 740), ...contact });
      }
    }
    for (const product of state.products) checkThreshold(state, product, at(5));
    return state;
  }

  const model = { stations, day, saveProduct, recordUsage, summary, seed };
  if (typeof module !== "undefined") module.exports = model;
  else root.Fillin = model;
})(globalThis);
