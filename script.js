// ========== NOVAPAY — MAIN PAGE (landing, sign-in, dashboard) ==========
// Needs common.js (loaded first). All money numbers come from the ledger in common.js.

var UI = {
    signedIn: false,
    txFilter: 'all', txAccount: 'all', txQuery: '', txLimit: 25,
    chartDays: 30,
    liveTimer: null, liveDrift: 0, liveStartTotal: 0,
    pendingTransfer: null, busy: false,
    receiptTx: null,
    pendingLogin: null, lastResend: 0, forgotUser: null,
    settleTimer: null
};
var portfolioChart = null, spendingChart = null;

function el(id) { return document.getElementById(id); }
function show(id, on) { var e = el(id); if (e) e.classList.toggle('hidden', !on); }
function setError(id, msg) {
    var e = el(id);
    if (!e) return;
    if (msg) { e.textContent = msg; e.classList.remove('hidden'); } else { e.textContent = ''; e.classList.add('hidden'); }
}

// ===== INITIALIZATION =====
document.addEventListener('DOMContentLoaded', function () {
    wireForms();
    showServiceSection('personal');
    var s = getSession();
    if (s) {
        enterApp(s.userId);
    } else {
        if (sessionExpiredReason === 'inactivity') showToast('You were signed out due to inactivity.', 'info', 5000);
        else if (sessionExpiredReason === 'expired') showToast('Your session expired. Please sign in again.', 'info', 5000);
        updateAuthUI();
    }
    startIdleWatch(function () { handleLogout('inactivity'); });
    // keep an eye out for transfers/deposits that finish settling, and scheduled bills coming due
    UI.settleTimer = setInterval(function () {
        if (UI.signedIn && DATA && processDue()) renderAll();
    }, 5000);
});

function wireForms() {
    el('loginForm').addEventListener('submit', handleLogin);
    el('otpForm').addEventListener('submit', handleOtpSubmit);
    el('forgotForm1').addEventListener('submit', handleForgotStep1);
    el('forgotForm2').addEventListener('submit', handleForgotStep2);
    el('enrollForm').addEventListener('submit', handleEnroll);
    el('addMoneyForm').addEventListener('submit', handleAddMoney);
    el('transferForm').addEventListener('submit', handleTransferReview);
    el('payBillForm').addEventListener('submit', handlePayBill);
    el('transferFrom').addEventListener('change', function () { populateTransferTo(); updateTransferHints(); });
    el('transferTo').addEventListener('change', updateTransferHints);
    el('depositSource').addEventListener('change', updateDepositHint);
    el('billDate').addEventListener('change', updateBillDateHint);
    el('txSearch').addEventListener('input', function () { UI.txQuery = this.value; UI.txLimit = 25; renderTransactions(); });
    el('txAccount').addEventListener('change', function () { UI.txAccount = this.value; UI.txLimit = 25; renderTransactions(); });
    window.addEventListener('afterprint', function () { document.body.classList.remove('print-receipt'); });
}

// ===== VIEWS =====
function enterApp(userId) {
    if (!loadUserData(userId)) { endSession(); updateAuthUI(); return; }
    applyUserPrefs();
    processDue();
    UI.signedIn = true;
    updateAuthUI();
    el('mainContent').classList.add('hidden');
    el('dashboard').classList.remove('hidden');
    fillTxAccountSelect();
    renderAll();
    window.scrollTo(0, 0);
    if (location.hash === '#transactions') setTimeout(function () { el('transactionsCard').scrollIntoView({ behavior: 'smooth' }); }, 200);
}
function updateAuthUI() {
    var on = UI.signedIn, btn = el('authButton');
    btn.textContent = on ? 'Sign Out' : 'Sign In';
    btn.onclick = on ? function () { handleLogout(); } : toggleLogin;
    var bell = el('bellButton'), gear = el('settingsLink');
    bell.classList.toggle('hidden', !on);
    gear.classList.toggle('hidden', !on); gear.classList.toggle('flex', on);
    // marketing links only make sense on the landing page
    el('navPersonal').parentElement.classList.toggle('md:flex', !on);
    el('navPersonal').parentElement.classList.toggle('hidden', on);
    el('menuButton').classList.toggle('hidden', on);
    if (on) toggleMobileMenu(false);
}
function showDashboard() {
    if (!UI.signedIn) { toggleLogin(); return; }
    el('mainContent').classList.add('hidden');
    el('dashboard').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderAll();
}
function goHome() {
    if (UI.signedIn) showDashboard(); else window.scrollTo({ top: 0, behavior: 'smooth' });
}
function goService(section) {
    // signed-in users get the marketing page back on demand; the logo returns to the dashboard
    el('dashboard').classList.add('hidden');
    el('mainContent').classList.remove('hidden');
    showServiceSection(section);
    el('serviceSection').scrollIntoView({ behavior: 'smooth' });
}
function toggleMobileMenu(force) {
    var m = el('mobileMenu'), btn = el('menuButton');
    var open = typeof force === 'boolean' ? force : !m.classList.contains('open');
    m.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    el('menuIcon').className = 'fas ' + (open ? 'fa-times' : 'fa-bars');
}
function showServiceSection(section) {
    ['personal', 'business', 'wealth', 'support'].forEach(function (s) {
        var cap = s.charAt(0).toUpperCase() + s.slice(1);
        var panel = el(s + 'Content'), nav = el('serviceBtn' + cap), link = el('nav' + cap);
        if (panel) panel.classList.toggle('hidden', s !== section);
        if (nav) {
            nav.classList.toggle('bg-blue-700', s === section); nav.classList.toggle('text-white', s === section);
            nav.classList.toggle('bg-slate-200', s !== section); nav.classList.toggle('dark:bg-slate-700', s !== section);
            nav.classList.toggle('text-slate-700', s !== section); nav.classList.toggle('dark:text-slate-300', s !== section);
            nav.setAttribute('aria-selected', s === section ? 'true' : 'false');
        }
        if (link) {
            link.classList.toggle('text-blue-900', s === section); link.classList.toggle('dark:text-blue-400', s === section);
            link.classList.toggle('font-bold', s === section);
            link.classList.toggle('text-slate-600', s !== section); link.classList.toggle('dark:text-slate-300', s !== section);
        }
    });
}
function openLegal(which) {
    var id = 'legalModal';
    if (!el(id)) {
        var d = document.createElement('div');
        d.id = id; d.className = 'np-modal hidden';
        d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'legalTitle');
        d.innerHTML = '<div class="np-card max-w-md modal-enter"><button type="button" class="np-close" aria-label="Close" onclick="closeModal(\'legalModal\')"><i class="fas fa-times"></i></button>' +
            '<h2 id="legalTitle" class="text-xl font-bold mb-3"></h2><div id="legalBody" class="text-sm text-slate-600 dark:text-slate-300 space-y-3"></div></div>';
        document.body.appendChild(d);
    }
    var copy = {
        privacy: ['Privacy', '<p>NovaPay is a demo. Everything you enter — profile, sample transactions, settings — is stored only in this browser (localStorage) and is never sent to a server.</p><p>You can erase it any time: Settings → Appearance &amp; Privacy → Reset demo data, or clear this site\'s data in your browser.</p>'],
        terms: ['Terms', '<p>NovaPay is a fictional bank built to demonstrate a banking interface. It is not a financial institution, does not hold money and is not FDIC insured.</p><p>Balances, transactions, rates and market moves are simulated. Do not enter real card numbers, bank details or passwords you use elsewhere.</p>']
    }[which];
    el('legalTitle').textContent = copy[0];
    el('legalBody').innerHTML = copy[1];
    openModal(id);
}

