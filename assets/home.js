/* 메인 심카드: 고른 나라·기간의 실제 최저가를 보여줍니다. 조회에 실패해도 검색은 동작합니다. */
(function () {
  'use strict';
  const form = document.getElementById('sim-form');
  if (!form) return;
  const names = {JP: '일본', TW: '대만', VN: '베트남', TH: '태국', US: '미국'};
  const label = document.getElementById('sim-label');
  const price = document.getElementById('sim-price');
  const submit = document.getElementById('sim-submit');
  const pending = {};
  let turn = 0;

  // 승인된 유입 태그만 상품 화면으로 넘깁니다.
  const tags = new URLSearchParams(location.search);
  const campaign = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].filter(function (key) { return tags.has(key); });
  campaign.forEach(function (key) {
    const input = document.createElement('input');
    input.type = 'hidden'; input.name = key; input.value = tags.get(key);
    form.appendChild(input);
  });
  document.querySelectorAll('a.sim-card').forEach(function (link) {
    const url = new URL(link.href);
    campaign.forEach(function (key) { url.searchParams.set(key, tags.get(key)); });
    link.href = url.pathname + url.search;
  });

  // 여행에 쓰기 어려운 1GB 미만 상품은 "부터" 가격에서 제외합니다.
  function usable(item, days) {
    if (!item || item.isMultiCountry !== false || item.validityDays !== days || !(Number(item.priceKrw) > 0)) return false;
    if (item.isUnlimited === true) return true;
    const gb = Number(item.dataAmountGB);
    return (item.dataType === 'daily' ? gb * days : gb) >= 1;
  }
  function describe(item) {
    if (item.isUnlimited === true) return '무제한';
    return (item.dataType === 'daily' ? '하루 ' : '총 ') + item.dataAmount;
  }
  function lowest(country, days) {
    const key = 'lowest-' + country + '-' + days;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved && Date.now() - saved.at < 600000) return Promise.resolve(saved.value);
    } catch (_) {}
    if (pending[key]) return pending[key];
    pending[key] = fetch('/api/esims?country=' + country + '&days=' + days + '&sort=price', {signal: AbortSignal.timeout(15000)})
      .then(function (response) { if (!response.ok) throw Error('price'); return response.json(); })
      .then(function (data) {
        if (!Array.isArray(data.items)) throw Error('price');
        const item = data.items.filter(function (p) { return usable(p, days); }).sort(function (a, b) { return a.priceKrw - b.priceKrw; })[0];
        const value = item ? {price: Number(item.priceKrw).toLocaleString('ko-KR') + '원부터', data: describe(item)} : null;
        try { sessionStorage.setItem(key, JSON.stringify({at: Date.now(), value: value})); } catch (_) {}
        return value;
      })
      .finally(function () { delete pending[key]; });
    return pending[key];
  }

  function refresh() {
    const country = form.elements.country.value, days = Number(form.elements.days.value);
    const title = names[country] + ' ' + days + '일';
    const current = ++turn;
    form.dataset.country = country;
    submit.textContent = title + ' 상품 비교하기';
    label.textContent = title;
    price.className = 'quiet';
    price.textContent = '가격을 불러오는 중입니다';
    lowest(country, days).then(function (value) {
      if (current !== turn) return;
      if (!value) { price.textContent = '상품 목록에서 가격을 확인하세요'; return; }
      label.textContent = title + ', ' + value.data + ' 상품';
      price.className = '';
      price.textContent = value.price;
    }).catch(function () { if (current === turn) price.textContent = '상품 목록에서 가격을 확인하세요'; });
  }
  form.addEventListener('change', refresh);
  window.addEventListener('pageshow', refresh);

  // 카드 가격은 화면에 보일 때 한 나라씩 차례로 조회합니다.
  const slots = Array.from(document.querySelectorAll('[data-price-for]'));
  async function fill() {
    for (const slot of slots) {
      try {
        const value = await lowest(slot.dataset.priceFor, 5);
        if (!value) continue;
        const amount = document.createElement('strong');
        amount.textContent = value.price;
        slot.replaceChildren('5일, ' + value.data, amount);
      } catch (_) { /* 가격 없이 링크만 유지합니다. */ }
    }
  }
  if (slots.length) {
    const watcher = new IntersectionObserver(function (entries) {
      if (entries.some(function (entry) { return entry.isIntersecting; })) { watcher.disconnect(); fill(); }
    }, {rootMargin: '200px'});
    watcher.observe(slots[0]);
  }
}());
