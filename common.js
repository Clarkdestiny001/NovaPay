// ========== NOVAPAY — SHARED CORE (common.js) ==========
// Loaded by index.html AND settings.html, before their own scripts.
// Contains: storage helpers, UI helpers (toast, modals, theme), sign-in session,
// the per-user data store, and the transaction ledger that every balance,
// chart and insight is calculated from.
//
// DEMO NOTE: everything is stored in this browser's localStorage. A real bank
// would do all of this on a server.

// ===== CONSTANTS =====
var NP_KEYS = {
    users: 'novaPay.users',
    session: 'novaPay.session',
    lock: 'novaPay.lock',
    data: 'novaPay.data.',
    avatar: 'novaPay.avatar.'
};
var DAY_MS = 86400000;
var IDLE_LIMIT_MS = 10 * 60 * 1000;      // auto sign-out after 10 min of inactivity
var REMEMBER_MS = 7 * DAY_MS;            // "Remember me" lasts 7 days
var EXT_SETTLE_MS = 90 * 1000;           // demo: external transfers settle in 90 seconds
var SAVINGS_APY = 5.25;
var LIMITS = {
    internalDaily: 25000,
    externalDaily: 10000,
    mobileCheck: 5000,
    depositMax: 25000,
    reauthAbove: 2500                    // transfers at/above this need password re-entry
};
var ACCOUNT_NAMES = { checking: 'Checking', savings: 'High-Yield Savings', investment: 'Investment Portfolio' };
var DEPOSIT_SOURCES = {
    bank:  { label: 'External bank account', settleMs: 90 * 1000 },
    wire:  { label: 'Wire transfer',         settleMs: 30 * 1000 },
    check: { label: 'Mobile check deposit',  settleMs: 180 * 1000, limit: LIMITS.mobileCheck },
    cash:  { label: 'Cash deposit',          settleMs: 0 }
};
var BILL_PAYEES = [
    { id: 'electric',  name: 'City Electric',        category: 'Bills & Utilities' },
    { id: 'internet',  name: 'FiberNet Internet',    category: 'Bills & Utilities' },
    { id: 'water',     name: 'Metro Water Utility',  category: 'Bills & Utilities' },
    { id: 'rent',      name: 'Maple Court Rent',     category: 'Housing' },
    { id: 'insurance', name: 'Shield Insurance',     category: 'Bills & Utilities' },
    { id: 'credit',    name: 'Visa Card Payment',    category: 'Bills & Utilities' }
];
var CATEGORY_STYLE = {
    'Income':           { color: '#10b981', icon: 'building-columns' },
    'Groceries':        { color: '#3b82f6', icon: 'cart-shopping' },
    'Dining':           { color: '#f59e0b', icon: 'mug-hot' },
    'Shopping':         { color: '#ef4444', icon: 'bag-shopping' },
    'Bills & Utilities':{ color: '#8b5cf6', icon: 'file-invoice-dollar' },
    'Entertainment':    { color: '#d946ef', icon: 'film' },
    'Transportation':   { color: '#14b8a6', icon: 'car' },
    'Housing':          { color: '#0ea5e9', icon: 'house' },
    'Cash':             { color: '#d97706', icon: 'money-bill-wave' },
    'Transfer':         { color: '#2563eb', icon: 'arrow-right-arrow-left' },
    'Deposit':          { color: '#16a34a', icon: 'plus' },
    'Interest':         { color: '#059669', icon: 'piggy-bank' },
    'Investing':        { color: '#7c3aed', icon: 'chart-line' }
};
var SPENDING_KINDS = ['card', 'bill', 'atm', 'fee'];

var DATA = null;   // the signed-in user's data (see createUserData)
var USER = null;   // { userId, name, email }

