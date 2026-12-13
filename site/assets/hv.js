/* 인간인증시스템 — 일정·예약 공통 모듈 (index.html, admin.html 공용) */
(function () {
  'use strict';
  var CFG = window.HV_CONFIG || {};
  var API_URL = String(CFG.API_URL || '').trim();

  var DATES = [
    { date: '2026-12-21', label: '12. 21.', short: '12.21' },
    { date: '2026-12-22', label: '12. 22.', short: '12.22' },
    { date: '2026-12-23', label: '12. 23.', short: '12.23' }
  ];
  var TIMES = [];
  [10, 11, 12, 14, 15, 16, 17].forEach(function (h) {
    [0, 20, 40].forEach(function (m) { TIMES.push(pad2(h) + ':' + pad2(m)); });
  });
  var PLACE = {
    name: '성균관대학교 경영관 1층 성균갤러리',
    addr: '서울특별시 종로구 성균관로 25-2',
    hours: '10:00 – 18:00 (13:00 – 14:00 점심시간 제외)'
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function slotIdOf(date, time) { return date.replace(/-/g, '') + '-' + time.replace(':', ''); }
  function slotDate(date, time) { return new Date(date + 'T' + time + ':00+09:00'); }
  function isPast(date, time) { return slotDate(date, time).getTime() <= Date.now(); }
  function endTime(time) {
    var h = +time.slice(0, 2), m = +time.slice(3) + 20;
    if (m >= 60) { h += 1; m -= 60; }
    return pad2(h) + ':' + pad2(m);
  }
  function dateLabel(date) {
    for (var i = 0; i < DATES.length; i++) if (DATES[i].date === date) return DATES[i].label;
    return date;
  }
  function normPhone(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (!/^01[016789]\d{7,8}$/.test(d)) return '';
    return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
  }
  function maskName(n) {
    n = String(n);
    if (n.length <= 1) return n;
    if (n.length === 2) return n[0] + '*';
    return n[0] + new Array(n.length - 1).join('*') + n[n.length - 1];
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 원격 API (Google Apps Script) ---------- */
  function withTimeout(promise, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var t = setTimeout(function () {
        if (!done) { done = true; resolve({ ok: false, code: 'NETWORK', message: '서버 응답이 늦어지고 있습니다. 잠시 후 다시 시도해 주십시오.' }); }
      }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function () { if (!done) { done = true; clearTimeout(t); resolve({ ok: false, code: 'NETWORK', message: '서버에 연결할 수 없습니다. 네트워크를 확인해 주십시오.' }); } });
    });
  }
  function getJSON(params) {
    var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    var url = API_URL + (API_URL.indexOf('?') < 0 ? '?' : '&') + q + '&_=' + Date.now();
    return withTimeout(fetch(url, { redirect: 'follow' }).then(function (r) { return r.json(); }), 20000);
  }
  function postJSON(body) {
    // Content-Type을 지정하지 않으면 text/plain으로 전송되어 CORS 사전 요청이 생기지 않습니다.
    return withTimeout(fetch(API_URL, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' }).then(function (r) { return r.json(); }), 20000);
  }
  var remote = {
    slots: function () { return getJSON({ action: 'slots' }); },
    book: function (p) { return postJSON({ action: 'book', name: p.name, phone: p.phone, date: p.date, time: p.time }); },
    lookup: function (receipt, last4) { return getJSON({ action: 'lookup', receipt: receipt, last4: last4 }); },
    cancel: function (receipt, last4) { return postJSON({ action: 'cancel', receipt: receipt, last4: last4 }); },
    admin: function (key) { return getJSON({ action: 'admin', key: key }); },
    adminCancel: function (receipt, key) { return postJSON({ action: 'adminCancel', receipt: receipt, key: key }); }
  };

  /* ---------- 데모 API (API_URL이 비어 있을 때, 이 브라우저에만 저장) ---------- */
  var KEY = 'hv_demo_rows_v1';
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function save(rows) { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) {} }
  function later(v) { return new Promise(function (r) { setTimeout(function () { r(v); }, 350); }); }
  function stamp() {
    var d = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
    return d.slice(0, 10) + ' ' + d.slice(11, 19);
  }
  var demo = {
    slots: function () {
      return later({ ok: true, taken: load().filter(function (r) { return r.status === '접수'; }).map(function (r) { return r.slotId; }) });
    },
    book: function (p) {
      var name = String(p.name || '').trim().replace(/\s+/g, ' ');
      var phone = normPhone(p.phone);
      if (!name || name.length > 20) return later({ ok: false, code: 'NAME', message: '이름을 확인해 주십시오.' });
      if (!phone) return later({ ok: false, code: 'PHONE', message: '휴대전화 번호를 확인해 주십시오.' });
      if (TIMES.indexOf(p.time) < 0 || !DATES.some(function (d) { return d.date === p.date; })) return later({ ok: false, code: 'SLOT', message: '선택할 수 없는 일정입니다.' });
      if (isPast(p.date, p.time)) return later({ ok: false, code: 'PAST', message: '이미 지난 시간입니다.' });
      var rows = load(), id = slotIdOf(p.date, p.time);
      if (rows.some(function (r) { return r.status === '접수' && r.slotId === id; })) return later({ ok: false, code: 'TAKEN', message: '방금 다른 신청자가 접수한 시간입니다. 다른 시간을 선택해 주십시오.' });
      if (rows.some(function (r) { return r.status === '접수' && r.phone === phone; })) return later({ ok: false, code: 'DUP', message: '이미 접수된 번호입니다. 접수번호 조회에서 기존 접수를 확인해 주십시오.' });
      var seq = rows.filter(function (r) { return r.date === p.date; })
        .reduce(function (m, r) { return Math.max(m, parseInt(String(r.receipt).split('-')[2], 10) || 0); }, 0) + 1;
      var receipt = 'HV-' + p.date.slice(5, 7) + p.date.slice(8, 10) + '-' + pad2(seq);
      rows.push({ receipt: receipt, date: p.date, time: p.time, name: name, phone: phone, status: '접수', createdAt: stamp(), cancelledAt: '', slotId: id });
      save(rows);
      return later({ ok: true, receipt: receipt, date: p.date, time: p.time, name: name });
    },
    lookup: function (receipt, last4) {
      receipt = String(receipt || '').trim().toUpperCase(); last4 = String(last4 || '').replace(/\D/g, '');
      if (!receipt || last4.length !== 4) return later({ ok: false, code: 'INPUT', message: '접수번호와 전화번호 뒤 4자리를 입력해 주십시오.' });
      var r = load().filter(function (x) { return x.receipt === receipt && x.phone.slice(-4) === last4; })[0];
      if (!r) return later({ ok: false, code: 'NOT_FOUND', message: '일치하는 접수 내역이 없습니다.' });
      return later({ ok: true, receipt: r.receipt, date: r.date, time: r.time, name: maskName(r.name), status: r.status });
    },
    cancel: function (receipt, last4, admin) {
      receipt = String(receipt || '').trim().toUpperCase();
      var rows = load();
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (r.receipt !== receipt || r.status !== '접수') continue;
        if (!admin && r.phone.slice(-4) !== String(last4 || '').replace(/\D/g, '')) continue;
        if (!admin && isPast(r.date, r.time)) return later({ ok: false, code: 'PAST', message: '검사 시작 시간이 지나 취소할 수 없습니다.' });
        r.status = '취소'; r.cancelledAt = stamp(); save(rows);
        return later({ ok: true, receipt: r.receipt, status: '취소' });
      }
      return later({ ok: false, code: 'NOT_FOUND', message: '취소할 수 있는 접수 내역이 없습니다.' });
    },
    admin: function (key) {
      if (key !== 'demo') return later({ ok: false, code: 'AUTH', message: '비밀번호가 올바르지 않습니다. (데모 모드 비밀번호: demo)' });
      return later({ ok: true, rows: load() });
    },
    adminCancel: function (receipt, key) {
      if (key !== 'demo') return later({ ok: false, code: 'AUTH', message: '비밀번호가 올바르지 않습니다.' });
      return demo.cancel(receipt, null, true);
    }
  };

  window.HV = {
    DATES: DATES, TIMES: TIMES, PLACE: PLACE, demo: !API_URL,
    api: API_URL ? remote : demo,
    slotIdOf: slotIdOf, isPast: isPast, endTime: endTime, dateLabel: dateLabel,
    normPhone: normPhone, maskName: maskName, esc: esc, pad2: pad2
  };
})();
