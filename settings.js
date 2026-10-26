// ========== NOVAPAY — SETTINGS PAGE ==========
// Needs common.js (loaded first). Every setting is saved to the signed-in user's data.

var navStack = [];            // [{id, title}] — supports nested drill-downs
var revealed = { card: false, account: false };
var cardTimer = null, accountTimer = null;

function el(id) { return document.getElementById(id); }
function setError(id, msg) {
    var e = el(id);
    if (!e) return;
    if (msg) { e.textContent = msg; e.classList.remove('hidden'); } else { e.textContent = ''; e.classList.add('hidden'); }
}

// ===== START-UP =====
document.addEventListener('DOMContentLoaded', function () {
    var s = getSession();
    if (!s) { location.replace('index.html'); return; }       // settings are for signed-in users only
    if (!loadUserData(s.userId)) { endSession(); location.replace('index.html'); return; }
    applyUserPrefs();
    processDue();
    touchSession(true);
    startIdleWatch(function () { location.replace('index.html'); });
    el('passwordForm').addEventListener('submit', handlePasswordChange);
    renderHeader();
    var open = new URLSearchParams(location.search).get('open');
    if (open === 'atm') { navigateTo('settingsBankCardMenu', 'Bank card / account'); navigateTo('settingsATM', 'Debit card'); }
    if (open === 'banks') navigateTo('settingsExternalBanks', 'Linked external banks');
});

function renderHeader() {
    var p = DATA.profile;
    el('settingsDisplayName').textContent = p.name;
    el('settingsAvatarInitial').textContent = (p.name.trim()[0] || '?').toUpperCase();
    el('profileSub').textContent = 'Member since ' + p.memberSince + ' · Checking •••• ' + last4('checking');
    var avatar = lsGet(NP_KEYS.avatar + userKey(USER.userId), null);
    var img = el('settingsAvatarImg');
    if (avatar) { img.src = avatar; img.classList.remove('hidden'); el('settingsAvatarInitial').classList.add('hidden'); }
    else { img.classList.add('hidden'); el('settingsAvatarInitial').classList.remove('hidden'); }
    el('bankCountSub').textContent = DATA.linkedBanks.length + ' connected institution' + (DATA.linkedBanks.length === 1 ? '' : 's');
    var weak = !DATA.settings.twoFactor;
    el('securityDot').classList.toggle('hidden', !weak);
    el('securitySub').textContent = weak ? '2-step verification is off' : 'Protect your funds';
}

// ===== NAVIGATION =====
var PANELS = {};   // filled at the bottom of this file: panel id -> render function
function navigateTo(screenId, title) {
    if (navStack.length === 0) {
        el('settingsListView').classList.add('hidden');
        el('settingsDetailView').classList.remove('hidden');
    } else {
        var prev = navStack[navStack.length - 1], prevEl = el(prev.id);
        if (prevEl) prevEl.classList.add('hidden');
    }
    navStack.push({ id: screenId, title: title });
    var target = el(screenId);
    if (PANELS[screenId]) PANELS[screenId]();
    if (target) target.classList.remove('hidden');
    el('detailTitle').textContent = title || 'Back';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}
