// ========== NOVAPAY BANKING APP - CLEAN SCRIPT ==========

// ===== STATE =====
const BankApp = {
    user: {
        name: 'Clark Destiny',
        userId: 'clark.destiny',
        lastLogin: new Date().toLocaleString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' EST'
    },
    accounts: {
        checking: { name: 'Checking Account', number: '•••• 4521', balance: 12450.00, available: 12450.00 },
        savings: { name: 'High-Yield Savings', number: '•••• 8823', balance: 34834.52, available: 34834.52, apy: 5.25 },
        investment: { name: 'Investment Portfolio', number: '•••• 7734', balance: 28392.18, available: 28392.18 }
    },
    transactions: [],
    spendingCategories: [
        { name: 'Shopping', amount: 2450, color: '#ef4444', icon: 'shopping-bag' },
        { name: 'Groceries', amount: 890, color: '#3b82f6', icon: 'utensils' },
        { name: 'Utilities', amount: 450, color: '#6b7280', icon: 'bolt' },
        { name: 'Entertainment', amount: 320, color: '#f59e0b', icon: 'play' },
        { name: 'Transportation', amount: 280, color: '#10b981', icon: 'car' }
    ],
    isLoggedIn: false,
    liveModeInterval: null,
    notifications: [
        { id: 1, title: 'Transfer Completed', message: 'Your transfer to Chase Bank was successful.', time: '2 min ago', read: false, type: 'success' },
        { id: 2, title: 'Security Alert', message: 'New login detected from New York, NY.', time: '1 hour ago', read: false, type: 'warning' },
        { id: 3, title: 'Interest Earned', message: 'You earned $45.23 in interest this month.', time: '1 day ago', read: true, type: 'info' }
    ]
};

let portfolioChart = null;
let spendingChart = null;

// ===== INITIALIZATION =====
document.addEventListener('DOMContentLoaded', function() {
    // Check saved session
    var saved = localStorage.getItem('fntb-auth');
    if (saved) {
        var session = JSON.parse(saved);
        if (session.isLoggedIn && session.userId && session.name) {
            BankApp.isLoggedIn = true;
            BankApp.user.name = session.name;
            BankApp.user.userId = session.userId;
            BankApp.user.lastLogin = session.lastLogin || BankApp.user.lastLogin;
            document.getElementById('authButton').textContent = 'Sign Out';
            document.getElementById('authButton').onclick = handleLogout;
            showDashboard();
        }
    }
    
    // If the user has customized their name in Settings, that takes precedence
    // over the name attached to their login session.
    var savedProfileRaw = localStorage.getItem('novaPayProfile');
    if (savedProfileRaw) {
        try {
            var savedProfile = JSON.parse(savedProfileRaw);
            if (savedProfile.name) BankApp.user.name = savedProfile.name;
        } catch (e) { /* ignore malformed profile data */ }
    }

    generateTransactions();
    updateNotificationBadge();
    updateDashboard();
    renderTransactions();
    initPortfolioChart();
    showServiceSection('personal');
    
    // Set default bill date to today
    var billDate = document.getElementById('billDate');
    if (billDate) billDate.valueAsDate = new Date();
    
    // Theme init
    var savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light') {
        document.documentElement.classList.remove('dark');
        var icon = document.getElementById('themeIcon');
        if (icon) icon.className = 'fas fa-sun';
    }
});

// ===== FORMATTING =====
function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