// ===== SIGN IN / ENROLL / LOGOUT =====
function toggleLogin() {
    if (UI.signedIn) return;
    var modal = el('loginModal');
    if (modal.classList.contains('hidden')) openModal('loginModal');
    else { closeModal('loginModal'); resetLoginForm(); }
}
function resetLoginForm() {
    el('userId').value = ''; el('password').value = '';
    setError('loginError', '');
}
function togglePasswordVisibility(fieldId, btnId) {
    var field = el(fieldId), btn = el(btnId);
    if (!field || !btn) return;
    var hidden = field.type === 'password';
    field.type = hidden ? 'text' : 'password';
    btn.innerHTML = '<i class="fas ' + (hidden ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
    btn.setAttribute('aria-label', hidden ? 'Hide password' : 'Show password');
}

async function handleLogin(e) {
    e.preventDefault();
    var userId = el('userId').value.trim(), password = el('password').value;
    var btn = el('loginSubmitBtn');
    if (!userId || !password) { setError('loginError', 'Enter both User ID and password.'); return; }
    var lock = lockState(userId);
    if (lock.until > Date.now()) {
        setError('loginError', 'Too many failed attempts. Try again in ' + Math.ceil((lock.until - Date.now()) / 1000) + ' seconds.');
        return;
    }
    btn.disabled = true;
    try {
        var rec = findUser(userId), ok = false;
        if (rec) ok = await checkPassword(rec, password);
        else if (await tryLegacyLogin(userId, password)) { rec = findUser(userId); ok = true; }
        if (!ok) {
            var st = registerFailedLogin(userId);
            var anyUsers = Object.keys(getUsers()).length > 0;
            var msg = anyUsers ? 'User ID or password not recognized.' : 'No accounts exist in this browser yet — tap “Enroll now” to create one.';
            if (st.until > Date.now()) msg = 'Too many failed attempts. Sign-in is locked for 60 seconds.';
            else if (anyUsers && st.count >= 3) msg += ' ' + (5 - st.count) + ' attempt(s) left before a short lock.';
            setError('loginError', msg);
            return;
        }
        clearFailedLogins(userId);
        var remember = el('rememberMe').checked;
        loadUserData(rec.userId);
        if (DATA.settings.twoFactor) {
            UI.pendingLogin = { userId: rec.userId, remember: remember };
            DATA = null; USER = null;
            el('otpInput').value = ''; setError('otpError', '');
            issueOtp('login'); UI.lastResend = Date.now();
            openModal('otpModal');
        } else {
            finishLogin(rec.userId, remember);
        }
    } finally { btn.disabled = false; }
}
function handleOtpSubmit(e) {
    e.preventDefault();
    var err = checkOtp('login', el('otpInput').value);
    if (err) { setError('otpError', err); return; }
    closeModal('otpModal');
    var p = UI.pendingLogin; UI.pendingLogin = null;
    if (p) finishLogin(p.userId, p.remember);
}
function resendOtp() {
    if (Date.now() - UI.lastResend < 30000) { showToast('Please wait a few seconds before requesting another code.', 'info'); return; }
    UI.lastResend = Date.now();
    issueOtp('login'); setError('otpError', '');
}
function cancelOtp() {
    closeModal('otpModal'); UI.pendingLogin = null;
    el('password').value = '';
}
function finishLogin(userId, remember) {
    startSession(userId, remember);
    loadUserData(userId);
    var now = Date.now(), dev = deviceLabel();
    DATA.lastLogin = DATA.currentLogin;
    DATA.currentLogin = { ts: now, device: dev };
    DATA.logins.unshift({ ts: now, device: dev });
    if (DATA.logins.length > 10) DATA.logins.length = 10;
    if (DATA.knownDevices.indexOf(dev) === -1) {
        DATA.knownDevices.push(dev);
        pushNotification('New device sign-in', 'Your account was accessed from ' + dev + '. If this wasn\'t you, change your password.', 'warning');
    }
    saveData();
    closeModal('loginModal'); resetLoginForm();
    var name = DATA.profile.name;
    enterApp(userId);
    showToast('Welcome back, ' + name.split(' ')[0] + '!', 'success');
}
function handleLogout(reason) {
    if (UI.liveTimer) toggleLiveMode();
    endSession();
    DATA = null; USER = null; UI.signedIn = false;
    UI.txFilter = 'all'; UI.txAccount = 'all'; UI.txQuery = ''; UI.txLimit = 25;
    if (portfolioChart) { portfolioChart.destroy(); portfolioChart = null; }
    if (spendingChart) { spendingChart.destroy(); spendingChart = null; }
    document.documentElement.classList.remove('compact');
    el('dashboard').classList.add('hidden');
    el('mainContent').classList.remove('hidden');
    show('spendingInsights', false);
    ['addMoneyModal', 'transferModal', 'payBillsModal', 'receiptModal', 'notificationsModal', 'reauthModal'].forEach(function (id) { if (el(id)) closeModal(id); });
    updateAuthUI();
    window.scrollTo(0, 0);
    showToast(reason === 'inactivity' ? 'You were signed out due to inactivity.' : 'You have been signed out.', 'info');
}

function openEnrollModal() {
    el('enrollForm').reset(); setError('enrollError', '');
    openModal('enrollModal');
}
function closeEnrollModal() { closeModal('enrollModal'); }
async function handleEnroll(e) {
    e.preventDefault();
    var name = el('enrollName').value.trim().replace(/\s+/g, ' ');
    var email = el('enrollEmail').value.trim();
    var userId = el('enrollUserId').value.trim();
    var pw = el('enrollPassword').value, pw2 = el('enrollPassword2').value;
    var err = '';
    if (name.length < 2) err = 'Enter your full name.';
    else if (!validateEmail(email)) err = 'Enter a valid email address.';
    else if (!validateUserId(userId)) err = 'User ID must be 3–24 characters: letters, numbers, dot, dash or underscore.';
    else if (findUser(userId)) err = 'That User ID is already taken. Try another.';
    else if (validatePassword(pw)) err = validatePassword(pw);
    else if (pw !== pw2) err = 'Passwords do not match.';
    if (err) { setError('enrollError', err); return; }
    var btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
        var saved = await createUser(userId, name, email, pw);
        if (!saved || !findUser(userId)) { setError('enrollError', 'Your browser is blocking storage (private mode?), so the account can\'t be saved. Open the site in a normal tab and try again.'); return; }
        showToast('Account created! Sign in to continue.', 'success');
        closeModal('enrollModal');
        if (el('loginModal').classList.contains('hidden')) openModal('loginModal');
        el('userId').value = userId; el('password').value = '';
        setError('loginError', '');
        setTimeout(function () { el('password').focus(); }, 120);
    } finally { btn.disabled = false; }
}