function goBack() {
    if (!navStack.length) return;
    var current = navStack.pop(), currentEl = el(current.id);
    if (currentEl) currentEl.classList.add('hidden');
    clearReveals();
    if (!navStack.length) {
        el('settingsDetailView').classList.add('hidden');
        el('settingsListView').classList.remove('hidden');
        renderHeader();
    } else {
        var prev = navStack[navStack.length - 1], prevEl = el(prev.id);
        if (PANELS[prev.id]) PANELS[prev.id]();
        if (prevEl) prevEl.classList.remove('hidden');
        el('detailTitle').textContent = prev.title || 'Back';
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}
function refreshPanel() {
    if (!navStack.length) return;
    var cur = navStack[navStack.length - 1];
    if (PANELS[cur.id]) PANELS[cur.id]();
}
function clearReveals() {
    revealed.card = false; revealed.account = false;
    clearTimeout(cardTimer); clearTimeout(accountTimer);
}
function signOutFromSettings() {
    endSession();
    location.href = 'index.html';
}

// ===== SMALL TEMPLATE HELPERS =====
var CARD = 'rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700';
var LIST = CARD + ' overflow-hidden divide-y divide-slate-100 dark:divide-slate-700';
function iconBox(c, icon, size) {
    return '<div class="' + (size || 'w-10 h-10') + ' shrink-0 rounded-xl bg-' + c + '-100 dark:bg-' + c + '-900/30 flex items-center justify-center"><i class="fas fa-' + icon + ' text-' + c + '-600 dark:text-' + c + '-400" aria-hidden="true"></i></div>';
}
function navRow(c, icon, title, sub, onclick, subId) {
    return '<button type="button" onclick="' + onclick + '" class="settings-row w-full flex justify-between items-center gap-3 p-4 text-left">' +
        '<div class="flex items-center gap-3 min-w-0">' + iconBox(c, icon, 'w-11 h-11') + '<div class="min-w-0"><p class="font-semibold text-slate-900 dark:text-white text-sm">' + esc(title) + '</p>' +
        '<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">' + esc(sub) + '</p></div></div><i class="fas fa-chevron-right text-slate-300 dark:text-slate-600 text-xs shrink-0" aria-hidden="true"></i></button>';
}
function switchRow(c, icon, title, sub, key) {
    var on = !!DATA.settings[key];
    return '<div class="settings-row flex justify-between items-center gap-3 p-4"><div class="flex items-center gap-3 min-w-0">' + iconBox(c, icon) +
        '<div class="min-w-0"><p class="font-semibold text-slate-900 dark:text-white text-sm">' + esc(title) + '</p><p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">' + esc(sub) + '</p></div></div>' +
        '<button type="button" role="switch" aria-checked="' + on + '" aria-label="' + esc(title) + '" class="toggle-switch' + (on ? ' active' : '') + '" data-key="' + key + '" onclick="onSwitch(this)"></button></div>';
}
function kvRow(k, v, mono) {
    return '<div class="p-4 flex justify-between items-center gap-3"><span class="text-slate-500 dark:text-slate-400 text-sm">' + esc(k) + '</span><span class="' + (mono ? 'font-mono ' : '') + 'font-bold text-slate-900 dark:text-white text-sm text-right break-all">' + v + '</span></div>';
}
function bigCard(c, icon, inner) {
    return '<div class="' + CARD + ' p-6 text-center"><div class="w-16 h-16 rounded-full bg-' + c + '-100 dark:bg-' + c + '-900/30 flex items-center justify-center mx-auto mb-4"><i class="fas fa-' + icon + ' text-' + c + '-600 dark:text-' + c + '-400 text-2xl" aria-hidden="true"></i></div>' + inner + '</div>';
}
function daysAgoText(ts) {
    var d = Math.floor((Date.now() - ts) / DAY_MS);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
}

// ===== SWITCHES (every toggle is saved) =====
var SWITCH_MESSAGES = {
    twoFactor: ['2-step verification', ''], biometric: ['Biometric login', ''], emailAlerts: ['Email alerts', ''], pushAlerts: ['Push notifications', ''],
    smsAlerts: ['SMS alerts', ''], online: ['Online purchases', ''], international: ['International transactions', ''],
    compact: ['Compact mode', ''], profileVisible: ['Profile visibility', ''], dataSharing: ['Data sharing', '']
};
function onSwitch(btn) {
    var key = btn.getAttribute('data-key'), next = !DATA.settings[key];
    if (key === 'twoFactor' && !next) {
        requestReauth('Turning off 2-step verification makes your account easier to break into. Enter your password to confirm.', function () { applySwitch(key, false); });
        return;
    }
    applySwitch(key, next);
}
function applySwitch(key, val) {
    DATA.settings[key] = val;
    if (key === 'twoFactor') pushNotification('Security setting changed', '2-step verification was turned ' + (val ? 'on' : 'off') + '.', val ? 'success' : 'warning');
    saveData();
    if (key === 'compact') applyUserPrefs();
    var name = (SWITCH_MESSAGES[key] || [key])[0];
    showToast(name + ' ' + (val ? 'on' : 'off'), 'success');
    refreshPanel(); renderHeader();
}

// ===== PERSONAL INFORMATION =====
var FIELD_META = {
    name:    { label: 'Full name', icon: 'user', c: 'blue', type: 'text' },
    email:   { label: 'Email address', icon: 'envelope', c: 'indigo', type: 'email' },
    phone:   { label: 'Phone number', icon: 'phone', c: 'teal', type: 'tel' },
    address: { label: 'Mailing address', icon: 'location-dot', c: 'purple', type: 'text' }
};
function renderPersonal() {
    var rows = Object.keys(FIELD_META).map(function (f) {
        var m = FIELD_META[f], v = DATA.profile[f];
        return '<div class="settings-row flex justify-between items-center gap-3 p-4"><div class="flex items-center gap-3 min-w-0">' + iconBox(m.c, m.icon) +
            '<div class="min-w-0 flex-1"><p class="font-semibold text-slate-900 dark:text-white text-sm">' + m.label + '</p>' +
            '<div id="field_' + f + '" class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">' + (v ? esc(v) : '<span class="italic">Not set</span>') + '</div></div></div>' +
            '<button type="button" id="editBtn_' + f + '" onclick="editSetting(\'' + f + '\')" class="shrink-0 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-2">' + (v ? 'Edit' : 'Add') + '</button></div>';
    }).join('');
    el('settingsPersonal').innerHTML = '<div class="' + LIST + ' mb-4">' + rows + '</div>' +
        '<div class="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-2xl"><div class="flex items-start gap-3"><i class="fas fa-circle-info text-amber-600 dark:text-amber-400 mt-0.5" aria-hidden="true"></i>' +
        '<div><p class="text-sm font-semibold text-amber-800 dark:text-amber-300">Demo account</p><p class="text-xs text-amber-700 dark:text-amber-400 mt-1">No identity verification is needed here. Please don\'t enter real personal details — everything stays in this browser only.</p></div></div></div>';
}
function editSetting(field) {
    var m = FIELD_META[field], box = el('field_' + field), btn = el('editBtn_' + field);
    box.innerHTML = '<form novalidate class="flex items-center gap-2 flex-wrap" onsubmit="saveSetting(\'' + field + '\'); return false;"><input id="edit_' + field + '" class="edit-input" type="' + m.type + '" maxlength="120" value="' + esc(DATA.profile[field]) + '" aria-label="' + m.label + '">' +
        '<button type="submit" class="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold">Save</button>' +
        '<button type="button" onclick="renderPersonal()" class="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">Cancel</button></form>' +
        '<p id="editErr_' + field + '" class="np-error hidden" role="alert"></p>';
    btn.classList.add('hidden');
    el('edit_' + field).focus();
}
function saveSetting(field) {
    var v = el('edit_' + field).value.trim(), err = '';
    if (field === 'name') { v = v.replace(/\s+/g, ' '); if (v.length < 2) err = 'Enter your full name.'; }
    if (field === 'email' && !validateEmail(v)) err = 'Enter a valid email address.';
    if (field === 'phone' && v && !/^[+()\d\s.-]{7,20}$/.test(v)) err = 'Enter a valid phone number.';
    if (err) { setError('editErr_' + field, err); return; }
    DATA.profile[field] = v;
    if (field === 'name' || field === 'email') {
        var users = getUsers(), u = users[userKey(USER.userId)];
        if (u) { u[field] = v; saveUsers(users); USER[field] = v; }
    }
    saveData();
    showToast(FIELD_META[field].label + ' updated', 'success');
    renderPersonal(); renderHeader();
}
function handleAvatarUpload(event) {
    var file = event.target.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { showToast('Please choose an image file.', 'error'); return; }
    if (file.size > 10 * 1024 * 1024) { showToast('Image too large. Max 10MB.', 'error'); return; }
    var reader = new FileReader();
    reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
            // shrink to 256px so it fits comfortably in browser storage
            var size = 256, scale = Math.min(1, size / Math.max(img.width, img.height));
            var c = document.createElement('canvas');
            c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            var data = c.toDataURL('image/jpeg', 0.85);
            if (!lsSet(NP_KEYS.avatar + userKey(USER.userId), data)) { showToast('Could not save the picture — browser storage is full.', 'error'); return; }
            renderHeader();
            showToast('Profile picture updated', 'success');
        };
        img.onerror = function () { showToast('That image could not be read.', 'error'); };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
    event.target.value = '';
}

