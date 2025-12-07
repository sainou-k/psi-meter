// ========================================================
// グローバル変数
// ========================================================
let soundEnabled = true;
let selectedColor = 'green';
let magnetometer = null;
let measurementData = [];
let measurementTimer = null;
let audioContext = null;
let oscillator = null;

// 固定設定（ブラックボックス化）
const SAMPLING_FREQUENCY = 1000; // Hz（実際のセンサーは制限あり）
const THRESHOLD = 0.50; // 固定閾値
const MEASUREMENT_DURATION = 2.0; // 秒

// ========================================================
// 画面遷移
// ========================================================
function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.add('hidden');
    });
    document.getElementById(screenId).classList.remove('hidden');
}

function goToMainMenu() {
    const soundRadio = document.querySelector('input[name="sound"]:checked');
    soundEnabled = soundRadio.value === 'on';
    showScreen('mainMenuScreen');
}

function goToPKGameMenu() {
    showScreen('pkGameMenuScreen');
}

function startGame(gameType) {
    if (gameType === 'greenRedLight') {
        showScreen('gameScreen');
        document.getElementById('colorSelection').classList.remove('hidden');
        document.getElementById('measurementReady').classList.add('hidden');
        document.getElementById('measuring').classList.add('hidden');
        document.getElementById('result').classList.add('hidden');
    }
}

// ========================================================
// 色選択
// ========================================================
function selectColor(color) {
    selectedColor = color;
    
    // ボタンのアクティブ状態を更新
    document.querySelectorAll('.color-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    if (color === 'green') {
        document.querySelector('.green-btn').classList.add('active');
    } else {
        document.querySelector('.red-btn').classList.add('active');
    }
    
    // 測定準備画面を表示
    document.getElementById('colorSelection').classList.add('hidden');
    document.getElementById('measurementReady').classList.remove('hidden');
}

// ========================================================
// センサー許可リクエスト
// ========================================================
async function requestSensorPermission() {
    try {
        // iOS 13+ の場合、許可が必要
        if (typeof DeviceMotionEvent !== 'undefined' && 
            typeof DeviceMotionEvent.requestPermission === 'function') {
            const permission = await DeviceMotionEvent.requestPermission();
            if (permission !== 'granted') {
                showScreen('errorScreen');
                return;
            }
        }
        
        // センサーの初期化
        if (!magnetometer) {
            await initializeSensor();
        }
        
        startMeasurement();
    } catch (error) {
        console.error('センサー許可エラー:', error);
        showScreen('errorScreen');
    }
}

// ========================================================
// センサー初期化
// ========================================================
async function initializeSensor() {
    try {
        // Magnetometer APIをチェック
        if ('Magnetometer' in window) {
            magnetometer = new Magnetometer({ frequency: 60 }); // 60Hzが上限
            
            magnetometer.addEventListener('error', (event) => {
                console.error('Magnetometer error:', event.error);
                showScreen('errorScreen');
            });
            
            console.log('磁場センサー初期化成功');
        } else {
            throw new Error('Magnetometer API not supported');
        }
    } catch (error) {
        console.error('センサー初期化エラー:', error);
        showScreen('errorScreen');
    }
}

// ========================================================
// 測定開始
// ========================================================
function startMeasurement() {
    // UI更新
    document.getElementById('measurementReady').classList.add('hidden');
    document.getElementById('measuring').classList.remove('hidden');
    
    // データ初期化
    measurementData = [];
    let startTime = Date.now();
    let lastUpdateTime = startTime;
    
    // プログレスバーと音の初期化
    const progressBar = document.getElementById('progressBar');
    const timerDisplay = document.getElementById('timer');
    progressBar.style.width = '0%';
    
    // 音の初期化
    if (soundEnabled) {
        initAudio();
    }
    
    // センサー開始
    magnetometer.addEventListener('reading', handleSensorReading);
    magnetometer.start();
    
    // プログレス更新
    const progressInterval = setInterval(() => {
        const elapsed = (Date.now() - startTime) / 1000;
        const progress = Math.min((elapsed / MEASUREMENT_DURATION) * 100, 100);
        progressBar.style.width = progress + '%';
        timerDisplay.textContent = Math.max(0, MEASUREMENT_DURATION - elapsed).toFixed(1) + '秒';
        
        if (elapsed >= MEASUREMENT_DURATION) {
            clearInterval(progressInterval);
        }
    }, 50);
    
    // 測定タイマー
    measurementTimer = setTimeout(() => {
        stopMeasurement();
        showResult();
    }, MEASUREMENT_DURATION * 1000);
}