function openForgot() {
    el('forgotForm1').reset(); el('forgotForm2').reset();
    show('forgotForm1', true); show('forgotForm2', false);
    setError('forgotError1', ''); setError('forgotError2', '');
    UI.forgotUser = null;
    openModal('forgotModal');
}
function handleForgotStep1(e) {
    e.preventDefault();
    var id = el('forgotUserId').value.trim(), email = el('forgotEmail').value.trim().toLowerCase();
    if (!id || !validateEmail(email)) { setError('forgotError1', 'Enter your User ID and a valid email address.'); return; }
    var u = findUser(id);
    UI.forgotUser = (u && u.email.toLowerCase() === email) ? u.userId : null;
    if (UI.forgotUser) issueOtp('reset');
    // same message either way, so nobody can use this form to find out which User IDs exist
    show('forgotForm1', false); show('forgotForm2', true);
    setTimeout(function () { el('forgotCode').focus(); }, 80);
}
async function handleForgotStep2(e) {
    e.preventDefault();
    var code = el('forgotCode').value, pw = el('forgotNewPw').value;
    var err = UI.forgotUser ? checkOtp('reset', code) : 'Incorrect code.';
    if (err) { setError('forgotError2', err); return; }
    if (validatePassword(pw)) { setError('forgotError2', validatePassword(pw)); issueOtp('reset'); return; }
    await setUserPassword(UI.forgotUser, pw);
    clearFailedLogins(UI.forgotUser);
    var id = UI.forgotUser; UI.forgotUser = null;
    closeModal('forgotModal');
    el('userId').value = id; el('password').value = '';
    showToast('Password updated. Sign in with your new password.', 'success');
}