// ===== ACCOUNT LIMITS =====
function limitRow(title, sub, used, limit) {
    var pct = limit > 0 ? Math.min(100, used / limit * 100) : 0;
    return '<div class="p-4"><div class="flex justify-between items-center gap-3"><div><p class="font-semibold text-slate-900 dark:text-white text-sm">' + esc(title) + '</p><p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">' + esc(sub) + '</p></div>' +
        '<span class="font-bold text-slate-900 dark:text-white text-sm shrink-0">' + formatCurrency(limit) + '</span></div>' +
        (used === null ? '' : '<div class="w-full bg-slate-200 dark:bg-slate-600 rounded-full h-1.5 mt-3"><div class="h-1.5 rounded-full bg-blue-500" style="width:' + pct.toFixed(1) + '%"></div></div><p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Used today: ' + formatCurrency(used) + ' · Left: ' + formatCurrency(Math.max(0, round2(limit - used))) + '</p>') + '</div>';
}
function renderLimits() {
    el('settingsLimits').innerHTML = '<div class="' + LIST + '">' +
        limitRow('Daily transfer limit', 'Between your own accounts', outflowToday('transfer_out'), LIMITS.internalDaily) +
        limitRow('Daily external transfer', 'To linked external banks', outflowToday('external_out'), LIMITS.externalDaily) +
        limitRow('Daily card spending', 'You can change this under Debit card → Daily spending limit', cardSpentToday(), DATA.settings.spendLimit) +
        limitRow('Mobile check deposit', 'Per check', null, LIMITS.mobileCheck) +
        limitRow('Maximum single deposit', 'Any deposit method', null, LIMITS.depositMax) + '</div>' +
        '<p class="text-xs text-slate-400 dark:text-slate-500 mt-3">External transfers of ' + formatCurrency(LIMITS.reauthAbove) + ' or more also ask for your password. Limits reset at midnight in your local time.</p>';
}

