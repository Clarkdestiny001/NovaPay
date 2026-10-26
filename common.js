// ========== NOVAPAY - SHARED HELPERS (used by index.html AND settings.html) ==========

// ===== TOAST NOTIFICATIONS =====
function showToast(message, type) {
    var container = document.getElementById('toastContainer');
    if (!container) return;
    var toast = document.createElement('div');
    var colors = { success: 'bg-green-600', error: 'bg-red-600', info: 'bg-blue-600', warning: 'bg-amber-600' };
    var icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', info: 'fa-info-circle', warning: 'fa-exclamation-triangle' };
    toast.className = (colors[type] || colors.success) + ' text-white px-4 py-3 rounded-xl shadow-lg flex items-start gap-2 max-w-sm opacity-95 toast-enter';
    toast.innerHTML = '<div class="mt-0.5"><i class="fas ' + (icons[type] || icons.info) + '"></i></div><div class="text-xs">' + message + '</div>';
    container.appendChild(toast);
    setTimeout(function() {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(24px)';
        setTimeout(function() { toast.remove(); }, 300);
    }, 2800);
}

// ===== PASSWORD HASHING (SHA-256 via SubtleCrypto) =====
// Demo-grade only — a real bank would hash+salt server-side. This at least
// keeps us from writing plaintext passwords into localStorage.
async function hashPassword(password) {
    var enc = new TextEncoder().encode(password);
    var digest = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(digest)).map(function(b) {
        return b.toString(16).padStart(2, '0');
    }).join('');
}

// ===== SHARED PROFILE (keeps index.html dashboard and settings.html in sync) =====
function getProfile() {
    var defaults = { name: 'Clark Destiny', email: 'clarkdestiny052@gmail.com', phone: '+1(347)697-4272', address: '123 Financial District, New York, NY 10004' };
    try {
        var saved = JSON.parse(localStorage.getItem('novaPayProfile') || 'null');
        return saved ? Object.assign(defaults, saved) : defaults;
    } catch (e) {
        return defaults;
    }
}

function saveProfileField(field, value) {
    var profile = getProfile();
    profile[field] = value;
    localStorage.setItem('novaPayProfile', JSON.stringify(profile));
    return profile;
}

// ===== SHARED CARD MANAGEMENT (used by index.html dashboard AND settings.html) =====
function applyCardFrozenState(frozen) {
    var overlay = document.getElementById('atmCardFrozenOverlay');
    var label = document.getElementById('freezeCardLabel');
    if (overlay) overlay.classList.toggle('hidden', !frozen);
    if (label) label.textContent = frozen ? 'Unfreeze Card' : 'Freeze Card';
}

function toggleCardFreeze() {
    var frozen = localStorage.getItem('novaPayCardFrozen') === 'true';
    frozen = !frozen;
    localStorage.setItem('novaPayCardFrozen', frozen);
    applyCardFrozenState(frozen);
    showToast(frozen ? 'Card frozen — no new transactions can be made' : 'Card unfrozen and ready to use', frozen ? 'warning' : 'success');
}

function toggleCardNumberVisibility() {
    var numEl = document.getElementById('atmCardNumber');
    var icon = document.getElementById('atmCardEyeIcon');
    if (!numEl) return;
    var revealed = numEl.dataset.revealed === 'true';
    if (revealed) {
        numEl.textContent = '•••• •••• •••• 8823';
        numEl.dataset.revealed = 'false';
        if (icon) icon.className = 'fas fa-eye';
    } else {
        numEl.textContent = '4532 7719 4402 8823';
        numEl.dataset.revealed = 'true';
        if (icon) icon.className = 'fas fa-eye-slash';
        setTimeout(function() {
            if (numEl.dataset.revealed === 'true') {
                numEl.textContent = '•••• •••• •••• 8823';
                numEl.dataset.revealed = 'false';
                if (icon) icon.className = 'fas fa-eye';
            }
        }, 8000);
    }
}

function viewCardPin() {
    showToast('For your security, PIN details are only shown at an ATM or through a verified phone call', 'info');
}

function updateSpendLimit(value) {
    var display = document.getElementById('spendLimitValue');
    if (display) display.textContent = '$' + Number(value).toLocaleString();
    localStorage.setItem('novaPaySpendLimit', value);
}

function reportCardLost() {
    if (confirm('This will immediately freeze your card and start a replacement. Continue?')) {
        localStorage.setItem('novaPayCardFrozen', 'true');
        applyCardFrozenState(true);
        showToast('Card reported lost and frozen. A replacement is on the way.', 'warning');
    }
}

function initCardWidget() {
    applyCardFrozenState(localStorage.getItem('novaPayCardFrozen') === 'true');
    var cardHolder = document.getElementById('atmCardHolder');
    if (cardHolder) cardHolder.textContent = getProfile().name;
    var savedLimit = localStorage.getItem('novaPaySpendLimit');
    if (savedLimit) {
        var slider = document.getElementById('spendLimitSlider');
        if (slider) slider.value = savedLimit;
        updateSpendLimit(savedLimit);
    }
}