// ===== SMALL HELPERS =====
function lsGet(key, fallback) {
    try {
        var v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
}
function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
}
function ssGet(key) {
    try { var v = sessionStorage.getItem(key); return v ? JSON.parse(v) : null; }
    catch (e) { return null; }
}
function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}
function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
var _uidCounter = 0;
function uid(prefix) {
    _uidCounter++;
    return (prefix || '') + Date.now().toString(36) + _uidCounter.toString(36) + Math.random().toString(36).slice(2, 6);
}
function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}
function startOfDay(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
function dayKey(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function todayKey() { return dayKey(Date.now()); }
function tzShort(d) {
    try {
        var parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(d);
        for (var i = 0; i < parts.length; i++) if (parts[i].type === 'timeZoneName') return parts[i].value;
    } catch (e) { /* ignore */ }
    return '';
}
function formatDateTime(ts) {
    var d = new Date(ts);
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ' + tzShort(d);
}
function formatDayHeading(ts) {
    var diff = Math.round((startOfDay(Date.now()) - startOfDay(ts)) / DAY_MS);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return new Date(ts).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: diff > 300 ? 'numeric' : undefined });
}
function timeAgo(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'Just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';
    if (s < 86400 * 7) return Math.floor(s / 86400) + ' day' + (s >= 172800 ? 's' : '') + ' ago';
    return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function deviceLabel() {
    var ua = navigator.userAgent || '';
    var os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' :
             /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown device';
    var br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' :
             /Safari\//.test(ua) ? 'Safari' : 'Browser';
    return br + ' on ' + os;
}
function downloadFile(filename, mime, text) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
}
function csvCell(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

// ===== VALIDATION =====
function validateEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
function validateUserId(v) { return /^[A-Za-z0-9._-]{3,24}$/.test(v); }
function validatePassword(pw) {
    if (!pw || pw.length < 8) return 'Password must be at least 8 characters.';
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must include at least one letter and one number.';
    return '';
}
// "12.5" -> 12.5 ; "abc" / "1.234" / "-3" -> NaN
function parseAmount(str) {
    var s = String(str == null ? '' : str).trim().replace(/,/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    return round2(parseFloat(s));
}
// ABA routing number checksum (9 digits)
function validRouting(r) {
    if (!/^\d{9}$/.test(r)) return false;
    var d = r.split('').map(Number);
    return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
}

// ===== TOASTS =====
function showToast(message, type, duration) {
    var container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'fixed top-4 right-4 left-4 sm:left-auto z-[10000] space-y-3 flex flex-col items-end pointer-events-none';
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
    }
    var colors = { success: 'bg-green-600', error: 'bg-red-600', info: 'bg-blue-600', warning: 'bg-amber-600' };
    var icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', info: 'fa-info-circle', warning: 'fa-exclamation-triangle' };
    var toast = document.createElement('div');
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.className = (colors[type] || colors.success) + ' text-white px-4 py-3 rounded-xl shadow-lg flex items-start gap-2 max-w-sm opacity-95 toast-enter pointer-events-auto';
    var iconWrap = document.createElement('div');
    iconWrap.className = 'mt-0.5';
    iconWrap.innerHTML = '<i class="fas ' + (icons[type] || icons.info) + '" aria-hidden="true"></i>';
    var text = document.createElement('div');
    text.className = 'text-sm';
    text.textContent = message;            // textContent: user text can never inject HTML
    toast.appendChild(iconWrap); toast.appendChild(text);
    container.appendChild(toast);
    setTimeout(function () {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(24px)';
        setTimeout(function () { toast.remove(); }, 300);
    }, duration || 3200);
}

// ===== MODALS (focus handling, Esc, backdrop click, focus trap) =====
var _modalStack = [];
function openModal(id) {
    var m = document.getElementById(id);
    if (!m) return;
    m._returnFocus = document.activeElement;
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    _modalStack = _modalStack.filter(function (x) { return x !== id; });
    _modalStack.push(id);
    setTimeout(function () {
        var f = m.querySelector('[data-autofocus]') || m.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
        if (f) f.focus();
    }, 60);
}
function closeModal(id) {
    var m = document.getElementById(id);
    if (!m) return;
    m.classList.add('hidden');
    _modalStack = _modalStack.filter(function (x) { return x !== id; });
    if (!_modalStack.length) document.body.style.overflow = '';
    if (m._returnFocus && m._returnFocus.focus) { try { m._returnFocus.focus(); } catch (e) { /* ignore */ } }
}
function topModalId() { return _modalStack.length ? _modalStack[_modalStack.length - 1] : null; }
(function setupModalListeners() {
    var downTarget = null;
    document.addEventListener('mousedown', function (e) { downTarget = e.target; });
    document.addEventListener('touchstart', function (e) { downTarget = e.target; }, { passive: true });
    document.addEventListener('click', function (e) {
        var t = e.target;
        if (t.classList && t.classList.contains('np-modal') && downTarget === t && t.getAttribute('data-static') !== 'true') closeModal(t.id);
    });
    document.addEventListener('keydown', function (e) {
        var id = topModalId();
        if (!id) return;
        var m = document.getElementById(id);
        if (e.key === 'Escape' && m && m.getAttribute('data-static') !== 'true') { closeModal(id); return; }
        if (e.key === 'Tab' && m) {
            var f = m.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea');
            f = Array.prototype.filter.call(f, function (el) { return el.offsetParent !== null; });
            if (!f.length) return;
            var first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
})();

// ===== THEME =====
// Stored under "theme" as 'dark' | 'light' | 'system'. Default is dark.
function getThemePref() {
    try { var t = localStorage.getItem('theme'); return (t === 'light' || t === 'system') ? t : 'dark'; }
    catch (e) { return 'dark'; }
}
function applyTheme() {
    var pref = getThemePref();
    var dark = pref === 'dark' || (pref === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    var icon = document.getElementById('themeIcon');
    if (icon) icon.className = 'fas ' + (dark ? 'fa-moon' : 'fa-sun');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f172a' : '#f8fafc');
}
function setThemePref(pref) {
    try { localStorage.setItem('theme', pref); } catch (e) { /* ignore */ }
    applyTheme();
}
function toggleDarkMode() {
    setThemePref(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
}
if (window.matchMedia) {
    var _mq = window.matchMedia('(prefers-color-scheme: dark)');
    var _mqHandler = function () { if (getThemePref() === 'system') applyTheme(); };
    if (_mq.addEventListener) _mq.addEventListener('change', _mqHandler);
}
document.addEventListener('DOMContentLoaded', applyTheme);

// ===== PASSWORD HASHING =====
// PBKDF2 (120k iterations) via SubtleCrypto when available; otherwise a salted,
// iterated SHA-256 written in plain JS (SubtleCrypto needs https or localhost).
var _sha = null;
function sha256Hex(str) {
    var utf8 = unescape(encodeURIComponent(str));
    if (!_sha) {
        var primes = [], n = 2;
        while (primes.length < 64) {
            var isPrime = true;
            for (var p = 0; p < primes.length && primes[p] * primes[p] <= n; p++) if (n % primes[p] === 0) { isPrime = false; break; }
            if (isPrime) primes.push(n);
            n++;
        }
        var frac = function (x) { return Math.floor((x - Math.floor(x)) * 4294967296); };
        _sha = {
            K: primes.map(function (q) { return frac(Math.cbrt(q)); }),
            H: primes.slice(0, 8).map(function (q) { return frac(Math.sqrt(q)); })
        };
    }
    var bytes = [], i, j;
    for (i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var h = _sha.H.slice(), K = _sha.K, w = new Array(64);
    var rr = function (x, k) { return (x >>> k) | (x << (32 - k)); };
    for (i = 0; i < bytes.length; i += 64) {
        for (j = 0; j < 16; j++) w[j] = ((bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3]) | 0;
        for (j = 16; j < 64; j++) {
            var s0 = rr(w[j - 15], 7) ^ rr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
            var s1 = rr(w[j - 2], 17) ^ rr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
            w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
        }
        var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
        for (j = 0; j < 64; j++) {
            var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
            var ch = (e & f) ^ (~e & g);
            var t1 = (hh + S1 + ch + K[j] + w[j]) | 0;
            var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
            var maj = (a & b) ^ (a & c) ^ (b & c);
            var t2 = (S0 + maj) | 0;
            hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
        h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
}
function randomSalt() {
    var a = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (var i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}
function canUseSubtle() { return !!(window.crypto && crypto.subtle && window.isSecureContext); }
async function hashSecret(password, salt, algo) {
    algo = algo || (canUseSubtle() ? 'p1' : 's1');
    if (algo === 'p1') {
        if (!canUseSubtle()) return null;
        var enc = new TextEncoder();
        var key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
        var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 120000, hash: 'SHA-256' }, key, 256);
        return 'p1:' + Array.prototype.map.call(new Uint8Array(bits), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    }
    var x = password;
    for (var i = 0; i < 1500; i++) x = sha256Hex(salt + x);
    return 's1:' + x;
}
async function checkPassword(userRecord, password) {
    if (!userRecord || !userRecord.hash) return false;
    var algo = userRecord.hash.slice(0, 2);
    var h = await hashSecret(password, userRecord.salt, algo);
    return h !== null && h === userRecord.hash;
}

// ===== USERS & SESSION =====
function getUsers() { return lsGet(NP_KEYS.users, {}); }
function saveUsers(u) { return lsSet(NP_KEYS.users, u); }
function userKey(userId) { return String(userId).toLowerCase(); }
function findUser(userId) { return getUsers()[userKey(userId)] || null; }

async function createUser(userId, name, email, password) {
    var users = getUsers();
    var salt = randomSalt();
    users[userKey(userId)] = {
        userId: userId, name: name, email: email, salt: salt,
        hash: await hashSecret(password, salt), createdAt: Date.now()
    };
    return saveUsers(users);          // false if the browser refused to store it
}
async function setUserPassword(userId, newPassword) {
    var users = getUsers(), u = users[userKey(userId)];
    if (!u) return false;
    u.salt = randomSalt();
    u.hash = await hashSecret(newPassword, u.salt);
    saveUsers(users);
    return true;
}
// Accounts made with the OLD version of this site (unsalted SHA-256 in "fntb-user").
async function tryLegacyLogin(userId, password) {
    var legacy = lsGet('fntb-user', null);
    if (!legacy || !legacy.passwordHash || userKey(legacy.userId) !== userKey(userId)) return false;
    if (sha256Hex(password) !== legacy.passwordHash) return false;
    if (!findUser(userId)) await createUser(legacy.userId, legacy.name || legacy.userId, legacy.email || '', password);
    return true;
}

// -- lockout after repeated failed sign-ins --
function lockState(userId) {
    var all = lsGet(NP_KEYS.lock, {});
    return all[userKey(userId)] || { count: 0, until: 0 };
}
function registerFailedLogin(userId) {
    var all = lsGet(NP_KEYS.lock, {}), k = userKey(userId);
    var s = all[k] || { count: 0, until: 0 };
    s.count++;
    if (s.count >= 5) { s.until = Date.now() + 60000; s.count = 0; }
    all[k] = s; lsSet(NP_KEYS.lock, all);
    return s;
}
function clearFailedLogins(userId) {
    var all = lsGet(NP_KEYS.lock, {}); delete all[userKey(userId)]; lsSet(NP_KEYS.lock, all);
}

// -- session: localStorage when "Remember me", otherwise sessionStorage --
var sessionExpiredReason = '';
function startSession(userId, remember) {
    var s = { userId: userId, loginAt: Date.now(), lastActive: Date.now(), remember: !!remember };
    try {
        sessionStorage.removeItem(NP_KEYS.session); localStorage.removeItem(NP_KEYS.session);
        (remember ? localStorage : sessionStorage).setItem(NP_KEYS.session, JSON.stringify(s));
    } catch (e) { /* storage blocked: session will not persist */ }
    return s;
}
function readRawSession() {
    var s = ssGet(NP_KEYS.session);
    if (s) return { s: s, store: 'session' };
    s = lsGet(NP_KEYS.session, null);
    return s ? { s: s, store: 'local' } : null;
}
function getSession() {
    var raw = readRawSession();
    if (!raw) return null;
    var s = raw.s, now = Date.now();
    if (!s.userId || !findUser(s.userId)) { endSession(); return null; }
    if (now - s.lastActive > IDLE_LIMIT_MS) { sessionExpiredReason = 'inactivity'; endSession(); return null; }
    if (s.remember && now - s.loginAt > REMEMBER_MS) { sessionExpiredReason = 'expired'; endSession(); return null; }
    return s;
}
var _lastTouch = 0;
function touchSession(force) {
    var now = Date.now();
    if (!force && now - _lastTouch < 15000) return;
    _lastTouch = now;
    var raw = readRawSession();
    if (!raw) return;
    raw.s.lastActive = now;
    try { (raw.store === 'local' ? localStorage : sessionStorage).setItem(NP_KEYS.session, JSON.stringify(raw.s)); } catch (e) { /* ignore */ }
}
function endSession() {
    try { sessionStorage.removeItem(NP_KEYS.session); localStorage.removeItem(NP_KEYS.session); } catch (e) { /* ignore */ }
}
// Calls onExpire() once if the session ends from inactivity. Keeps the session alive on activity.
function startIdleWatch(onExpire) {
    ['click', 'keydown', 'touchstart', 'scroll'].forEach(function (ev) {
        window.addEventListener(ev, function () { touchSession(false); }, { passive: true });
    });
    var warned = false;
    setInterval(function () {
        var raw = readRawSession();
        if (!raw) return;
        var idle = Date.now() - raw.s.lastActive;
        if (idle > IDLE_LIMIT_MS) { var cb = onExpire; onExpire = function () {}; sessionExpiredReason = 'inactivity'; endSession(); cb('inactivity'); }
        else if (idle > IDLE_LIMIT_MS - 60000 && !warned) { warned = true; showToast('You will be signed out in 1 minute due to inactivity.', 'warning', 6000); }
        else if (idle < IDLE_LIMIT_MS - 60000) warned = false;
    }, 15000);
}

// ===== PER-USER DATA STORE =====
function saveData() {
    if (!DATA || !USER) return false;
    var ok = lsSet(NP_KEYS.data + userKey(USER.userId), DATA);
    if (!ok) showToast('Could not save — browser storage is full or blocked.', 'error');
    return ok;
}
function loadUserData(userId) {
    var u = findUser(userId);
    if (!u) return null;
    USER = { userId: u.userId, name: u.name, email: u.email };
    DATA = lsGet(NP_KEYS.data + userKey(u.userId), null);
    if (!DATA || DATA.v !== 1) { DATA = createUserData(u); saveData(); }
    return DATA;
}
function defaultSettings() {
    return {
        twoFactor: true, biometric: true, emailAlerts: true, pushAlerts: true, smsAlerts: true,
        online: true, international: false, compact: false, profileVisible: false, dataSharing: true,
        spendLimit: 2500, cardFrozen: false, passwordChangedAt: Date.now()
    };
}
function defaultBanks() {
    return [
        { id: 'bank_chase', name: 'Chase Bank', holder: '', last4: '2210', type: 'Checking' },
        { id: 'bank_bofa',  name: 'Bank of America', holder: '', last4: '6634', type: 'Savings' },
        { id: 'bank_wells', name: 'Wells Fargo', holder: '', last4: '8807', type: 'Checking' },
        { id: 'bank_citi',  name: 'Citibank', holder: '', last4: '3391', type: 'Checking' },
        { id: 'bank_usb',   name: 'U.S. Bank', holder: '', last4: '5102', type: 'Checking' }
    ];
}
function createUserData(u) {
    var seed = generateSeed(u.userId);
    var d = {
        v: 1,
        profile: { name: u.name, email: u.email, phone: '', address: '', memberSince: new Date().getFullYear() },
        numbers: seed.numbers, openings: seed.openings, tx: seed.tx,
        linkedBanks: defaultBanks(), notifications: [], settings: defaultSettings(),
        lastInterestMonth: seed.lastInterestMonth, lastMarketTs: seed.lastMarketTs,
        logins: [], lastLogin: null, currentLogin: null,
        knownDevices: [deviceLabel()], messages: [], cardOrder: null
    };
    d.notifications.push({ id: uid('n_'), title: 'Welcome to NovaPay', message: 'Your demo accounts are ready. Everything here is simulated — no real money.', type: 'info', ts: Date.now(), read: false });
    return d;
}
function resetUserData() {
    var u = findUser(USER.userId);
    var keep = { profile: DATA.profile };
    DATA = createUserData(u);
    DATA.profile = keep.profile;
    saveData();
}

// ===== DEMO DATA GENERATOR (runs once per user, ~6 months of history) =====
function mulberry32(a) {
    return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
function seedFromString(s) {
    var h = 1779033703 ^ s.length;
    for (var i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    return h >>> 0;
}
function luhnCardNumber(rnd) {
    var digits = [4, 0, 0, 0, 0, 0];
    for (var i = 0; i < 9; i++) digits.push(Math.floor(rnd() * 10));
    var sum = 0;
    for (var j = 0; j < digits.length; j++) {
        var v = digits[digits.length - 1 - j];
        if (j % 2 === 0) { v *= 2; if (v > 9) v -= 9; }
        sum += v;
    }
    digits.push((10 - (sum % 10)) % 10);
    return digits.join('');
}
function randomDigits(rnd, n) { var s = ''; for (var i = 0; i < n; i++) s += Math.floor(rnd() * 10); return s; }

function generateSeed(userId) {
    var rnd = mulberry32(seedFromString(String(userId) + ':nova'));
    var between = function (a, b) { return a + rnd() * (b - a); };
    var pick = function (arr) { return arr[Math.floor(rnd() * arr.length)]; };
    var HIST = 180, now = Date.now(), tx = [];
    var lastMarketTs = now - 7 * DAY_MS;

    function add(daysAgo, hour, account, amount, name, category, kind, counterparty) {
        var d = new Date(now - daysAgo * DAY_MS);
        d.setHours(hour, Math.floor(rnd() * 60), Math.floor(rnd() * 60), 0);
        if (d.getTime() > now) return null;
        var t = { id: uid('tx_'), ts: d.getTime(), account: account, amount: round2(amount), name: name, category: category,
                  kind: kind, status: 'completed', counterparty: counterparty || name, memo: '', ref: makeRef() };
        tx.push(t);
        return t;
    }
    for (var d = HIST; d >= 0; d--) {
        var date = new Date(now - d * DAY_MS), dom = date.getDate(), dow = date.getDay();
        if ((HIST - d) % 14 === 3) add(d, 6, 'checking', between(2000, 2150), 'Direct Deposit — Acme Payroll', 'Income', 'income', 'Acme Payroll');
        if (dom === 1) add(d, 9, 'checking', -1450, 'Maple Court Rent', 'Housing', 'bill', 'Maple Court Rent');
        if (dom === 12) add(d, 10, 'checking', -between(70, 140), 'City Electric', 'Bills & Utilities', 'bill', 'City Electric');
        if (dom === 18) add(d, 10, 'checking', -59.99, 'FiberNet Internet', 'Bills & Utilities', 'bill', 'FiberNet Internet');
        if (dom === 9) add(d, 3, 'checking', -15.49, 'Netflix', 'Entertainment', 'card', 'Netflix');
        if (dom === 22) add(d, 3, 'checking', -10.99, 'Spotify', 'Entertainment', 'card', 'Spotify');
        if (dom === 2) {
            var g1 = add(d, 8, 'checking', -500, 'Transfer to High-Yield Savings', 'Transfer', 'transfer_out', 'Savings');
            var g2 = add(d, 8, 'savings', 500, 'Transfer from Checking', 'Transfer', 'transfer_in', 'Checking');
            if (g1 && g2) { g2.ts = g1.ts; g1.group = g2.group = uid('grp_'); }
        }
        if (dom === 5) {
            var i1 = add(d, 8, 'checking', -300, 'Transfer to Investment Portfolio', 'Transfer', 'transfer_out', 'Investment');
            var i2 = add(d, 8, 'investment', 300, 'Transfer from Checking', 'Transfer', 'transfer_in', 'Checking');
            if (i1 && i2) { i2.ts = i1.ts; i1.group = i2.group = uid('grp_'); }
        }
        if (dom === 1) add(d, 0, 'savings', 34000 * SAVINGS_APY / 100 / 12 + between(-6, 6), 'Interest earned', 'Interest', 'interest', 'NovaPay');
        if ((dow === 2 || dow === 6) && rnd() < 0.8) add(d, 17, 'checking', -between(24, 140), pick(['Whole Foods', "Trader Joe's", 'Costco', 'Kroger']), 'Groceries', 'card');
        if (rnd() < 0.5) add(d, 12, 'checking', -between(6, 46), pick(['Starbucks', 'Chipotle', 'Shake Shack', 'Local Pizza Co.', 'Starbucks']), 'Dining', 'card');
        if ((dow === 1 || dow === 4) && rnd() < 0.5) add(d, 8, 'checking', -between(8, 52), pick(['Uber', 'Shell', 'Lyft', 'Metro Transit']), 'Transportation', 'card');
        if (rnd() < 0.12) add(d, 20, 'checking', -between(15, 180), pick(['Amazon', 'Target', 'Uniqlo', 'Best Buy']), 'Shopping', 'card');
        if (rnd() < 0.035) add(d, 14, 'checking', -pick([20, 40, 60, 100, 200]), 'ATM Withdrawal', 'Cash', 'atm', 'ATM');
        if (dow === 0) { var m = add(d, 16, 'investment', 28000 * between(-0.012, 0.016), 'Market value change', 'Investing', 'market', 'Market'); if (m) lastMarketTs = m.ts; }
        if (dom === 15 && (date.getMonth() % 3) === 0) add(d, 9, 'investment', between(40, 120), 'Dividend — Index Fund', 'Investing', 'dividend', 'Index Fund');
    }
    var openings = { checking: 9500, savings: 30000, investment: 26000 };
    var rndN = mulberry32(seedFromString(String(userId) + ':numbers'));
    var numbers = {
        full: { checking: randomDigits(rndN, 10), savings: randomDigits(rndN, 10), investment: randomDigits(rndN, 10) },
        card: luhnCardNumber(rndN),
        cardExp: pad2(new Date().getMonth() + 1) + '/' + String((new Date().getFullYear() + 4) % 100),
        pin: randomDigits(rndN, 4),
        routing: '123456780'               // fictional (passes the ABA checksum)
    };
    var cur = new Date();
    return { tx: tx, openings: openings, numbers: numbers, lastMarketTs: lastMarketTs,
             lastInterestMonth: cur.getFullYear() + '-' + pad2(cur.getMonth() + 1) };
}
function makeRef() {
    return 'NP-' + Math.random().toString(36).slice(2, 6).toUpperCase() + Date.now().toString(36).slice(-5).toUpperCase();
}

// ===== LEDGER =====
function last4(key) { return DATA.numbers.full[key].slice(-4); }
function acctName(key) { return ACCOUNT_NAMES[key]; }
function acctLabel(key) { return ACCOUNT_NAMES[key] + ' •••• ' + last4(key); }
function isOwnAccount(key) { return key === 'checking' || key === 'savings' || key === 'investment'; }
function counts(t) { return t.status === 'completed' || t.status === 'pending'; }

function accountBalance(key) {
    var b = DATA.openings[key];
    for (var i = 0; i < DATA.tx.length; i++) { var t = DATA.tx[i]; if (t.account === key && counts(t)) b += t.amount; }
    return round2(b);
}
// Available = balance minus incoming money that has not cleared yet
function accountAvailable(key) {
    var b = accountBalance(key);
    for (var i = 0; i < DATA.tx.length; i++) { var t = DATA.tx[i]; if (t.account === key && t.status === 'pending' && t.amount > 0) b -= t.amount; }
    return round2(b);
}
function totalBalance() {
    return round2(accountBalance('checking') + accountBalance('savings') + accountBalance('investment'));
}
function addTx(t) {
    t.id = t.id || uid('tx_');
    t.ts = t.ts || Date.now();
    t.status = t.status || 'completed';
    t.ref = t.ref || makeRef();
    t.amount = round2(t.amount);
    t.memo = t.memo || '';
    DATA.tx.push(t);
    return t;
}
function pushNotification(title, message, type) {
    DATA.notifications.unshift({ id: uid('n_'), title: title, message: message, type: type || 'info', ts: Date.now(), read: false });
    if (DATA.notifications.length > 40) DATA.notifications.length = 40;
}
function sortedTx() {
    return DATA.tx.filter(function (t) { return t.status !== 'scheduled'; }).sort(function (a, b) { return b.ts - a.ts; });
}
function scheduledTx() {
    return DATA.tx.filter(function (t) { return t.status === 'scheduled'; }).sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : 1; });
}
function outflowToday(kind) {
    var s = startOfDay(Date.now()), sum = 0;
    DATA.tx.forEach(function (t) { if (t.kind === kind && t.ts >= s && counts(t)) sum += Math.abs(t.amount); });
    return round2(sum);
}
function cardSpentToday() {
    var s = startOfDay(Date.now()), sum = 0;
    DATA.tx.forEach(function (t) { if ((t.kind === 'card' || t.kind === 'atm') && t.ts >= s && counts(t) && t.amount < 0) sum += Math.abs(t.amount); });
    return round2(sum);
}

// -- validation (used by the forms AND again when executing) --
function validateTransfer(from, to, amount) {
    if (!(amount >= 0.01)) return 'Enter a valid amount (up to 2 decimals).';
    if (from === to) return 'Choose two different accounts.';
    var avail = accountAvailable(from);
    if (amount > avail) return 'Insufficient funds. Available: ' + formatCurrency(avail) + '.';
    if (isOwnAccount(to)) {
        var left = round2(LIMITS.internalDaily - outflowToday('transfer_out'));
        if (amount > left) return 'Daily transfer limit reached. Remaining today: ' + formatCurrency(Math.max(0, left)) + '.';
    } else {
        var leftE = round2(LIMITS.externalDaily - outflowToday('external_out'));
        if (amount > leftE) return 'Daily external transfer limit is ' + formatCurrency(LIMITS.externalDaily) + '. Remaining today: ' + formatCurrency(Math.max(0, leftE)) + '.';
    }
    return '';
}
function validateDeposit(account, amount, source) {
    if (!(amount >= 0.01)) return 'Enter a valid amount (up to 2 decimals).';
    var src = DEPOSIT_SOURCES[source];
    if (!src) return 'Choose where the money is coming from.';
    if (src.limit && amount > src.limit) return src.label + ' is limited to ' + formatCurrency(src.limit) + ' per deposit.';
    if (amount > LIMITS.depositMax) return 'Deposits are limited to ' + formatCurrency(LIMITS.depositMax) + ' each.';
    return '';
}
function validateBill(from, amount, dateKey) {
    if (!(amount >= 0.01)) return 'Enter a valid amount (up to 2 decimals).';
    if (!dateKey) return 'Choose a payment date.';
    if (dateKey < todayKey()) return 'Payment date cannot be in the past.';
    if (dateKey === todayKey() && amount > accountAvailable(from)) return 'Insufficient funds. Available: ' + formatCurrency(accountAvailable(from)) + '.';
    return '';
}

// -- operations (each assumes validation already passed) --
function doInternalTransfer(from, to, amount, memo) {
    var gid = uid('grp_'), ts = Date.now(), ref = makeRef();
    var out = addTx({ account: from, amount: -amount, name: 'Transfer to ' + acctName(to), category: 'Transfer', kind: 'transfer_out',
                      counterparty: acctLabel(to), memo: memo, group: gid, ts: ts, ref: ref });
    addTx({ account: to, amount: amount, name: 'Transfer from ' + acctName(from), category: 'Transfer', kind: 'transfer_in',
            counterparty: acctLabel(from), memo: memo, group: gid, ts: ts, ref: ref });
    pushNotification('Transfer completed', formatCurrency(amount) + ' moved from ' + acctName(from) + ' to ' + acctName(to) + '.', 'success');
    return out;
}
function doExternalTransfer(from, bank, amount, memo) {
    var t = addTx({ account: from, amount: -amount, name: 'Transfer to ' + bank.name, category: 'Transfer', kind: 'external_out',
                    counterparty: bank.name + ' •••• ' + bank.last4, memo: memo, status: 'pending', settleAt: Date.now() + EXT_SETTLE_MS });
    pushNotification('Transfer sent', formatCurrency(amount) + ' to ' + bank.name + ' is on its way.', 'info');
    return t;
}
function doDeposit(account, amount, source) {
    var src = DEPOSIT_SOURCES[source];
    var t = addTx({ account: account, amount: amount, name: src.label === 'Cash deposit' ? 'Cash deposit' : 'Deposit — ' + src.label,
                    category: 'Deposit', kind: 'deposit', counterparty: src.label, memo: src.label,
                    status: src.settleMs ? 'pending' : 'completed', settleAt: src.settleMs ? Date.now() + src.settleMs : undefined });
    pushNotification(src.settleMs ? 'Deposit pending' : 'Deposit received',
        formatCurrency(amount) + (src.settleMs ? ' will be available shortly.' : ' added to ') + (src.settleMs ? '' : acctName(account) + '.'), src.settleMs ? 'info' : 'success');
    return t;
}
function doBill(payee, from, amount, dateKey, memo) {
    var base = { account: from, amount: -amount, name: payee.name, category: payee.category, kind: 'bill',
                 counterparty: payee.name, memo: memo || 'Bill payment' };
    if (dateKey <= todayKey()) {
        var t = addTx(base);
        pushNotification('Bill paid', formatCurrency(amount) + ' paid to ' + payee.name + '.', 'success');
        return t;
    }
    base.status = 'scheduled'; base.dueDate = dateKey;
    pushNotification('Payment scheduled', formatCurrency(amount) + ' to ' + payee.name + ' on ' + dateKey + '.', 'info');
    return addTx(base);
}
function cancelScheduled(id) {
    var t = DATA.tx.filter(function (x) { return x.id === id && x.status === 'scheduled'; })[0];
    if (!t) return false;
    t.status = 'cancelled';
    pushNotification('Payment cancelled', 'Scheduled payment to ' + t.counterparty + ' was cancelled.', 'info');
    saveData();
    return true;
}
// Called on load and every few seconds: settles pending items, runs due bills,
// posts monthly savings interest and weekly market moves. Returns true if anything changed.
function processDue() {
    var changed = false, now = Date.now();
    DATA.tx.forEach(function (t) {
        if (t.status === 'pending' && t.settleAt && t.settleAt <= now) {
            t.status = 'completed'; t.ts = t.ts; t.settledAt = now; changed = true;
            if (t.kind === 'external_out') pushNotification('Transfer completed', formatCurrency(-t.amount) + ' arrived at ' + t.counterparty.split(' ••••')[0] + '.', 'success');
            if (t.kind === 'deposit') pushNotification('Deposit available', formatCurrency(t.amount) + ' is now available in ' + acctName(t.account) + '.', 'success');
        }
        if (t.status === 'scheduled' && t.dueDate <= todayKey()) {
            changed = true;
            if (accountAvailable(t.account) >= Math.abs(t.amount)) {
                t.status = 'completed'; t.ts = now;
                pushNotification('Scheduled payment sent', formatCurrency(-t.amount) + ' paid to ' + t.counterparty + '.', 'success');
            } else {
                t.status = 'failed'; t.ts = now;
                pushNotification('Payment failed', 'Not enough funds to pay ' + t.counterparty + ' (' + formatCurrency(-t.amount) + ').', 'warning');
            }
        }
    });
    if (accrueInterest()) changed = true;
    if (marketCatchUp()) changed = true;
    if (changed) saveData();
    return changed;
}
function accrueInterest() {
    var cur = new Date(), curKey = cur.getFullYear() + '-' + pad2(cur.getMonth() + 1);
    var last = DATA.lastInterestMonth, guard = 0, did = false;
    while (last < curKey && guard++ < 36) {
        var parts = last.split('-'), y = +parts[0], m = +parts[1] + 1;
        if (m > 12) { m = 1; y++; }
        var posted = new Date(y, m - 1, 1, 0, 5, 0).getTime();
        if (posted > Date.now()) break;
        var amt = round2(Math.max(0, accountBalance('savings')) * SAVINGS_APY / 100 / 12);
        if (amt > 0) {
            addTx({ account: 'savings', amount: amt, name: 'Interest earned', category: 'Interest', kind: 'interest', counterparty: 'NovaPay', ts: posted });
            pushNotification('Interest earned', 'You earned ' + formatCurrency(amt) + ' in interest.', 'info');
            did = true;
        }
        last = y + '-' + pad2(m);
    }
    DATA.lastInterestMonth = last;
    return did;
}
function marketCatchUp() {
    var weeks = Math.min(26, Math.floor((Date.now() - DATA.lastMarketTs) / (7 * DAY_MS))), did = false;
    for (var i = 0; i < weeks; i++) {
        var ts = DATA.lastMarketTs + (i + 1) * 7 * DAY_MS;
        var bal = Math.max(1000, accountBalance('investment'));
        addTx({ account: 'investment', amount: bal * (-0.012 + Math.random() * 0.028), name: 'Market value change', category: 'Investing', kind: 'market', counterparty: 'Market', ts: ts });
        did = true;
    }
    if (weeks > 0) DATA.lastMarketTs += weeks * 7 * DAY_MS;
    return did;
}

// -- reports --
function netWorthSeries(days) {
    var today = startOfDay(Date.now());
    var list = DATA.tx.filter(counts).sort(function (a, b) { return a.ts - b.ts; });
    var first = list.length ? startOfDay(list[0].ts) : today;
    var span = Math.max(1, Math.round((today - first) / DAY_MS));
    if (days && days < span) span = days;
    var base = DATA.openings.checking + DATA.openings.savings + DATA.openings.investment;
    var labels = [], values = [], idx = 0, running = base;
    var start = today - span * DAY_MS;
    while (idx < list.length && list[idx].ts < start) { running += list[idx].amount; idx++; }
    for (var d = 0; d <= span; d++) {
        var dayEnd = start + (d + 1) * DAY_MS;
        while (idx < list.length && list[idx].ts < dayEnd) { running += list[idx].amount; idx++; }
        labels.push(new Date(start + d * DAY_MS).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
        values.push(round2(running));
    }
    return { labels: labels, values: values };
}
function spendingByCategory(days) {
    var cutoff = Date.now() - days * DAY_MS, map = {}, total = 0;
    DATA.tx.forEach(function (t) {
        if (t.ts >= cutoff && counts(t) && t.amount < 0 && SPENDING_KINDS.indexOf(t.kind) !== -1) {
            map[t.category] = round2((map[t.category] || 0) - t.amount);
            total = round2(total - t.amount);
        }
    });
    var rows = Object.keys(map).map(function (k) { return { name: k, amount: map[k] }; }).sort(function (a, b) { return b.amount - a.amount; });
    return { rows: rows, total: total };
}
function incomeInPeriod(days) {
    var cutoff = Date.now() - days * DAY_MS, sum = 0;
    DATA.tx.forEach(function (t) { if (t.ts >= cutoff && counts(t) && ['income', 'interest', 'dividend'].indexOf(t.kind) !== -1) sum += t.amount; });
    return round2(sum);
}
function sumKindThisYear(kinds, account) {
    var y = new Date().getFullYear(), sum = 0;
    DATA.tx.forEach(function (t) { if (counts(t) && t.account === account && kinds.indexOf(t.kind) !== -1 && new Date(t.ts).getFullYear() === y) sum += t.amount; });
    return round2(sum);
}
function txToCsv(list) {
    var rows = [['Date', 'Description', 'Category', 'Account', 'Status', 'Amount', 'Reference', 'Memo']];
    list.forEach(function (t) {
        rows.push([new Date(t.ts).toISOString().slice(0, 10), t.name, t.category, acctLabel(t.account), t.status, t.amount.toFixed(2), t.ref, t.memo]);
    });
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n');
}

// ===== PREFERENCES THAT AFFECT EVERY PAGE =====
function applyUserPrefs() {
    if (DATA) document.documentElement.classList.toggle('compact', !!DATA.settings.compact);
}

// ===== RE-AUTHENTICATION (password prompt before sensitive actions) =====
var _reauthCallback = null, _reauthFails = 0;
function ensureReauthModal() {
    if (document.getElementById('reauthModal')) return;
    var div = document.createElement('div');
    div.id = 'reauthModal';
    div.className = 'np-modal hidden';
    div.setAttribute('role', 'dialog'); div.setAttribute('aria-modal', 'true'); div.setAttribute('aria-labelledby', 'reauthTitle');
    div.style.zIndex = '10001';
    div.innerHTML =
        '<div class="np-card max-w-sm modal-enter">' +
        '<button type="button" class="np-close" aria-label="Close" onclick="closeModal(\'reauthModal\')"><i class="fas fa-times"></i></button>' +
        '<div class="text-center mb-5"><div class="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-100 flex items-center justify-center"><i class="fas fa-lock text-blue-700 text-2xl"></i></div>' +
        '<h2 id="reauthTitle" class="text-xl font-bold text-slate-900 dark:text-white">Confirm it\'s you</h2>' +
        '<p id="reauthText" class="text-sm text-slate-500 dark:text-slate-400 mt-1"></p></div>' +
        '<form id="reauthForm" novalidate>' +
        '<label class="np-label" for="reauthPassword">Password</label>' +
        '<input id="reauthPassword" type="password" class="np-input" autocomplete="current-password" data-autofocus>' +
        '<p id="reauthError" class="text-sm text-red-500 mt-2 hidden" role="alert"></p>' +
        '<button type="submit" class="np-btn np-btn-primary w-full mt-4">Confirm</button></form></div>';
    document.body.appendChild(div);
    document.getElementById('reauthForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var pw = document.getElementById('reauthPassword').value, err = document.getElementById('reauthError');
        var ok = await checkPassword(findUser(USER.userId), pw);
        if (!ok) {
            _reauthFails++;
            err.textContent = 'Incorrect password.'; err.classList.remove('hidden');
            if (_reauthFails >= 5) { closeModal('reauthModal'); endSession(); showToast('Too many incorrect attempts. Signed out.', 'error'); setTimeout(function () { location.href = 'index.html'; }, 1200); }
            return;
        }
        _reauthFails = 0;
        closeModal('reauthModal');
        var cb = _reauthCallback; _reauthCallback = null;
        if (cb) cb();
    });
}
function requestReauth(reasonText, onSuccess) {
    ensureReauthModal();
    document.getElementById('reauthText').textContent = reasonText || 'Enter your password to continue.';
    document.getElementById('reauthPassword').value = '';
    document.getElementById('reauthError').classList.add('hidden');
    _reauthCallback = onSuccess;
    openModal('reauthModal');
}

// ===== ONE-TIME CODES (2-step verification, simulated SMS) =====
var _otp = null;
function issueOtp(purpose) {
    var code = String(Math.floor(100000 + Math.random() * 900000));
    _otp = { code: code, purpose: purpose, expires: Date.now() + 120000, tries: 0 };
    showToast('Demo SMS — your NovaPay code is ' + code, 'info', 9000);
    return code;
}
// returns '' when correct, otherwise an error message
function checkOtp(purpose, input) {
    if (!_otp || _otp.purpose !== purpose) return 'Request a new code.';
    if (Date.now() > _otp.expires) { _otp = null; return 'That code has expired. Request a new one.'; }
    _otp.tries++;
    if (String(input).trim() !== _otp.code) {
        if (_otp.tries >= 3) { _otp = null; return 'Too many incorrect attempts. Request a new code.'; }
        return 'Incorrect code. ' + (3 - _otp.tries) + ' attempt(s) left.';
    }
    _otp = null;
    return '';
}