// ===== BANK CARD / ACCOUNT =====
function renderBankCardMenu() {
    el('settingsBankCardMenu').innerHTML = '<div class="' + LIST + '">' +
        navRow('purple', 'credit-card', 'Debit card', 'View card, freeze, limits & more', "navigateTo('settingsATM','Debit card')") +
        navRow('blue', 'file-invoice', 'Account details / statements', 'Account & routing numbers, statements', "navigateTo('settingsAccountDetails','Account details')") + '</div>';
}
function fmtCard(n) { return n.replace(/(\d{4})(?=\d)/g, '$1 '); }
function renderATM() {
    var s = DATA.settings, n = DATA.numbers, frozen = s.cardFrozen;
    var spent = cardSpentToday();
    el('settingsATM').innerHTML =
        '<div class="mb-5"><div class="credit-card w-full rounded-3xl p-5 sm:p-6 text-white shadow-2xl relative">' +
        (frozen ? '<div class="absolute inset-0 rounded-3xl bg-slate-950/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2 z-10"><i class="fas fa-lock text-2xl text-slate-200" aria-hidden="true"></i><span class="text-xs font-bold uppercase tracking-widest text-slate-200">Card frozen</span></div>' : '') +
        '<div class="flex justify-between items-start mb-6 relative z-[1]"><div><div class="text-[10px] uppercase tracking-[0.2em] opacity-60 font-semibold">NovaPay</div><div class="text-lg font-bold italic serif tracking-wide">Elite Debit</div></div><i class="fas fa-wifi text-2xl opacity-80 rotate-90" aria-hidden="true"></i></div>' +
        '<div class="mb-5 relative z-[1]"><div class="w-9 h-7 rounded-md bg-gradient-to-br from-amber-300 to-amber-500 opacity-90"></div></div>' +
        '<div class="mb-5 relative z-[1]"><div class="text-xs opacity-70 mb-2 uppercase tracking-widest font-semibold">Card number</div>' +
        '<div class="text-xl sm:text-3xl font-mono tracking-widest drop-shadow-lg flex items-center gap-3"><span>' + (revealed.card ? fmtCard(n.card) : '•••• •••• •••• ' + n.card.slice(-4)) + '</span>' +
        '<button type="button" onclick="toggleCardNumber()" aria-label="' + (revealed.card ? 'Hide' : 'Show') + ' card number" class="text-sm opacity-70 hover:opacity-100 transition w-9 h-9"><i class="fas ' + (revealed.card ? 'fa-eye-slash' : 'fa-eye') + '"></i></button></div></div>' +
        '<div class="flex justify-between items-end relative z-[1]"><div><div class="text-[10px] opacity-70 mb-1 uppercase tracking-widest">Card holder</div><div class="text-sm sm:text-base font-bold tracking-widest uppercase">' + esc(DATA.profile.name) + '</div></div>' +
        '<div class="text-right"><div class="text-[10px] opacity-70 mb-1 uppercase tracking-widest">Expires</div><div class="text-sm sm:text-base font-bold">' + esc(n.cardExp) + '</div></div></div></div></div>' +
        '<div class="' + LIST + '">' +
        navRow('blue', 'snowflake', frozen ? 'Unfreeze card' : 'Freeze card', frozen ? 'Card is frozen — new purchases are blocked' : 'Instantly block new transactions', "navigateTo('settingsATMFreeze','Freeze card')") +
        navRow('indigo', 'key', 'View PIN', 'Reveal your card PIN (password required)', "navigateTo('settingsATMPin','View PIN')") +
        navRow('teal', 'gauge-high', 'Daily spending limit', 'Currently ' + formatCurrency(s.spendLimit) + ' · used today ' + formatCurrency(spent), "navigateTo('settingsATMLimit','Spending limit')") +
        navRow('purple', 'globe', 'Purchase controls', 'Online ' + (s.online ? 'on' : 'off') + ' · International ' + (s.international ? 'on' : 'off'), "navigateTo('settingsATMPurchase','Purchase controls')") +
        navRow('sky', 'flask-vial', 'Try your card', 'Simulate a purchase to see your controls in action', "navigateTo('settingsATMTest','Try your card')") +
        navRow('amber', 'envelope', 'Order physical card', DATA.cardOrder ? 'Requested ' + daysAgoText(DATA.cardOrder.ts) : 'Get a card mailed to you', "navigateTo('settingsATMOrderCard','Order physical card')") +
        navRow('red', 'triangle-exclamation', 'Report lost or stolen', 'Cancel this card and get a new number', "navigateTo('settingsATMReportLost','Report lost or stolen')") + '</div>';
}
function toggleCardNumber() {
    if (revealed.card) { revealed.card = false; clearTimeout(cardTimer); renderATM(); return; }
    requestReauth('Enter your password to show the full card number.', function () {
        revealed.card = true; renderATM();
        clearTimeout(cardTimer); cardTimer = setTimeout(function () { revealed.card = false; if (navStack.length && navStack[navStack.length - 1].id === 'settingsATM') renderATM(); }, 8000);
    });
}
function renderFreeze() {
    var frozen = DATA.settings.cardFrozen;
    el('settingsATMFreeze').innerHTML = bigCard('blue', 'snowflake',
        '<p class="font-bold text-slate-900 dark:text-white mb-1">Card status: ' + (frozen ? 'Frozen' : 'Active') + '</p>' +
        '<p class="text-sm text-slate-500 dark:text-slate-400 mb-5">Freezing blocks new purchases and ATM withdrawals on this card. Bill payments and transfers from your accounts keep working. You can unfreeze any time.</p>' +
        '<button type="button" onclick="toggleCardFreeze()" class="np-btn np-btn-primary w-full">' + (frozen ? 'Unfreeze card' : 'Freeze card') + '</button>');
}
function toggleCardFreeze() {
    DATA.settings.cardFrozen = !DATA.settings.cardFrozen;
    var f = DATA.settings.cardFrozen;
    pushNotification(f ? 'Card frozen' : 'Card unfrozen', 'Your card ending ' + DATA.numbers.card.slice(-4) + ' was ' + (f ? 'frozen.' : 'unfrozen.'), f ? 'warning' : 'success');
    saveData();
    showToast(f ? 'Card frozen — new purchases are blocked' : 'Card unfrozen and ready to use', f ? 'warning' : 'success');
    renderFreeze();
}
function renderPin() {
    el('settingsATMPin').innerHTML = bigCard('indigo', 'key',
        '<p class="text-sm text-slate-500 dark:text-slate-400 mb-5">For your security, we\'ll ask for your password and show the PIN for 5 seconds only.</p>' +
        '<div class="text-4xl font-mono font-bold tracking-[0.3em] text-slate-900 dark:text-white mb-5" id="atmPinDisplay" aria-live="polite">••••</div>' +
        '<button type="button" onclick="revealCardPin()" class="np-btn w-full bg-indigo-600 text-white">Reveal PIN</button>');
}
function revealCardPin() {
    requestReauth('Enter your password to reveal your card PIN.', function () {
        var d = el('atmPinDisplay');
        if (!d) return;
        d.textContent = DATA.numbers.pin;
        setTimeout(function () { var x = el('atmPinDisplay'); if (x) x.textContent = '••••'; }, 5000);
    });
}
function renderSpendLimit() {
    var s = DATA.settings;
    el('settingsATMLimit').innerHTML = '<div class="' + CARD + ' p-5"><div class="flex justify-between items-center mb-2"><label for="spendLimitSlider" class="font-semibold text-slate-900 dark:text-white text-sm">Daily spending limit</label>' +
        '<span class="text-sm font-bold text-blue-600 dark:text-blue-400" id="spendLimitValue">' + formatCurrency(s.spendLimit) + '</span></div>' +
        '<input type="range" min="100" max="10000" step="100" value="' + s.spendLimit + '" id="spendLimitSlider" oninput="el(\'spendLimitValue\').textContent=formatCurrency(Number(this.value))" onchange="saveSpendLimit(this.value)" class="w-full accent-blue-600">' +
        '<div class="flex justify-between text-[10px] text-slate-400 mt-1"><span>$100</span><span>$10,000</span></div>' +
        '<p class="text-xs text-slate-500 dark:text-slate-400 mt-3">Used today: ' + formatCurrency(cardSpentToday()) + '. Applies to card purchases and ATM withdrawals.</p></div>';
}
function saveSpendLimit(v) {
    DATA.settings.spendLimit = Number(v); saveData();
    showToast('Daily spending limit set to ' + formatCurrency(Number(v)), 'success');
}
function renderPurchaseControls() {
    el('settingsATMPurchase').innerHTML = '<div class="' + LIST + '">' +
        switchRow('blue', 'cart-shopping', 'Online purchases', 'Allow this card for online transactions', 'online') +
        switchRow('purple', 'earth-americas', 'International transactions', 'Allow purchases outside the US', 'international') + '</div>';
}
function renderCardTest() {
    el('settingsATMTest').innerHTML = '<div class="' + CARD + ' p-5">' +
        '<p class="text-sm text-slate-500 dark:text-slate-400 mb-4">Simulate a purchase on your card. It follows your freeze status, online/international switches, daily limit and Checking balance — so you can see exactly why something would be declined.</p>' +
        '<form onsubmit="runCardTest(event)" class="space-y-3" novalidate>' +
        '<div><label class="np-label" for="testMerchant">Merchant</label><input id="testMerchant" class="np-input" value="Corner Market" maxlength="40"></div>' +
        '<div class="grid grid-cols-2 gap-3"><div><label class="np-label" for="testAmount">Amount</label><input id="testAmount" class="np-input" inputmode="decimal" placeholder="25.00"></div>' +
        '<div><label class="np-label" for="testChannel">Where</label><select id="testChannel" class="np-input"><option value="store">In store</option><option value="online">Online</option><option value="intl">International</option></select></div></div>' +
        '<button type="submit" class="np-btn np-btn-primary w-full">Run purchase</button></form><div id="testResult" class="mt-4 text-sm" role="status"></div></div>';
}
function runCardTest(e) {
    e.preventDefault();
    var merchant = el('testMerchant').value.trim() || 'Test merchant', amount = parseAmount(el('testAmount').value), ch = el('testChannel').value;
    var out = el('testResult'), s = DATA.settings, reason = '';
    if (!(amount >= 0.01)) reason = 'Enter a valid amount.';
    else if (s.cardFrozen) reason = 'Card is frozen.';
    else if (ch === 'online' && !s.online) reason = 'Online purchases are turned off.';
    else if (ch === 'intl' && !s.international) reason = 'International transactions are turned off.';
    else if (round2(cardSpentToday() + amount) > s.spendLimit) reason = 'This would pass your daily limit of ' + formatCurrency(s.spendLimit) + '.';
    else if (amount > accountAvailable('checking')) reason = 'Insufficient funds in Checking.';
    if (!(amount >= 0.01)) { out.innerHTML = '<p class="np-error">' + esc(reason) + '</p>'; return; }
    if (reason) {
        addTx({ account: 'checking', amount: -amount, name: merchant, category: 'Shopping', kind: 'card', counterparty: merchant, status: 'failed', memo: 'Declined: ' + reason });
        pushNotification('Card purchase declined', formatCurrency(amount) + ' at ' + merchant + ' was declined. ' + reason, 'warning');
        saveData();
        out.innerHTML = '<div class="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300"><i class="fas fa-ban mr-2" aria-hidden="true"></i><b>Declined.</b> ' + esc(reason) + '</div>';
    } else {
        addTx({ account: 'checking', amount: -amount, name: merchant, category: 'Shopping', kind: 'card', counterparty: merchant, memo: ch === 'online' ? 'Online purchase' : ch === 'intl' ? 'International purchase' : 'In-store purchase' });
        saveData();
        out.innerHTML = '<div class="p-3 rounded-xl bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"><i class="fas fa-check-circle mr-2" aria-hidden="true"></i><b>Approved.</b> ' + formatCurrency(amount) + ' at ' + esc(merchant) + '. It\'s now in your transactions.</div>';
    }
}
function renderOrderCard() {
    var o = DATA.cardOrder, addr = DATA.profile.address;
    var inner;
    if (o) inner = '<p class="font-bold text-slate-900 dark:text-white mb-1">Card on its way</p><p class="text-sm text-slate-500 dark:text-slate-400">Requested ' + esc(formatDateTime(o.ts)) + '.<br>Shipping to: ' + esc(o.address) + '<br>Usually arrives in 5–7 business days (demo — nothing is actually mailed).</p>';
    else if (!addr) inner = '<p class="text-sm text-slate-500 dark:text-slate-400 mb-5">We need a mailing address before we can send a card.</p><button type="button" class="np-btn np-btn-primary w-full" onclick="navStack=[]; navigateTo(\'settingsPersonal\',\'Personal information\')">Add address</button>';
    else inner = '<p class="text-sm text-slate-500 dark:text-slate-400 mb-2">We\'ll mail a physical NovaPay Elite Debit card to:</p><p class="font-semibold text-slate-900 dark:text-white mb-5">' + esc(addr) + '</p><button type="button" onclick="requestPhysicalCard()" class="np-btn w-full bg-amber-500 text-white">Request card</button>';
    el('settingsATMOrderCard').innerHTML = bigCard('amber', 'envelope', inner);
}
function requestPhysicalCard() {
    DATA.cardOrder = { ts: Date.now(), address: DATA.profile.address };
    pushNotification('Physical card requested', 'Your card will be mailed to ' + DATA.profile.address + '.', 'success');
    saveData(); showToast('Physical card requested — arrives in 5–7 business days (demo)', 'success');
    renderOrderCard();
}
function renderReportLost() {
    el('settingsATMReportLost').innerHTML = '<div class="p-6 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl text-center">' +
        '<div class="w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4"><i class="fas fa-triangle-exclamation text-red-600 dark:text-red-400 text-2xl" aria-hidden="true"></i></div>' +
        '<p class="font-bold text-red-800 dark:text-red-300 mb-1">Report this card lost or stolen?</p>' +
        '<p class="text-sm text-red-600 dark:text-red-400 mb-5">The card ending ' + DATA.numbers.card.slice(-4) + ' is cancelled immediately and a replacement with a new number and PIN is issued. This can\'t be undone.</p>' +
        '<button type="button" onclick="reportCardLost()" class="np-btn np-btn-danger w-full">Cancel card &amp; issue replacement</button></div>';
}
function reportCardLost() {
    requestReauth('Enter your password to cancel this card.', function () {
        var old = DATA.numbers.card.slice(-4);
        DATA.numbers.card = luhnCardNumber(Math.random);
        DATA.numbers.pin = String(Math.floor(1000 + Math.random() * 9000));
        DATA.numbers.cardExp = pad2(new Date().getMonth() + 1) + '/' + String((new Date().getFullYear() + 4) % 100);
        DATA.settings.cardFrozen = false;
        DATA.cardOrder = { ts: Date.now(), address: DATA.profile.address || 'your address on file', reason: 'replacement' };
        pushNotification('Card replaced', 'Card ending ' + old + ' was cancelled. A new card ending ' + DATA.numbers.card.slice(-4) + ' was issued.', 'warning');
        saveData();
        showToast('Card cancelled. New card ending ' + DATA.numbers.card.slice(-4) + ' issued.', 'warning', 5000);
        goBack();
    });
}

