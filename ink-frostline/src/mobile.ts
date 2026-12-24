// Dedicated mobile/tablet controller:
// - Zero CSS body/html rotation hacks (prevents upside-down / half-screen bugs!)
// - Native fullscreen + landscape lock on supported browsers (Android Chrome/Edge)
// - Clean portrait rotate prompt with Continue Anyway bypass for iOS Safari
// - Beach Buggy Racing–style multi-touch steering, circular power-ups & sticky cruise-gas pedals

export interface MobileInput {
  left: boolean;
  right: boolean;
  gas: boolean;
  back: boolean;
  autoGas: boolean;
}

export interface MobileController {
  readonly isTouch: boolean;
  readonly input: MobileInput;
  requestLandscape: () => Promise<void>;
  setRacingVisible: (visible: boolean) => void;
  resetCruiseGas: () => void;
  syncPowers: (frostCharges: number, frostCool: number, hasBoost: boolean, boostLeft: number) => void;
}

export function initMobile(opts: {
  onUnlockAudio: () => void;
  onFrost: () => void;
  onBoost: () => void;
  onResize: () => void;
}): MobileController {
  const isTouch = matchMedia('(any-pointer:coarse)').matches || navigator.maxTouchPoints > 0;
  const input: MobileInput = { left: false, right: false, gas: false, back: false, autoGas: false };

  const touchRoot = document.getElementById('touch-ui');
  const rotateOverlay = document.getElementById('rotate-overlay');
  const gasEl = document.getElementById('t-gas');
  const backEl = document.getElementById('t-back');
  const frostEl = document.getElementById('t-frost');
  const boostEl = document.getElementById('t-boost');
  const frostCntEl = document.getElementById('t-frost-cnt');
  const boostLblEl = document.getElementById('t-boost-lbl');

  let ignoreRotate = false;

  const syncOrientation = () => {
    if (!rotateOverlay) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    rotateOverlay.classList.toggle('show', isTouch && isPortrait && !ignoreRotate);
  };

  const requestLandscape = async () => {
    if (!isTouch) return;
    try {
      const docEl = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      if (!document.fullscreenElement) {
        if (docEl.requestFullscreen) await docEl.requestFullscreen();
        else if (docEl.webkitRequestFullscreen) await docEl.webkitRequestFullscreen();
      }
      await new Promise(r => setTimeout(r, 120));
      const orient = window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (orient?.lock) await orient.lock('landscape');
    } catch {
      // iOS Safari / browsers that block orientation lock fall back cleanly to the rotate prompt
    }
    setTimeout(() => { opts.onResize(); syncOrientation(); }, 180);
    setTimeout(() => { opts.onResize(); syncOrientation(); }, 450);
  };

  const bindSteerZone = (id: string, key: 'left' | 'right') => {
    const el = document.getElementById(id);
    if (!el) return;
    const active = new Set<number>();
    const sync = () => {
      input[key] = active.size > 0;
      el.classList.toggle('pressed', active.size > 0);
    };
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      opts.onUnlockAudio();
      active.add(e.pointerId);
      el.setPointerCapture?.(e.pointerId);
      sync();
    });
    const end = (e: PointerEvent) => { active.delete(e.pointerId); sync(); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  };

  const syncGasVisual = () => {
    gasEl?.classList.toggle('pressed', input.autoGas || input.gas);
  };

  if (isTouch) {
    bindSteerZone('t-left', 'left');
    bindSteerZone('t-right', 'right');

    // Sticky cruise-gas: tap GAS once to stay accelerating until BRK is pressed
    if (gasEl) {
      gasEl.addEventListener('pointerdown', e => {
        e.preventDefault();
        opts.onUnlockAudio();
        input.autoGas = true;
        input.gas = true;
        syncGasVisual();
      });
      const endGas = () => { input.gas = false; syncGasVisual(); };
      gasEl.addEventListener('pointerup', endGas);
      gasEl.addEventListener('pointercancel', endGas);
    }

    // Brake/Reverse cancels sticky cruise-gas
    if (backEl) {
      const activeBrk = new Set<number>();
      const syncBrk = () => {
        input.back = activeBrk.size > 0;
        backEl.classList.toggle('pressed', input.back);
      };
      backEl.addEventListener('pointerdown', e => {
        e.preventDefault();
        opts.onUnlockAudio();
        input.autoGas = false;
        syncGasVisual();
        activeBrk.add(e.pointerId);
        backEl.setPointerCapture?.(e.pointerId);
        syncBrk();
      });
      const endBrk = (e: PointerEvent) => { activeBrk.delete(e.pointerId); syncBrk(); };
      backEl.addEventListener('pointerup', endBrk);
      backEl.addEventListener('pointercancel', endBrk);
      backEl.addEventListener('lostpointercapture', endBrk);
    }

    frostEl?.addEventListener('pointerdown', e => {
      e.preventDefault();
      opts.onUnlockAudio();
      opts.onFrost();
    });
    boostEl?.addEventListener('pointerdown', e => {
      e.preventDefault();
      opts.onUnlockAudio();
      opts.onBoost();
    });

    document.getElementById('btn-lock-land')?.addEventListener('click', () => { void requestLandscape(); });
    document.getElementById('btn-skip-land')?.addEventListener('click', () => {
      ignoreRotate = true;
      syncOrientation();
    });

    window.addEventListener('orientationchange', () => {
      setTimeout(() => { opts.onResize(); syncOrientation(); }, 160);
      setTimeout(() => { opts.onResize(); syncOrientation(); }, 420);
    });
    window.addEventListener('resize', syncOrientation);
    syncOrientation();
  }

  return {
    isTouch,
    input,
    requestLandscape,
    setRacingVisible(visible: boolean) {
      touchRoot?.classList.toggle('active', isTouch && visible);
    },
    resetCruiseGas() {
      input.autoGas = false;
      input.gas = false;
      input.back = false;
      input.left = false;
      input.right = false;
      syncGasVisual();
      backEl?.classList.remove('pressed');
    },
    syncPowers(frostCharges: number, frostCool: number, hasBoost: boolean, boostLeft: number) {
      if (!isTouch) return;
      if (frostCntEl) frostCntEl.textContent = frostCool > 0 ? `${frostCool.toFixed(1)}s` : `×${frostCharges}`;
      if (boostLblEl) boostLblEl.textContent = boostLeft > 0 ? `${boostLeft.toFixed(1)}s` : hasBoost ? 'GO' : '—';
      frostEl?.classList.toggle('empty', frostCharges <= 0 || frostCool > 0);
      boostEl?.classList.toggle('empty', !hasBoost && boostLeft <= 0);
    },
  };
}