// ===== RENDERING =====
function renderAll() {
    if (!UI.signedIn || !DATA) return;
    el('userNameDisplay').textContent = DATA.profile.name.split(' ')[0];
    if (DATA.lastLogin) {
        el('lastLoginLabel').textContent = 'Last sign-in:';
        el('lastLogin').textContent = formatDateTime(DATA.lastLogin.ts) + ' · ' + DATA.lastLogin.device;
    } else { el('lastLoginLabel').textContent = ''; el('lastLogin').textContent = 'This is your first sign-in'; }
    renderBalances();
    renderChart();
    renderScheduled();
    renderBanks();
    renderTransactions();
    updateNotificationBadge();
    if (!el('spendingInsights').classList.contains('hidden')) renderInsights();
}
function renderBalances() {
    var chk = accountBalance('checking'), sav = accountBalance('savings'), inv = round2(accountBalance('investment') + UI.liveDrift);
    var total = round2(chk + sav + inv);
    el('totalBalance').textContent = formatCurrency(total);
    el('checkingBalance').textContent = formatCurrency(chk);
    el('checkingAvailable').textContent = formatCurrency(accountAvailable('checking'));
    el('savingsBalance').textContent = formatCurrency(sav);
    el('investmentBalance').textContent = formatCurrency(inv);
    el('checkingNumber').textContent = '•••• •••• ' + last4('checking');
    el('savingsNumber').textContent = '•••• •••• ' + last4('savings');
    el('investmentNumber').textContent = '•••• •••• ' + last4('investment');

    var interest = sumKindThisYear(['interest'], 'savings');
    el('savingsInterest').textContent = '+' + formatCurrency(interest) + ' interest this year';
    var gain = sumKindThisYear(['market', 'dividend'], 'investment');
    var base = inv - gain, pct = base > 0 ? gain / base * 100 : 0;
    var ytd = el('investmentYtd');
    ytd.className = 'text-sm font-bold flex items-center gap-1 mt-2 ' + (gain >= 0 ? 'text-green-600' : 'text-red-500');
    ytd.innerHTML = '<i class="fas fa-arrow-' + (gain >= 0 ? 'up' : 'down') + '" aria-hidden="true"></i><span>' + (gain >= 0 ? '+' : '−') + Math.abs(pct).toFixed(1) + '% this year</span>';

    // growth badge: vs 30 days ago (or vs when Live was switched on)
    var ref, label;
    if (UI.liveTimer) { ref = UI.liveStartTotal; label = 'since live started'; }
    else { var s = netWorthSeries(30); ref = s.values[0]; label = 'vs 30 days ago'; }
    var change = ref > 0 ? (total - ref) / ref * 100 : 0, up = change >= 0;
    var badge = el('balanceGrowth');
    badge.className = 'px-3 py-1 rounded-full text-sm font-bold flex items-center gap-1 ' + (up ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300');
    badge.innerHTML = '<i class="fas fa-arrow-' + (up ? 'up' : 'down') + '" aria-hidden="true"></i><span>' + (up ? '+' : '−') + Math.abs(change).toFixed(1) + '%</span>';
    el('balanceGrowthLabel').textContent = label;
}
function renderChart() {
    var canvas = el('portfolioChart');
    if (!canvas || typeof Chart === 'undefined') return;
    var s = netWorthSeries(UI.chartDays || 0);
    var values = s.values.slice();
    if (UI.liveDrift) values[values.length - 1] = round2(values[values.length - 1] + UI.liveDrift);
    if (!portfolioChart) {
        portfolioChart = new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: { labels: s.labels, datasets: [{ label: 'Net worth', data: values, borderColor: '#60a5fa', backgroundColor: 'rgba(96,165,250,0.12)', borderWidth: 3, fill: true, tension: 0.35, pointRadius: 0, pointHoverRadius: 6 }] },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return formatCurrency(c.parsed.y); } } } },
                scales: { x: { display: false }, y: { display: false } },
                interaction: { intersect: false, mode: 'index' }
            }
        });
    } else {
        portfolioChart.data.labels = s.labels;
        portfolioChart.data.datasets[0].data = values;
        portfolioChart.update('none');
    }
}
function updateChartPeriod(days) {
    UI.chartDays = days;
    var btns = document.querySelectorAll('.period-btn');
    Array.prototype.forEach.call(btns, function (b) { b.classList.toggle('active', Number(b.getAttribute('data-period')) === days); });
    renderChart();
}
function toggleLiveMode() {
    var btn = el('liveModeButton');
    if (UI.liveTimer) {
        clearInterval(UI.liveTimer); UI.liveTimer = null; UI.liveDrift = 0;
        btn.textContent = 'Live market: Off'; btn.setAttribute('aria-pressed', 'false');
        btn.className = 'px-3 py-1 rounded-full bg-red-500/20 text-red-100 font-semibold text-sm';
    } else {
        UI.liveStartTotal = totalBalance(); UI.liveDrift = 0;
        UI.liveTimer = setInterval(function () {
            var inv = accountBalance('investment');
            UI.liveDrift = round2(UI.liveDrift + (Math.random() - 0.47) * inv * 0.003);
            renderBalances(); renderChart();
        }, 3000);
        btn.textContent = 'Live market: On'; btn.setAttribute('aria-pressed', 'true');
        btn.className = 'px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-100 font-semibold text-sm';
        showToast('Simulated live market on — swings are shown on screen only and are not saved.', 'info', 4500);
    }
    if (UI.signedIn) renderBalances();
}
function selectAccount(type) {
    UI.txAccount = type; UI.txLimit = 25;
    el('txAccount').value = type;
    renderTransactions();
    el('transactionsCard').scrollIntoView({ behavior: 'smooth' });
}