// ===== ACCOUNT DETAILS & STATEMENTS =====
function renderAccountDetails() {
    var full = DATA.numbers.full.checking;
    var months = [], now = new Date();
    for (var i = 0; i < 6; i++) {
        var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({ y: d.getFullYear(), m: d.getMonth(), label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) + (i === 0 ? ' (month to date)' : '') });
    }
    el('settingsAccountDetails').innerHTML = '<div class="' + LIST + ' mb-4">' +
        kvRow('Account type', 'Personal checking') +
        kvRow('Account number', '<span id="acctNum">' + (revealed.account ? esc(full) : '•••••• ' + full.slice(-4)) + '</span> <button type="button" class="ml-2 text-xs text-blue-600 dark:text-blue-400 font-semibold" onclick="toggleAccountNumber()">' + (revealed.account ? 'Hide' : 'Show') + '</button>', true) +
        kvRow('Routing number', esc(DATA.numbers.routing) + ' <span class="text-[10px] font-sans font-medium text-slate-400">(fictional)</span>', true) +
        kvRow('Member since', esc(String(DATA.profile.memberSince))) + '</div>' +
        '<p class="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Statements (all accounts, CSV)</p>' +
        '<div class="' + LIST + '">' + months.map(function (m) {
            return '<div class="p-4 flex justify-between items-center"><span class="text-sm text-slate-700 dark:text-slate-300">' + esc(m.label) + '</span><button type="button" onclick="downloadStatement(' + m.y + ',' + m.m + ')" class="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-2 px-1">Download</button></div>';
        }).join('') + '</div>';
}
function toggleAccountNumber() {
    if (revealed.account) { revealed.account = false; clearTimeout(accountTimer); renderAccountDetails(); return; }
    requestReauth('Enter your password to show the full account number.', function () {
        revealed.account = true; renderAccountDetails();
        clearTimeout(accountTimer); accountTimer = setTimeout(function () { revealed.account = false; if (navStack.length && navStack[navStack.length - 1].id === 'settingsAccountDetails') renderAccountDetails(); }, 8000);
    });
}
function downloadStatement(y, m) {
    var from = new Date(y, m, 1).getTime(), to = new Date(y, m + 1, 1).getTime();
    var list = DATA.tx.filter(function (t) { return t.ts >= from && t.ts < to && t.status !== 'scheduled'; }).sort(function (a, b) { return a.ts - b.ts; });
    if (!list.length) { showToast('No transactions in that month.', 'info'); return; }
    var name = 'novapay-statement-' + y + '-' + pad2(m + 1) + '.csv';
    downloadFile(name, 'text/csv;charset=utf-8', txToCsv(list));
    showToast('Statement downloaded (' + list.length + ' transactions).', 'success');
}

