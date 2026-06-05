const DB_URL = "https://palotp.asia-southeast1.firebasedatabase.app";

// Global state
let currentUserPhone = null;
let currentUserData = null;
let otpInterval = null;
let colorInterval = null;
let autoCloseInterval = null;

function requestNotificationPermission() {
    if ("Notification" in window && Notification.permission !== "granted" && Notification.permission !== "denied") {
        Notification.requestPermission();
    }
}

// UI Navigation
function switchTab(tab) {
    // Reset inputs
    document.querySelectorAll('input').forEach(input => input.value = '');
    
    // Stop any running intervals
    stopOtpProcess();

    // Toggle tabs
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.view').forEach(view => {
        view.classList.remove('active-view');
        view.classList.add('hidden');
    });

    if (tab === 'signup') {
        document.querySelector('.tab-btn[onclick="switchTab(\'signup\')"]').classList.add('active');
        document.getElementById('signup-section').classList.remove('hidden');
        document.getElementById('signup-section').classList.add('active-view');
    } else if (tab === 'auth') {
        document.querySelector('.tab-btn[onclick="switchTab(\'auth\')"]').classList.add('active');
        document.getElementById('auth-info-section').classList.remove('hidden');
        document.getElementById('auth-info-section').classList.add('active-view');
    } else if (tab === 'settings') {
        document.querySelector('.tab-btn[onclick="switchTab(\'settings\')"]').classList.add('active');
        document.getElementById('settings-login-section').classList.remove('hidden');
        document.getElementById('settings-login-section').classList.add('active-view');
    }
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    
    setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}

function cleanPhoneNumber(phone) {
    return phone.replace(/[^0-9]/g, '');
}