// -- scheduled payments --
function renderScheduled() {
    var list = scheduledTx(), card = el('scheduledCard');
    card.classList.toggle('hidden', !list.length);
    el('scheduledList').innerHTML = list.map(function (t) {
        return '<div class="py-3 flex items-center justify-between gap-3">' +
            '<div class="min-w-0"><p class="font-semibold text-slate-900 dark:text-white truncate">' + esc(t.counterparty) + '</p>' +
            '<p class="text-xs text-slate-500 dark:text-slate-400">' + esc(new Date(t.dueDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) + ' · from ' + esc(acctName(t.account)) + '</p></div>' +
            '<div class="flex items-center gap-3 shrink-0"><span class="font-bold amount-display">' + formatCurrency(-t.amount) + '</span>' +
            '<button type="button" class="text-xs font-semibold text-red-600 hover:underline" onclick="cancelScheduledUI(\'' + t.id + '\')">Cancel</button></div></div>';
    }).join('');
}
function cancelScheduledUI(id) {
    if (!confirm('Cancel this scheduled payment?')) return;
    if (cancelScheduled(id)) { showToast('Scheduled payment cancelled.', 'info'); renderAll(); }
}

// -- insights --
function showSpendingInsights() {
    show('spendingInsights', true);
    renderInsights();
    el('spendingInsights').scrollIntoView({ behavior: 'smooth' });
}
function hideSpendingInsights() { show('spendingInsights', false); }
function renderInsights() {
    var data = spendingByCategory(30), income = incomeInPeriod(30);
    var cats = data.rows.map(function (r) { return { name: r.name, amount: r.amount, color: (CATEGORY_STYLE[r.name] || { color: '#64748b' }).color, icon: (CATEGORY_STYLE[r.name] || { icon: 'circle' }).icon }; });
    if (spendingChart) { spendingChart.destroy(); spendingChart = null; }
    var ctx = el('spendingChart');
    if (ctx && typeof Chart !== 'undefined' && cats.length) {
        spendingChart = new Chart(ctx.getContext('2d'), {
            type: 'doughnut',
            data: { labels: cats.map(function (c) { return c.name; }), datasets: [{ data: cats.map(function (c) { return c.amount; }), backgroundColor: cats.map(function (c) { return c.color; }), borderWidth: 0 }] },
            options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return ' ' + c.label + ': ' + formatCurrency(c.parsed); } } } } }
        });
    }
    var net = round2(income - data.total);
    var html = '<div class="grid grid-cols-3 gap-3 mb-2 text-center">' +
        '<div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-700"><p class="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Spent</p><p class="font-bold text-slate-900 dark:text-white amount-display">' + formatCurrency(data.total) + '</p></div>' +
        '<div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-700"><p class="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Income</p><p class="font-bold text-green-600 amount-display">' + formatCurrency(income) + '</p></div>' +
        '<div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-700"><p class="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Net</p><p class="font-bold amount-display ' + (net >= 0 ? 'text-green-600' : 'text-red-500') + '">' + (net >= 0 ? '+' : '−') + formatCurrency(Math.abs(net)) + '</p></div></div>';
    if (!cats.length) html += '<p class="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">No spending in the last 30 days yet.</p>';
    cats.forEach(function (c) {
        var pct = data.total > 0 ? (c.amount / data.total * 100) : 0;
        html += '<div class="spending-category flex items-center gap-4 p-3 rounded-xl">' +
            '<div class="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style="background-color:' + c.color + '25"><i class="fas fa-' + c.icon + '" style="color:' + c.color + '" aria-hidden="true"></i></div>' +
            '<div class="flex-1 min-w-0"><div class="flex justify-between mb-1 gap-2"><span class="font-bold text-slate-900 dark:text-white truncate">' + esc(c.name) + '</span><span class="font-bold text-slate-900 dark:text-white amount-display">' + formatCurrency(c.amount) + '</span></div>' +
            '<div class="w-full bg-slate-200 dark:bg-slate-600 rounded-full h-2"><div class="progress-bar h-2 rounded-full" style="width:' + pct.toFixed(1) + '%;background-color:' + c.color + '"></div></div>' +
            '<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">' + pct.toFixed(1) + '% of spending</p></div></div>';
    });
    el('spendingCategories').innerHTML = html;
}

// -- external banks --
function bankBadge(bank) {
    var n = bank.name.toLowerCase();
    if (n.indexOf('chase') !== -1) return { t: 'Chase', c: '#1e3a8a' };
    if (n.indexOf('america') !== -1) return { t: 'BofA', c: '#b91c1c' };
    if (n.indexOf('wells') !== -1) return { t: 'WF', c: '#dc2626' };
    if (n.indexOf('citi') !== -1) return { t: 'Citi', c: '#2563eb' };
    if (n.indexOf('u.s.') !== -1 || n.indexOf('us bank') !== -1) return { t: 'USB', c: '#334155' };
    var words = bank.name.split(/\s+/), t = (words[0][0] + (words[1] ? words[1][0] : words[0][1] || '')).toUpperCase();
    var h = 0; for (var i = 0; i < bank.name.length; i++) h = (h * 31 + bank.name.charCodeAt(i)) % 360;
    return { t: t, c: 'hsl(' + h + ',55%,40%)' };
}
function renderBanks() {
    var html = DATA.linkedBanks.map(function (b) {
        var bd = bankBadge(b);
        return '<button type="button" onclick="shortcutExternalTransfer(\'' + b.id + '\')" class="bank-logo p-4 rounded-xl border-2 border-slate-200 dark:border-slate-600 flex flex-col items-center gap-2 cursor-pointer bg-transparent" aria-label="Transfer to ' + esc(b.name) + '">' +
            '<div class="w-12 h-12 rounded-lg flex items-center justify-center text-white font-bold text-xs" style="background:' + bd.c + '">' + esc(bd.t) + '</div>' +
            '<span class="text-xs font-bold text-slate-700 dark:text-slate-300 text-center">' + esc(b.name) + '</span>' +
            '<span class="text-[11px] text-slate-400 font-mono">•••• ' + esc(b.last4) + '</span></button>';
    }).join('');
    html += '<a href="settings.html?open=banks" class="bank-logo p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-blue-600"><i class="fas fa-plus text-xl" aria-hidden="true"></i><span class="text-xs font-bold">Link a bank</span></a>';
    el('banksGrid').innerHTML = html;
}