// ===== LINKED EXTERNAL BANKS =====
function renderBanks() {
    el('settingsExternalBanks').innerHTML = '<div class="' + LIST + ' mb-4">' + (DATA.linkedBanks.length ? DATA.linkedBanks.map(function (b) {
        return '<div class="p-4 flex items-center gap-3"><div class="w-10 h-10 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center"><i class="fas fa-building-columns text-slate-600 dark:text-slate-300" aria-hidden="true"></i></div>' +
            '<div class="min-w-0 flex-1"><p class="font-semibold text-slate-900 dark:text-white text-sm truncate">' + esc(b.name) + '</p><p class="text-xs text-slate-500 dark:text-slate-400">' + esc(b.type) + ' •••• ' + esc(b.last4) + (b.holder ? ' · ' + esc(b.holder) : '') + '</p></div>' +
            '<button type="button" class="text-xs font-semibold text-red-600 hover:underline py-2 px-1" onclick="removeBank(\'' + b.id + '\')">Remove</button></div>';
    }).join('') : '<p class="p-6 text-center text-sm text-slate-500 dark:text-slate-400">No external banks linked.</p>') + '</div>' +
        '<details class="' + CARD + ' p-4" id="addBankBox"><summary class="cursor-pointer font-semibold text-sm text-blue-600 dark:text-blue-400"><i class="fas fa-plus mr-1" aria-hidden="true"></i> Link another bank</summary>' +
        '<form class="space-y-3 mt-4" onsubmit="addBank(event)" novalidate>' +
        '<div><label class="np-label" for="bkName">Bank name</label><input id="bkName" class="np-input" maxlength="40"></div>' +
        '<div><label class="np-label" for="bkHolder">Account holder name</label><input id="bkHolder" class="np-input" maxlength="60" value="' + esc(DATA.profile.name) + '"></div>' +
        '<div class="grid grid-cols-2 gap-3"><div><label class="np-label" for="bkRouting">Routing no.</label><input id="bkRouting" class="np-input font-mono" inputmode="numeric" maxlength="9"></div>' +
        '<div><label class="np-label" for="bkAccount">Account no.</label><input id="bkAccount" class="np-input font-mono" inputmode="numeric" maxlength="17"></div></div>' +
        '<p class="np-hint">Demo tip: <span class="font-mono">123456780</span> is a valid fictional routing number.</p>' +
        '<p id="bkError" class="np-error hidden" role="alert"></p><button type="submit" class="np-btn np-btn-primary w-full">Link bank</button></form></details>';
}
function addBank(e) {
    e.preventDefault();
    var name = el('bkName').value.trim(), holder = el('bkHolder').value.trim(), routing = el('bkRouting').value.trim(), acct = el('bkAccount').value.trim(), err = '';
    if (name.length < 2) err = 'Enter the bank name.';
    else if (holder.length < 2) err = 'Enter the account holder name.';
    else if (!validRouting(routing)) err = 'That routing number isn\'t valid (9 digits, must pass the bank checksum).';
    else if (!/^\d{8,17}$/.test(acct)) err = 'Account number must be 8–17 digits.';
    else if (DATA.linkedBanks.some(function (b) { return b.name.toLowerCase() === name.toLowerCase() && b.last4 === acct.slice(-4); })) err = 'That account is already linked.';
    if (err) { setError('bkError', err); return; }
    DATA.linkedBanks.push({ id: uid('bank_'), name: name, holder: holder, last4: acct.slice(-4), type: 'Checking', routing: routing });
    pushNotification('Bank linked', name + ' •••• ' + acct.slice(-4) + ' can now be used for transfers.', 'success');
    saveData(); showToast(name + ' linked', 'success'); renderBanks(); renderHeader();
}
function removeBank(id) {
    var b = DATA.linkedBanks.filter(function (x) { return x.id === id; })[0];
    if (!b || !confirm('Remove ' + b.name + ' •••• ' + b.last4 + '?')) return;
    DATA.linkedBanks = DATA.linkedBanks.filter(function (x) { return x.id !== id; });
    saveData(); showToast(b.name + ' removed', 'info'); renderBanks(); renderHeader();
}