// Signup Logic
async function handleSignup() {
    const name = document.getElementById('signup-name').value.trim();
    const phone = document.getElementById('signup-phone').value.trim();
    const pin = document.getElementById('signup-pin').value.trim();

    if (!name || !phone || !pin) {
        return showToast('모든 정보를 입력해주세요.', 'error');
    }

    if (pin.length !== 6 || isNaN(pin)) {
        return showToast('간편인증번호는 6자리 숫자여야 합니다.', 'error');
    }

    const cleanPhone = cleanPhoneNumber(phone);
    if (cleanPhone.length < 10) {
        return showToast('유효한 휴대폰 번호를 입력해주세요.', 'error');
    }

    const userData = {
        name: name,
        phone: phone, // Store original formatting
        pin: pin,
        authRequest: false,
        currentOtp: "",
        settings: { neonEffect: true, geoLock: false, safeLat: null, safeLng: null }
    };

    try {
        const response = await fetch(`${DB_URL}/users/${cleanPhone}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(userData)
        });

        if (response.ok) {
            showToast('회원가입이 완료되었습니다. 이제 인증하기를 이용할 수 있습니다.', 'success');
            setTimeout(() => switchTab('auth'), 1500);
        } else {
            showToast('회원가입 처리 중 오류가 발생했습니다.', 'error');
        }
    } catch (error) {
        console.error("Signup error:", error);
        showToast('네트워크 오류가 발생했습니다.', 'error');
    }
}

// Auth Step 1: Check Info & Auth Request
async function handleAuthCheck() {
    const name = document.getElementById('auth-name').value.trim();
    const phone = document.getElementById('auth-phone').value.trim();

    if (!name || !phone) {
        return showToast('이름과 휴대폰 번호를 입력해주세요.', 'error');
    }

    const cleanPhone = cleanPhoneNumber(phone);
    
    try {
        const response = await fetch(`${DB_URL}/users/${cleanPhone}.json`);
        const userData = await response.json();

        if (!userData) {
            return showToast('가입된 정보가 없습니다.', 'error');
        }

        if (userData.name !== name) {
            return showToast('입력하신 이름과 가입된 실명이 일치하지 않습니다.', 'error');
        }

        if (!userData.authRequest) {
            return showToast('인증 요청 내역이 없습니다.', 'error');
        }

        // GEOLOCK CHECK (300m limit)
        if (userData.settings && userData.settings.geoLock && userData.settings.safeLat) {
            if (!navigator.geolocation) {
                return showToast('위치 기능을 지원하지 않는 기기입니다. 로그인 불가.', 'error');
            }
            showToast('위치(안전 구역) 확인 중...', 'success');
            
            navigator.geolocation.getCurrentPosition((pos) => {
                const currentLat = pos.coords.latitude;
                const currentLng = pos.coords.longitude;
                const dist = calculateDistance(currentLat, currentLng, userData.settings.safeLat, userData.settings.safeLng);
                
                // 300 meters = 0.3 km
                if (dist > 0.3) {
                    return showToast('안전 구역(300m)을 벗어났습니다. 해외/타지역 로그인이 차단됩니다.', 'error');
                } else {
                    proceedToPin(userData, cleanPhone);
                }
            }, (err) => {
                return showToast('위치 접근이 거부되어 로그인할 수 없습니다.', 'error');
            });
            return;
        }

        proceedToPin(userData, cleanPhone);
        
    } catch (error) {
        console.error("Auth check error:", error);
        showToast('네트워크 오류가 발생했습니다.', 'error');
    }
}

function proceedToPin(userData, cleanPhone) {
    currentUserPhone = cleanPhone;
    currentUserData = userData;
    
    document.getElementById('auth-info-section').classList.remove('active-view');
    document.getElementById('auth-info-section').classList.add('hidden');
    document.getElementById('auth-pin-section').classList.remove('hidden');
    document.getElementById('auth-pin-section').classList.add('active-view');
}

// Dev Mock: Request Auth
async function mockAuthRequest() {
    const phone = document.getElementById('auth-phone').value.trim();
    if (!phone) {
        return showToast('휴대폰 번호를 입력 후 눌러주세요.', 'error');
    }

    const cleanPhone = cleanPhoneNumber(phone);
    try {
        const checkRes = await fetch(`${DB_URL}/users/${cleanPhone}.json`);
        const userData = await checkRes.json();
        
        if (!userData) {
            return showToast('먼저 회원가입을 해주세요.', 'error');
        }

        const response = await fetch(`${DB_URL}/users/${cleanPhone}/authRequest.json`, {
            method: 'PUT',
            body: JSON.stringify(true)
        });

        if (response.ok) {
            showToast('가상 인증 요청이 생성되었습니다! 다시 [인증 내역 확인]을 눌러주세요.', 'success');
        }
    } catch (e) {
        showToast('오류 발생', 'error');
    }
}

// Auth Step 2: Verify PIN
function handlePinVerify() {
    const pin = document.getElementById('auth-pin').value.trim();
    
    if (pin !== currentUserData.pin) {
        return showToast('간편인증번호가 일치하지 않습니다.', 'error');
    }

    // Success! Start OTP
    document.getElementById('auth-pin-section').classList.remove('active-view');
    document.getElementById('auth-pin-section').classList.add('hidden');
    document.getElementById('auth-otp-section').classList.remove('hidden');
    document.getElementById('auth-otp-section').classList.add('active-view');
    
    startOtpProcess();
}

// Auth Step 3: OTP Generation
const colors = [
    '#ffffff', // Pure White
    '#00ffff', // Cyan
    '#ff00ff', // Hot Pink
    '#ccff00', // Neon Yellow-Green
    '#00ff00', // Neon Green
    '#ffff00'  // Bright Yellow
];

async function updateOtpInDb(otp) {
    try {
        await fetch(`${DB_URL}/users/${currentUserPhone}/currentOtp.json`, {
            method: 'PUT',
            body: JSON.stringify(otp)
        });
    } catch (e) {
        console.error("Failed to update OTP in DB", e);
    }
}

function generateOtp() {
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpElement = document.getElementById('otp-code');
    otpElement.textContent = otp;
    
    updateOtpInDb(otp);
    
    // Reset timer animation
    const timerBar = document.getElementById('timer-bar');
    timerBar.style.transition = 'none';
    timerBar.style.width = '100%';
    
    // Force reflow to restart animation
    void timerBar.offsetWidth;
    
    timerBar.style.transition = 'width 15s linear';
    timerBar.style.width = '0%';
}

function startOtpProcess() {
    generateOtp();
    
    // Update every 15s
    otpInterval = setInterval(generateOtp, 15000);
    
    const otpElement = document.getElementById('otp-code');
    const isNeon = (!currentUserData.settings || currentUserData.settings.neonEffect !== false);

    if (isNeon) {
        // Color flash every 0.5s
        colorInterval = setInterval(() => {
            const randomColor = colors[Math.floor(Math.random() * colors.length)];
            otpElement.style.color = randomColor;
        }, 500);
    } else {
        otpElement.style.color = '#ffffff';
        otpElement.style.textShadow = 'none';
    }

    // Polling for auto-close
    autoCloseInterval = setInterval(checkAuthCompletion, 2000);
}

function stopOtpProcess() {
    if (otpInterval) clearInterval(otpInterval);
    if (colorInterval) clearInterval(colorInterval);
    if (autoCloseInterval) clearInterval(autoCloseInterval);
    
    const timerBar = document.getElementById('timer-bar');
    if (timerBar) {
        timerBar.style.transition = 'none';
        timerBar.style.width = '100%';
    }
    
    const otpElement = document.getElementById('otp-code');
    if (otpElement) {
        otpElement.style.color = 'var(--text-primary)';
    }
}

function triggerNativeNotification(title, message) {
    // 1. MIT App Inventor
    if (window.AppInventor) {
        window.AppInventor.setWebViewString(message);
    }
    // 2. Android Native WebView Interface
    else if (window.Android && typeof window.Android.showNotification === 'function') {
        window.Android.showNotification(message);
    }
    // 3. iOS WKWebView Message Handler
    else if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.notificationHandler) {
        window.webkit.messageHandlers.notificationHandler.postMessage({ title: title, body: message });
    }
    // 4. Fallback Web HTML5 Notification
    else if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body: message });
    }
}

async function checkAuthCompletion() {
    if (!currentUserPhone) return;
    try {
        const response = await fetch(`${DB_URL}/users/${currentUserPhone}/authRequest.json`);
        const isRequested = await response.json();
        
        if (isRequested === false || isRequested === null) {
            stopOtpProcess();
            showToast('인증이 완료되었습니다!', 'success');
            
            // Trigger cross-platform notification
            triggerNativeNotification("PaL OTP", "인증이 성공적으로 완료되었습니다.");

            setTimeout(() => {
                window.close();
                document.getElementById('auth-otp-section').innerHTML = `
                    <h2 style="color:var(--success-color)">인증 완료 ✅</h2>
                    <p class="otp-instruction" style="margin-top:20px; font-size: 1.1rem; color: white;">모든 인증 절차가 끝났습니다.<br><br>안전을 위해 이 창을 닫아주세요.</p>
                `;
            }, 1000);
        }
    } catch (e) {
        console.error("Polling error", e);
    }
}

// Settings & GeoLogic
function calculateDistance(lat1, lon1, lat2, lon2) {
    var R = 6371; // km
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a = 0.5 - Math.cos(dLat)/2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * (1 - Math.cos(dLon))/2;
    return R * 2 * Math.asin(Math.sqrt(a));
}

async function handleSettingsLogin() {
    const phone = document.getElementById('settings-phone').value.trim();
    const pin = document.getElementById('settings-pin').value.trim();

    if (!phone || !pin) return showToast('정보를 모두 입력해주세요.', 'error');
    
    const cleanPhone = cleanPhoneNumber(phone);
    try {
        const response = await fetch(`${DB_URL}/users/${cleanPhone}.json`);
        const userData = await response.json();

        if (!userData || userData.pin !== pin) {
            return showToast('가입 정보가 없거나 인증번호가 틀립니다.', 'error');
        }

        currentUserPhone = cleanPhone;
        currentUserData = userData;

        if (!userData.settings) {
            userData.settings = { neonEffect: true, geoLock: false, safeLat: null, safeLng: null };
        }

        document.getElementById('toggle-neon').checked = !userData.settings.neonEffect;
        document.getElementById('toggle-geolock').checked = userData.settings.geoLock;
        
        const locStatus = document.getElementById('location-status');
        if (userData.settings.safeLat) {
            locStatus.textContent = '✅ 안전 구역이 등록되어 있습니다.';
        } else {
            locStatus.textContent = '❌ 등록된 안전 구역이 없습니다.';
            locStatus.style.color = 'var(--text-secondary)';
        }

        document.getElementById('settings-login-section').classList.remove('active-view');
        document.getElementById('settings-login-section').classList.add('hidden');
        document.getElementById('settings-main-section').classList.remove('hidden');
        document.getElementById('settings-main-section').classList.add('active-view');

    } catch (error) {
        showToast('오류가 발생했습니다.', 'error');
    }
}

async function updateSettings() {
    if (!currentUserPhone || !currentUserData) return;
    
    const antiGlare = document.getElementById('toggle-neon').checked;
    const geoLock = document.getElementById('toggle-geolock').checked;

    if (!currentUserData.settings) currentUserData.settings = {};
    currentUserData.settings.neonEffect = !antiGlare;
    currentUserData.settings.geoLock = geoLock;

    try {
        await fetch(`${DB_URL}/users/${currentUserPhone}/settings.json`, {
            method: 'PUT',
            body: JSON.stringify(currentUserData.settings)
        });
        showToast('설정이 저장되었습니다.', 'success');
    } catch (e) {
        showToast('저장 실패', 'error');
    }
}

function registerSafeLocation() {
    if (!navigator.geolocation) {
        return showToast('위치 기능을 지원하지 않는 브라우저입니다.', 'error');
    }

    const statusEl = document.getElementById('location-status');
    statusEl.textContent = '위치 정보를 가져오는 중...';
    statusEl.style.color = 'var(--text-secondary)';

    navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        if (!currentUserData.settings) currentUserData.settings = {};
        currentUserData.settings.safeLat = lat;
        currentUserData.settings.safeLng = lng;

        try {
            await fetch(`${DB_URL}/users/${currentUserPhone}/settings.json`, {
                method: 'PUT',
                body: JSON.stringify(currentUserData.settings)
            });
            showToast('현재 위치가 반경 300m 안전 구역으로 등록되었습니다!', 'success');
            statusEl.textContent = '✅ 안전 구역이 등록되어 있습니다.';
            statusEl.style.color = 'var(--success-color)';
        } catch (e) {
            showToast('위치 저장 실패', 'error');
            statusEl.textContent = '❌ 서버 저장 실패';
        }
    }, (error) => {
        showToast('위치 권한을 허용해주세요.', 'error');
        statusEl.textContent = '❌ 위치 권한 거부됨';
    });
}

// Initial setup
document.addEventListener('DOMContentLoaded', () => {
    switchTab('signup');
    requestNotificationPermission();
});