// -- transactions --
function txStyle(t) {
    var base = CATEGORY_STYLE[t.category] || { color: '#64748b', icon: 'circle' };
    var icon = base.icon;
    if (t.kind === 'external_out') icon = 'paper-plane';
    if (t.kind === 'atm') icon = 'money-bill-wave';
    return { color: base.color, icon: icon };
}
function fillTxAccountSelect() {
    var sel = el('txAccount'), cur = UI.txAccount;
    sel.innerHTML = '<option value="all">All accounts</option>' +
        ['checking', 'savings', 'investment'].map(function (k) { return '<option value="' + k + '">' + esc(acctLabel(k)) + '</option>'; }).join('');
    sel.value = cur;
}
function filteredTx() {
    var q = UI.txQuery.trim().toLowerCase();
    return sortedTx().filter(function (t) {
        if (UI.txAccount !== 'all' && t.account !== UI.txAccount) return false;
        if (UI.txFilter === 'income' && !(t.amount > 0)) return false;
        if (UI.txFilter === 'expense' && !(t.amount < 0)) return false;
        if (UI.txFilter === 'pending' && t.status !== 'pending') return false;
        if (q) {
            var hay = (t.name + ' ' + t.counterparty + ' ' + t.memo + ' ' + t.ref + ' ' + t.category).toLowerCase();
            if (hay.indexOf(q) === -1) return false;
        }
        return true;
    });
}
function renderTransactions() {
    var container = el('transactionsList');
    if (!container || !DATA) return;
    var list = filteredTx(), visible = list.slice(0, UI.txLimit), html = '', lastDay = '';
    visible.forEach(function (t) {
        var dk = dayKey(t.ts);
        if (dk !== lastDay) { html += '<div class="tx-date-head">' + esc(formatDayHeading(t.ts)) + '</div>'; lastDay = dk; }
        var st = txStyle(t), credit = t.amount > 0;
        var badge = t.status === 'pending' ? ' <span class="status-badge status-pending">Pending</span>' :
                    (t.status === 'failed' || t.status === 'cancelled') ? ' <span class="status-badge status-failed">' + esc(t.status.charAt(0).toUpperCase() + t.status.slice(1)) + '</span>' : '';
        var dim = (t.status === 'failed' || t.status === 'cancelled') ? ' opacity-60' : '';
        html += '<button type="button" class="tx-row p-4 sm:px-5 flex items-center justify-between gap-3' + dim + '" onclick="openReceiptById(\'' + t.id + '\')">' +
            '<div class="flex items-center gap-3 min-w-0">' +
            '<div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style="background:' + st.color + '22;color:' + st.color + '"><i class="fas fa-' + st.icon + '" aria-hidden="true"></i></div>' +
            '<div class="min-w-0"><p class="font-bold text-slate-900 dark:text-white truncate">' + esc(t.name) + '</p>' +
            '<p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">' + esc(t.category) + ' · ' + esc(ACCOUNT_NAMES[t.account].split(' ')[0]) + ' · ' + esc(new Date(t.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) + badge + '</p></div></div>' +
            '<div class="text-right shrink-0"><span class="font-bold text-base sm:text-lg amount-display ' + (credit ? 'text-green-600' : 'text-slate-900 dark:text-white') + '">' + (credit ? '+' : '−') + formatCurrency(Math.abs(t.amount)) + '</span>' +
            '<div class="text-xs text-slate-400 mt-0.5"><i class="fas fa-receipt" aria-hidden="true"></i> Receipt</div></div></button>';
    });
    if (!list.length) html = '<div class="p-10 text-center text-slate-500 dark:text-slate-400"><i class="fas fa-inbox text-3xl mb-3 block" aria-hidden="true"></i>No transactions match your filters.</div>';
    container.innerHTML = html;
    el('txCount').textContent = list.length ? 'Showing ' + visible.length + ' of ' + list.length + ' transactions' : '';
    show('txMore', list.length > visible.length);
}
function filterTransactions(type) {
    UI.txFilter = type; UI.txLimit = 25;
    Array.prototype.forEach.call(document.querySelectorAll('[data-filter]'), function (b) { b.classList.toggle('active', b.getAttribute('data-filter') === type); });
    renderTransactions();
}
function showMoreTransactions() { UI.txLimit += 25; renderTransactions(); }
function exportTransactionsCsv() {
    var list = filteredTx();
    if (!list.length) { showToast('Nothing to export for these filters.', 'info'); return; }
    downloadFile('novapay-transactions-' + todayKey() + '.csv', 'text/csv;charset=utf-8', txToCsv(list));
    showToast('Exported ' + list.length + ' transactions.', 'success');
}

// ===== SELECT HELPERS =====
function accountOptionsHtml(keys) {
    return keys.map(function (k) { return '<option value="' + k + '">' + esc(acctLabel(k)) + ' — ' + formatCurrency(accountAvailable(k)) + '</option>'; }).join('');
}

// ===== ADD MONEY =====
function openAddMoneyModal(source) {
    el('addMoneyForm').reset(); setError('depositError', '');
    el('depositAccount').innerHTML = accountOptionsHtml(['checking', 'savings']);
    if (source && DEPOSIT_SOURCES[source]) el('depositSource').value = source;
    updateDepositHint();
    openModal('addMoneyModal');
}
function updateDepositHint() {
    var s = el('depositSource').value, src = DEPOSIT_SOURCES[s];
    var txt = src.settleMs ? 'Shows as pending, then becomes available in about ' + Math.max(1, Math.round(src.settleMs / 60000)) + ' min (demo speed — real banks take 1–3 business days).' : 'Available immediately.';
    if (src.limit) txt += ' Limit ' + formatCurrency(src.limit) + ' per deposit.';
    el('depositSourceHint').textContent = txt;
}
function quickAdd(amount) { el('depositAmount').value = amount.toFixed(2); setError('depositError', ''); }
function handleAddMoney(e) {
    e.preventDefault();
    var account = el('depositAccount').value, source = el('depositSource').value;
    var amount = parseAmount(el('depositAmount').value);
    var err = validateDeposit(account, amount, source);
    if (err) { setError('depositError', err); return; }
    var tx = doDeposit(account, amount, source);
    saveData(); closeModal('addMoneyModal'); renderAll(); showReceipt(tx);
}

// ===== TRANSFER =====
function openTransferModal(prefillTo) {
    el('transferForm').reset(); setError('transferError', '');
    show('transferForm', true); show('transferReview', false); show('newBankFields', false);
    el('transferFrom').innerHTML = accountOptionsHtml(['checking', 'savings']);
    populateTransferTo(prefillTo);
    updateTransferHints();
    openModal('transferModal');
}
function populateTransferTo(preferred) {
    var from = el('transferFrom').value, sel = el('transferTo'), keep = preferred || sel.value;
    var own = ['checking', 'savings', 'investment'].filter(function (k) { return k !== from; });
    var html = '<optgroup label="Your accounts">' + own.map(function (k) { return '<option value="' + k + '">' + esc(acctLabel(k)) + '</option>'; }).join('') + '</optgroup>';
    html += '<optgroup label="External banks">' + DATA.linkedBanks.map(function (b) { return '<option value="' + b.id + '">' + esc(b.name) + ' •••• ' + esc(b.last4) + '</option>'; }).join('') +
            '<option value="__new">＋ Add a new external account…</option></optgroup>';
    sel.innerHTML = html;
    if (keep && Array.prototype.some.call(sel.options, function (o) { return o.value === keep; })) sel.value = keep;
}
function updateTransferHints() {
    var from = el('transferFrom').value, to = el('transferTo').value;
    show('newBankFields', to === '__new');
    el('availableBalance').textContent = formatCurrency(accountAvailable(from));
    var ext = !isOwnAccount(to), limit = ext ? LIMITS.externalDaily : LIMITS.internalDaily;
    var used = outflowToday(ext ? 'external_out' : 'transfer_out');
    el('transferLimitHint').textContent = '· Daily limit left: ' + formatCurrency(Math.max(0, round2(limit - used)));
}
function shortcutExternalTransfer(bankId) {
    openTransferModal(bankId);
}
function handleTransferReview(e) {
    e.preventDefault();
    var from = el('transferFrom').value, toVal = el('transferTo').value;
    var amount = parseAmount(el('transferAmount').value);
    var memo = el('transferMemo').value.trim().slice(0, 60);
    var bank = null, err = '';
    if (toVal === '__new') {
        var name = el('extBankName').value.trim(), holder = el('extHolder').value.trim();
        var routing = el('extRouting').value.trim(), acct = el('extAccount').value.trim();
        if (name.length < 2) err = 'Enter the bank name.';
        else if (holder.length < 2) err = 'Enter the account holder name.';
        else if (!validRouting(routing)) err = 'That routing number isn\'t valid. It must be 9 digits and pass the bank checksum.';
        else if (!/^\d{8,17}$/.test(acct)) err = 'Account number must be 8–17 digits.';
        else bank = { id: uid('bank_'), name: name, holder: holder, last4: acct.slice(-4), type: 'Checking', routing: routing, isNew: true, save: el('extSave').checked };
    } else if (toVal.indexOf('bank_') === 0) {
        bank = DATA.linkedBanks.filter(function (b) { return b.id === toVal; })[0];
        if (!bank) err = 'That bank is no longer linked.';
    }
    if (!err) err = validateTransfer(from, bank ? bank.id : toVal, amount);
    if (err) { setError('transferError', err); return; }
    setError('transferError', '');
    UI.pendingTransfer = { from: from, to: toVal, bank: bank, amount: amount, memo: memo };
    var rows = [
        ['From', acctLabel(from)],
        ['To', bank ? bank.name + ' •••• ' + bank.last4 : acctLabel(toVal)],
        ['Amount', formatCurrency(amount)],
        ['Arrives', bank ? 'About 2 minutes (demo). Real banks take 1–3 business days.' : 'Instantly'],
        ['Memo', memo || '—']
    ];
    el('reviewRows').innerHTML = rows.map(function (r) { return '<div class="np-summary-row"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>'; }).join('');
    el('reviewNote').textContent = (bank && amount >= LIMITS.reauthAbove) ? 'For your security you\'ll be asked for your password before this is sent.' : '';
    show('transferForm', false); show('transferReview', true);
}
function backToTransferForm() { show('transferReview', false); show('transferForm', true); }
function confirmTransfer() {
    var p = UI.pendingTransfer;
    if (!p || UI.busy) return;
    if (p.bank && p.amount >= LIMITS.reauthAbove) {
        requestReauth('Transfers of ' + formatCurrency(LIMITS.reauthAbove) + ' or more to an external bank need your password.', execTransfer);
    } else execTransfer();
}
function execTransfer() {
    var p = UI.pendingTransfer;
    if (!p || UI.busy) return;
    UI.busy = true;
    try {
        var err = validateTransfer(p.from, p.bank ? p.bank.id : p.to, p.amount);   // re-check: balances may have changed
        if (err) { backToTransferForm(); setError('transferError', err); return; }
        var tx;
        if (p.bank) {
            if (p.bank.isNew && p.bank.save) {
                DATA.linkedBanks.push({ id: p.bank.id, name: p.bank.name, holder: p.bank.holder, last4: p.bank.last4, type: p.bank.type, routing: p.bank.routing });
            }
            tx = doExternalTransfer(p.from, p.bank, p.amount, p.memo);
        } else tx = doInternalTransfer(p.from, p.to, p.amount, p.memo);
        UI.pendingTransfer = null;
        saveData(); closeModal('transferModal'); renderAll(); showReceipt(tx);
    } finally { UI.busy = false; }
}

// ===== PAY BILLS =====
function openPayBillsModal() {
    el('payBillForm').reset(); setError('billError', '');
    el('billPayee').innerHTML = BILL_PAYEES.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('');
    el('billFromAccount').innerHTML = accountOptionsHtml(['checking', 'savings']);
    var d = el('billDate'); d.min = todayKey(); d.value = todayKey();
    updateBillDateHint();
    openModal('payBillsModal');
}
function updateBillDateHint() {
    var v = el('billDate').value, future = v && v > todayKey();
    el('billSubmit').innerHTML = '<i class="fas fa-paper-plane" aria-hidden="true"></i> ' + (future ? 'Schedule payment' : 'Pay bill');
    el('billDateHint').textContent = future ? 'Scheduled payments leave your account on that date. You can cancel before then.' : 'Today — paid immediately.';
}
function handlePayBill(e) {
    e.preventDefault();
    var payee = BILL_PAYEES.filter(function (p) { return p.id === el('billPayee').value; })[0];
    var from = el('billFromAccount').value, amount = parseAmount(el('billAmount').value), date = el('billDate').value;
    var err = validateBill(from, amount, date);
    if (err) { setError('billError', err); return; }
    var tx = doBill(payee, from, amount, date, 'Bill payment');
    saveData(); closeModal('payBillsModal'); renderAll(); showReceipt(tx);
}

// ===== RECEIPTS =====
function openReceiptById(id) {
    var t = DATA.tx.filter(function (x) { return x.id === id; })[0];
    if (t) showReceipt(t);
}
function showReceipt(t) {
    UI.receiptTx = t;
    var credit = t.amount > 0;
    var statusMap = {
        completed: ['CONFIRMED', 'bg-green-100 text-green-700', 'fa-check-circle', 'Completed', ''],
        pending: ['PENDING', 'bg-amber-100 text-amber-700', 'fa-clock', 'Pending', 'pending'],
        scheduled: ['SCHEDULED', 'bg-blue-100 text-blue-700', 'fa-calendar-check', 'Scheduled', 'pending'],
        failed: ['FAILED', 'bg-red-100 text-red-700', 'fa-times-circle', 'Failed', 'failed'],
        cancelled: ['CANCELLED', 'bg-red-100 text-red-700', 'fa-ban', 'Cancelled', 'failed']
    };
    var sm = statusMap[t.status] || statusMap.completed;
    el('receiptId').textContent = t.ref;
    el('receiptDate').textContent = t.status === 'scheduled' ? 'Scheduled for ' + new Date(t.dueDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : formatDateTime(t.ts);
    var st = el('receiptStatus'); st.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ' + sm[1];
    st.innerHTML = '<i class="fas ' + sm[2] + '" aria-hidden="true"></i>' + sm[0];
    el('receiptCategory').textContent = t.category;
    var amt = el('receiptAmount');
    amt.textContent = (credit ? '+' : '−') + formatCurrency(Math.abs(t.amount));
    amt.className = 'text-3xl font-bold amount-display ' + (credit ? 'text-green-600' : 'text-slate-900 dark:text-white');
    el('receiptFrom').textContent = credit ? t.counterparty : acctLabel(t.account);
    el('receiptTo').textContent = credit ? acctLabel(t.account) : t.counterparty;
    el('receiptMemo').textContent = t.memo || '—';
    var wm = el('receiptWatermark');
    wm.textContent = t.status === 'completed' ? (credit ? 'RECEIVED' : 'SENT') : sm[0];
    wm.style.color = t.status === 'completed' ? (credit ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)') : 'rgba(100,116,139,0.1)';
    var stamp = el('receiptStamp'); stamp.className = 'stamp ' + sm[4];
    el('receiptStampText').textContent = sm[3];
    el('receiptStampIcon').className = 'fas ' + sm[2] + ' text-2xl mb-1 block';
    var note = el('receiptNote'), msg = '';
    if (t.status === 'pending') msg = 'Funds are still clearing. In this demo that takes a couple of minutes; real banks take 1–3 business days.';
    if (t.status === 'failed') msg = 'This payment could not be completed because the account did not have enough funds on the due date.';
    note.textContent = msg; note.classList.toggle('hidden', !msg);
    openModal('receiptModal');
}
function downloadReceipt() {
    document.body.classList.add('print-receipt');
    setTimeout(function () { window.print(); }, 50);
    setTimeout(function () { document.body.classList.remove('print-receipt'); }, 60000);
    showToast('Choose “Save as PDF” in the print screen.', 'info', 4000);
}
function copyReceiptRef() {
    var t = UI.receiptTx;
    if (!t) return;
    var done = function () { showToast('Reference ' + t.ref + ' copied.', 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.ref).then(done, function () { fallbackCopy(t.ref, done); });
    else fallbackCopy(t.ref, done);
}
function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); cb(); } catch (e) { showToast('Could not copy. Reference: ' + text, 'info'); }
    ta.remove();
}