function formatDate(date) {
    var now = new Date();
    var diff = now - date;
    var days = Math.floor(diff / 86400000);
    if (days === 0) return 'Today, ' + date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    if (days === 1) return 'Yesterday';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ===== NAVIGATION & VIEWS =====
function showDashboard() {
    if (!BankApp.isLoggedIn) {
        toggleLogin();
        return;
    }
    document.getElementById('mainContent').classList.add('hidden');
    document.getElementById('dashboard').classList.remove('hidden');
    document.getElementById('dashboard').scrollIntoView({ behavior: 'smooth' });
    updateDashboard();
}

function showServiceSection(section) {
    var sections = ['personal', 'business', 'wealth', 'support'];
    sections.forEach(function(s) {
        var panel = document.getElementById(s + 'Content');
        var nav = document.getElementById('serviceBtn' + s.charAt(0).toUpperCase() + s.slice(1));
        var link = document.getElementById('nav' + s.charAt(0).toUpperCase() + s.slice(1));
        if (panel) panel.classList.toggle('hidden', s !== section);
        if (nav) {
            nav.classList.toggle('bg-blue-700', s === section);
            nav.classList.toggle('text-white', s === section);
            nav.classList.toggle('bg-slate-200', s !== section);
            nav.classList.toggle('dark:bg-slate-700', s !== section);
            nav.classList.toggle('text-slate-700', s !== section);
            nav.classList.toggle('dark:text-slate-300', s !== section);
        }
        if (link) {
            link.classList.toggle('text-blue-900', s === section);
            link.classList.toggle('dark:text-blue-400', s === section);
            link.classList.toggle('font-bold', s === section);
            link.classList.toggle('text-slate-600', s !== section);
            link.classList.toggle('dark:text-slate-300', s !== section);
        }
    });
}

// ===== LOGIN / AUTH =====
function toggleLogin() {
    var modal = document.getElementById('loginModal');
    if (!modal) return;
    modal.classList.toggle('hidden');
    if (!modal.classList.contains('hidden')) {
        document.body.style.overflow = 'hidden';
        setTimeout(function() {
            var userIdInput = document.getElementById('userId');
            if (userIdInput) userIdInput.focus();
        }, 60);
    } else {
        document.body.style.overflow = 'auto';
        resetLoginForm();
    }
}

function resetLoginForm() {
    var userId = document.getElementById('userId');
    var password = document.getElementById('password');
    var error = document.getElementById('loginError');
    if (userId) userId.value = '';
    if (password) password.value = '';
    if (error) {
        error.classList.add('hidden');
        error.textContent = '';
    }
}

function togglePasswordVisibility(fieldId, btnId) {
    var field = document.getElementById(fieldId);
    var btn = document.getElementById(btnId);
    if (!field || !btn) return;
    if (field.type === 'password') {
        field.type = 'text';
        btn.innerHTML = '<i class="fas fa-eye-slash"></i>';
    } else {
        field.type = 'password';
        btn.innerHTML = '<i class="fas fa-eye"></i>';
    }
}

async function handleLogin(e) {
    e.preventDefault();
    var userId = document.getElementById('userId').value.trim();
    var password = document.getElementById('password').value;
    var errorEl = document.getElementById('loginError');

    if (!userId || !password) {
        showLoginError('Enter both User ID and password.');
        return;
    }
    if (password.length < 6 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        showLoginError('Password must be at least 6 chars and include letters and numbers.');
        return;
    }

    var storedUser = JSON.parse(localStorage.getItem('fntb-user') || 'null');
    if (!storedUser) {
        showLoginError('No account found. Please enroll before signing in.');
        return;
    }
    var passwordHash = await hashPassword(password);
    if (storedUser.userId !== userId || storedUser.passwordHash !== passwordHash) {
        showLoginError('User ID or password not recognized. Please enroll or retry.');
        return;
    }

    BankApp.isLoggedIn = true;
    BankApp.user.name = storedUser.name;
    BankApp.user.userId = userId;
    BankApp.user.lastLogin = new Date().toLocaleString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' EST';
    
    localStorage.setItem('fntb-auth', JSON.stringify({
        isLoggedIn: true,
        userId: BankApp.user.userId,
        name: BankApp.user.name,
        lastLogin: BankApp.user.lastLogin
    }));

    toggleLogin();
    showDashboard();
    showToast('Welcome back, ' + BankApp.user.name + '!', 'success');
    
    var authBtn = document.getElementById('authButton');
    if (authBtn) {
        authBtn.textContent = 'Sign Out';
        authBtn.onclick = handleLogout;
    }
}

function showLoginError(message) {
    var el = document.getElementById('loginError');
    if (el) {
        el.textContent = message;
        el.classList.remove('hidden');
    }
}

function handleLogout() {
    BankApp.isLoggedIn = false;
    localStorage.removeItem('fntb-auth');
    document.getElementById('mainContent').classList.remove('hidden');
    document.getElementById('dashboard').classList.add('hidden');
    
    var authBtn = document.getElementById('authButton');
    if (authBtn) {
        authBtn.textContent = 'Sign In';
        authBtn.onclick = toggleLogin;
    }
    
    resetLoginForm();
    showToast('You have been signed out successfully', 'info');
}

function openEnrollModal() {
    var modal = document.getElementById('enrollModal');
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
}

function closeEnrollModal() {
    var modal = document.getElementById('enrollModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = 'auto';
    }
}

async function handleEnroll(e) {
    e.preventDefault();
    var name = document.getElementById('enrollName').value.trim();
    var email = document.getElementById('enrollEmail').value.trim();
    var userId = document.getElementById('enrollUserId').value.trim();
    var password = document.getElementById('enrollPassword').value;
    var errorEl = document.getElementById('enrollError');

    if (!name || !email || !userId || password.length < 6) {
        if (errorEl) {
            errorEl.textContent = 'Please fill in all fields with valid information (password min 6 chars).';
            errorEl.classList.remove('hidden');
        }
        return;
    }

    var passwordHash = await hashPassword(password);
    localStorage.setItem('fntb-user', JSON.stringify({ name: name, email: email, userId: userId, passwordHash: passwordHash }));
    showToast('Enrollment complete! Please sign in.', 'success');
    closeEnrollModal();
    toggleLogin();
    
    var userIdInput = document.getElementById('userId');
    var passwordInput = document.getElementById('password');
    if (userIdInput) userIdInput.value = userId;
    if (passwordInput) passwordInput.value = password;
}

// ===== DASHBOARD & BALANCES =====
function updateDashboard() {
    var total = BankApp.accounts.checking.balance + BankApp.accounts.savings.balance + BankApp.accounts.investment.balance;
    
    var totalEl = document.getElementById('totalBalance');
    if (totalEl) totalEl.textContent = formatCurrency(total);
    
    var userNameEl = document.getElementById('userNameDisplay');
    if (userNameEl) userNameEl.textContent = BankApp.user.name;
    
    var checkingEl = document.getElementById('checkingBalance');
    if (checkingEl) checkingEl.textContent = formatCurrency(BankApp.accounts.checking.balance);
    
    var savingsEl = document.getElementById('savingsBalance');
    if (savingsEl) savingsEl.textContent = formatCurrency(BankApp.accounts.savings.balance);
    
    var investmentEl = document.getElementById('investmentBalance');
    if (investmentEl) investmentEl.textContent = formatCurrency(BankApp.accounts.investment.balance);
    
    var checkingAvail = document.getElementById('checkingAvailable');
    if (checkingAvail) checkingAvail.textContent = formatCurrency(BankApp.accounts.checking.available);
    
    var lastLogin = document.getElementById('lastLogin');
    if (lastLogin) lastLogin.textContent = BankApp.user.lastLogin;
}

function initPortfolioChart() {
    var ctx = document.getElementById('portfolioChart');
    if (!ctx) return;
    
    portfolioChart = new Chart(ctx.getContext('2d'), {
        type: 'line',
        data: {
            labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
            datasets: [{
                label: 'Portfolio Value',
                data: [42000, 43500, 42800, 45000, 46500, 47284],
                borderColor: '#60a5fa',
                backgroundColor: 'rgba(96, 165, 250, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointRadius: 0,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { display: false }, y: { display: false } },
            interaction: { intersect: false, mode: 'index' }
        }
    });
}

function updateChartPeriod(period) {
    if (!portfolioChart) return;
    var newData = period === '1M' ? [45000, 45500, 46000, 46500, 47000, 47284] :
                   period === '6M' ? [42000, 43500, 42800, 45000, 46500, 47284] :
                   period === '1Y' ? [35000, 38000, 40000, 42000, 45000, 47284] :
                   [25000, 30000, 35000, 40000, 44000, 47284];
    portfolioChart.data.datasets[0].data = newData;
    portfolioChart.update();
    showToast('Chart updated to ' + period + ' view', 'info');
}

function toggleLiveMode() {
    var btn = document.getElementById('liveModeButton');
    if (BankApp.liveModeInterval) {
        clearInterval(BankApp.liveModeInterval);
        BankApp.liveModeInterval = null;
        if (btn) {
            btn.textContent = 'Live: Off';
            btn.className = 'px-3 py-1 rounded-full bg-red-500/20 text-red-100 font-semibold text-sm';
        }
    } else {
        BankApp.liveModeInterval = setInterval(function() {
            var drift = (Math.random() - 0.45) * 1200;
            BankApp.accounts.investment.balance = Math.max(0, BankApp.accounts.investment.balance + drift);
            updateDashboard();
        }, 5000);
        if (btn) {
            btn.textContent = 'Live: On';
            btn.className = 'px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-100 font-semibold text-sm';
        }
    }
}

// ===== TRANSACTIONS =====
function generateTransactions() {
    var sources = [
        { name: 'Direct Deposit', category: 'Income', type: 'credit', icon: 'arrow-down', color: 'green', min: 3200, max: 6500 },
        { name: 'Starbucks', category: 'Dining', type: 'debit', icon: 'cup-hot', color: 'orange', min: 6, max: 45 },
        { name: 'Whole Foods', category: 'Groceries', type: 'debit', icon: 'utensils', color: 'blue', min: 20, max: 210 },
        { name: 'Electric Bill', category: 'Utilities', type: 'debit', icon: 'bolt', color: 'gray', min: 65, max: 190 },
        { name: 'Netflix', category: 'Entertainment', type: 'debit', icon: 'play', color: 'red', min: 12, max: 22 },
        { name: 'Amazon', category: 'Shopping', type: 'debit', icon: 'shopping-bag', color: 'red', min: 17, max: 400 },
        { name: 'ATM Withdrawal', category: 'Cash', type: 'debit', icon: 'money-bill-wave', color: 'amber', min: 20, max: 300 },
        { name: 'Investment Dividend', category: 'Income', type: 'credit', icon: 'chart-line', color: 'green', min: 35, max: 220 }
    ];

    var transactions = [];
    var id = 1;
    for (var days = 0; days < 30; days++) {
        var date = new Date();
        date.setDate(date.getDate() - days);
        var dailyCount = Math.floor(Math.random() * 2) + 1;
        for (var t = 0; t < dailyCount; t++) {
            var template = sources[Math.floor(Math.random() * sources.length)];
            var amount = Number((template.min + Math.random() * (template.max - template.min)).toFixed(2));
            transactions.push({
                id: id++,
                date: new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(Math.random() * 24), Math.floor(Math.random() * 60)),
                name: template.name,
                category: template.category,
                amount: template.type === 'credit' ? amount : -amount,
                type: template.type,
                icon: template.icon,
                color: template.color,
                status: 'completed'
            });
        }
    }
    BankApp.transactions = transactions.sort(function(a, b) { return b.date - a.date; });
}

function renderTransactions(filter) {
    var container = document.getElementById('transactionsList');
    if (!container) return;
    container.innerHTML = '';
    
    var filtered = BankApp.transactions;
    if (filter === 'income') filtered = BankApp.transactions.filter(function(t) { return t.type === 'credit'; });
    if (filter === 'expense') filtered = BankApp.transactions.filter(function(t) { return t.type === 'debit'; });
    
    filtered.forEach(function(tx) {
        var div = document.createElement('div');
        div.className = 'p-5 hover:bg-slate-50 dark:hover:bg-slate-700 smooth-transition flex items-center justify-between cursor-pointer group';
        div.onclick = function() { showReceipt(tx); };
        div.innerHTML = 
            '<div class="flex items-center gap-4">' +
                '<div class="w-12 h-12 bg-' + tx.color + '-100 rounded-xl flex items-center justify-center group-hover:scale-110 smooth-transition">' +
                    '<i class="fas fa-' + tx.icon + ' text-' + tx.color + '-600 text-lg"></i>' +
                '</div>' +
                '<div>' +
                    '<p class="font-bold text-slate-900 dark:text-white text-base">' + tx.name + '</p>' +
                    '<p class="text-sm text-slate-500 dark:text-slate-400">' + formatDate(tx.date) + ' • ' + tx.category + '</p>' +
                '</div>' +
            '</div>' +
            '<div class="text-right">' +
                '<span class="font-bold text-lg ' + (tx.type === 'credit' ? 'text-green-600' : 'text-slate-900 dark:text-white') + ' amount-display">' +
                    (tx.type === 'credit' ? '+' : '') + formatCurrency(tx.amount) +
                '</span>' +
                '<div class="text-xs text-slate-400 mt-1 flex items-center gap-1 justify-end">' +
                    '<i class="fas fa-receipt"></i> View Receipt' +
                '</div>' +
            '</div>';
        container.appendChild(div);
    });
}

function filterTransactions(type) {
    renderTransactions(type);
    showToast('Showing ' + type + ' transactions', 'info');
}

// ===== MODALS - ADD MONEY =====
function openAddMoneyModal() {
    var modal = document.getElementById('addMoneyModal');
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
}

function closeAddMoneyModal() {
    var modal = document.getElementById('addMoneyModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = 'auto';
    }
}

function quickAdd(amount) {
    var input = document.getElementById('depositAmount');
    if (input) input.value = amount;
    showToast('$' + amount.toLocaleString() + ' ready to deposit!', 'info');
}

function handleAddMoney(e) {
    e.preventDefault();
    var account = document.getElementById('depositAccount').value;
    var amount = parseFloat(document.getElementById('depositAmount').value);
    
    if (!amount || amount <= 0) {
        showToast('Please enter a valid amount', 'error');
        return;
    }
    
    BankApp.accounts[account].balance += amount;
    BankApp.accounts[account].available += amount;
    
    var tx = {
        id: Date.now(),
        date: new Date(),
        name: 'Deposit',
        category: 'Transfer',
        amount: amount,
        type: 'credit',
        icon: 'plus',
        color: 'green',
        status: 'completed',
        from: 'External Account',
        to: BankApp.accounts[account].name,
        memo: 'Deposit'
    };
    BankApp.transactions.unshift(tx);
    
    updateDashboard();
    renderTransactions();
    closeAddMoneyModal();
    showReceipt(tx);
    addNotification('Deposit Received', 'Added ' + formatCurrency(amount) + ' to ' + BankApp.accounts[account].name + '.', 'success');
    
    var depositInput = document.getElementById('depositAmount');
    if (depositInput) depositInput.value = '';
}

// ===== MODALS - TRANSFER =====
function openTransferModal() {
    var modal = document.getElementById('transferModal');
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
    populateTransferFromOptions();
    updateTransferOptions();
}

function closeTransferModal() {
    var modal = document.getElementById('transferModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = 'auto';
    }
}

function populateTransferFromOptions() {
    var from = document.getElementById('transferFrom');
    if (!from) return;
    var selected = from.value;
    from.innerHTML =
        '<option value="checking">\uD83D\uDCB3 Checking \u2022\u2022\u2022\u2022 4521</option>' +
        '<option value="savings">\uD83C\uDFE6 Savings \u2022\u2022\u2022\u2022 8823</option>';
    if (selected) from.value = selected;
}

function updateTransferOptions() {
    var from = document.getElementById('transferFrom');
    var to = document.getElementById('transferTo');
    var externalDetails = document.getElementById('externalBankDetails');
    
    if (from && to && externalDetails) {
        var toValue = to.value;
        if (['chase', 'bofa', 'wells', 'citi', 'other'].indexOf(toValue) !== -1) {
            externalDetails.classList.remove('hidden');
        } else {
            externalDetails.classList.add('hidden');
        }
    }
    
    var availEl = document.getElementById('availableBalance');
    if (availEl && from) {
        availEl.textContent = formatCurrency(BankApp.accounts[from.value].balance);
    }
}

function handleTransfer(e) {
    e.preventDefault();
    var from = document.getElementById('transferFrom').value;
    var to = document.getElementById('transferTo').value;
    var amount = parseFloat(document.getElementById('transferAmount').value);
    var memoEl = document.getElementById('transferMemo');
    var memo = (memoEl && memoEl.value) || 'Transfer';
    
    if (!amount || amount <= 0) {
        showToast('Please enter a valid amount', 'error');
        return;
    }
    if (amount > BankApp.accounts[from].balance) {
        showToast('Insufficient funds', 'error');
        return;
    }
    if (from === to) {
        showToast('Cannot transfer to the same account', 'error');
        return;
    }
    
    BankApp.accounts[from].balance -= amount;
    BankApp.accounts[from].available -= amount;
    
    var toName = to === 'chase' ? 'Chase Bank' :
                 to === 'bofa' ? 'Bank of America' :
                 to === 'wells' ? 'Wells Fargo' :
                 to === 'citi' ? 'Citibank' :
                 to === 'other' ? 'External Bank' :
                 BankApp.accounts[to].name;
    
    if (BankApp.accounts[to] && !['chase', 'bofa', 'wells', 'citi', 'other'].includes(to)) {
        BankApp.accounts[to].balance += amount;
        BankApp.accounts[to].available += amount;
    }
    
    var tx = {
        id: Date.now(),
        date: new Date(),
        name: 'Transfer to ' + toName,
        category: 'Transfer',
        amount: -amount,
        type: 'debit',
        icon: 'paper-plane',
        color: 'blue',
        status: 'completed',
        from: BankApp.accounts[from].name,
        to: toName,
        memo: memo
    };
    
    BankApp.transactions.unshift(tx);
    updateDashboard();
    renderTransactions();
    closeTransferModal();
    showReceipt(tx);
    addNotification('Transfer Successful', 'Sent ' + formatCurrency(amount) + ' to ' + toName + '.', 'success');
    
    var transferAmount = document.getElementById('transferAmount');
    var transferMemo = document.getElementById('transferMemo');
    if (transferAmount) transferAmount.value = '';
    if (transferMemo) transferMemo.value = '';
}

function shortcutExternalTransfer(bank) {
    var map = { chase: 'Chase Bank', bofa: 'Bank of America', wells: 'Wells Fargo', citi: 'Citibank', usbank: 'U.S. Bank' };
    var bankName = map[bank] || 'External Bank';
    openTransferModal();
    var transferFrom = document.getElementById('transferFrom');
    var transferTo = document.getElementById('transferTo');
    var transferAmount = document.getElementById('transferAmount');
    var transferMemo = document.getElementById('transferMemo');
    if (transferFrom) transferFrom.value = 'checking';
    if (transferTo) transferTo.value = bank;
    if (transferAmount) transferAmount.value = '150';
    if (transferMemo) transferMemo.value = 'Quick transfer to ' + bankName;
    updateTransferOptions();
    showToast('Shortcut prepared for ' + bankName + '.', 'success');
}

// ===== MODALS - PAY BILLS =====
function openPayBillsModal() {
    var modal = document.getElementById('payBillsModal');
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
}

function closePayBillsModal() {
    var modal = document.getElementById('payBillsModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = 'auto';
    }
}

function handlePayBill(e) {
    e.preventDefault();
    var payeeSelect = document.getElementById('billPayee');
    var payeeName = payeeSelect.options[payeeSelect.selectedIndex].text;
    var amount = parseFloat(document.getElementById('billAmount').value);
    var fromAccount = document.getElementById('billFromAccount').value;
    
    if (!amount || amount <= 0) {
        showToast('Please enter a valid amount', 'error');
        return;
    }
    if (amount > BankApp.accounts[fromAccount].balance) {
        showToast('Insufficient funds', 'error');
        return;
    }
    
    BankApp.accounts[fromAccount].balance -= amount;
    BankApp.accounts[fromAccount].available -= amount;
    
    var tx = {
        id: Date.now(),
        date: new Date(),
        name: payeeName,
        category: 'Bills & Utilities',
        amount: -amount,
        type: 'debit',
        icon: 'file-invoice-dollar',
        color: 'purple',
        status: 'completed',
        from: BankApp.accounts[fromAccount].name,
        to: payeeName,
        memo: 'Bill Payment'
    };
    
    BankApp.transactions.unshift(tx);
    updateDashboard();
    renderTransactions();
    closePayBillsModal();
    showReceipt(tx);
    showToast('Bill payment of ' + formatCurrency(amount) + ' scheduled', 'success');
    
    var billAmount = document.getElementById('billAmount');
    if (billAmount) billAmount.value = '';
}

// ===== RECEIPTS =====
function showReceipt(transaction) {
    var modal = document.getElementById('receiptModal');
    var isCredit = transaction.type === 'credit';
    
    var receiptId = document.getElementById('receiptId');
    var receiptDate = document.getElementById('receiptDate');
    var receiptAmount = document.getElementById('receiptAmount');
    var receiptFrom = document.getElementById('receiptFrom');
    var receiptTo = document.getElementById('receiptTo');
    var receiptToDetail = document.getElementById('receiptToDetail');
    var receiptMemo = document.getElementById('receiptMemo');
    var watermark = document.getElementById('receiptWatermark');
    
    if (receiptId) receiptId.textContent = '#TXN-' + Date.now().toString().slice(-8);
    if (receiptDate) receiptDate.textContent = transaction.date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' EST';
    if (receiptAmount) {
        receiptAmount.textContent = formatCurrency(Math.abs(transaction.amount));
        receiptAmount.className = 'text-5xl font-bold amount-display ' + (isCredit ? 'text-green-600' : 'gold-text');
    }
    if (receiptFrom) receiptFrom.textContent = transaction.from || BankApp.accounts.checking.name;
    if (receiptTo) receiptTo.textContent = transaction.to || transaction.name;
    if (receiptToDetail) receiptToDetail.textContent = transaction.toDetail || '';
    if (receiptMemo) receiptMemo.textContent = transaction.memo || 'General Transfer';
    if (watermark) {
        watermark.textContent = isCredit ? 'RECEIVED' : 'SENT';
        watermark.style.color = isCredit ? 'rgba(16, 185, 129, 0.08)' : 'rgba(245, 158, 11, 0.08)';
    }
    
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
}

function closeReceiptModal() {
    var modal = document.getElementById('receiptModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = 'auto';
    }
}

function downloadReceipt() {
    showToast('Receipt downloaded successfully!', 'success');
    setTimeout(function() { closeReceiptModal(); }, 1000);
}

// ===== SPENDING INSIGHTS =====
function showSpendingInsights() {
    var insights = document.getElementById('spendingInsights');
    if (insights) {
        insights.classList.remove('hidden');
        insights.scrollIntoView({ behavior: 'smooth' });
    }
    
    if (!spendingChart) {
        var ctx = document.getElementById('spendingChart');
        if (ctx) {
            spendingChart = new Chart(ctx.getContext('2d'), {
                type: 'doughnut',
                data: {
                    labels: BankApp.spendingCategories.map(function(c) { return c.name; }),
                    datasets: [{
                        data: BankApp.spendingCategories.map(function(c) { return c.amount; }),
                        backgroundColor: BankApp.spendingCategories.map(function(c) { return c.color; }),
                        borderWidth: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    cutout: '70%'
                }
            });
        }
    }
    
    var total = BankApp.spendingCategories.reduce(function(sum, c) { return sum + c.amount; }, 0);
    var categoriesHtml = '<div class="mb-4"><p class="text-sm text-slate-500 dark:text-slate-400">Total Spending</p><p class="text-3xl font-bold text-slate-900 dark:text-white">' + formatCurrency(total) + '</p></div>';
    
    BankApp.spendingCategories.forEach(function(cat) {
        var percentage = ((cat.amount / total) * 100).toFixed(1);
        categoriesHtml += 
            '<div class="spending-category flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer">' +
                '<div class="w-10 h-10 rounded-lg flex items-center justify-center" style="background-color: ' + cat.color + '20">' +
                    '<i class="fas fa-' + cat.icon + '" style="color: ' + cat.color + '"></i>' +
                '</div>' +
                '<div class="flex-1">' +
                    '<div class="flex justify-between mb-1">' +
                        '<span class="font-bold text-slate-900 dark:text-white">' + cat.name + '</span>' +
                        '<span class="font-bold text-slate-900 dark:text-white">' + formatCurrency(cat.amount) + '</span>' +
                    '</div>' +
                    '<div class="w-full bg-slate-200 dark:bg-slate-600 rounded-full h-2">' +
                        '<div class="progress-bar h-2 rounded-full" style="width: ' + percentage + '%; background-color: ' + cat.color + '"></div>' +
                    '</div>' +
                    '<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">' + percentage + '% of total</p>' +
                '</div>' +
            '</div>';
    });
    
    var container = document.getElementById('spendingCategories');
    if (container) container.innerHTML = categoriesHtml;
}

function hideSpendingInsights() {
    var insights = document.getElementById('spendingInsights');
    if (insights) insights.classList.add('hidden');
}

// ===== NOTIFICATIONS =====
function updateNotificationBadge() {
    var unreadCount = BankApp.notifications.filter(function(n) { return !n.read; }).length;
    var badge = document.getElementById('notificationBadge');
    if (!badge) return;
    if (unreadCount > 0) {
        badge.classList.remove('hidden');
        badge.textContent = unreadCount > 99 ? '99+' : unreadCount;
    } else {
        badge.classList.add('hidden');
    }
}

function addNotification(title, message, type) {
    BankApp.notifications.unshift({
        id: Date.now(),
        title: title,
        message: message,
        time: 'Just now',
        read: false,
        type: type || 'info'
    });
    if (BankApp.notifications.length > 30) BankApp.notifications.pop();
    updateNotificationBadge();
}

function showNotifications() {
    updateNotificationBadge();
    var unreadCount = BankApp.notifications.filter(function(n) { return !n.read; }).length;
    
    var modal = document.createElement('div');
    modal.id = 'notificationsModal';
    modal.className = 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-start justify-end p-4 pt-20';
    modal.onclick = function(e) { if (e.target === modal) modal.remove(); };
    
    var html = 
        '<div class="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md modal-enter max-h-[80vh] overflow-hidden">' +
            '<div class="p-6 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">' +
                '<h3 class="font-bold text-slate-900 dark:text-white text-lg">Notifications ' + (unreadCount > 0 ? '<span class="bg-red-500 text-white text-xs px-2 py-1 rounded-full ml-2">' + unreadCount + '</span>' : '') + '</h3>' +
                '<button onclick="this.closest(\'#notificationsModal\').remove()" class="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 flex items-center justify-center text-slate-500 dark:text-slate-300">' +
                    '<i class="fas fa-times"></i>' +
                '</button>' +
            '</div>' +
            '<div class="overflow-y-auto max-h-[60vh]">';
    
    BankApp.notifications.forEach(function(n) {
        html += 
            '<div class="p-4 border-b border-slate-100 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer ' + (n.read ? '' : 'bg-blue-50 dark:bg-blue-900/20') + '" onclick="openNotificationDetail(' + n.id + ')">' +
                '<div class="flex items-start gap-3">' +
                    '<div class="w-10 h-10 rounded-full flex items-center justify-center ' + (n.type === 'success' ? 'bg-green-100 text-green-600' : n.type === 'warning' ? 'bg-amber-100 text-amber-600' : 'bg-blue-100 text-blue-600') + '">' +
                        '<i class="fas fa-' + (n.type === 'success' ? 'check' : n.type === 'warning' ? 'exclamation' : 'info') + '"></i>' +
                    '</div>' +
                    '<div class="flex-1">' +
                        '<p class="font-bold text-slate-900 dark:text-white text-sm">' + n.title + '</p>' +
                        '<p class="text-sm text-slate-600 dark:text-slate-400 mt-1">' + n.message + '</p>' +
                        '<p class="text-xs text-slate-400 mt-2">' + n.time + '</p>' +
                    '</div>' +
                    (n.read ? '' : '<span class="w-2 h-2 bg-blue-500 rounded-full mt-2"></span>') +
                '</div>' +
            '</div>';
    });
    
    html += 
            '</div>' +
            '<div class="p-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700">' +
                '<button onclick="markAllNotificationsRead()" class="w-full text-center text-blue-900 dark:text-blue-400 font-bold text-sm hover:underline">Mark all as read</button>' +
            '</div>' +
        '</div>';
    
    modal.innerHTML = html;
    document.body.appendChild(modal);
}

function openNotificationDetail(id) {
    var notif = BankApp.notifications.find(function(n) { return n.id === id; });
    if (!notif) return;
    notif.read = true;
    updateNotificationBadge();
    showToast(notif.title + ': ' + notif.message, notif.type || 'info');
    var modal = document.getElementById('notificationsModal');
    if (modal) modal.remove();
}

function markAllNotificationsRead() {
    BankApp.notifications.forEach(function(n) { n.read = true; });
    showToast('All notifications marked as read', 'success');
    updateNotificationBadge();
}

// ===== DARK MODE =====
function toggleDarkMode() {
    var html = document.documentElement;
    var icon = document.getElementById('themeIcon');
    if (html.classList.contains('dark')) {
        html.classList.remove('dark');
        localStorage.setItem('theme', 'light');
        if (icon) icon.className = 'fas fa-sun';
    } else {
        html.classList.add('dark');
        localStorage.setItem('theme', 'dark');
        if (icon) icon.className = 'fas fa-moon';
    }
}

// ===== MISC =====
function selectAccount(type) {
    showToast(BankApp.accounts[type].name + ' selected', 'info');
}

// ===== CLICK OUTSIDE TO CLOSE =====
window.onclick = function(event) {
    if (event.target.id === 'loginModal') toggleLogin();
    if (event.target.id === 'addMoneyModal') closeAddMoneyModal();
    if (event.target.id === 'transferModal') closeTransferModal();
    if (event.target.id === 'receiptModal') closeReceiptModal();
    if (event.target.id === 'payBillsModal') closePayBillsModal();
    if (event.target.id === 'enrollModal') closeEnrollModal();
};

document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        closeAddMoneyModal();
        closeTransferModal();
        closePayBillsModal();
        closeReceiptModal();
        closeEnrollModal();
        var loginModal = document.getElementById('loginModal');
        if (loginModal && !loginModal.classList.contains('hidden')) toggleLogin();
        var notifModal = document.getElementById('notificationsModal');
        if (notifModal) notifModal.remove();
    }
});

window.addEventListener('scroll', function() {
    var nav = document.querySelector('nav');
    if (nav) {
        if (window.scrollY > 10) nav.classList.add('shadow-md');
        else nav.classList.remove('shadow-md');
    }
});