// ===== SECURITY =====
function renderSecurity() {
    var s = DATA.settings;
    el('settingsSecurity').innerHTML =
        '<div class="rounded-3xl border border-blue-200/30 bg-gradient-to-br from-slate-900 via-blue-900 to-indigo-900 p-5 shadow-2xl mb-4" style="color:#fff"><div class="flex items-start justify-between gap-3">' +
        '<div><p class="text-xs uppercase tracking-widest text-blue-200">Security hub</p><h3 class="mt-1 text-lg font-bold">Protect your account</h3></div>' +
        '<span class="px-2 py-1 rounded-full text-[11px] font-semibold ' + (s.twoFactor ? 'bg-green-500/20 text-green-200' : 'bg-red-500/25 text-red-200') + '">' + (s.twoFactor ? 'Well protected' : 'Action needed') + '</span></div>' +
        '<p class="text-sm text-blue-100 mt-3">' + (s.twoFactor ? 'Sign-ins ask for a one-time code in addition to your password.' : 'Turn on 2-step verification so a stolen password alone can\'t get into your account.') + '</p></div>' +
        '<div class="' + LIST + ' mb-4">' +
        switchRow('indigo', 'mobile-screen', '2-step verification', 'One-time code at sign-in (demo: shown as a notification)', 'twoFactor') +
        switchRow('teal', 'fingerprint', 'Biometric login', 'Preference saved — Face ID / fingerprint need a native app', 'biometric') +
        '<div class="settings-row flex justify-between items-center gap-3 p-4"><div class="flex items-center gap-3 min-w-0">' + iconBox('blue', 'key') +
        '<div class="min-w-0"><p class="font-semibold text-slate-900 dark:text-white text-sm">Change password</p><p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Last changed ' + daysAgoText(s.passwordChangedAt) + '</p></div></div>' +
        '<button type="button" onclick="openPasswordChange()" class="shrink-0 px-3 py-2 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-200">Update</button></div></div>' +
        '<p class="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Recent sign-ins</p><div class="' + LIST + '">' +
        (DATA.logins.length ? DATA.logins.map(function (l, i) {
            return '<div class="p-4 flex justify-between items-center gap-3"><div><p class="text-sm font-semibold text-slate-900 dark:text-white">' + esc(l.device) + '</p><p class="text-xs text-slate-500 dark:text-slate-400">' + esc(formatDateTime(l.ts)) + '</p></div>' +
                (i === 0 ? '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">This device</span>' : '') + '</div>';
        }).join('') : '<p class="p-5 text-sm text-slate-500 dark:text-slate-400">No sign-ins recorded yet.</p>') + '</div>';
}
function openPasswordChange() {
    el('passwordForm').reset(); setError('pwError', '');
    openModal('passwordModal');
}
async function handlePasswordChange(e) {
    e.preventDefault();
    var cur = el('pwCurrent').value, nw = el('pwNew').value, cf = el('pwConfirm').value;
    if (!cur) { setError('pwError', 'Enter your current password.'); return; }
    if (!(await checkPassword(findUser(USER.userId), cur))) { setError('pwError', 'Your current password is incorrect.'); return; }
    var err = validatePassword(nw);
    if (err) { setError('pwError', err); return; }
    if (nw === cur) { setError('pwError', 'Choose a password you haven\'t just used.'); return; }
    if (nw !== cf) { setError('pwError', 'New passwords do not match.'); return; }
    await setUserPassword(USER.userId, nw);
    DATA.settings.passwordChangedAt = Date.now();
    pushNotification('Password changed', 'Your NovaPay password was updated.', 'success');
    saveData();
    closeModal('passwordModal');
    showToast('Password updated. Use it next time you sign in.', 'success');
    refreshPanel();
}

// ===== CUSTOMER SERVICE =====
function renderCustomerService() {
    var faqs = [
        ['How long do transfers take?', 'Moves between your own accounts are instant. External transfers show as pending and clear in about 2 minutes in this demo (real banks take 1–3 business days).'],
        ['Why was my card purchase declined?', 'Use Debit card → Try your card. It tells you the exact reason: frozen card, online/international switch, daily limit or low balance.'],
        ['Can I cancel a scheduled bill?', 'Yes — on the dashboard, open "Scheduled payments" and tap Cancel any time before the payment date.'],
        ['Is this a real bank?', 'No. NovaPay is a fictional demo. No real money moves and your data never leaves this browser.']
    ];
    el('settingsCustomerService').innerHTML = '<div class="' + LIST + ' mb-4">' +
        '<a href="tel:+15550100199" class="settings-row w-full flex justify-between items-center gap-3 p-4"><div class="flex items-center gap-3">' + iconBox('blue', 'phone') + '<div><p class="font-semibold text-slate-900 dark:text-white text-sm">Call support</p><p class="text-xs text-slate-500 dark:text-slate-400">+1 (555) 010-0199 (demo number)</p></div></div></a>' +
        '<a href="mailto:support@novapay.example" class="settings-row w-full flex justify-between items-center gap-3 p-4"><div class="flex items-center gap-3">' + iconBox('indigo', 'envelope') + '<div><p class="font-semibold text-slate-900 dark:text-white text-sm">Email</p><p class="text-xs text-slate-500 dark:text-slate-400">support@novapay.example</p></div></div></a></div>' +
        '<div class="' + CARD + ' p-5 mb-4"><h3 class="font-bold text-slate-900 dark:text-white mb-3">Send a secure message</h3><form onsubmit="sendSecureMessage(event)" class="space-y-3" novalidate>' +
        '<div><label class="np-label" for="msgTopic">Topic</label><select id="msgTopic" class="np-input"><option>Account question</option><option>Card issue</option><option>Transfer or payment</option><option>Suspicious activity</option><option>Feedback</option></select></div>' +
        '<div><label class="np-label" for="msgBody">Message</label><textarea id="msgBody" rows="4" maxlength="600" class="np-input" placeholder="How can we help?"></textarea></div>' +
        '<p id="msgError" class="np-error hidden" role="alert"></p><button type="submit" class="np-btn np-btn-primary w-full">Send message</button></form>' +
        (DATA.messages.length ? '<div class="mt-5 pt-4 border-t border-slate-200 dark:border-slate-700"><p class="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Your messages</p>' + DATA.messages.slice(0, 5).map(function (m) {
            return '<div class="py-2 text-sm"><p class="font-semibold text-slate-900 dark:text-white">' + esc(m.topic) + ' <span class="font-mono text-xs text-slate-400">' + esc(m.ref) + '</span></p><p class="text-slate-600 dark:text-slate-400 break-words">' + esc(m.body) + '</p><p class="text-xs text-slate-400">' + esc(timeAgo(m.ts)) + ' · Received (demo — no reply will arrive)</p></div>';
        }).join('') + '</div>' : '') + '</div>' +
        '<p class="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Help center</p><div class="' + LIST + '">' + faqs.map(function (f) {
            return '<details class="p-4"><summary class="cursor-pointer font-semibold text-sm text-slate-900 dark:text-white">' + esc(f[0]) + '</summary><p class="text-sm text-slate-600 dark:text-slate-400 mt-2">' + esc(f[1]) + '</p></details>';
        }).join('') + '</div>';
}
function sendSecureMessage(e) {
    e.preventDefault();
    var body = el('msgBody').value.trim();
    if (body.length < 5) { setError('msgError', 'Please write a few words so we can help.'); return; }
    var ref = makeRef();
    DATA.messages.unshift({ id: uid('m_'), ts: Date.now(), topic: el('msgTopic').value, body: body, ref: ref });
    if (DATA.messages.length > 20) DATA.messages.length = 20;
    pushNotification('Message received', 'We received your message (' + ref + '). Demo: no reply will be sent.', 'info');
    saveData(); showToast('Message sent — reference ' + ref, 'success');
    renderCustomerService();
}