// ===== NOTIFICATIONS =====
function updateNotificationBadge() {
    var badge = el('notificationBadge');
    if (!badge || !DATA) return;
    var unread = DATA.notifications.filter(function (n) { return !n.read; }).length;
    badge.classList.toggle('hidden', unread === 0);
    badge.textContent = unread > 99 ? '99+' : unread;
}
function renderNotificationList() {
    var unread = DATA.notifications.filter(function (n) { return !n.read; }).length;
    var count = el('notifCount'); count.textContent = unread; count.classList.toggle('hidden', unread === 0);
    var style = { success: ['bg-green-100 text-green-600', 'check'], warning: ['bg-amber-100 text-amber-600', 'exclamation'], info: ['bg-blue-100 text-blue-600', 'info'] };
    el('notifList').innerHTML = DATA.notifications.length ? DATA.notifications.map(function (n) {
        var s = style[n.type] || style.info;
        return '<button type="button" class="tx-row p-4 border-b border-slate-100 dark:border-slate-700 flex items-start gap-3 ' + (n.read ? '' : 'bg-blue-50 dark:bg-blue-900/20') + '" onclick="readNotification(\'' + n.id + '\')">' +
            '<div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 ' + s[0] + '"><i class="fas fa-' + s[1] + '" aria-hidden="true"></i></div>' +
            '<div class="flex-1 min-w-0"><p class="font-bold text-slate-900 dark:text-white text-sm">' + esc(n.title) + '</p><p class="text-sm text-slate-600 dark:text-slate-400 mt-1">' + esc(n.message) + '</p><p class="text-xs text-slate-400 mt-2">' + esc(timeAgo(n.ts)) + '</p></div>' +
            (n.read ? '' : '<span class="w-2 h-2 bg-blue-500 rounded-full mt-2 shrink-0" aria-label="Unread"></span>') + '</button>';
    }).join('') : '<p class="p-8 text-center text-slate-500 dark:text-slate-400 text-sm">No notifications yet.</p>';
}
function showNotifications() {
    renderNotificationList();
    openModal('notificationsModal');
}
function readNotification(id) {
    var n = DATA.notifications.filter(function (x) { return x.id === id; })[0];
    if (n && !n.read) { n.read = true; saveData(); renderNotificationList(); updateNotificationBadge(); }
}
function markAllNotificationsRead() {
    DATA.notifications.forEach(function (n) { n.read = true; });
    saveData(); renderNotificationList(); updateNotificationBadge();
    showToast('All notifications marked as read', 'success');
}