// ========================================================
// センサーデータ処理
// ========================================================
function handleSensorReading() {
    const x = magnetometer.x || 0;
    const y = magnetometer.y || 0;
    const z = magnetometer.z || 0;
    
    // 磁場強度を計算
    const magnitude = Math.sqrt(x * x + y * y + z * z);
    
    measurementData.push(magnitude);
    
    // 音を再生（閾値を超えた場合）
    if (soundEnabled && Math.abs(magnitude) > THRESHOLD * 100) {
        playBeep();
    }
}

// ========================================================
// 測定停止
// ========================================================
function stopMeasurement() {
    if (magnetometer) {
        magnetometer.removeEventListener('reading', handleSensorReading);
        magnetometer.stop();
    }
    
    if (measurementTimer) {
        clearTimeout(measurementTimer);
        measurementTimer = null;
    }
    
    if (oscillator) {
        stopAudio();
    }
}

// ========================================================
// 結果計算と表示
// ========================================================
function showResult() {
    document.getElementById('measuring').classList.add('hidden');
    document.getElementById('result').classList.remove('hidden');
    
    // 閾値を超えた回数をカウント
    let count = 0;
    measurementData.forEach(magnitude => {
        // 正規化（0-100μTの範囲を0-1に変換）
        const normalized = magnitude / 100;
        if (Math.abs(normalized) > THRESHOLD) {
            count++;
        }
    });
    
    // 偶数/奇数判定
    const isEven = count % 2 === 0;
    const resultColor = isEven ? 'green' : 'red';
    const isSuccess = resultColor === selectedColor;
    
    // 結果表示
    const resultCircle = document.getElementById('resultCircle');
    const resultText = document.getElementById('resultText');
    
    resultCircle.className = 'result-circle ' + resultColor;
    
    if (isSuccess) {
        resultText.innerHTML = `
            <span class="success">成功！</span><br>
            選んだ色（${selectedColor === 'green' ? '緑' : '赤'}）が点灯しました<br>
            <small>カウント: ${count}回（${isEven ? '偶数' : '奇数'}）</small>
        `;
        if (soundEnabled) {
            playSuccessSound();
        }
    } else {
        resultText.innerHTML = `
            <span class="fail">残念...</span><br>
            ${resultColor === 'green' ? '緑' : '赤'}が点灯しました<br>
            <small>カウント: ${count}回（${isEven ? '偶数' : '奇数'}）</small>
        `;
    }
}

// ========================================================
// 再試行
// ========================================================
function retry() {
    document.getElementById('result').classList.add('hidden');
    document.getElementById('colorSelection').classList.remove('hidden');
}

// ========================================================
// 音声処理
// ========================================================
function initAudio() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
}

function playBeep() {
    if (!audioContext || !soundEnabled) return;
    
    try {
        const osc = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        osc.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        osc.frequency.value = 800;
        gainNode.gain.value = 0.1;
        
        osc.start();
        osc.stop(audioContext.currentTime + 0.05);
    } catch (error) {
        console.error('音声再生エラー:', error);
    }
}

function playSuccessSound() {
    if (!audioContext || !soundEnabled) return;
    
    try {
        const osc = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        osc.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        osc.frequency.value = 1000;
        gainNode.gain.value = 0.2;
        
        osc.start();
        osc.stop(audioContext.currentTime + 0.2);
    } catch (error) {
        console.error('音声再生エラー:', error);
    }
}

function stopAudio() {
    if (oscillator) {
        try {
            oscillator.stop();
            oscillator = null;
        } catch (error) {
            console.error('音声停止エラー:', error);
        }
    }
}

// ========================================================
// 初期化
// ========================================================
document.addEventListener('DOMContentLoaded', () => {
    console.log('PSI Potential Meter 2 - PWA版 起動');
    
    // センサーサポートチェック
    if (!('Magnetometer' in window)) {
        console.warn('Magnetometer API not supported');
        // フォールバック：DeviceOrientationを試す
        if (!('DeviceOrientationEvent' in window)) {
            alert('このデバイスではセンサーが利用できません');
        }
    }
});