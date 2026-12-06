const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const resetBtn = document.getElementById("reset-btn");
const dropBtn = document.getElementById("drop-btn");
const stackedVal = document.getElementById("stacked-val");
const tiltVal = document.getElementById("tilt-val");
const nextVal = document.getElementById("next-val");
const statusBar = document.getElementById("status-bar");
const TARGET_CRATES = 6;
const DECK_WIDTH = 320;
const CRANE_SPEED = 1.5;
const SWAY_AMP = 0.015;
const MAX_TILT_DEG = 28;
const GRAVITY = 0.48;
const tiltBar = document.getElementById("tilt-bar");
const soundBtn = document.getElementById("sound-btn");
const stageVal = document.getElementById("stage-val");
const MAX_STAGE = 3;
const stageBtns = document.querySelectorAll(".stage-btn");
function getCraneSpeed(){
    const stage = state.stage || 1;
    return CRANE_SPEED + (stage - 1) * 0.45;
}
function getSwapAmp(){
    const stage = state.stage || 1;
    if (stage >= 3) return SWAY_AMP * 2.4;
    if (stage === 2) return SWAY_AMP * 1.75;
    return SWAY_AMP;
}
let audioCtx = null;
let soundEnabled = localStorage.getItem("stackshipSound") !== "off";
const CRATE_TYPES = {
    timber:{ id: "timber", label: "Timber", w: 68, h:36, weight: 1.0, color: "#c88a4b", border: "#f2ba7e"},
    iron:{ id: "iron", label: "Iron", w: 62, h: 36, weight: 2.2, color: "#647687", border: "#9fb3c4"},
    glass: {id: "glass", label: "Glass", w: 64, h: 34, weight: 0.6, color: "#58b7d4", border: "#b3ecff"}
};
const POOL = ["timber", "timber", "iron", "glass"];
let state = {};
function pickCrate(){
    const id= POOL[Math.floor(Math.random() * POOL.length)];
    return {...CRATE_TYPES[id]};
}
function startStage(stageNum = 1){
    const clampedStage = Math.max(1,Math.min(MAX_STAGE, Number(stageNum) || 1));
    state = {
        stage: clampedStage,
        craneX: canvas.width / 2,
        craneDir:1,
        currentCrate: pickCrate(),
        nextCrate: pickCrate(),
        fallingCrate: null,
        stacked: [],
        bargeX: canvas.width /2,
        bargeY: canvas.height - 68,
        tiltRad: 0,
        wavePhase: state.wavePhase || 0,
        gameOver: false,
        stageClear: false,
        shakeMag: 0,
        shakeTimer: 0
    };
    dropBtn.disabled = false;
    dropBtn.textContent = "DROP CRATE [SPACE]";
    if (clampedStage >= 3){
        statusBar.textContent = `Stage 3(final)! Storm swell & rapid crane-stack ${TARGET_CRATES} crates!`;
    } else if (clampedStage === 2){
        statusBar.textContent = `Stage 2! Choppy Swell & faster crane-stack ${TARGET_CRATES} crates!`;
    } else {
        statusBar.textContent = `Stack ${TARGET_CRATES} crates without exceeding ${MAX_TILT_DEG}° tilt`;
    }
    syncStageButtons();
    updateHud();
}
function initGame(){
    startStage(1);
}
function startNextStage(){
    startStage((state.stage || 1) +1);   
}
function dropCrate(){
    if (state.gameOver || state.fallingCrate) return;
    state.fallingCrate = {
        ...state.currentCrate,
        x: state.craneX,
        y: 66,
        vy: 0
    };
    state.currentCrate = state.nextCrate;
    state.nextCrate = pickCrate();
    updateHud();
    playSfx("drop");
}
function computeTargetTilt(){
    const halfDeck = DECK_WIDTH/2;
    let torque =0;
    for (const c of state.stacked){
        torque += (c.offsetX / halfDeck) * c.weight * 0.24;
    }
    return torque + Math.sin(state.wavePhase) * getSwapAmp();
}
function checkLanding(crate){
    const spot = evaluteDropAt(crate, crate.x);
    if (spot.outOfBounds){
        triggerShake(7,16);
        playSfx("splash");
        endGame("Missed the barge! Dropped cargo into the water.");
        return;
    }
    if (spot.willCrush){
        triggerShake(10,22);
        playSfx("crush");
        endGame("Shattered! Heavy Iron landed directly on Fragile Glass.");
        return;
    }
    state.stacked.push({
        ...crate,
        offsetX: spot.relX,
        offsetY: spot.supportY
    });
    triggerShake(crate.id === "iron" ? 5.5 : 2.5, crate.id === "iron" ? 12:8);
    playSfx(crate.id);
    const targetTilt = computeTargetTilt();
    if (Math.abs(targetTilt)*(180/Math.PI)>=MAX_TILT_DEG){
        const maxRad = MAX_TILT_DEG * (Math.PI/180);
        state.tiltRad = Math.sign(targetTilt) * maxRad;
        playSfx("capsize");
        triggerShake(11,24);
        endGame(`Capsized! Barge tilt reached ${MAX_TILT_DEG}°.`);
        return;
    }
    if (state.stacked.length >= TARGET_CRATES){
        playSfx("win");
        if ((state.stage || 1)< MAX_STAGE){
            state.stageClear = true;
            dropBtn.disabled = false;
            dropBtn.textContent = `START STAGE ${(state.stage || 1) +1} [SPACE]`;
            statusBar.textContent = `Stage ${state.stage} cleared! Ready for Stage ${(state.stage || 1) + 1}?`;
            updateHud();
            return;
        }
        endGame(`Shipped! Cleared all ${MAX_STAGE} stages with ${TARGET_CRATES} crates per load.`);
        return;
    }
    statusBar.textContent = `Landed ${crate.label} (${state.stacked.length}/${TARGET_CRATES}).`;
    updateHud();
}
function handlePrimaryAction(){
    if (state.stageClear){
        startNextStage();
        return;
    }
    dropCrate();
}
function endGame(message){
    state.gameOver = true;
    dropBtn.disabled = true;
    statusBar.textContent = message;
    updateHud();
}
function updateHud(){
    const signedDeg = state.tiltRad * (180/Math.PI);
    const absDeg = Math.abs(signedDeg);
    const ratio = Math.min(absDeg/MAX_TILT_DEG,1);
    stackedVal.textContent = `${state.stacked.length}/${TARGET_CRATES}`;
    tiltVal.textContent = `${absDeg.toFixed(1)}°/${MAX_TILT_DEG}°`;
    nextVal.textContent = state.nextCrate ? state.nextCrate.label:"-";
    if (tiltBar){
        const halfWidthPct = ratio*50;
        tiltBar.style.width = `${halfWidthPct}%`;
        tiltBar.style.left = signedDeg >=0?"50%": `${50 - halfWidthPct}%`;
        tiltBar.classList.remove("warn","danger");
        if (ratio >=0.78){
            tiltBar.classList.add("danger");
        } else if (ratio>=0.5){
            tiltBar.classList.add("warn");
        }
    }
}
function update(){
    state.wavePhase += 0.03;
    if (stageVal) stageVal.textContent = `${state.stage || 1}`;
    if (state.shakeTimer >0){
        state.shakeTimer -=1;
        state.shakeMag *=0.86;
        if (state.shakeTimer <=0|| state.shakeMag < 0.15){
            state.shakeTimer = 0;
            state.shakeMag = 0;
        }
    }
    if (!state.gameOver && !state.stageClear){
        const margin = 120;
        state.craneX += state.craneDir * getCraneSpeed();
        if (state.craneX > canvas.width - margin){
            state.craneX = canvas.width - margin;
            state.craneDir = -1;
        } else if (state.craneX < margin){
            state.craneX = margin;
            state.craneDir = 1;
        }
        const targetTilt = computeTargetTilt();
        state.tiltRad += (targetTilt - state.tiltRad) * 0.1;
        const maxRad = MAX_TILT_DEG * (Math.PI/180);
        if (Math.abs(state.tiltRad) *(180/Math.PI)>= MAX_TILT_DEG && Math.abs(state.tiltRad)>= maxRad * 0.99){
            state.tiltRad = Math.sign(targetTilt) * maxRad;
            playSfx("capsize");
            triggerShake(11,24);
            endGame(`Capsized! River swell pushed tilt past ${MAX_TILT_DEG}°.`);
        } else if (Math.abs(state.tiltRad) > maxRad){
            state.tiltRad = Math.sign(state.tiltRad) * maxRad;
        }
        if (state.fallingCrate){
            const fc= state.fallingCrate;
            fc.vy += GRAVITY;
            fc.y += fc.vy;
            const relX = fc.x - state.bargeX;
            let topOffset = 0;
            for (const s of state.stacked){
                if (Math.abs(relX - s.offsetX)< (fc.w + s.w)* 0.44){
                    topOffset = Math.max(topOffset, s.offsetY + s.h);
                }
            }
            const deckSurfaceY = state.bargeY + Math.sin(state.tiltRad) * relX - topOffset;
            if (fc.y + fc.h / 2>=deckSurfaceY){
                state.fallingCrate = null;
                checkLanding(fc);
            }
        }
    }
    updateHud();
}
function draw(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();
    if (state.shakeMag > 0 && state.shakeTimer >0){
        const dx= (Math.random()*2-1)* state.shakeMag;
        const dy=(Math.random()*2-1)* state.shakeMag;
        ctx.translate(dx,dy);
    }
    ctx.strokeStyle = "#324a5e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(80,26);
    ctx.lineTo(canvas.width - 80,26);
    ctx.stroke();
    const previewSpot = !state.gameOver && !state.stageClear && !state.fallingCrate ? evaluteDropAt(state.currentCrate,state.craneX) : null;
    if (!state.gameOver && !state.stageClear && !state.fallingCrate){
        const isDangerLine = previewSpot && (previewSpot.willCrush || previewSpot.outOfBounds);
        ctx.strokeStyle = isDangerLine ? "rgba(255,92,92,0.55)" : "rgba(240,185,66,0.25)";
        ctx.setLineDash([5,5]);
        ctx.beginPath();
        ctx.moveTo(state.craneX,66);
        ctx.lineTo(state.craneX, state.bargeY);
        ctx.stroke();
        ctx.setLineDash([]);
        drawCrate(state.currentCrate, state.craneX,50);
        if (previewSpot && previewSpot.outOfBounds){
            ctx.save();
            ctx.fillStyle = "#ff5c5c";
            ctx.font = "bold 10px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("MISS", state.craneX, 80);
            ctx.restore();
        }
    }
    ctx.save();
    ctx.translate(state.bargeX, state.bargeY);
    ctx.rotate(state.tiltRad);
    const hw = DECK_WIDTH/2;
    ctx.fillStyle = "#3b2c20";
    ctx.strokeStyle = "#8c6b4f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-hw -16,0);
    ctx.lineTo(hw + 16,0);
    ctx.lineTo(hw - 10, 26);
    ctx.lineTo(-hw + 10,26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (const c of state.stacked){
        drawCrate(c,c.offsetX, -c.offsetY - c.h /2);
    }
    if (!state.gameOver && !state.stageClear && !state.fallingCrate){
        drawGhostLandingBox(state.currentCrate);
    }
    if (!state.gameOver && !state.stageClear && !state.fallingCrate && previewSpot && previewSpot.outOfBounds){
        drawEdgeMissCue(previewSpot);
    }
    drawTiltDangerCue();
    ctx.restore();
    if (state.fallingCrate){
        drawCrate(state.fallingCrate, state.fallingCrate.x, state.fallingCrate.y);
    }
    const waterBaseY = state.bargeY + 14;
    ctx.save();
    ctx.fillStyle = "rgba(42,118,168,0.35)";
    ctx.beginPath();
    ctx.moveTo(0,canvas.height);
    for (let wx = 0; wx<=canvas.width; wx+=16){
        const wy = waterBaseY + Math.sin(state.wavePhase + wx * 0.025) * 3.5;
        ctx.lineTo(wx,wy);
    }
    ctx.lineTo(canvas.width, canvas.height);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(130,205,245,0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let wx = 0; wx<= canvas.width; wx += 16){
        const wy = waterBaseY + Math.sin(state.wavePhase + wx * 0.025) * 3.5;
        if (wx===0) ctx.moveTo(wx,wy);
        else ctx.lineTo(wx,wy);
    }
    ctx.stroke();
    ctx.restore();
    drawSwellIndicator();
    drawStageClearScreen();
}
function drawCrate(crate,cx,cy){
    ctx.fillStyle = crate.color;
    ctx.strokeStyle = crate.border;
    ctx.lineWidth = 2;
    ctx.fillRect(cx-crate.w / 2, cy-crate.h/2, crate.w, crate.h);
    ctx.strokeRect(cx-crate.w / 2, cy-crate.h/2, crate.w,crate.h);
    ctx.fillStyle="#0e161d";
    ctx.font="bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(crate.label.toUpperCase(),cx,cy);
}
function evaluteDropAt(crate,worldX){
    const halfDeck = DECK_WIDTH/2;
    const relX = worldX - state.bargeX;
    const outOfBounds = Math.abs(relX) > halfDeck + crate.w * 0.35;
    let supportY = 0;
    let supportCrate = null;
    if (!outOfBounds){
        for (const s of state.stacked){
            if(Math.abs(relX - s.offsetX)<(crate.w + s.w)*0.44){
                const topOfS = s.offsetY + s.h;
                if (topOfS > supportY){
                    supportY = topOfS;
                    supportCrate = s;
                }
            }
        }
    }
    const willCrush = !outOfBounds && crate.id === "iron" && supportCrate && supportCrate.id === "glass";
    return{
        relX,
        supportY,
        supportCrate,
        outOfBounds,
        willCrush
    };
}
function drawGhostLandingBox(crate){
    const spot = evaluteDropAt(crate, state.craneX);
    if (spot.outOfBounds) return;
    const gx = spot.relX;
    const gy = -spot.supportY - crate.h /2;
    const x = gx - crate.w /2;
    const y = gy - crate.h/2;
    const strokeColor = spot.willCrush ? "#ff5c5c" : "#f0b942";
    const fillColor = spot.willCrush? "rgba(255,92,92,0.22)":"rgba(240,185,66,0.14)";
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([6,4]);
    ctx.fillRect(x,y,crate.w, crate.h);
    ctx.strokeRect(x,y,crate.w,crate.h);
    ctx.setLineDash([]);
    ctx.fillStyle = strokeColor;
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(spot.willCrush ? "CRUSH!": "DROP",gx,gy);
    ctx.restore();
}
function drawEdgeMissCue(spot){
    if (!spot || !spot.outOfBounds) return;
    const hw = DECK_WIDTH/2;
    const edgeX = spot.relX >=0 ? hw:-hw;
    ctx.save();
    ctx.strokeStyle = "#ff5c5c";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(edgeX,-14);
    ctx.lineTo(edgeX,16);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,92,92,0.22)";
    ctx.beginPath();
    ctx.arc(edgeX,0,10,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
}
function drawTiltDangerCue(){
    const absDeg = Math.abs(state.tiltRad * (180/Math.PI));
    const ratio = absDeg / MAX_TILT_DEG;
    if (ratio < 0.78) return;
    const urgency = Math.max(0,(ratio - 0.78)/0.22);
    const pulseSpeed = 4.5 + urgency * 6.5;
    const pulse = 0.5 + 0.5 * Math.sin(state.wavePhase * pulseSpeed);
    const hw = DECK_WIDTH/2;
    ctx.save();
    ctx.strokeStyle = `rgba(255,92,92,${(0.35+pulse*0.55).toFixed(2)})`;
    ctx.lineWidth = 2.5 + pulse * 1.5;
    ctx.beginPath();
    ctx.moveTo(-hw - 20,-4);
    ctx.lineTo(hw + 20, -4);
    ctx.lineTo(hw + 12, 29);
    ctx.lineTo(-hw - 12,29);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
}
function drawSwellIndicator(){
    const swellNorm = Math.sin(state.wavePhase);
    const boxX= 18;
    const boxY = 44;
    const boxW = 112;
    const boxH = 34;
    const centerX = boxX + boxW /2;
    const barY = boxY + 22;
    const maxhalfW = 42;
    ctx.save();
    ctx.fillStyle = "rgba(16,25,32,0.78)";
    ctx.strokeStyle = "#293c4d";
    ctx.lineWidth = 1;
    ctx.fillRect(boxX,boxY,boxW,boxH);
    ctx.strokeRect(boxX,boxY,boxW,boxH);
    const dirlabel = Math.abs(swellNorm) < 0.12 ? "CALM" : (swellNorm > 0 ? "RIGHT ▶" : "◀ LEFT");
    ctx.fillStyle= "#9fb3c4";
    ctx.font = "bold 9px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`SWELL: ${dirlabel}`, centerX, boxY + 10);
    ctx.fillStyle = "#0e161d";
    ctx.fillRect(centerX-maxhalfW, barY - 3, maxhalfW * 2,6);
    const fillW = Math.abs(swellNorm) * maxhalfW;
    ctx.fillStyle = Math.abs(swellNorm) > 0.75 ? "#f0b942" : "#58b7d4";
    ctx.fillRect(swellNorm >= 0? centerX : centerX - fillW, barY - 3, fillW,6);
    ctx.fillStyle = "#eaf2f8";
    ctx.fillRect(centerX - 1, barY - 5,2,10);
    ctx.restore();
}
function updateSoundBtn(){
    if (soundBtn){
        soundBtn.textContent = soundEnabled ? "SOUND : ON" : "SOUND: OFF";
    }
}
function getAudioCtx(){
    if (!soundEnabled) return null;
    if (!audioCtx){
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended"){
        audioCtx.resume();
    }
    return audioCtx;
}
function playTone(freq,endFreq, duration, type="sine",gainVal = 0.14, delay =0){
    const ac = getAudioCtx();
    if (!ac) return;
    const t0 =  ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq,t0);
    if (endFreq && endFreq !== freq){
        osc.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001,t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
}
function playNoise(duration, filterFreq, filterType = "bandpass", gainVal = 0.16, delay = 0){
    const ac = getAudioCtx();
    if (!ac) return;
    const t0 = ac.currentTime + delay;
    const buffersize = Math.floor(ac.sampleRate * duration);
    const buffer = ac.createBuffer(1, buffersize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i<buffersize; i++){
        data[i] = Math.random() * 2-1;
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq,t0);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainVal,t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
}
function playSfx(kind){
    if (!soundEnabled) return;
    if (kind === "drop"){
        playTone(340,170,0.11,"triangle",0.09);
    } else if (kind === "timber"){
        playTone(165,78,0.14,"triangle",0.18);
    } else if (kind === "iron"){
        playTone(190,95,0.18,"sawtooth",0.15);
        playTone(620,410,0.12,"square",0.08,0.015);
    } else if (kind === "glass"){
        playTone(1180,1120,0.16,"sine",0.11);
        playTone(1760,1680,0.14,"sine",0.07,0.02);
    } else if (kind === "crush"){
        playNoise(0.26,2200,"highpass",0.22);
        playTone(980,260,0.18,"sawtooth",0.12);
    } else if (kind === "splash"){
        playNoise(0.32,520,"lowpass",0.24);
        playTone(150,55,0.22,"sine",0.14);
    } else if (kind === "capsize"){
        playTone(180,62,0.42,"sawtooth",0.16);
    } else if (kind === "win"){
        playTone(523.25,523.25,0.14,"triangle",0.14,0);
        playTone(659.25, 659.25, 0.14,"triangle",0.14,0.11);
        playTone(783.99, 1046.5, 0.28,"triangle",0.16,0.22);
    }
}
function drawStageClearScreen(){
    if (!state.stageClear) return;
    const clearedStage = state.stage || 1;
    const nextStage = clearedStage + 1;
    const subtitle = nextStage >=3 ? "Storm swell (2.4x) & rapid crane ahead!" : "Choppy swell (1.75x) & faster crane ahead!";
    ctx.save();
    ctx.fillStyle = "rgba(10,18,25,0.7)";
    ctx.fillRect(0,0,canvas.width, canvas.height);
    const cardW = 420;
    const cardH = 165;
    const cardX = (canvas.width - cardW) / 2;
    const cardY = (canvas.height - cardH) /2;
    ctx.fillStyle = "#15212b";
    ctx.strokeStyle = "#f0b942";
    ctx.lineWidth = 2;
    ctx.fillRect(cardX,cardY,cardW,cardH);
    ctx.strokeRect(cardX,cardY,cardW,cardH);
    ctx.fillStyle = "#f0b942";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`STAGE ${clearedStage} COMPLETE!`, canvas.width/2, cardY + 46);
    ctx.fillStyle = "#eaf2f8";
    ctx.font = "14px sans-serif";
    ctx.fillText(`All ${TARGET_CRATES} crates shipped safely.`, canvas.width / 2, cardY + 82);
    ctx.fillStyle = "#9fb3c4";
    ctx.font = "12px sans-serif";
    ctx.fillText(subtitle, canvas.width / 2, cardY + 110);
    ctx.fillStyle = "#58b7d4";
    ctx.font = "bold 12px sans-serif";
    ctx.fillText(`Click the screen or press SPACE for stage ${nextStage}`, canvas.width/2, cardY + 140);
    ctx.restore();
}
function syncStageButtons(){
    const current = state.stage || 1;
    stageBtns.forEach((btn)=>{
        const btnStage = Number(btn.dataset.stage);
        btn.classList.toggle("active",btnStage === current);
    });
}
function loop(){
    update();
    draw();
    requestAnimationFrame(loop);
}
canvas.addEventListener("click", handlePrimaryAction);
dropBtn.addEventListener("click", handlePrimaryAction);
resetBtn.addEventListener("click", initGame);
document.addEventListener("keydown",(e)=>{
    if (e.repeat) return;
    if (e.code === "Space"){
        e.preventDefault();
        handlePrimaryAction();
    } else if (e.key.toLowerCase()==="r"){
        initGame();
    }
});
function triggerShake(mag,frames=12){
    state.shakeMag = Math.max(state.shakeMag,mag);
    state.shakeTimer = Math.max(state.shakeTimer,frames);
}
if (soundBtn){
    soundBtn.addEventListener("click",()=>{
        soundEnabled = !soundEnabled;
        localStorage.setItem("stackshipSound",soundEnabled ? "on" : "off");
        updateSoundBtn();
        if (soundEnabled) playSfx("glass");
    });
}
stageBtns.forEach((btn)=>{
    btn.addEventListener("click",()=>{
        const targetStage = Number(btn.dataset.stage);
        startStage(targetStage);
    });
});
updateSoundBtn();
initGame();
loop();