// ===== NOTIFICATIONS =====
function renderNotificationSettings() {
    el('settingsNotifications').innerHTML = '<div class="' + LIST + '">' +
        switchRow('blue', 'envelope', 'Email alerts', 'Account updates and newsletters', 'emailAlerts') +
        switchRow('indigo', 'bell', 'Push notifications', 'Real-time transaction alerts', 'pushAlerts') +
        switchRow('teal', 'comment-dots', 'SMS alerts', 'Text messages for large transactions', 'smsAlerts') + '</div>' +
        '<p class="text-xs text-slate-400 dark:text-slate-500 mt-3">Demo note: these preferences are saved, but NovaPay doesn\'t send real emails or texts. In-app notifications (the bell on the dashboard) always work.</p>';
}

// ===== APPEARANCE & PRIVACY =====
function renderPreferences() {
    var pref = getThemePref();
    function themeBtn(mode, icon, label, c) {
        var sel = pref === mode;
        return '<button type="button" onclick="chooseTheme(\'' + mode + '\')" aria-pressed="' + sel + '" class="theme-option p-3 rounded-xl border-2 text-center ' + (sel ? 'selected border-blue-500' : 'border-slate-200 dark:border-slate-700') + '"><i class="fas fa-' + icon + ' ' + c + ' text-xl mb-2 block" aria-hidden="true"></i><span class="text-xs font-semibold text-slate-700 dark:text-slate-300">' + label + '</span></button>';
    }
    el('settingsPreferences').innerHTML = '<div class="space-y-4"><div class="p-4 ' + CARD + '"><p class="font-semibold text-slate-900 dark:text-white text-sm mb-3">Theme</p><div class="grid grid-cols-3 gap-3">' +
        themeBtn('light', 'sun', 'Light', 'text-amber-500') + themeBtn('dark', 'moon', 'Dark', 'text-indigo-500') + themeBtn('system', 'desktop', 'System', 'text-slate-500') + '</div></div>' +
        '<div class="' + LIST + '">' +
        switchRow('slate', 'compress', 'Compact mode', 'Smaller text and spacing', 'compact') +
        switchRow('blue', 'eye', 'Profile visibility', 'Make profile visible to NovaPay contacts', 'profileVisible') +
        switchRow('indigo', 'chart-line', 'Data sharing for personalization', 'Allow use of data for customized offers', 'dataSharing') +
        '<div class="settings-row flex justify-between items-center gap-3 p-4"><div class="flex items-center gap-3 min-w-0">' + iconBox('teal', 'download') + '<div class="min-w-0"><p class="font-semibold text-slate-900 dark:text-white text-sm">Download my data</p><p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">A JSON copy of your profile, settings and transactions</p></div></div>' +
        '<button type="button" onclick="downloadMyData()" class="shrink-0 px-3 py-2 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-semibold">Download</button></div></div>' +
        '<div class="p-4 rounded-2xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20"><p class="font-semibold text-red-800 dark:text-red-300 text-sm">Reset demo data</p>' +
        '<p class="text-xs text-red-700 dark:text-red-400 mt-1 mb-3">Replaces your accounts and transactions with a fresh set of sample data. Your profile and password stay.</p>' +
        '<button type="button" onclick="resetDemoData()" class="np-btn np-btn-danger py-2 text-sm">Reset demo data</button></div></div>';
}
function chooseTheme(mode) { setThemePref(mode); showToast('Theme set to ' + mode, 'success'); renderPreferences(); }
function downloadMyData() {
    var out = {
        exportedAt: new Date().toISOString(), profile: DATA.profile, settings: DATA.settings,
        accounts: ['checking', 'savings', 'investment'].map(function (k) { return { account: acctLabel(k), balance: accountBalance(k) }; }),
        linkedBanks: DATA.linkedBanks.map(function (b) { return { name: b.name, last4: b.last4, type: b.type }; }),
        transactions: DATA.tx, notifications: DATA.notifications, messages: DATA.messages
    };
    downloadFile('novapay-data-' + todayKey() + '.json', 'application/json', JSON.stringify(out, null, 2));
    showToast('Your data was downloaded (passwords, PIN and full card number are never included).', 'success', 5000);
}
function resetDemoData() {
    requestReauth('Enter your password to reset your demo data.', function () {
        if (!confirm('Replace your accounts and transactions with fresh sample data?')) return;
        resetUserData();
        showToast('Demo data reset.', 'success');
        navStack = []; el('settingsDetailView').classList.add('hidden'); el('settingsListView').classList.remove('hidden');
        document.querySelectorAll('.settings-detail-panel').forEach(function (p) { p.classList.add('hidden'); });
        renderHeader();
    });
}

PANELS = {
    settingsPersonal: renderPersonal, settingsLimits: renderLimits, settingsBankCardMenu: renderBankCardMenu,
    settingsATM: renderATM, settingsATMFreeze: renderFreeze, settingsATMPin: renderPin, settingsATMLimit: renderSpendLimit,
    settingsATMPurchase: renderPurchaseControls, settingsATMTest: renderCardTest, settingsATMOrderCard: renderOrderCard,
    settingsATMReportLost: renderReportLost, settingsAccountDetails: renderAccountDetails, settingsExternalBanks: renderBanks,
    settingsSecurity: renderSecurity, settingsCustomerService: renderCustomerService, settingsNotifications: renderNotificationSettings,
    settingsPreferences: renderPreferences
};
